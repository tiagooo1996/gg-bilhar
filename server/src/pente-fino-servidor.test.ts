// GG Bilhar — testes do pente fino (frente servidor, 2026-12-13).
//
// Cobrem: A1 fuga da aposta (liquida uma vez, vencedor recebe,
// histórico/liga), A2 dia em America/Sao_Paulo (23:59 × 00:01 -03),
// A5 amizade recíproca, D-01 busca/paginação/totais do Admin,
// D-02 PIN de fábrica bloqueando ações de dono sem trancar fora,
// limite de nome de 16 caracteres e textos (moedas/diamantes/Rena).
// SQLite em memória, sem rede, nenhuma conta no live.

import { describe, test, expect, beforeAll, setSystemTime, setDefaultTimeout } from "bun:test";

// argon2 por perfil + VM compartilhada com outras frentes: o teto
// padrão de 5s estoura por carga, não por falha do código
setDefaultTimeout(60_000);
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { eq } from "drizzle-orm";
import {
  Actions,
  brasiliaDayKey,
  dailyStreakView,
  streakAfter,
  todayKey,
  weekKey,
  yesterdayKey,
} from "./actions";
import * as schema from "./schema";
import { initialLiveState, livePairKey } from "./live";
import type { Ctx } from "@hatch/space-sdk";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

let db: LibSQLDatabase<typeof schema>;
let ctx: Ctx;

type Handler = (ctx: Ctx, args: Record<string, unknown>) => Promise<any>;

function action(name: string): { handler: Handler; request: { parse: (a: unknown) => unknown } } {
  const entry = (Actions as unknown as Record<string, { handler: Handler; request: { parse: (a: unknown) => unknown } }>)[name];
  if (!entry) throw new Error(`ação desconhecida no teste: ${name}`);
  return entry;
}

async function call(name: string, args: Record<string, unknown>): Promise<any> {
  return action(name).handler(ctx, args);
}

let seq = 0;
async function makeProfile(opts?: { name?: string; coins?: number; gems?: number; role?: string }) {
  seq += 1;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db
    .insert(schema.profiles)
    .values({
      name: opts?.name ?? `Jogador${seq}`,
      email: `pf${seq}@exemplo.com`,
      passwordHash,
      coins: opts?.coins ?? 1000,
      gems: opts?.gems ?? 0,
      role: opts?.role ?? "player",
    })
    .returning({ id: schema.profiles.id });
  const id = rows[0]!.id;
  const login = await call("loginProfile", { email: `pf${seq}@exemplo.com`, password: "senha123" });
  return { id, token: login.sessionToken as string };
}

async function getProfile(id: number) {
  const rows = await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1);
  return rows[0]!;
}

let owner: { id: number; token: string };
const OWNER_PIN = "4321";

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
  owner = await makeProfile({ name: "Dono PF" }); // primeiro perfil = dono
});

describe("D-02 PIN de fábrica", () => {
  test("sinaliza mustChangePin, bloqueia dono, staff passa, troca destrava", async () => {
    const staff = await makeProfile({ name: "Staff PF", role: "admin" });
    // staff não é afetado pelo PIN de fábrica do dono
    const staffList = await call("adminListProfiles", {
      callerProfileId: staff.id, sessionToken: staff.token,
    });
    expect(staffList.profiles.length).toBeGreaterThan(0);
    expect(staffList.totals.coins).toBe(0); // staff não vê dinheiro

    const access = await call("checkAdminAccess", { profileId: owner.id, sessionToken: owner.token });
    expect(access.pinIsDefault).toBe(true);
    expect(access.mustChangePin).toBe(true);

    const verify = await call("adminVerifyPin", {
      callerProfileId: owner.id, sessionToken: owner.token, pin: "1234",
    });
    expect(verify).toEqual({ ok: true, pinIsDefault: true, mustChangePin: true });

    // ação de dono bloqueada com o PIN de fábrica
    await expect(
      call("adminListProfiles", { callerProfileId: owner.id, sessionToken: owner.token, pin: "1234" }),
    ).rejects.toThrow(/Troque o PIN/);

    // trocar para o mesmo valor de fábrica não vale
    await expect(
      call("adminChangePin", { callerProfileId: owner.id, sessionToken: owner.token, pin: "1234", newPin: "1234" }),
    ).rejects.toThrow(/diferente do PIN de fábrica/);

    // a saída: sessão do dono + PIN atual troca e destrava tudo
    await call("adminChangePin", {
      callerProfileId: owner.id, sessionToken: owner.token, pin: "1234", newPin: OWNER_PIN,
    });
    const verify2 = await call("adminVerifyPin", {
      callerProfileId: owner.id, sessionToken: owner.token, pin: OWNER_PIN,
    });
    expect(verify2.mustChangePin).toBe(false);
    const list = await call("adminListProfiles", {
      callerProfileId: owner.id, sessionToken: owner.token, pin: OWNER_PIN,
    });
    expect(list.profiles.length).toBeGreaterThan(0);
  });
});

describe("D-01 Admin Jogadores: busca, paginação e totais reais", () => {
  test("mais de 100 perfis: total, páginas distintas, busca e somas", async () => {
    const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
    const bulk = Array.from({ length: 120 }, (_, i) => ({
      name: i === 77 ? "ZebraUnicaPF" : `MassaPF${i}`,
      email: `massa${i}@exemplo.com`,
      passwordHash,
      coins: 10,
      gems: 1,
      matches: 2,
      wins: 1,
    }));
    await db.insert(schema.profiles).values(bulk);

    const auth = { callerProfileId: owner.id, sessionToken: owner.token, pin: OWNER_PIN };
    const page1 = await call("adminListProfiles", { ...auth, limit: 10, offset: 0 });
    const page2 = await call("adminListProfiles", { ...auth, limit: 10, offset: 10 });
    expect(page1.total).toBeGreaterThan(120);
    expect(page1.profiles).toHaveLength(10);
    expect(page2.profiles).toHaveLength(10);
    const ids1 = new Set(page1.profiles.map((p: any) => p.id));
    for (const p of page2.profiles) expect(ids1.has(p.id)).toBe(false);
    expect(page1.offset).toBe(0);
    expect(page1.limit).toBe(10);

    // chamada antiga (sem parâmetros) continua valendo, página de 100
    const legacy = await call("adminListProfiles", { ...auth });
    expect(legacy.profiles).toHaveLength(100);
    expect(legacy.total).toBe(page1.total);

    // busca por nome no servidor, sem diferenciar maiúsculas
    const found = await call("adminListProfiles", { ...auth, query: "zebraunicapf" });
    expect(found.total).toBe(1);
    expect(found.profiles[0].name).toBe("ZebraUnicaPF");
    const none = await call("adminListProfiles", { ...auth, query: "naoexiste-xyz" });
    expect(none.total).toBe(0);
    expect(none.profiles).toHaveLength(0);

    // totais reais de todos os perfis (não só da página)
    const all = await db.select().from(schema.profiles);
    expect(page1.totals.profiles).toBe(all.length);
    expect(page1.totals.coins).toBe(all.reduce((n, p) => n + p.coins, 0));
    expect(page1.totals.gems).toBe(all.reduce((n, p) => n + p.gems, 0));
    expect(page1.totals.matches).toBe(all.reduce((n, p) => n + p.matches, 0));
    expect(page1.totals.wins).toBe(all.reduce((n, p) => n + p.wins, 0));
  });
});

describe("A2 dia em America/Sao_Paulo", () => {
  test("todayKey/yesterdayKey/weekKey viram à meia-noite de Brasília", () => {
    // 2026-12-13T02:59Z = 12/12 23:59 em Brasília; 03:01Z = 13/12 00:01
    expect(todayKey(Date.UTC(2026, 11, 13, 2, 59))).toBe("2026-12-12");
    expect(todayKey(Date.UTC(2026, 11, 13, 3, 1))).toBe("2026-12-13");
    expect(yesterdayKey(Date.UTC(2026, 11, 13, 3, 1))).toBe("2026-12-12");
    expect(brasiliaDayKey(Date.UTC(2026, 11, 13, 3, 0))).toBe("2026-12-13");
    // semana: domingo 13/12 (Brasília) pertence à semana de segunda 07/12;
    // segunda 14/12 00:01 -03 já é a semana nova
    expect(weekKey(Date.UTC(2026, 11, 14, 2, 59))).toBe("w-2026-12-07");
    expect(weekKey(Date.UTC(2026, 11, 14, 3, 1))).toBe("w-2026-12-14");
  });

  test("transição UTC→Brasília não zera a sequência", () => {
    // coleta pelo relógio antigo gravou 13/12 (data UTC) às 22h -03 de 12/12
    const at22 = Date.UTC(2026, 11, 13, 1, 0); // 12/12 22:00 -03
    expect(streakAfter("2026-12-13", 3, at22)).toBe(3); // não zera
    const nextDay = Date.UTC(2026, 11, 14, 15, 0); // 14/12 12:00 -03
    expect(streakAfter("2026-12-13", 3, nextDay)).toBe(4); // ontem: continua
  });

  test("claimDaily: 23:59 coleta, repete nega, 00:01 coleta de novo", async () => {
    const p = await makeProfile({ name: "Streak PF", coins: 0 });
    await db
      .update(schema.profiles)
      .set({ lastDaily: "2026-12-11", loginStreak: 1 })
      .where(eq(schema.profiles.id, p.id));
    try {
      setSystemTime(new Date(Date.UTC(2026, 11, 13, 2, 59))); // 12/12 23:59 -03
      const first = await call("claimDaily", { profileId: p.id, sessionToken: p.token });
      expect(first.streak).toBe(2);
      await expect(
        call("claimDaily", { profileId: p.id, sessionToken: p.token }),
      ).rejects.toThrow(/já coletada hoje/);
      setSystemTime(new Date(Date.UTC(2026, 11, 13, 3, 1))); // 13/12 00:01 -03
      const second = await call("claimDaily", { profileId: p.id, sessionToken: p.token });
      expect(second.streak).toBe(3);
      expect((await getProfile(p.id)).lastDaily).toBe("2026-12-13");
    } finally {
      setSystemTime();
    }
    expect(dailyStreakView("2026-12-13", 3, 250).canClaim).toBe(
      todayKey() !== "2026-12-13",
    );
  });
});

describe("A5 amizade recíproca", () => {
  test("adicionar cria os dois sentidos; chat mútuo; remover desfaz", async () => {
    const a = await makeProfile({ name: "AmigoA" });
    const b = await makeProfile({ name: "AmigoB" });
    await call("addFriend", { profileId: a.id, sessionToken: a.token, friendProfileId: b.id });
    const bFriends = await call("getFriends", { profileId: b.id, sessionToken: b.token });
    expect(bFriends.friendIds).toContain(a.id);
    // B conversa com A sem ter adicionado manualmente
    await call("sendChatMessage", {
      profileId: b.id, sessionToken: b.token, friendProfileId: a.id, body: "oi",
    });
    const overview = await call("getChatOverview", { profileId: a.id, sessionToken: a.token });
    expect(overview.totalUnread).toBe(1);

    // relação antiga unilateral (só C→D no banco) vira recíproca na leitura
    const c = await makeProfile({ name: "AmigoC" });
    const d = await makeProfile({ name: "AmigoD" });
    await db.insert(schema.friends).values({ profileId: c.id, friendProfileId: d.id });
    const dFriends = await call("getFriends", { profileId: d.id, sessionToken: d.token });
    expect(dFriends.friendIds).toContain(c.id);
    const cFriends = await call("getFriends", { profileId: c.id, sessionToken: c.token });
    expect(cFriends.friendIds).toContain(d.id);

    // estranho não conversa
    const stranger = await makeProfile({ name: "EstranhoPF" });
    await expect(
      call("sendChatMessage", {
        profileId: stranger.id, sessionToken: stranger.token, friendProfileId: a.id, body: "oi",
      }),
    ).rejects.toThrow(/Só amigos/);

    // remover desfaz os dois sentidos e fecha o chat
    await call("removeFriend", { profileId: a.id, sessionToken: a.token, friendProfileId: b.id });
    const bAfter = await call("getFriends", { profileId: b.id, sessionToken: b.token });
    expect(bAfter.friendIds).not.toContain(a.id);
    await expect(
      call("sendChatMessage", {
        profileId: b.id, sessionToken: b.token, friendProfileId: a.id, body: "oi de novo",
      }),
    ).rejects.toThrow(/Só amigos/);
  });
});

describe("nome de jogador até 16 caracteres", () => {
  test("cadastro e renomear recusam 17+; conta antiga longa continua válida", async () => {
    const long17 = "A".repeat(17);
    await expect(
      call("createProfile", { name: long17, email: "longo@exemplo.com", password: "senha123" }),
    ).rejects.toThrow(/16 caracteres/);
    const renamer = await makeProfile({ name: "RenomeiaPF" });
    await expect(
      call("renameProfile", { profileId: renamer.id, sessionToken: renamer.token, name: long17 }),
    ).rejects.toThrow(/16 caracteres/);
    // 16 caracteres cadastra normalmente
    const ok16 = await call("createProfile", {
      name: "B".repeat(16), email: `ok16-${Date.now()}@exemplo.com`, password: "senha123",
    });
    expect(ok16.profileId).toBeGreaterThan(0);
    // conta existente com nome maior não é invalidada
    const old = await makeProfile({ name: "NomeAntigoBemLongo18" });
    const state = await call("getState", {
      profileId: old.id, callerProfileId: old.id, sessionToken: old.token,
    });
    expect(state.profile.name).toBe("NomeAntigoBemLongo18");
    // e renomear para um nome válido funciona
    await call("renameProfile", { profileId: old.id, sessionToken: old.token, name: "Nome Novo" });
    expect((await getProfile(old.id)).name).toBe("Nome Novo");
  });
});

describe("textos do servidor", () => {
  test("moedas na aposta, diamantes na compra, Rena cita missões do evento", async () => {
    const poor = await makeProfile({ name: "SemSaldo", coins: 50, gems: 0 });
    await expect(
      call("joinMatchmaking", { profileId: poor.id, sessionToken: poor.token, mode: "8ball" }),
    ).rejects.toThrow(/100 moedas/);
    await expect(
      call("buyItem", { profileId: poor.id, sessionToken: poor.token, itemId: "skin-sabre-pixel" }),
    ).rejects.toThrow(/Diamantes insuficientes/);
    await expect(
      call("buyItem", { profileId: poor.id, sessionToken: poor.token, itemId: "skin-rena-noel" }),
    ).rejects.toThrow(/missões do evento/);
    await expect(
      call("buyItem", { profileId: poor.id, sessionToken: poor.token, itemId: "skin-dragao-fogo" }),
    ).rejects.toThrow(/Assistir e Ganhar/);
  });
});

describe("A1 fuga da aposta", () => {
  test("sair e entrar em outra fila liquida a antiga uma única vez", async () => {
    const x = await makeProfile({ name: "Fugitivo", coins: 1000 });
    const y = await makeProfile({ name: "Ficou", coins: 1000 });
    // G2 (v3.0): sessão só nasce de pareamento válido — fila pública
    await call("joinMatchmaking", { profileId: x.id, sessionToken: x.token, mode: "8ball" });
    await call("joinMatchmaking", { profileId: y.id, sessionToken: y.token, mode: "8ball" });
    const ensured = await call("ensureLiveSession", {
      profileId: x.id, sessionToken: x.token, opponentProfileId: y.id, mode: "8ball",
    });
    // G7 (v3.0): escrow debitou 100 de cada um na criação
    expect((await getProfile(x.id)).coins).toBe(900);
    expect((await getProfile(y.id)).coins).toBe(900);
    const sessionId = ensured.session.sessionId as number;
    await call("leaveLiveSession", { profileId: x.id, sessionToken: x.token, sessionId });

    // fugir para outra fila: a sessão antiga encerra como abandono
    await call("joinMatchmaking", { profileId: x.id, sessionToken: x.token, mode: "9ball" });

    const rows = await db.select().from(schema.liveSessions)
      .where(eq(schema.liveSessions.id, sessionId));
    expect(rows[0]!.status).toBe("finished");
    expect(rows[0]!.winnerProfileId).toBe(y.id);

    // aposta liquidada exatamente uma vez: escrow -100 de cada um na
    // criação + pote de 200 para quem ficou (G7 v3.0)
    const wagerRows = (await db.select().from(schema.ledger)).filter((r) =>
      r.reason.includes(`sessão ${sessionId}`),
    );
    expect(wagerRows).toHaveLength(1);
    expect(wagerRows[0]!.delta).toBe(200);
    expect(wagerRows[0]!.profileId).toBe(y.id);
    const escrowRows = (await db.select().from(schema.ledger)).filter((r) =>
      r.reason.includes("Aposta reservada") && [x.id, y.id].includes(r.profileId),
    );
    expect(escrowRows.map((r) => r.delta).sort((a, b) => a - b)).toEqual([-100, -100]);

    // histórico dos dois e Liga só para quem venceu online
    const history = await db.select().from(schema.matchHistory);
    expect(history.filter((h) => h.profileId === x.id)).toHaveLength(1);
    expect(history.filter((h) => h.profileId === y.id)).toHaveLength(1);
    expect((await getProfile(y.id)).leaguePoints).toBe(10);
    expect((await getProfile(y.id)).wins).toBe(1);
    expect((await getProfile(x.id)).losses).toBe(1);

    // interagir de novo não paga de novo
    const yCoins = (await getProfile(y.id)).coins;
    const xCoins = (await getProfile(x.id)).coins;
    await call("getLiveSession", { profileId: y.id, sessionToken: y.token });
    await call("joinMatchmaking", { profileId: x.id, sessionToken: x.token, mode: "9ball" });
    expect((await getProfile(y.id)).coins).toBe(yCoins);
    expect((await getProfile(x.id)).coins).toBe(xCoins);
    const wagerRows2 = (await db.select().from(schema.ledger)).filter((r) =>
      r.reason.includes(`sessão ${sessionId}`),
    );
    expect(wagerRows2).toHaveLength(1);
  });

  test("varredura: sessão antiga vencida liquida mesmo com uma mais nova por cima", async () => {
    const a = await makeProfile({ name: "VarreA", coins: 1000 });
    const b = await makeProfile({ name: "VarreB", coins: 1000 });
    const c = await makeProfile({ name: "VarreC", coins: 1000 });
    await call("joinMatchmaking", { profileId: a.id, sessionToken: a.token, mode: "8ball" });
    await call("joinMatchmaking", { profileId: b.id, sessionToken: b.token, mode: "8ball" });
    const ensured = await call("ensureLiveSession", {
      profileId: a.id, sessionToken: a.token, opponentProfileId: b.id, mode: "8ball",
    });
    const oldId = ensured.session.sessionId as number;
    // A saiu há 2 minutos (carência de abandono é 60s)
    const oldRow = (await db.select().from(schema.liveSessions)
      .where(eq(schema.liveSessions.id, oldId)))[0]!;
    const state = JSON.parse(oldRow.state);
    const aSeat = oldRow.playerAId === a.id ? 0 : 1;
    state.leftAt[aSeat] = Date.now() - 120_000;
    await db.update(schema.liveSessions)
      .set({ state: JSON.stringify(state) })
      .where(eq(schema.liveSessions.id, oldId));
    // sessão mais nova por cima (órfã clássica), inserida direto
    const now = Date.now();
    const inserted = await db.insert(schema.liveSessions).values({
      pairKey: livePairKey(a.id, c.id, "9ball"),
      mode: "9ball",
      playerAId: Math.min(a.id, c.id),
      playerBId: Math.max(a.id, c.id),
      status: "playing",
      turnProfileId: a.id,
      version: 1,
      turnDeadlineMs: now + 45_000,
      winnerProfileId: null,
      state: JSON.stringify(initialLiveState("9ball", 0, now, { base: 100, amount: 100, game: 1 })),
    }).returning({ id: schema.liveSessions.id });
    expect(inserted[0]!.id).toBeGreaterThan(oldId);

    // B interage: a antiga liquida (B vence), sem depender da nova
    await call("getLiveSession", { profileId: b.id, sessionToken: b.token });
    const oldAfter = (await db.select().from(schema.liveSessions)
      .where(eq(schema.liveSessions.id, oldId)))[0]!;
    expect(oldAfter.status).toBe("finished");
    expect(oldAfter.winnerProfileId).toBe(b.id);
    const wagerRows = (await db.select().from(schema.ledger)).filter((r) =>
      r.reason.includes(`sessão ${oldId}`),
    );
    // G7: pote de 200 para B (escrow já debitado na criação)
    expect(wagerRows).toHaveLength(1);
    expect(wagerRows[0]!.delta).toBe(200);
  });

  test("sessão em espera (waiting) é abandonada sem aposta nem vencedor", async () => {
    const a = await makeProfile({ name: "EsperaA", coins: 1000 });
    const b = await makeProfile({ name: "EsperaB", coins: 1000 });
    const now = Date.now();
    const inserted = await db.insert(schema.liveSessions).values({
      pairKey: livePairKey(a.id, b.id, "8ball"),
      mode: "8ball",
      playerAId: Math.min(a.id, b.id),
      playerBId: Math.max(a.id, b.id),
      status: "waiting",
      turnProfileId: a.id,
      version: 1,
      turnDeadlineMs: 0,
      winnerProfileId: null,
      state: JSON.stringify(initialLiveState("8ball", 0, now, { base: 100, amount: 100, game: 1 })),
    }).returning({ id: schema.liveSessions.id });
    // limpa a fila de testes anteriores: sem isso o A pareia com um
    // jogador esperando de outro teste e o escrow (G7) debita 100
    await db.delete(schema.matchmakingQueue);
    await call("joinMatchmaking", { profileId: a.id, sessionToken: a.token, mode: "9ball" });
    const row = (await db.select().from(schema.liveSessions)
      .where(eq(schema.liveSessions.id, inserted[0]!.id)))[0]!;
    expect(row.status).toBe("abandoned");
    expect(row.winnerProfileId).toBeNull();
    expect((await getProfile(a.id)).coins).toBe(1000);
    expect((await getProfile(b.id)).coins).toBe(1000);
  });
});
