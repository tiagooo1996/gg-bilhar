// GG Bilhar — testes da Liga GG (v2.66).
//
// Cobrem a escada de divisões por temporada de 30 dias (v2.67: era 7 dias):
//  1. vitória online soma +10 pontos de liga (e a derrota tira 3,
//     com mínimo 0) — via partida ao vivo de verdade, 9 Ball com
//     saída de ouro (bola 9 na saída);
//  2. o bônus da divisão é pago nas moedas da vitória (Amador I
//     +10%: 150 → 165 moedas);
//  3. vitória contra a IA (recordMatch) NÃO soma pontos de liga;
//  4. fim de temporada paga o prêmio da divisão alcançada e zera os
//     pontos — e a segunda leitura não paga de novo;
//  5. dupla submissão do resultado não soma 2x (a sessão encerrada
//     recusa a tacada repetida).
// Roda contra um SQLite em memória com as migrations de drizzle/
// aplicadas — a migração 0028 também é exercitada aqui. Sem rede,
// sem Render, sem tocar no ao vivo.

import { describe, test, expect, beforeAll } from "bun:test";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { eq } from "drizzle-orm";
import { Actions, leagueSeasonEndsAt, leagueSeasonIdOf } from "./actions";
import * as schema from "./schema";
import { buildRack } from "./live";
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
    .values({ name: `Liga${n}`, email: `liga${n}@exemplo.com`, passwordHash, coins: opts?.coins ?? 1000, gems: opts?.gems ?? 0 })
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

async function setLeague(id: number, points: number, seasonId: number, bestDivision = 0): Promise<void> {
  await db
    .update(schema.profiles)
    .set({ leaguePoints: points, leagueSeasonId: seasonId, leagueBestDivision: bestDivision })
    .where(eq(schema.profiles.id, id));
}

type LeagueView = {
  seasonId: number;
  seasonEndsAt: number;
  points: number;
  division: number;
  bestDivision: number;
  divisions: Array<{ points: number; bonusPct: number; prizeCoins: number; prizeGems: number }>;
  seasonPrize: { coins: number; gems: number; division: number } | null;
};

async function getLeague(id: number, token: string): Promise<LeagueView> {
  return (await call("getLeague", { profileId: id, sessionToken: token })) as LeagueView;
}

type LiveSessionView = {
  sessionId: number;
  status: string;
  version: number;
  turnProfileId: number;
  winnerSeat: number | null;
};

const SHOT_PARAMS = { angle: 0, power: 0.5, spinX: 0, spinY: 0, speedFactor: 1 };

/** Dois perfis emparelhados na fila pública, sessão 9 Ball jogando. */
async function pairedPair9(): Promise<{
  a: number;
  b: number;
  tokenA: string;
  tokenB: string;
  sessionId: number;
}> {
  const a = await makeProfile();
  const b = await makeProfile();
  const tokenA = await login(a);
  const tokenB = await login(b);
  await call("joinMatchmaking", { profileId: a, sessionToken: tokenA, mode: "9ball" });
  const joined = (await call("joinMatchmaking", { profileId: b, sessionToken: tokenB, mode: "9ball" })) as {
    status: string;
    opponent: { profileId: number } | null;
  };
  expect(joined.status).toBe("matched");
  const ensured = (await call("ensureLiveSession", {
    profileId: a,
    sessionToken: tokenA,
    opponentProfileId: b,
    mode: "9ball",
  })) as { session: LiveSessionView };
  expect(ensured.session.status).toBe("playing");
  return { a, b, tokenA, tokenB, sessionId: ensured.session.sessionId };
}

/** A vence na saída de ouro: bola 9 caída na saída, sem falta. */
async function goldenBreakWin(a: number, tokenA: string, sessionId: number): Promise<void> {
  const placed = (await call("confirmLivePlacement", {
    profileId: a,
    sessionToken: tokenA,
    sessionId,
    x: -0.6,
    z: 0,
  })) as { session: LiveSessionView };
  const balls = buildRack("9ball").map((b) => {
    if (b.n === 9) return { ...b, active: false };
    // o anti-cheat exige que a branca tenha se movido na tacada
    if (b.n === 0) return { ...b, x: -0.5, z: 0.1 };
    return { ...b };
  });
  const submitted = (await call("submitLiveShot", {
    profileId: a,
    sessionToken: tokenA,
    sessionId,
    baseVersion: placed.session.version,
    shot: SHOT_PARAMS,
    result: { potted: [9], cuePotted: false, firstHit: 1, anyHit: true, railAfterHit: true, balls },
    shotStartedAt: Date.now(),
  })) as { session: LiveSessionView };
  expect(submitted.session.winnerSeat).toBe(0);
  expect(submitted.session.status).toBe("finished");
}

async function historyCoins(id: number): Promise<number> {
  const rows = await db
    .select()
    .from(schema.matchHistory)
    .where(eq(schema.matchHistory.profileId, id));
  return rows[0]?.coinsEarned ?? -1;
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

describe("Liga GG — pontos e bônus da vitória online (v2.66)", () => {
  test("vitória online soma +10 pontos; derrota tira 3 (mínimo 0)", async () => {
    const { a, b, tokenA, sessionId } = await pairedPair9();
    // B já tem 5 pontos: a derrota tem que tirar 3 (5 → 2)
    await setLeague(b, 5, leagueSeasonIdOf(Date.now()));
    await goldenBreakWin(a, tokenA, sessionId);
    const afterA = await getProfile(a);
    const afterB = await getProfile(b);
    expect(afterA.leaguePoints).toBe(10);
    expect(afterB.leaguePoints).toBe(2);
    // a visão da liga vem no getLeague e no getState
    const view = await getLeague(a, tokenA);
    expect(view.points).toBe(10);
    expect(view.division).toBe(0);
    expect(view.seasonEndsAt).toBeGreaterThan(Date.now());
    expect(view.divisions).toHaveLength(8);
    expect(view.divisions[0]?.points).toBe(0);
    expect(view.divisions[7]?.points).toBe(400);
    const state = (await call("getState", { profileId: a, callerProfileId: a, sessionToken: tokenA })) as {
      league: { points: number; division: number; seasonEndsAt: number; nextPoints: number | null };
    };
    expect(state.league.points).toBe(10);
    expect(state.league.division).toBe(0);
    expect(state.league.nextPoints).toBe(20);
  });

  test("derrota com 2 pontos zera (não fica negativo)", async () => {
    const { a, b, tokenA, sessionId } = await pairedPair9();
    await setLeague(b, 2, leagueSeasonIdOf(Date.now()));
    await goldenBreakWin(a, tokenA, sessionId);
    const afterB = await getProfile(b);
    expect(afterB.leaguePoints).toBe(0);
  });

  test("vitória com divisão Amador I paga +10% nas moedas (150 → 165)", async () => {
    const { a, tokenA, sessionId } = await pairedPair9();
    // Amador I começa em 20 pontos
    await setLeague(a, 25, leagueSeasonIdOf(Date.now()));
    await goldenBreakWin(a, tokenA, sessionId);
    expect(await historyCoins(a)).toBe(165);
    const after = await getProfile(a);
    expect(after.leaguePoints).toBe(35);
  });

  test("vitória com divisão Lenda GG paga +100% nas moedas (150 → 300)", async () => {
    const { a, tokenA, sessionId } = await pairedPair9();
    await setLeague(a, 400, leagueSeasonIdOf(Date.now()));
    await goldenBreakWin(a, tokenA, sessionId);
    expect(await historyCoins(a)).toBe(300);
  });
});

describe("Liga GG — só online conta (v2.66)", () => {
  test("vitória contra a IA não soma pontos de liga", async () => {
    const id = await makeProfile();
    const token = await login(id);
    const res = (await call("recordMatch", {
      profileId: id,
      sessionToken: token,
      mode: "8ball",
      won: true,
      difficulty: "medio",
      ballsPotted: 3,
      shots: [
        { angle: 0, power: 0.5, spinX: 0, spinY: 0 },
        { angle: 0.3, power: 0.6, spinX: 0, spinY: 0 },
        { angle: -0.2, power: 0.4, spinX: 0, spinY: 0 },
      ],
    })) as { coinsEarned: number };
    expect(res.coinsEarned).toBeGreaterThan(0);
    const after = await getProfile(id);
    expect(after.leaguePoints).toBe(0);
    expect(after.wins).toBe(1);
  });
});

describe("Liga GG — fim de temporada (v2.66)", () => {
  test("temporada anterior paga o prêmio da divisão e zera os pontos, sem pagar 2x", async () => {
    const id = await makeProfile({ coins: 1000, gems: 0 });
    const token = await login(id);
    const current = leagueSeasonIdOf(Date.now());
    // 55 pontos na temporada passada = Amador II (prêmio 600 + 5)
    await setLeague(id, 55, current - 1, 1);
    const first = await getLeague(id, token);
    expect(first.seasonPrize).toEqual({ coins: 600, gems: 5, division: 2 });
    expect(first.points).toBe(0);
    expect(first.division).toBe(0);
    expect(first.seasonId).toBe(current);
    const after = await getProfile(id);
    expect(after.coins).toBe(1600);
    expect(after.gems).toBe(5);
    expect(after.leagueBestDivision).toBe(2);
    // segunda leitura não paga de novo
    const second = await getLeague(id, token);
    expect(second.seasonPrize).toBeNull();
    const after2 = await getProfile(id);
    expect(after2.coins).toBe(1600);
    expect(after2.gems).toBe(5);
  });

  test("primeira leitura de um perfil novo só carimba a temporada, sem prêmio", async () => {
    const id = await makeProfile();
    const token = await login(id);
    const view = await getLeague(id, token);
    expect(view.seasonPrize).toBeNull();
    expect(view.points).toBe(0);
    expect(view.division).toBe(0);
    const after = await getProfile(id);
    expect(after.leagueSeasonId).toBe(leagueSeasonIdOf(Date.now()));
    expect(after.coins).toBe(1000);
  });
});

describe("Liga GG — dupla submissão não soma 2x (v2.66)", () => {
  test("tacada repetida na sessão encerrada é recusada e os pontos não mudam", async () => {
    const { a, tokenA, sessionId } = await pairedPair9();
    const placed = (await call("confirmLivePlacement", {
      profileId: a,
      sessionToken: tokenA,
      sessionId,
      x: -0.6,
      z: 0,
    })) as { session: LiveSessionView };
    const balls = buildRack("9ball").map((b) => {
      if (b.n === 9) return { ...b, active: false };
      if (b.n === 0) return { ...b, x: -0.5, z: 0.1 };
      return { ...b };
    });
    const shotArgs = {
      profileId: a,
      sessionToken: tokenA,
      sessionId,
      baseVersion: placed.session.version,
      shot: SHOT_PARAMS,
      result: { potted: [9], cuePotted: false, firstHit: 1, anyHit: true, railAfterHit: true, balls },
      shotStartedAt: Date.now(),
    };
    const submitted = (await call("submitLiveShot", shotArgs)) as { session: LiveSessionView };
    expect(submitted.session.status).toBe("finished");
    expect((await getProfile(a)).leaguePoints).toBe(10);
    const err = await callErr("submitLiveShot", shotArgs);
    expect(err.message).toMatch(/encerrada|finalizada|terminou|versão|version/i);
    expect((await getProfile(a)).leaguePoints).toBe(10);
  });
});

describe("Liga GG — temporada de 30 dias (v2.67)", () => {
  const DAY_MS = 24 * 60 * 60 * 1000;

  test("a temporada dura 30 dias e a atual termina em 2027-01-06 00:00 UTC", async () => {
    // A temporada atual (-1) começou em 2026-12-07 com 7 dias e foi
    // estendida para 30 dias: mesmo início, mesmo id, fim estendido.
    expect(leagueSeasonIdOf(Date.UTC(2026, 11, 7))).toBe(-1);
    expect(leagueSeasonIdOf(Date.UTC(2026, 11, 7, 0, 0, 0) - 1)).toBe(-2);
    expect(leagueSeasonIdOf(Date.UTC(2027, 0, 5, 23, 59, 59))).toBe(-1);
    expect(leagueSeasonIdOf(Date.UTC(2027, 0, 6))).toBe(0);
    expect(leagueSeasonEndsAt(-1)).toBe(Date.UTC(2027, 0, 6));
    expect(leagueSeasonEndsAt(0)).toBe(Date.UTC(2027, 1, 5));
    // cada temporada dura exatamente 30 dias
    for (const s of [-1, 0, 1, 2]) {
      expect(leagueSeasonEndsAt(s) - leagueSeasonEndsAt(s - 1)).toBe(30 * DAY_MS);
    }
    // a temporada atual (a de agora) termina 30 dias depois de começar
    const current = leagueSeasonIdOf(Date.now());
    expect(leagueSeasonEndsAt(current) - leagueSeasonEndsAt(current - 1)).toBe(30 * DAY_MS);
  });

  test("a mudança não zera os pontos nem troca o id da temporada atual", async () => {
    const id = await makeProfile();
    const token = await login(id);
    const current = leagueSeasonIdOf(Date.now());
    // 25 pontos na temporada atual = Amador I
    await setLeague(id, 25, current, 1);
    const view = await getLeague(id, token);
    expect(view.seasonPrize).toBeNull();
    expect(view.points).toBe(25);
    expect(view.division).toBe(1);
    expect(view.seasonId).toBe(current);
    expect(view.seasonEndsAt).toBe(leagueSeasonEndsAt(current));
    const after = await getProfile(id);
    expect(after.leaguePoints).toBe(25);
    expect(after.leagueSeasonId).toBe(current);
    expect(after.leagueBestDivision).toBe(1);
    // o getState mostra a mesma visão
    const state = (await call("getState", { profileId: id, callerProfileId: id, sessionToken: token })) as {
      league: { points: number; division: number; seasonEndsAt: number };
    };
    expect(state.league.points).toBe(25);
    expect(state.league.seasonEndsAt).toBe(leagueSeasonEndsAt(current));
  });

  test("a próxima temporada começa 30 dias depois do fim da atual", async () => {
    const id = await makeProfile({ coins: 1000, gems: 0 });
    const token = await login(id);
    const current = leagueSeasonIdOf(Date.now());
    // 55 pontos na temporada passada = Amador II (prêmio 600 + 5)
    await setLeague(id, 55, current - 1, 1);
    const view = await getLeague(id, token);
    expect(view.seasonPrize).toEqual({ coins: 600, gems: 5, division: 2 });
    expect(view.points).toBe(0);
    expect(view.seasonId).toBe(current);
    // a nova temporada termina 30 dias depois do fim da anterior
    expect(view.seasonEndsAt - leagueSeasonEndsAt(current - 1)).toBe(30 * DAY_MS);
    expect(view.seasonEndsAt).toBe(leagueSeasonEndsAt(current));
    const after = await getProfile(id);
    expect(after.coins).toBe(1600);
    expect(after.gems).toBe(5);
  });
});
