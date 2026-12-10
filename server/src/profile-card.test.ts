// GG Bilhar — testes do card de perfil público + likes (v2.55).
//
// Cobrem getPublicProfile (só dados públicos, exige login), setLike
// (idempotente, único por par, sem curtir a si mesmo, descurtir),
// likeCount no getState e opponentProfileId no histórico.
//
// Roda contra um SQLite em memória com as migrations de drizzle/
// aplicadas — ou seja, a migração 0026 também é exercitada aqui.
// Sem rede, sem Render, sem tocar no ao vivo.

import { describe, test, expect, beforeAll } from "bun:test";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { eq } from "drizzle-orm";
import { Actions } from "./actions";
import * as schema from "./schema";
import type { Ctx } from "@hatch/space-sdk";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

let db: LibSQLDatabase<typeof schema>;
let ctx: Ctx;

type Handler = (ctx: Ctx, args: Record<string, unknown>) => Promise<unknown>;

function action(name: string): { handler: Handler; request: { parse: (a: unknown) => unknown } } {
  const entry = (Actions as unknown as Record<string, { handler: Handler; request: { parse: (a: unknown) => unknown } }>)[name];
  if (!entry) throw new Error(`ação desconhecida no teste: ${name}`);
  return entry;
}

async function call(name: string, args: Record<string, unknown>): Promise<unknown> {
  return action(name).handler(ctx, args);
}

async function callErr(name: string, args: Record<string, unknown>): Promise<Error> {
  try {
    await call(name, args);
  } catch (e) {
    return e instanceof Error ? e : new Error(String(e));
  }
  throw new Error(`esperava erro em ${name}, mas a chamada passou`);
}

let profileSeq = 100;

async function makeProfile(opts?: { password?: string; coins?: number; gems?: number }): Promise<number> {
  profileSeq += 1;
  const n = profileSeq;
  const email = `card${n}@exemplo.com`;
  let passwordHash = "";
  if (opts?.password) passwordHash = await Bun.password.hash(opts.password, { algorithm: "argon2id" });
  const rows = await db
    .insert(schema.profiles)
    .values({ name: `Jogador${n}`, email, passwordHash, coins: opts?.coins ?? 1000, gems: opts?.gems ?? 0 })
    .returning({ id: schema.profiles.id });
  return rows[0]!.id;
}

async function login(email: string, password: string): Promise<{ profileId: number; sessionToken: string }> {
  return (await call("loginProfile", { email, password })) as { profileId: number; sessionToken: string };
}

async function loginById(id: number): Promise<{ profileId: number; sessionToken: string }> {
  const rows = await db.select({ email: schema.profiles.email }).from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1);
  return login(rows[0]!.email, "senha123");
}

beforeAll(async () => {
  const libsql = createClient({ url: ":memory:" });
  db = drizzle(libsql, { schema });
  await migrate(db, { migrationsFolder: join(ROOT, "drizzle") });
  ctx = {
    slug: "gg-bilhar",
    invocationId: randomUUID(),
    spaceDir: ROOT,
    db: (() => db) as Ctx["db"],
    blobs: {
      put: async () => {},
      getUrl: async (key: string) => `/blobs/${key}`,
      delete: async () => {},
      head: async () => null,
      list: async () => [],
    },
    executePrivileged: (async () => {
      throw new Error("privileged indisponível nos testes");
    }) as Ctx["executePrivileged"],
    invalidateQueries: () => {},
    emit: () => {},
    agent: {},
    inference: {},
    tool: {},
  } as unknown as Ctx;
  // O primeiro perfil criado é o dono (ADMIN_EMAIL vazio nos testes).
  await makeProfile({ password: "dono1234", coins: 100000, gems: 10000 });
});

describe("migração 0026 aplicada", () => {
  test("tabela likes existe com índice único e match_history tem opponent_profile_id", async () => {
    const tables = await db.all<{ name: string }>(
      "select name from sqlite_master where type='table' and name='likes'",
    );
    expect(tables.map((t) => t.name)).toEqual(["likes"]);
    const idx = await db.all<{ name: string }>(
      "select name from sqlite_master where type='index' and name='likes_liker_liked_uq'",
    );
    expect(idx.map((i) => i.name)).toEqual(["likes_liker_liked_uq"]);
    const cols = await db.all<{ name: string }>("pragma table_info(match_history)");
    expect(cols.map((c) => c.name)).toContain("opponent_profile_id");
  });
});

describe("getPublicProfile — só dados públicos", () => {
  test("devolve os dados públicos e NUNCA e-mail, senha, saldo ou sessão", async () => {
    const a = await makeProfile({ password: "senha123" });
    const b = await makeProfile({ password: "senha123", coins: 7777, gems: 555 });
    const sa = await loginById(a);
    const pub = (await call("getPublicProfile", {
      callerProfileId: sa.profileId,
      targetProfileId: b,
      sessionToken: sa.sessionToken,
    })) as Record<string, unknown>;
    const rowB = (await db.select().from(schema.profiles).where(eq(schema.profiles.id, b)).limit(1))[0]!;
    expect(pub.name).toBe(rowB.name);
    expect(pub.level).toBe(1);
    expect(pub.likeCount).toBe(0);
    expect(pub.likedByMe).toBe(false);
    const raw = JSON.stringify(pub);
    expect(raw).not.toContain(rowB.email);
    expect(raw).not.toContain("7777");
    expect(raw).not.toContain("555");
    for (const forbidden of ["email", "passwordHash", "coins", "gems", "sessionToken", "deviceId", "strikes", "adViews", "hasPassword", "deleted"]) {
      expect(pub).not.toHaveProperty(forbidden);
    }
  });

  test("sem sessão é recusado", async () => {
    const a = await makeProfile({ password: "senha123" });
    const b = await makeProfile({ password: "senha123" });
    const err = await callErr("getPublicProfile", { callerProfileId: a, targetProfileId: b });
    expect(err.message).toMatch(/Sessão expirada|senha/);
  });

  test("jogador inexistente ou apagado não abre", async () => {
    const a = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    const err = await callErr("getPublicProfile", {
      callerProfileId: sa.profileId,
      targetProfileId: 999999,
      sessionToken: sa.sessionToken,
    });
    expect(err.message).toMatch(/não encontrado|Perfil/);
    const b = await makeProfile({ password: "senha123" });
    await db.update(schema.profiles).set({ deleted: 1 }).where(eq(schema.profiles.id, b));
    const err2 = await callErr("getPublicProfile", {
      callerProfileId: sa.profileId,
      targetProfileId: b,
      sessionToken: sa.sessionToken,
    });
    expect(err2.message).toMatch(/não encontrado/);
  });
});

describe("setLike — popularidade", () => {
  test("curtir conta 1; curtir de novo (idempotente) continua 1; descurtir zera; curtir de novo volta a 1", async () => {
    const a = await makeProfile({ password: "senha123" });
    const b = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    const like = (liked: boolean) =>
      call("setLike", { profileId: sa.profileId, targetProfileId: b, liked, sessionToken: sa.sessionToken }) as Promise<{ liked: boolean; likeCount: number }>;
    expect(await like(true)).toEqual({ liked: true, likeCount: 1 });
    expect(await like(true)).toEqual({ liked: true, likeCount: 1 });
    expect(await like(false)).toEqual({ liked: false, likeCount: 0 });
    expect(await like(true)).toEqual({ liked: true, likeCount: 1 });
    const rows = await db.select().from(schema.likes).where(eq(schema.likes.likedProfileId, b));
    expect(rows).toHaveLength(1);
  });

  test("dois likes concorrentes contam só 1", async () => {
    const a = await makeProfile({ password: "senha123" });
    const b = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    const args = { profileId: sa.profileId, targetProfileId: b, liked: true, sessionToken: sa.sessionToken };
    const results = (await Promise.all([call("setLike", args), call("setLike", args)])) as Array<{ liked: boolean; likeCount: number }>;
    const r1 = results[0]!;
    const r2 = results[1]!;
    expect(r1.liked).toBe(true);
    expect(r2.liked).toBe(true);
    expect(r1.likeCount).toBe(1);
    expect(r2.likeCount).toBe(1);
    const rows = await db.select().from(schema.likes).where(eq(schema.likes.likedProfileId, b));
    expect(rows).toHaveLength(1);
  });

  test("curtir o próprio perfil é negado", async () => {
    const a = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    const err = await callErr("setLike", { profileId: sa.profileId, targetProfileId: a, liked: true, sessionToken: sa.sessionToken });
    expect(err.message).toMatch(/próprio perfil/);
  });

  test("likeCount aparece no getState e no card público", async () => {
    const a = await makeProfile({ password: "senha123" });
    const b = await makeProfile({ password: "senha123" });
    const c = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    const sc = await loginById(c);
    await call("setLike", { profileId: sa.profileId, targetProfileId: b, liked: true, sessionToken: sa.sessionToken });
    await call("setLike", { profileId: sc.profileId, targetProfileId: b, liked: true, sessionToken: sc.sessionToken });
    const sb = await loginById(b);
    const stateB = (await call("getState", { profileId: b, callerProfileId: b, sessionToken: sb.sessionToken })) as { likeCount: number };
    expect(stateB.likeCount).toBe(2);
    const pub = (await call("getPublicProfile", {
      callerProfileId: sa.profileId,
      targetProfileId: b,
      sessionToken: sa.sessionToken,
    })) as { likeCount: number; likedByMe: boolean };
    expect(pub.likeCount).toBe(2);
    expect(pub.likedByMe).toBe(true);
    const pubC = (await call("getPublicProfile", {
      callerProfileId: sc.profileId,
      targetProfileId: b,
      sessionToken: sc.sessionToken,
    })) as { likedByMe: boolean };
    expect(pubC.likedByMe).toBe(true);
  });
});

describe("opponentProfileId no histórico", () => {
  test("recordMatch com opponentProfileId grava no histórico", async () => {
    const a = await makeProfile({ password: "senha123" });
    const b = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    await call("recordMatch", {
      profileId: a,
      sessionToken: sa.sessionToken,
      mode: "8ball",
      won: false,
      difficulty: "facil",
      ballsPotted: 0,
      opponentName: `Jogador${b}`,
      opponentProfileId: b,
      shots: [],
    });
    const stateA = (await call("getState", { profileId: a, callerProfileId: a, sessionToken: sa.sessionToken })) as {
      matchHistory: Array<{ opponentProfileId: number | null; opponentName: string }>;
    };
    expect(stateA.matchHistory).toHaveLength(1);
    expect(stateA.matchHistory[0]!.opponentProfileId).toBe(b);
    expect(stateA.matchHistory[0]!.opponentName).toBe(`Jogador${b}`);
  });
});

describe("fotos do jogo — pódio travado (v2.59)", () => {
  test("buyItem recusa comprar uma foto travada, mesmo com saldo", async () => {
    const a = await makeProfile({ password: "senha123", coins: 100000, gems: 10000 });
    const sa = await loginById(a);
    const err = await callErr("buyItem", { profileId: a, itemId: "foto-campeao-gg", sessionToken: sa.sessionToken });
    expect(err.message).toMatch(/não está à venda/);
    const err2 = await callErr("buyItem", { profileId: a, itemId: "foto-3-lugar-gg", sessionToken: sa.sessionToken });
    expect(err2.message).toMatch(/não está à venda/);
    // e nada foi debitado nem entregue
    const row = (await db.select().from(schema.profiles).where(eq(schema.profiles.id, a)).limit(1))[0]!;
    expect(row.coins).toBe(100000);
    expect(row.gems).toBe(10000);
    const inv = await db.select().from(schema.inventory).where(eq(schema.inventory.profileId, a));
    expect(inv.map((i) => i.itemId)).not.toContain("foto-campeao-gg");
  });

  test("equipItem deixa equipar foto do jogo sem possuir — e o avatar vira a foto", async () => {
    const a = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    await call("equipItem", { profileId: a, itemId: "foto-vice-campeao-gg", sessionToken: sa.sessionToken });
    const stateA = (await call("getState", { profileId: a, callerProfileId: a, sessionToken: sa.sessionToken })) as {
      profile: { avatar: string };
    };
    expect(stateA.profile.avatar).toBe("foto-vice-campeao-gg");
    // o card público de outro jogador mostra a foto como avatar
    const b = await makeProfile({ password: "senha123" });
    const sb = await loginById(b);
    const pub = (await call("getPublicProfile", {
      callerProfileId: sb.profileId,
      targetProfileId: a,
      sessionToken: sb.sessionToken,
    })) as { avatar: string };
    expect(pub.avatar).toBe("foto-vice-campeao-gg");
  });

  test("setProfilePhoto recusa novos uploads, com sessão válida", async () => {
    const a = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    const err = await callErr("setProfilePhoto", {
      profileId: a,
      sessionToken: sa.sessionToken,
      dataBase64: Buffer.from("foto").toString("base64"),
      mimeType: "image/jpeg",
    });
    expect(err.message).toMatch(/desativado|Fotos/);
    // nada foi gravado
    const row = (await db.select().from(schema.profiles).where(eq(schema.profiles.id, a)).limit(1))[0]!;
    expect(row.photoBlobKey ?? "").toBe("");
  });

  test("foto já enviada antes continua aparecendo (nada é apagado)", async () => {
    const a = await makeProfile({ password: "senha123" });
    await db
      .update(schema.profiles)
      .set({ photoBlobKey: `profile-photo/${a}` })
      .where(eq(schema.profiles.id, a));
    const sa = await loginById(a);
    const stateA = (await call("getState", { profileId: a, callerProfileId: a, sessionToken: sa.sessionToken })) as {
      profile: { photoUrl: string };
    };
    expect(stateA.profile.photoUrl).toBe(`/blobs/profile-photo/${a}`);
    const b = await makeProfile({ password: "senha123" });
    const sb = await loginById(b);
    const pub = (await call("getPublicProfile", {
      callerProfileId: sb.profileId,
      targetProfileId: a,
      sessionToken: sb.sessionToken,
    })) as { photoUrl: string };
    expect(pub.photoUrl).toBe(`/blobs/profile-photo/${a}`);
  });
});

describe("fotos de vitórias e exclusivas (v2.60)", () => {
  // vitórias no histórico: origin 'online' (vale) ou 'ia' (não vale)
  async function addHistory(profileId: number, origin: "online" | "ia", n: number) {
    const rows = Array.from({ length: n }, () => ({
      profileId,
      mode: "8ball",
      won: 1,
      difficulty: "medio",
      opponentName: "Oponente",
      ballsPotted: 3,
      coinsEarned: 150,
      xpEarned: 100,
      origin,
    }));
    if (n > 0) await db.insert(schema.matchHistory).values(rows);
  }

  // ADMIN_EMAIL não é definido nos testes: o dono é o perfil de menor id.
  async function ownerId(): Promise<number> {
    const rows = await db.select({ id: schema.profiles.id }).from(schema.profiles).orderBy(schema.profiles.id).limit(1);
    return rows[0]!.id;
  }

  // O dono foi criado no beforeAll com a senha "dono1234" (não "senha123").
  async function loginOwner(): Promise<{ profileId: number; sessionToken: string }> {
    const owner = await ownerId();
    const rows = await db.select({ email: schema.profiles.email }).from(schema.profiles).where(eq(schema.profiles.id, owner)).limit(1);
    return login(rows[0]!.email, "dono1234");
  }

  type StateFoto = { onlineWins: number; unlockedPhotos: string[]; profile: { avatar: string } };

  async function getStateFoto(id: number, token: string): Promise<StateFoto> {
    return (await call("getState", { profileId: id, callerProfileId: id, sessionToken: token })) as StateFoto;
  }

  test("foto de vitória travada é recusada antes das vitórias e liberada depois", async () => {
    const a = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    // 99 vitórias online: ainda travada
    await addHistory(a, "online", 99);
    const err = await callErr("equipItem", { profileId: a, itemId: "foto-veterano-gg", sessionToken: sa.sessionToken });
    expect(err.message).toMatch(/travada|vitórias online/);
    // a 100ª vitória online libera
    await addHistory(a, "online", 1);
    await call("equipItem", { profileId: a, itemId: "foto-veterano-gg", sessionToken: sa.sessionToken });
    const st = await getStateFoto(a, sa.sessionToken);
    expect(st.onlineWins).toBe(100);
    expect(st.unlockedPhotos).toContain("foto-veterano-gg");
    expect(st.unlockedPhotos).not.toContain("foto-mestre-gg");
    expect(st.profile.avatar).toBe("foto-veterano-gg");
  });

  test("vitória contra a IA não desbloqueia foto de vitória", async () => {
    const a = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    await addHistory(a, "ia", 100);
    const err = await callErr("equipItem", { profileId: a, itemId: "foto-veterano-gg", sessionToken: sa.sessionToken });
    expect(err.message).toMatch(/travada|vitórias online/);
    const st = await getStateFoto(a, sa.sessionToken);
    expect(st.onlineWins).toBe(0);
    expect(st.unlockedPhotos).not.toContain("foto-veterano-gg");
  });

  test("foto de moderador recusada para jogador comum e liberada para o dono", async () => {
    const a = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    const err = await callErr("equipItem", { profileId: a, itemId: "foto-moderador-gg", sessionToken: sa.sessionToken });
    expect(err.message).toMatch(/moderador/i);
    const so = await loginOwner();
    const owner = so.profileId;
    await call("equipItem", { profileId: owner, itemId: "foto-moderador-gg", sessionToken: so.sessionToken });
    const st = await getStateFoto(owner, so.sessionToken);
    expect(st.unlockedPhotos).toContain("foto-moderador-gg");
    expect(st.profile.avatar).toBe("foto-moderador-gg");
  });

  test("foto de dono recusada para jogador comum e liberada para o dono", async () => {
    const a = await makeProfile({ password: "senha123" });
    const sa = await loginById(a);
    const err = await callErr("equipItem", { profileId: a, itemId: "foto-dono-gg", sessionToken: sa.sessionToken });
    expect(err.message).toMatch(/dono/i);
    const so = await loginOwner();
    const owner = so.profileId;
    await call("equipItem", { profileId: owner, itemId: "foto-dono-gg", sessionToken: so.sessionToken });
    const st = await getStateFoto(owner, so.sessionToken);
    expect(st.unlockedPhotos).toContain("foto-dono-gg");
    expect(st.profile.avatar).toBe("foto-dono-gg");
  });

  test("fotos de vitória e exclusivas também não estão à venda", async () => {
    const a = await makeProfile({ password: "senha123", coins: 100000, gems: 10000 });
    const sa = await loginById(a);
    for (const itemId of ["foto-veterano-gg", "foto-mestre-gg", "foto-lenda-gg", "foto-moderador-gg", "foto-dono-gg"]) {
      const err = await callErr("buyItem", { profileId: a, itemId, sessionToken: sa.sessionToken });
      expect(err.message).toMatch(/não está à venda/);
    }
    const row = (await db.select().from(schema.profiles).where(eq(schema.profiles.id, a)).limit(1))[0]!;
    expect(row.coins).toBe(100000);
    expect(row.gems).toBe(10000);
  });
});
