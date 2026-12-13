// GG Bilhar — testes do LOTE A da v3.0 (servidor/segurança/economia):
// G1 ban sem autenticação, G2 consentimento no ensureLiveSession,
// G6 conta legada, G7 escrow da aposta, G8 webhook, G9 torneio por
// profileId + CAS, G4 teto/duração IA, G5 nonce de anúncio, M9 VIP
// atômico, M22 crédito atômico, M15 ranking em Brasília, M13
// sentinela da liga, M26 hardening HTTP. SQLite em memória, sem live.

import { describe, test, expect, beforeAll, spyOn } from "bun:test";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { eq } from "drizzle-orm";
import {
  Actions,
  LEAGUE_UNTOUCHED_SEASON,
  leagueSeasonIdOf,
  seasonKeyOf,
  todayKey,
  yesterdayKey,
} from "./actions";
import {
  MAX_ACTION_BODY_BYTES,
  SECURITY_HEADERS,
  isSafeClientErrorMessage,
  withSecurityHeaders,
} from "./httpHardening";
import { initialLiveState, livePairKey } from "./live";
import * as schema from "./schema";
import type { Ctx } from "@hatch/space-sdk";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
let db: LibSQLDatabase<typeof schema>;
let ctx: Ctx;
type Handler = (ctx: Ctx, args: Record<string, unknown>) => Promise<unknown>;
function action(name: string): { handler: Handler } {
  const entry = (Actions as unknown as Record<string, { handler: Handler }>)[name];
  if (!entry) throw new Error(`ação desconhecida: ${name}`);
  return entry;
}
const call = (name: string, args: Record<string, unknown>) => action(name).handler(ctx, args);
async function callErr(name: string, args: Record<string, unknown>): Promise<Error> {
  try { await call(name, args); } catch (e) { return e instanceof Error ? e : new Error(String(e)); }
  throw new Error(`esperava erro em ${name}`);
}

let seq = 0;
async function makeProfile(opts?: { coins?: number; gems?: number; name?: string }) {
  seq += 1;
  const email = `lotea${seq}@exemplo.com`;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db.insert(schema.profiles).values({
    name: opts?.name ?? `LoteA${seq}`, email, passwordHash,
    coins: opts?.coins ?? 5000, gems: opts?.gems ?? 0,
    leagueSeasonId: LEAGUE_UNTOUCHED_SEASON,
  }).returning({ id: schema.profiles.id });
  const id = rows[0]!.id;
  const login = (await call("loginProfile", { email, password: "senha123" })) as { sessionToken: string };
  return { id, token: login.sessionToken, email };
}
const getProfile = async (id: number) =>
  (await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1))[0]!;

// Mock do payment_check (G8): "tx-falso" nunca confirma; sem
// transactionNsu confirma quando paymentMode = "pago".
let paymentMode: "pago" | "pendente" = "pendente";
const privilegedMock = (async (_contract: unknown, args: Record<string, unknown>) => {
  if (args.transactionNsu === "tx-falso" || paymentMode === "pendente") {
    return { ok: true, paid: false, amountCents: null, transactionNsu: "", captureMethod: "" };
  }
  return { ok: true, paid: true, amountCents: 1490, transactionNsu: "tx-real", captureMethod: "pix" };
}) as Ctx["executePrivileged"];

let owner: { id: number; token: string };
const OWNER_PIN = "4321";
const adminAuth = () => ({ callerProfileId: owner.id, sessionToken: owner.token, pin: OWNER_PIN });

beforeAll(async () => {
  const libsql = createClient({ url: ":memory:" });
  db = drizzle(libsql, { schema });
  await migrate(db, { migrationsFolder: join(ROOT, "drizzle") });
  ctx = {
    slug: "gg-bilhar", invocationId: randomUUID(), spaceDir: ROOT,
    db: (() => db) as Ctx["db"],
    blobs: { put: async () => {}, getUrl: async (k: string) => `/blobs/${k}`, delete: async () => {}, head: async () => null, list: async () => [] },
    executePrivileged: privilegedMock,
    invalidateQueries: () => {}, emit: () => {}, agent: {}, inference: {}, tool: {},
  } as unknown as Ctx;
  owner = await makeProfile();
  await call("adminChangePin", { callerProfileId: owner.id, sessionToken: owner.token, pin: "1234", newPin: OWNER_PIN });
});

async function pairedQueue(a: { id: number; token: string }, b: { id: number; token: string }, mode = "8ball") {
  await call("joinMatchmaking", { profileId: a.id, sessionToken: a.token, mode });
  const joined = (await call("joinMatchmaking", { profileId: b.id, sessionToken: b.token, mode })) as { status: string };
  expect(joined.status).toBe("matched");
  const ensured = (await call("ensureLiveSession", {
    profileId: a.id, sessionToken: a.token, opponentProfileId: b.id, mode,
  })) as { session: { sessionId: number; status: string; wager: { amount: number } | null } };
  return ensured.session;
}

describe("G1 — ban só com identidade autenticada", () => {
  test("id alegado sem sessão não pune a vítima", async () => {
    const victim = await makeProfile();
    const err = await callErr("adminListProfiles", {
      callerProfileId: victim.id, sessionToken: "token-falso-12345678", pin: OWNER_PIN,
    });
    expect(err.message).toContain("Acesso negado");
    const after = await getProfile(victim.id);
    expect(after.strikes).toBe(0);
    expect(after.bannedUntil).toBe(0);
    expect(after.bannedPermanent).toBe(0);
    const punishments = await db.select().from(schema.punishments)
      .where(eq(schema.punishments.profileId, victim.id));
    expect(punishments).toHaveLength(0);
  });

  test("jogador comum AUTENTICADO fingindo ser dono continua punido", async () => {
    const p = await makeProfile();
    const err = await callErr("adminListProfiles", {
      callerProfileId: p.id, sessionToken: p.token, pin: OWNER_PIN,
    });
    expect(err.message).toContain("Acesso negado");
    expect((await getProfile(p.id)).bannedUntil).toBeGreaterThan(Date.now());
  });
});

describe("G2 — ensureLiveSession exige consentimento", () => {
  test("contra estranho sem fila/convite é recusado; contra si mesmo também", async () => {
    const a = await makeProfile();
    const stranger = await makeProfile();
    const err = await callErr("ensureLiveSession", {
      profileId: a.id, sessionToken: a.token, opponentProfileId: stranger.id, mode: "8ball",
    });
    expect(err.message).toContain("não foi combinada");
    const self = await callErr("ensureLiveSession", {
      profileId: a.id, sessionToken: a.token, opponentProfileId: a.id, mode: "8ball",
    });
    expect(self.message).toContain("contra si mesmo");
    const sessions = await db.select().from(schema.liveSessions);
    expect(sessions.filter((s) => s.playerAId === a.id || s.playerBId === a.id)).toHaveLength(0);
  });

  test("fila pareada e convite aceito criam/devolvem a sessão", async () => {
    const a = await makeProfile();
    const b = await makeProfile();
    const session = await pairedQueue(a, b);
    expect(session.status).toBe("playing");

    const c = await makeProfile();
    const d = await makeProfile();
    const invite = (await call("createInvite", { profileId: c.id, sessionToken: c.token, mode: "9ball" })) as { code: string };
    await call("acceptInvite", { code: invite.code, profileId: d.id, sessionToken: d.token });
    const ensured = (await call("ensureLiveSession", {
      profileId: c.id, sessionToken: c.token, opponentProfileId: d.id, mode: "9ball",
    })) as { session: { status: string } };
    expect(ensured.session.status).toBe("playing");
  });
});

describe("G7 — escrow da aposta", () => {
  test("debita os dois na criação, pote ao vencedor no abandono, exatamente uma vez", async () => {
    const a = await makeProfile({ coins: 1000 });
    const b = await makeProfile({ coins: 1000 });
    const session = await pairedQueue(a, b);
    expect(session.wager?.amount).toBe(100);
    expect((await getProfile(a.id)).coins).toBe(900);
    expect((await getProfile(b.id)).coins).toBe(900);

    await call("leaveLiveSession", { profileId: a.id, sessionToken: a.token, sessionId: session.sessionId });
    await call("joinMatchmaking", { profileId: a.id, sessionToken: a.token, mode: "9ball" });

    const bAfter = (await getProfile(b.id)).coins;
    // 900 + pote 200 + recompensa de vitória online (>= 150)
    expect(bAfter).toBeGreaterThanOrEqual(1250);
    const potRows = (await db.select().from(schema.ledger))
      .filter((r) => r.reason.includes(`sessão ${session.sessionId}`));
    expect(potRows).toHaveLength(1);
    expect(potRows[0]!.delta).toBe(200);
    expect(potRows[0]!.profileId).toBe(b.id);

    // interagir de novo não paga de novo
    await call("getLiveSession", { profileId: b.id, sessionToken: b.token });
    await call("joinMatchmaking", { profileId: a.id, sessionToken: a.token, mode: "9ball" });
    expect((await getProfile(b.id)).coins).toBe(bAfter);
  });

  test("revanche reserva o escrow dobrado dos dois", async () => {
    const a = await makeProfile({ coins: 5000 });
    const b = await makeProfile({ coins: 5000 });
    const session = await pairedQueue(a, b);
    await call("leaveLiveSession", { profileId: a.id, sessionToken: a.token, sessionId: session.sessionId });
    await call("joinMatchmaking", { profileId: a.id, sessionToken: a.token, mode: "9ball" });
    const aBefore = (await getProfile(a.id)).coins;
    const bBefore = (await getProfile(b.id)).coins;
    await call("requestRematch", { profileId: b.id, sessionToken: b.token, sessionId: session.sessionId });
    const rematch = (await call("respondRematch", {
      profileId: a.id, sessionToken: a.token, sessionId: session.sessionId, accept: true,
    })) as { session: { wager: { amount: number; game: number } | null } };
    expect(rematch.session.wager?.amount).toBe(200);
    expect(rematch.session.wager?.game).toBe(2);
    expect((await getProfile(a.id)).coins).toBe(aBefore - 200);
    expect((await getProfile(b.id)).coins).toBe(bBefore - 200);
  });

  test("sessão em espera abandonada devolve o escrow aos dois", async () => {
    const a = await makeProfile({ coins: 1000 });
    const b = await makeProfile({ coins: 1000 });
    const now = Date.now();
    const state = initialLiveState("8ball", 0, now, {
      base: 100, amount: 100, game: 1, escrow: true, escrowId: "escrow-espera-teste",
    });
    await db.update(schema.profiles).set({ coins: 900 }).where(eq(schema.profiles.id, a.id));
    await db.update(schema.profiles).set({ coins: 900 }).where(eq(schema.profiles.id, b.id));
    await db.insert(schema.liveSessions).values({
      pairKey: livePairKey(a.id, b.id, "8ball"), mode: "8ball",
      playerAId: Math.min(a.id, b.id), playerBId: Math.max(a.id, b.id),
      status: "waiting", turnProfileId: a.id, version: 1, turnDeadlineMs: 0,
      winnerProfileId: null, state: JSON.stringify(state),
    });
    await call("joinMatchmaking", { profileId: a.id, sessionToken: a.token, mode: "9ball" });
    expect((await getProfile(a.id)).coins).toBe(1000);
    expect((await getProfile(b.id)).coins).toBe(1000);
  });
});

describe("G6 — conta legada fechada", () => {
  test("sem prova não toma nem lê; com sessão própria migra", async () => {
    const rows = await db.insert(schema.profiles).values({
      name: "LegadoTeste", email: "", passwordHash: "", coins: 7777,
    }).returning({ id: schema.profiles.id });
    const id = rows[0]!.id;
    const take = await callErr("setProfilePassword", {
      profileId: id, email: "invasor@exemplo.com", password: "senha-invasor",
    });
    expect(take.message).toContain("recuperação assistida");
    expect((await getProfile(id)).email).toBe("");
    const read = await callErr("getState", { profileId: id });
    expect(read.message).toContain("recuperação assistida");

    // aparelho ainda logado (sessão válida do próprio legado) migra
    const token = "token-legado-proprio-123456";
    await db.insert(schema.sessions).values({
      profileId: id,
      tokenHash: createHash("sha256").update(token, "utf8").digest("hex"),
      expiresAt: new Date(Date.now() + 86400000),
    });
    const state = (await call("getState", { profileId: id, callerProfileId: id, sessionToken: token })) as {
      profile: { coins: number };
    };
    expect(state.profile.coins).toBe(7777);
    const migrated = (await call("setProfilePassword", {
      profileId: id, email: "legado-dono@exemplo.com", password: "senha-nova-1", sessionToken: token,
    })) as { sessionToken: string };
    expect(migrated.sessionToken.length).toBeGreaterThan(10);
    expect((await getProfile(id)).email).toBe("legado-dono@exemplo.com");
  });
});

describe("G8 — webhook não envenena transactionNsu", () => {
  async function makeOrder(profileId: number, storedTx = "") {
    const rows = await db.insert(schema.purchaseOrders).values({
      profileId, kind: "vip", packId: "vip-gg", title: "VIP GG — 30 dias",
      amountCents: 1490, gems: 0, coins: 0, status: "aguardando_pagamento",
      orderNsu: `gg-bilhar-pedido-teste-${randomUUID()}`,
      transactionNsu: storedTx,
    }).returning();
    return rows[0]!;
  }

  test("payload falso não grava nada e o check legítimo credita depois", async () => {
    const p = await makeProfile();
    const order = await makeOrder(p.id);
    paymentMode = "pendente";
    const hook = (await call("infinitePayWebhook", {
      orderNsu: order.orderNsu, transactionNsu: "tx-falso",
    })) as { credited: boolean };
    expect(hook.credited).toBe(false);
    const stored = (await db.select().from(schema.purchaseOrders)
      .where(eq(schema.purchaseOrders.id, order.id)).limit(1))[0]!;
    expect(stored.transactionNsu).toBe("");
    expect(stored.status).toBe("aguardando_pagamento");

    paymentMode = "pago";
    const check = (await call("checkOrderPayment", {
      profileId: p.id, sessionToken: p.token, orderId: order.id,
    })) as { credited: boolean };
    expect(check.credited).toBe(true);
    const after = (await db.select().from(schema.purchaseOrders)
      .where(eq(schema.purchaseOrders.id, order.id)).limit(1))[0]!;
    expect(after.transactionNsu).toBe("tx-real");
    expect(after.status).toBe("pago");
  });

  test("transactionNsu envenenado antigo é contornado e sobrescrito", async () => {
    const p = await makeProfile();
    const order = await makeOrder(p.id, "tx-falso");
    paymentMode = "pago";
    const hook = (await call("infinitePayWebhook", { orderNsu: order.orderNsu })) as { credited: boolean };
    expect(hook.credited).toBe(true);
    const after = (await db.select().from(schema.purchaseOrders)
      .where(eq(schema.purchaseOrders.id, order.id)).limit(1))[0]!;
    expect(after.transactionNsu).toBe("tx-real");
  });
});

describe("G9 — torneio por profileId + CAS", () => {
  test("inscrições concorrentes não se perdem; nome duplicado não bloqueia nem confunde", async () => {
    const created = (await call("adminCreateTournament", {
      ...adminAuth(), name: "Torneio Lote A", prizeCoins: 5000,
    })) as { tournamentId: number };
    await call("adminReleaseTournament", { ...adminAuth(), tournamentId: created.tournamentId });
    const players = [];
    for (let i = 0; i < 6; i += 1) players.push(await makeProfile());
    const twin1 = await makeProfile({ name: "Gemeo" });
    const twin2 = await makeProfile({ name: "Gemeo" });
    const all = [...players, twin1, twin2];
    const results = await Promise.all(all.map((p) =>
      call("enterTournament", { profileId: p.id, sessionToken: p.token, tournamentId: created.tournamentId }) as Promise<{ slot: number; status: string }>,
    ));
    expect(new Set(results.map((r) => r.slot)).size).toBe(8);
    const t = (await db.select().from(schema.tournaments)
      .where(eq(schema.tournaments.id, created.tournamentId)).limit(1))[0]!;
    expect(t.status).toBe("active");
    const bracket = JSON.parse(t.bracket) as Array<{ aId?: number | null; bId?: number | null }>;
    const ids = bracket.flatMap((m) => [m.aId, m.bId]).filter((x) => x != null);
    expect(new Set(ids).size).toBe(8);
    expect(ids).toContain(twin1.id);
    expect(ids).toContain(twin2.id);

    // trocar jogador da chave é recusado (chave derivada no servidor)
    const full = JSON.parse(t.bracket) as Array<Record<string, unknown>>;
    const swapped = full.map((m, i) => (i === 0 ? { ...m, a: "Invasor" } : m));
    const swapErr = await callErr("updateTournament", {
      profileId: all[0]!.id, sessionToken: all[0]!.token,
      tournamentId: created.tournamentId, bracket: swapped,
    });
    expect(swapErr.message).toContain("fixos");

    // vencedor sem prova no histórico é recusado
    const q0 = full[0]!;
    const noProof = full.map((m, i) => (i === 0 ? { ...m, winner: q0.a, winnerId: q0.aId } : m));
    const proofErr = await callErr("updateTournament", {
      profileId: all[0]!.id, sessionToken: all[0]!.token,
      tournamentId: created.tournamentId, bracket: noProof,
    });
    expect(proofErr.message).toContain("Sem prova");

    // com prova, avança e a semi é derivada pelo servidor
    await db.insert(schema.matchHistory).values({
      profileId: q0.aId as number, mode: "8ball", won: 1, difficulty: "medio",
      opponentName: String(q0.b), ballsPotted: 8, coinsEarned: 150, xpEarned: 100,
      origin: "online", tournamentId: created.tournamentId, tournamentStage: "quarters",
      opponentProfileId: q0.bId as number,
    });
    const winnerProfile = all.find((p) => p.id === q0.aId)!;
    await call("updateTournament", {
      profileId: winnerProfile.id, sessionToken: winnerProfile.token,
      tournamentId: created.tournamentId, bracket: noProof,
    });
    const after = (await db.select().from(schema.tournaments)
      .where(eq(schema.tournaments.id, created.tournamentId)).limit(1))[0]!;
    const afterBracket = JSON.parse(after.bracket) as Array<{ stage: string; a: string; aId?: number | null; winnerId?: number | null }>;
    expect(afterBracket[0]!.winnerId).toBe(q0.aId as number);
    const semi = afterBracket.find((m) => m.stage === "semis")!;
    expect(semi.aId).toBe(q0.aId as number);
    expect(semi.a).toBe(q0.a as string);
  });
});

describe("M9/M22 — VIP e recompensas atômicos", () => {
  test("duas compras VIP concorrentes entregam dois períodos", async () => {
    const p = await makeProfile({ gems: 2000 });
    const before = Date.now();
    await Promise.all([
      call("buyVipWithGems", { profileId: p.id, sessionToken: p.token }),
      call("buyVipWithGems", { profileId: p.id, sessionToken: p.token }),
    ]);
    const after = await getProfile(p.id);
    expect(after.gems).toBe(200);
    expect(after.vipUntil).toBeGreaterThan(before + 59 * 86400000);
    expect(after.vipUntil).toBeLessThan(before + 61 * 86400000);
  });

  test("claimDaily concorrente com gasto não perde nem duplica saldo", async () => {
    const p = await makeProfile({ coins: 5000, gems: 0 });
    await db.update(schema.profiles)
      .set({ lastDaily: yesterdayKey(), loginStreak: 6 })
      .where(eq(schema.profiles.id, p.id));
    // dia 7 da sequência: 1000 moedas + 10 diamantes
    const [daily] = await Promise.all([
      call("claimDaily", { profileId: p.id, sessionToken: p.token }) as Promise<{ coins: number; reward: number }>,
      call("buyItem", { profileId: p.id, sessionToken: p.token, itemId: "cue-pro-black" }),
    ]);
    expect(daily.reward).toBe(1000);
    const after = await getProfile(p.id);
    expect(after.coins).toBe(5000 + 1000 - 1200);
    expect(after.gems).toBe(10);
    expect(after.lastDaily).toBe(todayKey());
  });
});

describe("M15/M13 — ranking em Brasília e sentinela da liga", () => {
  test("temporada mensal vira à meia-noite de Brasília", () => {
    expect(seasonKeyOf(new Date("2027-01-01T02:59:00Z"))).toBe("2026-12");
    expect(seasonKeyOf(new Date("2027-01-01T03:00:00Z"))).toBe("2027-01");
  });

  test("perfil novo nasce com sentinela e primeira leitura não paga prêmio", async () => {
    const p = await makeProfile({ coins: 1000 });
    expect((await getProfile(p.id)).leagueSeasonId).toBe(LEAGUE_UNTOUCHED_SEASON);
    const league = (await call("getLeague", { profileId: p.id, sessionToken: p.token })) as {
      seasonId: number; points: number; seasonPrize: unknown;
    };
    expect(league.seasonId).toBe(leagueSeasonIdOf(Date.now()));
    expect(league.seasonPrize).toBeNull();
    expect((await getProfile(p.id)).coins).toBe(1000);
  });

  test("temporada 0 real liquida com prêmio na virada para a 1", async () => {
    const p = await makeProfile({ coins: 1000 });
    await db.update(schema.profiles)
      .set({ leagueSeasonId: 0, leaguePoints: 100, leagueBestDivision: 3 })
      .where(eq(schema.profiles.id, p.id));
    // sessão válida também no relógio mockado de 2027
    await db.update(schema.sessions)
      .set({ expiresAt: new Date(Date.UTC(2028, 0, 1)) })
      .where(eq(schema.sessions.profileId, p.id));
    // 2027-02-10: temporada 1 (a 0 foi 2027-01-06 a 2027-02-05)
    const spy = spyOn(Date, "now").mockReturnValue(Date.UTC(2027, 1, 10));
    try {
      const league = (await call("getLeague", { profileId: p.id, sessionToken: p.token })) as {
        seasonId: number; points: number;
        seasonPrize: { coins: number; gems: number; division: number } | null;
      };
      expect(league.seasonId).toBe(1);
      expect(league.points).toBe(0);
      // 100 pontos = Profissional I: 1000 moedas + 10 diamantes
      expect(league.seasonPrize).toEqual({ coins: 1000, gems: 10, division: 3 });
    } finally {
      spy.mockRestore();
    }
    expect((await getProfile(p.id)).coins).toBe(2000);
  });
});

describe("G4 — recordMatch: duração plausível e teto IA/24h", () => {
  const shot = { angle: 0.5, power: 0.6, spinX: 0, spinY: 0 };
  test("muitas tacadas em intervalo curto é recusado; poucas passa", async () => {
    const p = await makeProfile();
    await db.update(schema.profiles)
      .set({ lastMatchAt: Date.now() - 30_000 })
      .where(eq(schema.profiles.id, p.id));
    const err = await callErr("recordMatch", {
      profileId: p.id, sessionToken: p.token, mode: "8ball", won: true,
      difficulty: "medio", ballsPotted: 8,
      shots: Array.from({ length: 15 }, () => shot),
    });
    expect(err.message).toContain("intervalo mínimo");
    const ok = (await call("recordMatch", {
      profileId: p.id, sessionToken: p.token, mode: "8ball", won: true,
      difficulty: "medio", ballsPotted: 3, shots: [shot, shot, shot],
    })) as { coinsEarned: number };
    expect(ok.coinsEarned).toBe(210);
  });

  test("teto de 24h limita moedas/XP contra IA sem punir", async () => {
    const p = await makeProfile();
    await db.insert(schema.matchHistory).values({
      profileId: p.id, mode: "8ball", won: 1, difficulty: "medio",
      opponentName: "IA", ballsPotted: 8, coinsEarned: 5900, xpEarned: 3900,
      origin: "ia",
    });
    const res = (await call("recordMatch", {
      profileId: p.id, sessionToken: p.token, mode: "8ball", won: true,
      difficulty: "medio", ballsPotted: 3, shots: [shot, shot, shot],
    })) as { coinsEarned: number; xpEarned: number };
    expect(res.coinsEarned).toBe(100); // teto 6000 - 5900
    expect(res.xpEarned).toBe(100); // teto 4000 - 3900
    expect((await getProfile(p.id)).strikes).toBe(0);
  });
});

describe("G5 — nonce de anúncio vinculado à sessão", () => {
  test("tempo mínimo no servidor, uso único e vínculo cliente/SSV", async () => {
    const p = await makeProfile();
    const start = (await call("startAdView", {
      profileId: p.id, sessionToken: p.token, placement: "assistir",
    })) as { nonce: string; minWatchMs: number };
    expect(start.minWatchMs).toBe(5000);
    // resgate imediato: tempo do servidor não cumprido
    const early = await callErr("watchAd", {
      profileId: p.id, sessionToken: p.token, nativeAd: true, watchedMs: 6000, adNonce: start.nonce,
    });
    expect(early.message).toContain("confirmar o anúncio");
    // nonce de outro placement não serve
    const roulette = (await call("startAdView", {
      profileId: p.id, sessionToken: p.token, placement: "roleta",
    })) as { nonce: string };
    const mismatch = await callErr("watchAd", {
      profileId: p.id, sessionToken: p.token, nativeAd: true, watchedMs: 6000, adNonce: roulette.nonce,
    });
    expect(mismatch.message).toContain("confirmar o anúncio");

    await new Promise((r) => setTimeout(r, 5200));
    const watched = (await call("watchAd", {
      profileId: p.id, sessionToken: p.token, nativeAd: true, watchedMs: 6000, adNonce: start.nonce,
    })) as { adViews: number };
    expect(watched.adViews).toBe(1);
    // reuso do mesmo nonce é recusado
    const reuse = await callErr("watchAd", {
      profileId: p.id, sessionToken: p.token, nativeAd: true, watchedMs: 6000, adNonce: start.nonce,
    });
    expect(reuse.message).toContain("confirmar o anúncio");

    // SSV com o mesmo nonce já creditado pelo cliente: sem crédito duplo
    process.env.ADMOB_SSV_KEY = "chave-teste-ssv";
    try {
      const timestamp = Math.floor(Date.now() / 1000);
      const payload = `admob|${p.id}|placement-teste|reward|${timestamp}`;
      const signature = createHmac("sha256", "chave-teste-ssv").update(payload, "utf8").digest("hex");
      const ssvErr = await callErr("verifyAdReward", {
        profileId: p.id, provider: "admob", placementId: "placement-teste",
        reward: "reward", timestamp, signature, adNonce: start.nonce,
      });
      expect(ssvErr.message).toContain("já foi creditado");
      expect((await getProfile(p.id)).adViews).toBe(1);
    } finally {
      delete process.env.ADMOB_SSV_KEY;
    }
  }, 20000);
});

describe("M26 — hardening HTTP", () => {
  test("headers de segurança e limite de corpo", () => {
    expect(MAX_ACTION_BODY_BYTES).toBeGreaterThan(2_800_000);
    expect(SECURITY_HEADERS["x-content-type-options"]).toBe("nosniff");
    const res = withSecurityHeaders(new Response("ok", { headers: { "x-frame-options": "DENY" } }));
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY"); // não sobrescreve a rota
    expect(res.headers.get("strict-transport-security")).toContain("max-age=");
  });

  test("erro interno não vaza; mensagem do jogador passa", () => {
    expect(isSafeClientErrorMessage("Saldo insuficiente para a aposta.")).toBe(true);
    expect(isSafeClientErrorMessage("Failed query: select * from profiles")).toBe(false);
    expect(isSafeClientErrorMessage('relation "profiles" does not exist')).toBe(false);
    expect(isSafeClientErrorMessage("connect ECONNREFUSED 127.0.0.1:5432")).toBe(false);
    expect(isSafeClientErrorMessage("linha1\nlinha2")).toBe(false);
    expect(isSafeClientErrorMessage("x".repeat(301))).toBe(false);
  });
});
