// GG Bilhar — testes da partida online (v2.65).
//
// Cobrem os 6 defeitos que o dono encontrou jogando online com a
// esposa em 2 celulares:
//  1. fila pública sem confirmação: o par forma e a sessão nasce na
//     hora, sem nenhuma etapa de confirmação no servidor;
//  2. falta da branca: derrubar a branca passa a vez COM bola na mão
//     (8 Ball e 9 Ball), no resolveLiveShot e no fluxo completo via
//     submitLiveShot — o bug era o cliente reportando cuePotted=false
//     porque o motor reativava a branca antes de montar o relatório;
//  3. timer do servidor: a visão da sessão expõe turnDeadlineMs e o
//     turnSecondsLeft é coerente com ele; após a tacada, o prazo do
//     próximo turno começa no momento da resolução (não no início da
//     tacada).
// Roda contra um SQLite em memória com as migrations de drizzle/
// aplicadas. Sem rede, sem Render, sem tocar no ao vivo.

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
import {
  LIVE_TURN_MS,
  buildRack,
  initialLiveState,
  resolveLiveShot,
  type LiveBallState,
} from "./live";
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

let profileSeq = 0;

async function makeProfile(opts?: { coins?: number }): Promise<number> {
  profileSeq += 1;
  const n = profileSeq;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db
    .insert(schema.profiles)
    .values({ name: `Online${n}`, email: `online${n}@exemplo.com`, passwordHash, coins: opts?.coins ?? 1000, gems: 0 })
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

// ------------------------------------------------------------ helpers --

/** Mesa 8 Ball no rack, com a branca e a bola 1 caídas (falta). */
function scratchTable(): LiveBallState[] {
  return buildRack("8ball").map((b) => {
    if (b.n === 0 || b.n === 1) return { ...b, active: false };
    return { ...b };
  });
}

function scratchResult() {
  return {
    potted: [1],
    cuePotted: true,
    firstHit: 1,
    anyHit: true,
    railAfterHit: true,
    balls: scratchTable(),
  };
}

const SHOT_PARAMS = { angle: 0, power: 0.5, spinX: 0, spinY: 0, speedFactor: 1 };

type LiveSessionView = {
  sessionId: number;
  status: string;
  version: number;
  turnProfileId: number;
  turnSecondsLeft: number;
  turnDeadlineMs: number;
  serverNowMs: number;
  turnSeat: number;
  ballInHandSeat: number | null;
  winnerSeat: number | null;
  foulMessage: string;
  message: string;
  matchBallsId: string;
};

async function getSession(profileId: number, token: string): Promise<LiveSessionView> {
  const res = (await call("getLiveSession", { profileId, sessionToken: token })) as { session: LiveSessionView };
  if (!res.session) throw new Error("sem sessão ativa");
  return res.session;
}

/** Dois perfis emparelhados na fila pública, com a sessão criada. */
async function pairedPair(): Promise<{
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
  await call("joinMatchmaking", { profileId: a, sessionToken: tokenA, mode: "8ball" });
  const joined = (await call("joinMatchmaking", { profileId: b, sessionToken: tokenB, mode: "8ball" })) as {
    status: string;
    opponent: { profileId: number } | null;
  };
  expect(joined.status).toBe("matched");
  expect(joined.opponent?.profileId).toBe(a);
  // v2.65 (sem confirmação): a sessão nasce na hora, sem nenhuma
  // etapa de confirmação — ensureLiveSession devolve a partida
  // jogando direto.
  const ensured = (await call("ensureLiveSession", {
    profileId: a,
    sessionToken: tokenA,
    opponentProfileId: b,
    mode: "8ball",
  })) as { session: LiveSessionView };
  expect(ensured.session.status).toBe("playing");
  return { a, b, tokenA, tokenB, sessionId: ensured.session.sessionId };
}

// --------------------------------------------------------------- testes --

describe("falta da branca (v2.65)", () => {
  test("8 Ball: branca + bola própria caídas passam a vez COM bola na mão", () => {
    const prev = initialLiveState("8ball", 0, Date.now());
    const next = resolveLiveShot(prev, 0, scratchResult(), "8ball");
    expect(next.turnSeat).toBe(1);
    expect(next.ballInHandSeat).toBe(1);
    expect(next.foulMessage).toMatch(/branca/i);
    expect(next.winnerSeat).toBeNull();
  });

  test("8 Ball: branca caída sem nenhuma bola passada também a vez com bola na mão", () => {
    const prev = initialLiveState("8ball", 0, Date.now());
    const balls = buildRack("8ball").map((b) => (b.n === 0 ? { ...b, active: false } : { ...b }));
    const next = resolveLiveShot(
      prev,
      0,
      { potted: [], cuePotted: true, firstHit: 1, anyHit: true, railAfterHit: true, balls },
      "8ball",
    );
    expect(next.turnSeat).toBe(1);
    expect(next.ballInHandSeat).toBe(1);
  });

  test("9 Ball: branca caída passa a vez com bola na mão", () => {
    const prev = initialLiveState("9ball", 0, Date.now());
    const balls = buildRack("9ball").map((b) => {
      if (b.n === 0 || b.n === 1) return { ...b, active: false };
      return { ...b };
    });
    const next = resolveLiveShot(
      prev,
      0,
      { potted: [1], cuePotted: true, firstHit: 1, anyHit: true, railAfterHit: true, balls },
      "9ball",
    );
    expect(next.turnSeat).toBe(1);
    expect(next.ballInHandSeat).toBe(1);
    expect(next.foulMessage).toMatch(/branca/i);
  });

  test("controle: encaçapar a própria bola SEM a branca mantém a vez", () => {
    const prev = initialLiveState("8ball", 0, Date.now());
    const balls = buildRack("8ball").map((b) => {
      if (b.n === 1) return { ...b, active: false };
      if (b.n === 0) return { ...b, x: -0.5, z: 0.1 };
      return { ...b };
    });
    const next = resolveLiveShot(
      prev,
      0,
      { potted: [1], cuePotted: false, firstHit: 1, anyHit: true, railAfterHit: true, balls },
      "8ball",
    );
    expect(next.turnSeat).toBe(0);
    expect(next.ballInHandSeat).toBeNull();
  });

  test("v2.70: duplicata na lista de encaçapadas não infla a faixa", () => {
    const prev = initialLiveState("8ball", 0, Date.now());
    const balls = buildRack("8ball").map((b) => {
      if (b.n === 1 || b.n === 2) return { ...b, active: false };
      if (b.n === 0) return { ...b, x: -0.5, z: 0.1 };
      return { ...b };
    });
    const next = resolveLiveShot(
      prev,
      0,
      {
        potted: [1, 1, 2, 2, 1, 2],
        cuePotted: false,
        firstHit: 1,
        anyHit: true,
        railAfterHit: true,
        balls,
      },
      "8ball",
    );
    expect(next.message).toBe("Mandou bem! 2 bolas — joga de novo");
  });
});

describe("fila pública sem confirmação + falta da branca no fluxo (v2.65)", () => {
  test("par forma na fila, sessão nasce jogando, e a falta da branca passa a vez com bola na mão", async () => {
    const { a, b, tokenA, tokenB, sessionId } = await pairedPair();
    // quem sai (A, menor id) posiciona a branca para a saída
    let view = await getSession(a, tokenA);
    expect(view.turnProfileId).toBe(a);
    expect(view.ballInHandSeat).toBe(0);
    // v2.77 (cronômetro parado): a sessão já nasce com o prazo
    // correndo — posicionar a branca conta nos 45 s do turno
    expect(view.turnDeadlineMs).toBeGreaterThan(Date.now());
    expect(view.turnSecondsLeft).toBeLessThanOrEqual(45);
    const breakDeadline = view.turnDeadlineMs;
    const placed = (await call("confirmLivePlacement", {
      profileId: a,
      sessionToken: tokenA,
      sessionId,
      x: -0.6,
      z: 0,
    })) as { session: LiveSessionView };
    expect(placed.session.ballInHandSeat).toBeNull();
    // confirmar a posição NÃO renova o prazo (45 s do turno inteiro)
    expect(placed.session.turnDeadlineMs).toBe(breakDeadline);
    // A derruba a branca (e a bola 1) na saída
    const submitted = (await call("submitLiveShot", {
      profileId: a,
      sessionToken: tokenA,
      sessionId,
      baseVersion: placed.session.version,
      shot: SHOT_PARAMS,
      result: scratchResult(),
      shotStartedAt: Date.now(),
    })) as { session: LiveSessionView };
    expect(submitted.session.turnSeat).toBe(1);
    expect(submitted.session.ballInHandSeat).toBe(1);
    expect(submitted.session.foulMessage).toMatch(/branca/i);
    // B vê a mesma coisa no poll, com o prazo JÁ correndo na bola
    // na mão (v2.77: antes era 0 e o cronômetro ficava parado)
    view = await getSession(b, tokenB);
    expect(view.turnSeat).toBe(1);
    expect(view.ballInHandSeat).toBe(1);
    expect(view.turnDeadlineMs).toBeGreaterThan(Date.now());
    expect(view.turnSecondsLeft).toBeGreaterThanOrEqual(40);
    expect(view.turnSecondsLeft).toBeLessThanOrEqual(45);
    const ballInHandDeadline = view.turnDeadlineMs;
    // B posiciona a branca: o mesmo prazo continua (não renova)
    const placedB = (await call("confirmLivePlacement", {
      profileId: b,
      sessionToken: tokenB,
      sessionId,
      x: -0.6,
      z: 0,
    })) as { session: LiveSessionView };
    expect(placedB.session.ballInHandSeat).toBeNull();
    expect(placedB.session.turnDeadlineMs).toBe(ballInHandDeadline);
    expect(placedB.session.turnSecondsLeft).toBeGreaterThanOrEqual(40);
    expect(placedB.session.turnSecondsLeft).toBeLessThanOrEqual(45);
  });
});

describe("timer do servidor (v2.65)", () => {
  test("a visão da sessão expõe turnDeadlineMs coerente com turnSecondsLeft", async () => {
    const { a, tokenA, sessionId } = await pairedPair();
    await call("confirmLivePlacement", {
      profileId: a,
      sessionToken: tokenA,
      sessionId,
      x: -0.6,
      z: 0,
    });
    const before = Date.now();
    const view = await getSession(a, tokenA);
    const after = Date.now();
    expect(view.turnDeadlineMs).toBeGreaterThan(before);
    expect(view.turnSecondsLeft).toBeGreaterThanOrEqual(40);
    expect(view.turnSecondsLeft).toBeLessThanOrEqual(45);
    // v2.68: a visão carrega o horário do servidor para o cliente
    // ancorar o cronômetro sem depender da hora do aparelho
    expect(view.serverNowMs).toBeGreaterThanOrEqual(before);
    expect(view.serverNowMs).toBeLessThanOrEqual(after);
    // os segundos exibidos são o teto do prazo menos agora
    const expected = Math.ceil((view.turnDeadlineMs - after) / 1000);
    expect(view.turnSecondsLeft).toBeGreaterThanOrEqual(expected);
    expect(view.turnSecondsLeft).toBeLessThanOrEqual(expected + 1);
  });

  test("após a tacada resolver, o prazo do próximo turno começa na resolução", async () => {
    const { a, tokenA, sessionId } = await pairedPair();
    const placed = (await call("confirmLivePlacement", {
      profileId: a,
      sessionToken: tokenA,
      sessionId,
      x: -0.6,
      z: 0,
    })) as { session: LiveSessionView };
    // tacada normal: só a bola 1 cai, branca fica na mesa
    const balls = buildRack("8ball").map((b) => {
      if (b.n === 1) return { ...b, active: false };
      if (b.n === 0) return { ...b, x: -0.5, z: 0.1 };
      return { ...b };
    });
    const before = Date.now();
    const submitted = (await call("submitLiveShot", {
      profileId: a,
      sessionToken: tokenA,
      sessionId,
      baseVersion: placed.session.version,
      shot: SHOT_PARAMS,
      result: { potted: [1], cuePotted: false, firstHit: 1, anyHit: true, railAfterHit: true, balls },
      shotStartedAt: Date.now(),
    })) as { session: LiveSessionView };
    // A continua (encaçarapou a própria) e o prazo recomeça na
    // resolução — não no início da tacada
    expect(submitted.session.turnSeat).toBe(0);
    expect(submitted.session.turnDeadlineMs).toBeGreaterThanOrEqual(before + 44_000);
    expect(submitted.session.turnDeadlineMs).toBeLessThanOrEqual(Date.now() + LIVE_TURN_MS);
    expect(submitted.session.turnSecondsLeft).toBeGreaterThanOrEqual(44);
  });
});

describe("turno de 45s + timeout (v2.68)", () => {
  test("LIVE_TURN_MS é 45 segundos", () => {
    expect(LIVE_TURN_MS).toBe(45_000);
  });

  test("prazo estourado passa a vez com bola na mão no poll", async () => {
    const { a, b, tokenA, tokenB, sessionId } = await pairedPair();
    const placed = (await call("confirmLivePlacement", {
      profileId: a,
      sessionToken: tokenA,
      sessionId,
      x: -0.6,
      z: 0,
    })) as { session: LiveSessionView };
    expect(placed.session.turnSeat).toBe(0);
    expect(placed.session.turnSecondsLeft).toBeGreaterThanOrEqual(40);
    // força o prazo para o passado (como se os 45 s tivessem passado)
    await db
      .update(schema.liveSessions)
      .set({ turnDeadlineMs: Date.now() - 1000 })
      .where(eq(schema.liveSessions.id, sessionId));
    const view = await getSession(b, tokenB);
    expect(view.turnSeat).toBe(1);
    expect(view.ballInHandSeat).toBe(1);
    expect(view.foulMessage).toMatch(/tempo/i);
    // bola na mão com prazo correndo (v2.77): o cronômetro anda
    // também posicionando — nada de relógio parado nos 45
    expect(view.turnDeadlineMs).toBeGreaterThan(Date.now());
    expect(view.turnSecondsLeft).toBeGreaterThanOrEqual(40);
    expect(view.turnSecondsLeft).toBeLessThanOrEqual(45);
    // e se ele também não posicionar a tempo, a falta passa de novo
    await db
      .update(schema.liveSessions)
      .set({ turnDeadlineMs: Date.now() - 1000 })
      .where(eq(schema.liveSessions.id, sessionId));
    const view2 = await getSession(a, tokenA);
    expect(view2.turnSeat).toBe(0);
    expect(view2.ballInHandSeat).toBe(0);
    expect(view2.turnDeadlineMs).toBeGreaterThan(Date.now());
  });
});


describe("conjunto de bolas da partida online (v2.69)", () => {
  test("se um equipou as Bolas Neon, os dois veem balls-neon na sessão", async () => {
    const { a, b, tokenA, tokenB } = await pairedPair();
    // B equipa as Bolas Neon; A continua no clássico
    await db
      .update(schema.profiles)
      .set({ equippedBalls: "balls-neon" })
      .where(eq(schema.profiles.id, b));
    const viewA = await getSession(a, tokenA);
    const viewB = await getSession(b, tokenB);
    expect(viewA.matchBallsId).toBe("balls-neon");
    expect(viewB.matchBallsId).toBe("balls-neon");
  });

  test("sem neon, vale o conjunto do seat 0 para os dois", async () => {
    const { a, b, tokenA, tokenB } = await pairedPair();
    await db
      .update(schema.profiles)
      .set({ equippedBalls: "balls-douradas" })
      .where(eq(schema.profiles.id, a));
    await db
      .update(schema.profiles)
      .set({ equippedBalls: "balls-classic" })
      .where(eq(schema.profiles.id, b));
    expect((await getSession(a, tokenA)).matchBallsId).toBe("balls-douradas");
    expect((await getSession(b, tokenB)).matchBallsId).toBe("balls-douradas");
  });
});
