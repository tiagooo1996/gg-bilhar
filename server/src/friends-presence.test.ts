// GG Bilhar — testes de amigos com presença online (v2.76).
//
// Cobrem:
//  1. a migração 0029 cria profiles.last_seen_at;
//  2. amigo com heartbeat recente (rouletteTick, o poll de 30s do jogo
//     aberto) aparece online; amigo sem atividade há muito tempo
//     aparece offline, com lastSeenAt para o "visto há X";
//  3. a lista ordena online primeiro e o onlineCount bate;
//  4. passado o prazo de ~2 min sem atividade, o amigo cai para
//     offline (a janela é do servidor, não do cliente);
//  5. estranho NÃO vê presença de ninguém: getFriends de quem não é
//     amigo vem vazio e listPlayers não carrega online/lastSeenAt;
//  6. nenhum dado privado (e-mail, saldo, sessão) vaza no getFriends;
//  7. o perfil público do amigo abre (getPublicProfile) e o Like
//     funciona a partir da lista de amigos;
//  8. adicionar/remover amigo continua funcionando.
// Roda contra SQLite em memória com as migrations de drizzle/
// aplicadas. Sem rede, sem Render, sem tocar no ao vivo.

import { describe, test, expect, beforeAll } from "bun:test";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { eq, sql } from "drizzle-orm";
import { Actions } from "./actions";
import * as schema from "./schema";
import type { Ctx } from "@hatch/space-sdk";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

let db: LibSQLDatabase<typeof schema>;
let ctx: Ctx;

type Handler = (ctx: Ctx, args: Record<string, unknown>) => Promise<unknown>;

function action(name: string): { handler: Handler } {
  const entry = (Actions as unknown as Record<string, { handler: Handler }>)[name];
  if (!entry) throw new Error(`ação desconhecida no teste: ${name}`);
  return entry;
}

async function call(name: string, args: Record<string, unknown>): Promise<unknown> {
  return action(name).handler(ctx, args);
}

let profileSeq = 0;

async function makeProfile(name: string): Promise<{ id: number; token: string }> {
  profileSeq += 1;
  const n = profileSeq;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db
    .insert(schema.profiles)
    .values({ name, email: `amigos${n}@exemplo.com`, passwordHash, coins: 1000, gems: 0 })
    .returning({ id: schema.profiles.id });
  const id = rows[0]!.id;
  const res = (await call("loginProfile", {
    email: `amigos${n}@exemplo.com`,
    password: "senha123",
  })) as { sessionToken: string };
  return { id, token: res.sessionToken };
}

async function setLastSeen(id: number, lastSeenAt: number): Promise<void> {
  await db.update(schema.profiles).set({ lastSeenAt }).where(eq(schema.profiles.id, id));
}

type FriendView = {
  id: number;
  name: string;
  avatar: string;
  photoUrl: string;
  level: number;
  wins: number;
  matches: number;
  online: boolean;
  lastSeenAt: number;
};

type FriendsView = {
  friendIds: number[];
  friends: FriendView[];
  onlineCount: number;
  serverNow: number;
};

async function getFriends(id: number, token: string): Promise<FriendsView> {
  return (await call("getFriends", { profileId: id, sessionToken: token })) as FriendsView;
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
});

describe("Amigos com presença online (v2.76)", () => {
  test("migração 0029: profiles.last_seen_at existe", async () => {
    const cols = (await db.all(
      sql`select name from pragma_table_info('profiles')`,
    )) as Array<{ name: string }>;
    expect(cols.map((c) => c.name)).toContain("last_seen_at");
  });

  test("amigo online aparece online, offline aparece offline, online primeiro", async () => {
    const a = await makeProfile("Dono da Lista");
    const b = await makeProfile("Amigo Online");
    const c = await makeProfile("Amigo Offline");
    await call("addFriend", { profileId: a.id, sessionToken: a.token, friendProfileId: b.id });
    await call("addFriend", { profileId: a.id, sessionToken: a.token, friendProfileId: c.id });

    // C sumiu há 3 horas; B está com o jogo aberto (heartbeat de 30s).
    await setLastSeen(c.id, Date.now() - 3 * 3_600_000);
    await setLastSeen(b.id, 0);
    await call("rouletteTick", { profileId: b.id, sessionToken: b.token });

    const view = await getFriends(a.id, a.token);
    expect(view.friendIds.sort()).toEqual([b.id, c.id].sort());
    expect(view.onlineCount).toBe(1);
    expect(view.friends.map((f) => f.id)).toEqual([b.id, c.id]);
    expect(view.friends[0]?.online).toBe(true);
    expect(view.friends[0]?.name).toBe("Amigo Online");
    expect(view.friends[1]?.online).toBe(false);
    expect(view.friends[1]?.lastSeenAt).toBeGreaterThan(0);
    expect(view.serverNow - view.friends[1]!.lastSeenAt).toBeGreaterThan(2 * 3_600_000);
    // nada privado na lista
    const raw = JSON.stringify(view);
    expect(raw).not.toContain("@exemplo.com");
    expect(raw).not.toContain("coins");
    expect(raw).not.toContain("gems");
    expect(raw).not.toContain("session");
  });

  test("passado o prazo de ~2 min sem atividade, cai para offline", async () => {
    const a = await makeProfile("Observador");
    const b = await makeProfile("Some Depois");
    await call("addFriend", { profileId: a.id, sessionToken: a.token, friendProfileId: b.id });

    await setLastSeen(b.id, Date.now() - 60_000);
    let view = await getFriends(a.id, a.token);
    expect(view.friends[0]?.online).toBe(true);
    expect(view.onlineCount).toBe(1);

    await setLastSeen(b.id, Date.now() - 3 * 60_000);
    view = await getFriends(a.id, a.token);
    expect(view.friends[0]?.online).toBe(false);
    expect(view.onlineCount).toBe(0);

    // nunca teve atividade registrada: offline, sem "visto há"
    await setLastSeen(b.id, 0);
    view = await getFriends(a.id, a.token);
    expect(view.friends[0]?.online).toBe(false);
    expect(view.friends[0]?.lastSeenAt).toBe(0);
  });

  test("estranho não vê presença de ninguém", async () => {
    const a = await makeProfile("Tem Amigos");
    const b = await makeProfile("Amigo Visível");
    const d = await makeProfile("Estranho Curioso");
    await call("addFriend", { profileId: a.id, sessionToken: a.token, friendProfileId: b.id });
    await setLastSeen(b.id, Date.now());

    // D não é amigo de ninguém: lista vazia, nenhuma presença.
    const strangerView = await getFriends(d.id, d.token);
    expect(strangerView.friends).toHaveLength(0);
    expect(strangerView.onlineCount).toBe(0);

    // O diretório público não carrega presença de ninguém.
    const listed = (await call("listPlayers", {})) as {
      players: Array<Record<string, unknown>>;
    };
    expect(listed.players.length).toBeGreaterThan(0);
    for (const p of listed.players) {
      expect("online" in p).toBe(false);
      expect("lastSeenAt" in p).toBe(false);
    }
  });

  test("perfil do amigo abre e o Like funciona; remover tira da lista", async () => {
    const a = await makeProfile("Quem Curte");
    const b = await makeProfile("Amigo Curtido");
    await call("addFriend", { profileId: a.id, sessionToken: a.token, friendProfileId: b.id });

    const card = (await call("getPublicProfile", {
      callerProfileId: a.id,
      sessionToken: a.token,
      targetProfileId: b.id,
    })) as { name: string; likeCount: number; likedByMe: boolean };
    expect(card.name).toBe("Amigo Curtido");
    expect(card.likedByMe).toBe(false);

    const liked = (await call("setLike", {
      profileId: a.id,
      sessionToken: a.token,
      targetProfileId: b.id,
      liked: true,
    })) as { likeCount: number; liked: boolean };
    expect(liked.liked).toBe(true);
    expect(liked.likeCount).toBe(card.likeCount + 1);

    await call("removeFriend", { profileId: a.id, sessionToken: a.token, friendProfileId: b.id });
    const view = await getFriends(a.id, a.token);
    expect(view.friends).toHaveLength(0);
    expect(view.friendIds).toHaveLength(0);
  });
});
