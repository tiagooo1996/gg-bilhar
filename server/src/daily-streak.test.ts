// GG Bilhar — testes da Sequência de Login Diária (v2.64).
//
// Cobrem o ciclo de 7 dias da recompensa diária: dia consecutivo soma
// (dia 2 paga 300), dia pulado zera (volta a 250 no dia 1), dia 7 paga
// 1.000 moedas + 10 diamantes, dupla coleta no mesmo dia não paga 2x
// (nem via erro, nem via condição de corrida na trava atômica) e o
// getState devolve a visão da sequência (trilha de 7 dias) para a tela
// inicial. Roda contra um SQLite em memória com as migrations de
// drizzle/ aplicadas — a migração 0027 também é exercitada aqui.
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

let profileSeq = 0;

async function makeProfile(opts?: { coins?: number; gems?: number }): Promise<number> {
  profileSeq += 1;
  const n = profileSeq;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db
    .insert(schema.profiles)
    .values({ name: `Jogador${n}`, email: `streak${n}@exemplo.com`, passwordHash, coins: opts?.coins ?? 1000, gems: opts?.gems ?? 0 })
    .returning({ id: schema.profiles.id });
  return rows[0]!.id;
}

async function getProfile(id: number) {
  const rows = await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1);
  return rows[0]!;
}

async function login(id: number): Promise<string> {
  const row = await getProfile(id);
  const res = (await call("loginProfile", { email: row.email, password: "senha123" })) as { sessionToken: string };
  return res.sessionToken;
}

/** Data de Brasília "YYYY-MM-DD" de N dias atrás (0 = hoje) — o dia
 * do jogador vira à meia-noite de Brasília, não em UTC. */
function dayKey(daysAgo: number): string {
  return new Date(Date.now() - 3 * 60 * 60 * 1000 - daysAgo * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
}

/** Simula o estado do perfil como se a última coleta tivesse sido há
 * `daysAgo` dias, com a sequência `streak` registrada. */
async function setLastDaily(id: number, daysAgo: number, streak: number): Promise<void> {
  await db
    .update(schema.profiles)
    .set({ lastDaily: dayKey(daysAgo), loginStreak: streak })
    .where(eq(schema.profiles.id, id));
}

type DailyResult = { coins: number; reward: number; gems: number; streak: number; day: number };

async function claim(id: number, token: string): Promise<DailyResult> {
  return (await call("claimDaily", { profileId: id, sessionToken: token })) as DailyResult;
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
  await makeProfile({ coins: 100000, gems: 10000 });
});

describe("migração 0027 aplicada", () => {
  test("profiles tem login_streak com default 0", async () => {
    const cols = await db.all<{ name: string; dflt_value: string | null }>("pragma table_info(profiles)");
    const col = cols.find((c) => c.name === "login_streak");
    expect(col).toBeDefined();
    expect(col!.dflt_value).toBe("0");
    const id = await makeProfile({});
    expect((await getProfile(id)).loginStreak).toBe(0);
  });
});

describe("Sequência de Login Diária — claimDaily", () => {
  test("primeira coleta: dia 1, 250 moedas, sequência 1", async () => {
    const id = await makeProfile({ coins: 1000 });
    const token = await login(id);
    const r = await claim(id, token);
    expect(r.day).toBe(1);
    expect(r.reward).toBe(250);
    expect(r.gems).toBe(0);
    expect(r.streak).toBe(1);
    expect(r.coins).toBe(1250);
    expect((await getProfile(id)).loginStreak).toBe(1);
  });

  test("dia consecutivo soma: ontem dia 1 → hoje dia 2 paga 300", async () => {
    const id = await makeProfile({ coins: 1000 });
    const token = await login(id);
    await setLastDaily(id, 1, 1);
    const r = await claim(id, token);
    expect(r.day).toBe(2);
    expect(r.reward).toBe(300);
    expect(r.streak).toBe(2);
    expect(r.coins).toBe(1300);
  });

  test("dia pulado zera: última coleta há 2 dias → volta ao dia 1 (250)", async () => {
    const id = await makeProfile({ coins: 1000 });
    const token = await login(id);
    await setLastDaily(id, 2, 5);
    const r = await claim(id, token);
    expect(r.day).toBe(1);
    expect(r.reward).toBe(250);
    expect(r.streak).toBe(1);
    expect((await getProfile(id)).loginStreak).toBe(1);
  });

  test("dia 7 paga 1.000 moedas + 10 diamantes e o dia 8 recomeça o ciclo no dia 1", async () => {
    const id = await makeProfile({ coins: 1000, gems: 0 });
    const token = await login(id);
    await setLastDaily(id, 1, 6);
    const r7 = await claim(id, token);
    expect(r7.day).toBe(7);
    expect(r7.reward).toBe(1000);
    expect(r7.gems).toBe(10);
    expect(r7.streak).toBe(7);
    const row = await getProfile(id);
    expect(row.coins).toBe(2000);
    expect(row.gems).toBe(10);
    // dia seguinte: sequência 8, mas o ciclo recomeça no dia 1 (250)
    await setLastDaily(id, 1, 7);
    const r8 = await claim(id, token);
    expect(r8.day).toBe(1);
    expect(r8.reward).toBe(250);
    expect(r8.gems).toBe(0);
    expect(r8.streak).toBe(8);
  });

  test("dupla coleta no mesmo dia é recusada e não paga 2x", async () => {
    const id = await makeProfile({ coins: 1000 });
    const token = await login(id);
    const r = await claim(id, token);
    expect(r.reward).toBe(250);
    const err = await callErr("claimDaily", { profileId: id, sessionToken: token });
    expect(err.message).toMatch(/já coletada hoje/);
    expect((await getProfile(id)).coins).toBe(1250);
    expect((await getProfile(id)).loginStreak).toBe(1);
  });
});

describe("Sequência de Login Diária — getState.dailyStreak", () => {
  test("visão da sequência: trilha de 7 dias e próxima recompensa", async () => {
    const id = await makeProfile({ coins: 1000 });
    const token = await login(id);
    // sequência 3, última coleta ontem → hoje é o dia 4 (500 moedas)
    await setLastDaily(id, 1, 3);
    const state = (await call("getState", { profileId: id, callerProfileId: id, sessionToken: token })) as {
      dailyStreak: { streak: number; canClaim: boolean; nextDay: number; nextCoins: number; nextGems: number; track: Array<{ day: number; coins: number; gems: number }> };
    };
    expect(state.dailyStreak.streak).toBe(3);
    expect(state.dailyStreak.canClaim).toBe(true);
    expect(state.dailyStreak.nextDay).toBe(4);
    expect(state.dailyStreak.nextCoins).toBe(500);
    expect(state.dailyStreak.nextGems).toBe(0);
    expect(state.dailyStreak.track.map((t) => t.coins)).toEqual([250, 300, 400, 500, 600, 750, 1000]);
    expect(state.dailyStreak.track[6]!.gems).toBe(10);
  });

  test("sequência quebrada mostra 0 e o próximo é o dia 1", async () => {
    const id = await makeProfile({ coins: 1000 });
    const token = await login(id);
    await setLastDaily(id, 3, 4);
    const state = (await call("getState", { profileId: id, callerProfileId: id, sessionToken: token })) as {
      dailyStreak: { streak: number; canClaim: boolean; nextDay: number; nextCoins: number };
    };
    expect(state.dailyStreak.streak).toBe(0);
    expect(state.dailyStreak.canClaim).toBe(true);
    expect(state.dailyStreak.nextDay).toBe(1);
    expect(state.dailyStreak.nextCoins).toBe(250);
  });

  test("depois de coletar hoje, canClaim é falso e o próximo é amanhã", async () => {
    const id = await makeProfile({ coins: 1000 });
    const token = await login(id);
    await claim(id, token);
    const state = (await call("getState", { profileId: id, callerProfileId: id, sessionToken: token })) as {
      dailyStreak: { streak: number; canClaim: boolean; nextDay: number; nextCoins: number };
    };
    expect(state.dailyStreak.streak).toBe(1);
    expect(state.dailyStreak.canClaim).toBe(false);
    expect(state.dailyStreak.nextDay).toBe(2);
    expect(state.dailyStreak.nextCoins).toBe(300);
  });
});
