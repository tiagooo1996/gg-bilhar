// GG Bilhar v4.9 — correções de servidor da auditoria v4.8.
//
// Trava cada bug confirmado:
//  1. touchLiveSession com CAS (não ressuscita estado velho);
//  2. finishLiveSession retomável/idempotente + banido liquida;
//  3. creditPaidOrder/refundWagerEscrow sem duplicar em falha parcial;
//  4. corpo HTTP lido em streaming com teto (standalone, subprocesso);
//  5. liveShotStarted sem falta indevida + spin/speedFactor validados;
//  6. staff não vê carteira no audit log; unban com trava de alvo;
//  7. verifyAndCreditOrder exige valor exato não nulo;
//  8. watchAd paralelo não fura o intervalo mínimo;
//  9. baú/roleta fragmento sem taco elegível ou amount=0 paga fallback;
//     buyChest estorna se o incremento falhar;
// 10. mapas efêmeros/meta do hub limpos; auth duplicada = 1 heartbeat;
// 11. loadRouletteState concorrente não quebra na unicidade.
// SQLite em memória, sem rede, sem conta live, sem pagamento real.

import { describe, test, expect, beforeAll } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { eq, sql } from "drizzle-orm";
import {
  Actions,
  liveEphemeralCounts,
  pruneLiveEphemeralMemory,
  setLiveAimFromSocket,
  touchLiveSession,
} from "./actions";
import * as schema from "./schema";
import { initialLiveState, livePairKey, type LiveState } from "./live";
import { LiveSocketHub, newLiveSocketData } from "./liveSocket";
import type { Ctx } from "@hatch/space-sdk";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PIN = "4321";

let db: LibSQLDatabase<typeof schema>;
let ctx: Ctx;
let privilegedResult: Record<string, unknown> = {
  ok: true, paid: true, amountCents: null, captureMethod: "pix",
  transactionNsu: "txn-teste", error: "",
};

type Handler = (ctx: Ctx, args: Record<string, unknown>) => Promise<any>;
const call = (name: string, args: Record<string, unknown>): Promise<any> => {
  const entry = (Actions as unknown as Record<string, { handler: Handler }>)[name];
  if (!entry) throw new Error(`ação desconhecida no teste: ${name}`);
  return entry.handler(ctx, args);
};
async function callErr(name: string, args: Record<string, unknown>): Promise<string> {
  try {
    await call(name, args);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  throw new Error(`${name} deveria ter falhado`);
}

let seq = 0;
async function makeProfile(opts?: {
  coins?: number; gems?: number; role?: string; bannedPermanent?: number;
  chestCount?: number; starterPackClaimed?: number; vipUntil?: number;
}): Promise<{ id: number; token: string }> {
  seq += 1;
  const rows = await db
    .insert(schema.profiles)
    .values({
      name: `V490_${seq}`,
      email: `v490_${seq}@exemplo.com`,
      passwordHash: "hash-de-teste",
      coins: opts?.coins ?? 1000,
      gems: opts?.gems ?? 0,
      role: opts?.role ?? "player",
      bannedPermanent: opts?.bannedPermanent ?? 0,
      chestCount: opts?.chestCount ?? 0,
      starterPackClaimed: opts?.starterPackClaimed ?? 0,
      vipUntil: opts?.vipUntil ?? 0,
    })
    .returning({ id: schema.profiles.id });
  const id = rows[0]!.id;
  const token = randomUUID();
  const now = new Date();
  await db.insert(schema.sessions).values({
    profileId: id,
    tokenHash: createHash("sha256").update(token, "utf8").digest("hex"),
    createdAt: now,
    expiresAt: new Date(now.getTime() + 24 * 3600_000),
    lastUsedAt: now,
  });
  return { id, token };
}
const getProfile = async (id: number) =>
  (await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1))[0]!;
const getSessionRow = async (id: number) =>
  (await db.select().from(schema.liveSessions).where(eq(schema.liveSessions.id, id)).limit(1))[0]!;

async function makeLiveSession(
  aId: number,
  bId: number,
  opts?: {
    status?: "waiting" | "playing" | "finished";
    state?: LiveState;
    turnDeadlineMs?: number;
    winnerProfileId?: number | null;
  },
): Promise<number> {
  const now = Date.now();
  const state = opts?.state ?? initialLiveState("8ball", 0, now);
  const rows = await db
    .insert(schema.liveSessions)
    .values({
      pairKey: livePairKey(aId, bId, "8ball"),
      mode: "8ball",
      playerAId: Math.min(aId, bId),
      playerBId: Math.max(aId, bId),
      status: opts?.status ?? "playing",
      turnProfileId: Math.min(aId, bId),
      version: 1,
      turnDeadlineMs: opts?.turnDeadlineMs ?? now + 45_000,
      winnerProfileId: opts?.winnerProfileId ?? null,
      state: JSON.stringify(state),
    })
    .returning({ id: schema.liveSessions.id });
  return rows[0]!.id;
}

let owner: { id: number; token: string };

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
    executePrivileged: (async () => privilegedResult) as Ctx["executePrivileged"],
    invalidateQueries: () => {},
    emit: () => {},
    agent: {},
    inference: {},
    tool: {},
  } as unknown as Ctx;
  owner = await makeProfile({ coins: 5000, gems: 500 }); // 1º perfil = dono
  await call("adminChangePin", {
    callerProfileId: owner.id, sessionToken: owner.token, pin: "1234", newPin: PIN,
  });
});
const ownerAuth = () => ({ callerProfileId: owner.id, sessionToken: owner.token, pin: PIN });

// ------------------------------------------------------------------ 1 --
describe("1. touchLiveSession CAS", () => {
  test("conflito reaplica só o efêmero e preserva o estado novo", async () => {
    const a = await makeProfile();
    const b = await makeProfile();
    const sessionId = await makeLiveSession(a.id, b.id);
    const row = await getSessionRow(sessionId);

    // escritor 1: heartbeat do seat 0
    const s1 = JSON.parse(row.state) as LiveState;
    s1.lastSeen[0] = 111_000;
    const r1 = await touchLiveSession(ctx, row, s1);
    expect(r1.applied).toBe(true);

    // escritor 2 com a leitura VELHA: saída do seat 1 — não pode
    // apagar o heartbeat do escritor 1
    const s2 = JSON.parse(row.state) as LiveState;
    s2.leftAt[1] = 222_000;
    const r2 = await touchLiveSession(ctx, row, s2);
    expect(r2.applied).toBe(true);
    const final = JSON.parse((await getSessionRow(sessionId)).state) as LiveState;
    expect(final.lastSeen[0]).toBe(111_000);
    expect(final.leftAt[1]).toBe(222_000);
  });

  test("status mudou (encerrou): desiste sem ressuscitar estado", async () => {
    const a = await makeProfile();
    const b = await makeProfile();
    const sessionId = await makeLiveSession(a.id, b.id);
    const row = await getSessionRow(sessionId);
    const stale = JSON.parse(row.state) as LiveState;
    stale.lastSeen[0] = 333_000;
    // outro escritor encerrou a partida
    const finishedState = JSON.parse(row.state) as LiveState;
    finishedState.winnerSeat = 0;
    finishedState.settled = true;
    await db
      .update(schema.liveSessions)
      .set({ status: "finished", version: row.version + 1, state: JSON.stringify(finishedState), winnerProfileId: a.id })
      .where(eq(schema.liveSessions.id, sessionId));
    const res = await touchLiveSession(ctx, row, stale);
    expect(res.applied).toBe(false);
    const final = JSON.parse((await getSessionRow(sessionId)).state) as LiveState;
    expect(final.winnerSeat).toBe(0);
    expect(final.lastSeen[0]).not.toBe(333_000);
  });
});

// ------------------------------------------------------------------ 2 --
describe("2. finishLiveSession retomável + banido liquida", () => {
  test("finished não liquidado retoma no poll, aposta paga 1x, banido conta", async () => {
    const a = await makeProfile({ coins: 1000 });
    const b = await makeProfile({ coins: 1000, bannedPermanent: 1 });
    const now = Date.now();
    const state = initialLiveState("8ball", 0, now, {
      base: 100, amount: 100, game: 1, escrow: true, escrowId: randomUUID(),
    });
    state.winnerSeat = 0;
    state.winReason = "Vitória de teste";
    state.ballInHandSeat = null;
    const sessionId = await makeLiveSession(a.id, b.id, {
      status: "finished", state, winnerProfileId: a.id,
    });

    const view = await call("getLiveSession", { profileId: a.id, sessionToken: a.token });
    expect(view.session.status).toBe("finished");
    const settledState = JSON.parse((await getSessionRow(sessionId)).state) as LiveState;
    expect(settledState.settled).toBe(true);
    const aAfter = await getProfile(a.id);
    const bAfter = await getProfile(b.id);
    // pote do escrow (200) + recompensa de vitória (>0)
    expect(aAfter.coins).toBeGreaterThan(1200);
    expect(bAfter.matches).toBe(1); // banido liquidou
    expect(bAfter.losses).toBe(1);

    // nova chamada não paga de novo
    await call("getLiveSession", { profileId: a.id, sessionToken: a.token });
    expect((await getProfile(a.id)).coins).toBe(aAfter.coins);
    expect((await getProfile(b.id)).matches).toBe(1);
    const hist = await db
      .select()
      .from(schema.matchHistory)
      .where(eq(schema.matchHistory.profileId, a.id));
    expect(hist.length).toBe(1);
  });

  test("etapa já aplicada (settledSteps) não reaplica na retomada", async () => {
    const a = await makeProfile({ coins: 2000 });
    const b = await makeProfile({ coins: 1000 });
    const now = Date.now();
    const state = initialLiveState("8ball", 0, now, {
      base: 100, amount: 100, game: 1, escrow: true, escrowId: randomUUID(),
    }) as LiveState & { settledSteps?: Record<string, unknown> };
    state.winnerSeat = 0;
    state.winReason = "Vitória parcial";
    state.ballInHandSeat = null;
    // vencedor já recompensado numa tentativa anterior que morreu
    state.settledSteps = {
      winnerRewards: { coinsEarned: 111, gemsEarned: 0, xpEarned: 80, newLevel: 1, leveledUp: false, unlocked: [] },
      wagerPaid: 100,
    };
    const sessionId = await makeLiveSession(a.id, b.id, {
      status: "finished", state, winnerProfileId: a.id,
    });
    await call("getLiveSession", { profileId: a.id, sessionToken: a.token });
    // só o pote (200) entra agora; os 111 não duplicam
    expect((await getProfile(a.id)).coins).toBe(2200);
    expect((await getProfile(b.id)).matches).toBe(1);
    expect((JSON.parse((await getSessionRow(sessionId)).state) as LiveState).settled).toBe(true);
  });
});

// ------------------------------------------------------------------ 3 --
describe("3. crédito idempotente em falha parcial", () => {
  test("pedido gemas+moedas: retry completa só a perna que faltava", async () => {
    const p = await makeProfile({ coins: 100, gems: 10 });
    const rows = await db
      .insert(schema.purchaseOrders)
      .values({
        profileId: p.id, kind: "gemas", packId: "teste", title: "Pacote teste",
        amountCents: 990, gems: 60, coins: 5000, status: "aguardando_pagamento",
      })
      .returning({ id: schema.purchaseOrders.id });
    const orderId = rows[0]!.id;
    // falha parcial simulada: gemas já creditadas + reserva no ledger,
    // moedas não; pedido voltou para aguardando
    await db.update(schema.profiles).set({ gems: 70 }).where(eq(schema.profiles.id, p.id));
    await db.insert(schema.ledger).values({
      profileId: p.id, delta: 60, reason: "Recarga: Pacote teste", balanceAfter: 70,
      currency: "gems", idempotencyKey: `order:${orderId}:gems`,
    });
    await call("adminConfirmOrder", { ...ownerAuth(), orderId });
    const after = await getProfile(p.id);
    expect(after.gems).toBe(70); // não duplicou
    expect(after.coins).toBe(5100); // completou a perna que faltava
    const err = await callErr("adminConfirmOrder", { ...ownerAuth(), orderId });
    expect(err).toContain("já foi confirmado");
    expect((await getProfile(p.id)).coins).toBe(5100);
  });

  test("pedido VIP com reserva existente não estende de novo", async () => {
    const vipUntil = Date.now() + 10 * 24 * 3600_000;
    const p = await makeProfile({ vipUntil });
    const rows = await db
      .insert(schema.purchaseOrders)
      .values({
        profileId: p.id, kind: "vip", packId: "vip-gg", title: "VIP GG — 30 dias",
        amountCents: 1490, status: "aguardando_pagamento",
      })
      .returning({ id: schema.purchaseOrders.id });
    await db.insert(schema.ledger).values({
      profileId: p.id, delta: 0, reason: "Recarga: VIP GG — 30 dias", balanceAfter: 0,
      currency: "gems", idempotencyKey: `order:${rows[0]!.id}:vip`,
    });
    await call("adminConfirmOrder", { ...ownerAuth(), orderId: rows[0]!.id });
    expect((await getProfile(p.id)).vipUntil).toBe(vipUntil);
  });

  test("pacote iniciante parcial retoma sem duplicar moedas", async () => {
    const p = await makeProfile({ coins: 20000, gems: 0, starterPackClaimed: 1 });
    await db.insert(schema.ledger).values({
      profileId: p.id, delta: 20000, reason: "Pacote Iniciante", balanceAfter: 20000,
      currency: "coins", idempotencyKey: `starter:${p.id}:coins`,
    });
    const rows = await db
      .insert(schema.purchaseOrders)
      .values({
        profileId: p.id, kind: "pacote-iniciante", packId: "pacote-iniciante",
        title: "Pacote Iniciante GG", amountCents: 499, status: "aguardando_pagamento",
      })
      .returning({ id: schema.purchaseOrders.id });
    await call("adminConfirmOrder", { ...ownerAuth(), orderId: rows[0]!.id });
    const after = await getProfile(p.id);
    expect(after.coins).toBe(20000); // não duplicou
    expect(after.gems).toBe(120); // completou
    const inv = await db.select().from(schema.inventory).where(eq(schema.inventory.profileId, p.id));
    expect(inv.map((r) => r.itemId)).toContain("cue-neon");
  });

  test("refund de escrow parcial: quem já recebeu não recebe 2x", async () => {
    const a = await makeProfile({ coins: 1100 }); // já reembolsado (1000+100)
    const b = await makeProfile({ coins: 900 }); // ainda sem reembolso
    const escrowId = randomUUID();
    await db.insert(schema.ledger).values({
      profileId: a.id, delta: 100, reason: "Aposta devolvida (escrow da partida online)",
      balanceAfter: 1100, currency: "coins",
      idempotencyKey: `wager-escrow-refund:${escrowId}:${a.id}`,
    });
    const state = initialLiveState("8ball", 0, Date.now(), {
      base: 100, amount: 100, game: 1, escrow: true, escrowId,
    });
    await makeLiveSession(a.id, b.id, { status: "waiting", state });
    // entrar na fila abandona a sessão em espera e devolve o escrow
    await call("joinMatchmaking", { profileId: a.id, sessionToken: a.token, mode: "8ball" });
    expect((await getProfile(a.id)).coins).toBe(1100);
    expect((await getProfile(b.id)).coins).toBe(1000);
  });
});

// ------------------------------------------------------------------ 5 --
describe("5. liveShotStarted: timer e parâmetros", () => {
  test("tacada começada antes do prazo não sofre falta ao avisar depois", async () => {
    const a = await makeProfile();
    const b = await makeProfile();
    const now = Date.now();
    const state = initialLiveState("8ball", 0, now);
    state.ballInHandSeat = null;
    const sessionId = await makeLiveSession(a.id, b.id, {
      state, turnDeadlineMs: now - 1000, // prazo estourou há 1s
    });
    const res = await call("liveShotStarted", {
      profileId: a.id, sessionToken: a.token, sessionId,
      startedAt: now - 1500, // tacou 0,5s antes do prazo
      shot: { angle: 0, power: 0.5, spinX: 0.2, spinY: -0.2, speedFactor: 1 },
    });
    expect(res.session.turnSeat).toBe(0); // sem falta, turno continua
    expect(res.session.shotInFlight).not.toBeNull();
  });

  test("spin/speedFactor fora da faixa são recusados e não gravam", async () => {
    const a = await makeProfile();
    const b = await makeProfile();
    const state = initialLiveState("8ball", 0, Date.now());
    state.ballInHandSeat = null;
    const sessionId = await makeLiveSession(a.id, b.id, { state });
    const base = {
      profileId: a.id, sessionToken: a.token, sessionId, startedAt: Date.now(),
    };
    expect(await callErr("liveShotStarted", {
      ...base, shot: { angle: 0, power: 0.5, spinX: 99, spinY: 0, speedFactor: 1 },
    })).toContain("inválidos");
    expect(await callErr("liveShotStarted", {
      ...base, shot: { angle: 0, power: 0.5, spinX: 0, spinY: 0, speedFactor: 0 },
    })).toContain("inválidos");
    expect(await callErr("liveShotStarted", {
      ...base, shot: { angle: 0, power: 0.5, spinX: 0, spinY: Number.NaN, speedFactor: 1 },
    })).toContain("inválidos");
    const final = JSON.parse((await getSessionRow(sessionId)).state) as LiveState;
    expect(final.shotInFlight).toBeNull();
  });
});

// ------------------------------------------------------------------ 6 --
describe("6. audit log mascarado para staff + trava do unban", () => {
  test("staff não vê carteira; dono vê tudo", async () => {
    const staff = await makeProfile({ role: "admin" });
    await db.insert(schema.adminAuditLog).values([
      {
        adminProfileId: owner.id, action: "adminSetWallet", targetProfileId: staff.id,
        detail: JSON.stringify({ antes: { coins: 12345, gems: 678 }, depois: { coins: 99999, gems: 1 } }),
      },
      {
        adminProfileId: owner.id, action: "adminBanProfile", targetProfileId: staff.id,
        detail: JSON.stringify({ tipo: "temporario", dias: 7, motivo: "teste" }),
      },
      {
        adminProfileId: owner.id, action: "adminUpdateProfile", targetProfileId: staff.id,
        detail: JSON.stringify({ alterado: { coins: 54321, level: 9 } }),
      },
    ]);
    const staffView = await call("adminListAuditLog", {
      callerProfileId: staff.id, sessionToken: staff.token, limit: 50,
    });
    const wallet = staffView.entries.find((e: any) => e.action === "adminSetWallet");
    expect(wallet.detail).not.toContain("12345");
    expect(wallet.detail).not.toContain("99999");
    const upd = staffView.entries.find((e: any) => e.action === "adminUpdateProfile");
    expect(upd.detail).not.toContain("54321");
    expect(upd.detail).toContain("9"); // nível continua visível
    const ban = staffView.entries.find((e: any) => e.action === "adminBanProfile");
    expect(ban.detail).toContain("teste");

    const ownerView = await call("adminListAuditLog", { ...ownerAuth(), limit: 50 });
    const walletOwner = ownerView.entries.find((e: any) => e.action === "adminSetWallet");
    expect(walletOwner.detail).toContain("12345");
  });

  test("staff não desbane admin, a si mesmo nem o dono; dono desbane", async () => {
    const staff = await makeProfile({ role: "admin" });
    const bannedAdmin = await makeProfile({ role: "admin", bannedPermanent: 1 });
    expect(await callErr("adminUnbanProfile", {
      callerProfileId: staff.id, sessionToken: staff.token, profileId: bannedAdmin.id,
    })).toContain("Só o dono pode desbanir um admin");
    expect(await callErr("adminUnbanProfile", {
      callerProfileId: staff.id, sessionToken: staff.token, profileId: staff.id,
    })).toContain("própria conta");
    expect(await callErr("adminUnbanProfile", {
      callerProfileId: staff.id, sessionToken: staff.token, profileId: owner.id,
    })).toContain("dono");
    expect((await getProfile(bannedAdmin.id)).bannedPermanent).toBe(1);
    await call("adminUnbanProfile", { ...ownerAuth(), profileId: bannedAdmin.id });
    expect((await getProfile(bannedAdmin.id)).bannedPermanent).toBe(0);
  });
});

// ------------------------------------------------------------------ 7 --
describe("7. verifyAndCreditOrder exige valor exato", () => {
  test("amountCents nulo ou divergente não credita; exato credita", async () => {
    const p = await makeProfile({ gems: 0 });
    const rows = await db
      .insert(schema.purchaseOrders)
      .values({
        profileId: p.id, kind: "gemas", packId: "teste", title: "60 diamantes",
        amountCents: 990, gems: 60, status: "aguardando_pagamento",
        orderNsu: `gg-teste-${randomUUID()}`,
      })
      .returning({ id: schema.purchaseOrders.id });
    const orderId = rows[0]!.id;
    const check = () =>
      call("checkOrderPayment", { profileId: p.id, sessionToken: p.token, orderId });

    privilegedResult = { ok: true, paid: true, amountCents: null, captureMethod: "pix", transactionNsu: "t1", error: "" };
    let res = await check();
    expect(res.credited).toBe(false);
    expect((await getProfile(p.id)).gems).toBe(0);

    privilegedResult = { ...privilegedResult, amountCents: 100 };
    res = await check();
    expect(res.credited).toBe(false);
    expect((await getProfile(p.id)).gems).toBe(0);

    privilegedResult = { ...privilegedResult, amountCents: 990 };
    res = await check();
    expect(res.credited).toBe(true);
    expect((await getProfile(p.id)).gems).toBe(60);
  });
});

// ------------------------------------------------------------------ 8 --
describe("8. watchAd paralelo", () => {
  test("duas chamadas juntas creditam uma view só", async () => {
    const p = await makeProfile();
    const args = {
      profileId: p.id, sessionToken: p.token, nativeAd: true, watchedMs: 6000,
    };
    const results = await Promise.allSettled([call("watchAd", args), call("watchAd", args)]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");
    expect(ok.length).toBe(1);
    expect(failed.length).toBe(1);
    expect((await getProfile(p.id)).adViews).toBe(1);
  });
});

// ------------------------------------------------------------------ 9 --
describe("9. baú/roleta fallback + buyChest estorno", () => {
  async function setSetting(key: string, value: string) {
    await db
      .insert(schema.gameSettings)
      .values({ key, value })
      .onConflictDoUpdate({ target: schema.gameSettings.key, set: { value } });
  }
  const premiumWithChest = (prizes: unknown[]) =>
    JSON.stringify({
      vip: { priceCents: 1490, gemsPrice: 900, days: 30, dailyGems: 15, winBonusPct: 20, extraSpins: 1, payLink: "" },
      starter: { priceCents: 499, compareCents: 1990, coins: 20000, gems: 120, itemId: "cue-neon", payLink: "" },
      chest: { gemsPrice: 150, prizes, dupCoinsRaro: 1500, dupCoinsEpico: 4000, dupGemsLendario: 120 },
    });
  const fragmentsAllInactive = JSON.stringify({
    cues: [
      "cue-frag-bambu", "cue-frag-retro", "cue-frag-tsunami", "cue-frag-vulcao",
      "cue-frag-fenix", "cue-frag-tempestade", "cue-frag-samurai",
      "cue-frag-dragao-celestial", "cue-frag-rei-gg",
    ].map((cueId) => ({ cueId, required: 5, active: false, dupCoins: 250 })),
    onlineDrop: { enabled: true, chancePct: 15, min: 1, max: 3, cueIds: [] },
    mission: { enabled: true, amount: 1, cueIds: [] },
  });

  test("fragmento sem taco elegível paga moedas no baú e na roleta", async () => {
    await setSetting("fragmentsConfig", fragmentsAllInactive);
    await setSetting("premiumShopConfig", premiumWithChest([
      { kind: "fragment", amount: 2, chance: 100 },
    ]));
    await setSetting("rouletteConfig", JSON.stringify({
      prizes: [
        { id: "fragmento-1", kind: "fragment", amount: 1, chance: 100, color: "#a855f7", cueIds: ["cue-frag-bambu"] },
        { id: "moedas-100", kind: "coins", amount: 100, chance: 0, color: "#b97f10" },
      ],
      adLink: "",
    }));
    try {
      const p = await makeProfile({ coins: 1000, chestCount: 1 });
      const chest = await call("openChest", { profileId: p.id, sessionToken: p.token });
      expect(chest.fragment).toBeNull();
      expect(chest.amount).toBe(500); // 2 x 250 fallback
      expect(chest.coins).toBe(1500);
      expect(chest.chestCount).toBe(0);

      await db.insert(schema.rouletteState).values({ profileId: p.id, spins: 1 });
      const spin = await call("spinRoulette", { profileId: p.id, sessionToken: p.token });
      expect(spin.fragment).toBeNull();
      expect(spin.coins).toBe(1750); // +250 fallback
      expect(spin.spins).toBe(0);
    } finally {
      await db.delete(schema.gameSettings).where(eq(schema.gameSettings.key, "fragmentsConfig"));
      await db.delete(schema.gameSettings).where(eq(schema.gameSettings.key, "premiumShopConfig"));
      await db.delete(schema.gameSettings).where(eq(schema.gameSettings.key, "rouletteConfig"));
    }
  });

  test("prêmio amount=0 no baú paga fallback em vez de nada", async () => {
    await setSetting("premiumShopConfig", premiumWithChest([
      { kind: "coins", amount: 0, chance: 100 },
    ]));
    try {
      const p = await makeProfile({ coins: 1000, chestCount: 1 });
      const chest = await call("openChest", { profileId: p.id, sessionToken: p.token });
      expect(chest.amount).toBe(250);
      expect(chest.coins).toBe(1250);
    } finally {
      await db.delete(schema.gameSettings).where(eq(schema.gameSettings.key, "premiumShopConfig"));
    }
  });

  test("buyChest estorna diamantes se o incremento falhar", async () => {
    const p = await makeProfile({ gems: 200, chestCount: 0 });
    await db.run(sql`
      CREATE TRIGGER v490_fail_chest BEFORE UPDATE OF chest_count ON profiles
      WHEN NEW.chest_count > OLD.chest_count
      BEGIN SELECT RAISE(ABORT, 'falha simulada'); END
    `);
    try {
      const err = await callErr("buyChest", { profileId: p.id, sessionToken: p.token });
      expect(err).toContain("devolvidos");
      const after = await getProfile(p.id);
      expect(after.gems).toBe(200); // estornado
      expect(after.chestCount).toBe(0);
    } finally {
      await db.run(sql`DROP TRIGGER IF EXISTS v490_fail_chest`);
    }
    // sem a falha, compra normal continua funcionando
    const ok = await call("buyChest", { profileId: p.id, sessionToken: p.token });
    expect(ok.gems).toBe(50);
    expect(ok.chestCount).toBe(1);
  });
});

// ----------------------------------------------------------------- 10 --
describe("10. mapas efêmeros e hub WebSocket", () => {
  test("mira/frase limpas ao encerrar e por TTL", async () => {
    pruneLiveEphemeralMemory(ctx, Date.now() + 11 * 60_000);
    expect(liveEphemeralCounts(ctx)).toEqual({ aim: 0, phrase: 0 });
    const a = await makeProfile();
    const b = await makeProfile();
    const state = initialLiveState("8ball", 0, Date.now());
    state.ballInHandSeat = null;
    const sessionId = await makeLiveSession(a.id, b.id, { state });
    await call("sendLivePhrase", {
      profileId: a.id, sessionToken: a.token, sessionId, phraseId: "boa-sorte",
    });
    expect(setLiveAimFromSocket(ctx, sessionId, 0, { angle: 0, power: 0.5, cueX: 0, cueZ: 0 })).toBe(true);
    expect(liveEphemeralCounts(ctx)).toEqual({ aim: 1, phrase: 1 });

    // adversário sumiu há muito tempo: poll encerra e limpa os mapas
    const gone = JSON.parse((await getSessionRow(sessionId)).state) as LiveState;
    gone.leftAt[1] = Date.now() - 10 * 60_000;
    await db.update(schema.liveSessions)
      .set({ state: JSON.stringify(gone) })
      .where(eq(schema.liveSessions.id, sessionId));
    const view = await call("getLiveSession", { profileId: a.id, sessionToken: a.token });
    expect(view.session.status).toBe("finished");
    expect(view.session.phrase).toBeNull();
    expect(liveEphemeralCounts(ctx)).toEqual({ aim: 0, phrase: 0 });

    // TTL: entrada velha some na poda
    setLiveAimFromSocket(ctx, sessionId, 0, { angle: 0, power: 0.5, cueX: 0, cueZ: 0 });
    expect(liveEphemeralCounts(ctx).aim).toBe(1);
    pruneLiveEphemeralMemory(ctx, Date.now() + 11 * 60_000);
    expect(liveEphemeralCounts(ctx).aim).toBe(0);
  });

  test("auth duplicada concorrente cria um heartbeat só; close limpa meta", async () => {
    const a = await makeProfile();
    const b = await makeProfile();
    const state = initialLiveState("8ball", 0, Date.now());
    const sessionId = await makeLiveSession(a.id, b.id, { state });
    const hub = new LiveSocketHub(() => ctx);
    const sent: string[] = [];
    const ws: any = {
      data: newLiveSocketData(),
      send: (m: string) => sent.push(m),
      ping: () => {},
      close: () => {},
    };
    const realSetInterval = globalThis.setInterval;
    let intervals = 0;
    globalThis.setInterval = ((...args: any[]) => {
      intervals += 1;
      return (realSetInterval as any)(...args);
    }) as typeof setInterval;
    try {
      const auth = JSON.stringify({
        type: "auth", profileId: a.id, sessionToken: a.token, sessionId,
      });
      await Promise.all([hub.handleMessage(ws, auth), hub.handleMessage(ws, auth)]);
      // re-auth depois de autenticado também não cria outro
      await hub.handleMessage(ws, auth);
    } finally {
      globalThis.setInterval = realSetInterval;
    }
    expect(ws.data.authed).toBe(true);
    expect(intervals).toBe(1);
    expect(hub.socketCount()).toBe(1);
    expect(hub.metaCount()).toBe(1);
    hub.handleClose(ws);
    expect(ws.data.heartbeat).toBeNull();
    expect(hub.socketCount()).toBe(0);
    expect(hub.metaCount()).toBe(0);
  });
});

// ----------------------------------------------------------------- 11 --
describe("11. loadRouletteState concorrente", () => {
  test("primeiros acessos paralelos criam uma linha só, sem erro", async () => {
    const p = await makeProfile();
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        call("getRoulette", { profileId: p.id, sessionToken: p.token }),
      ),
    );
    for (const r of results) expect(r.spins).toBe(0);
    const rows = await db
      .select()
      .from(schema.rouletteState)
      .where(eq(schema.rouletteState.profileId, p.id));
    expect(rows.length).toBe(1);
  });
});

// ------------------------------------------------------------------ 4 --
describe("4. standalone: corpo HTTP em streaming com teto", () => {
  test("chunked gigante recebe 413 sem terminar de enviar; servidor segue vivo", async () => {
    const dataDir = mkdtempSync(join(tmpdir(), "gg-v490-"));
    const port = 21000 + Math.floor(Math.random() * 8000);
    const proc = Bun.spawn(["bun", "run", "server/src/standalone.ts"], {
      cwd: ROOT,
      env: {
        ...process.env,
        PORT: String(port),
        GG_DATA_DIR: dataDir,
        DATABASE_URL: "",
        ADMIN_EMAIL: "dono@exemplo.com",
      },
      stdout: "ignore",
      stderr: "ignore",
    });
    try {
      // espera subir
      let up = false;
      for (let i = 0; i < 100 && !up; i++) {
        try {
          const res = await fetch(`http://127.0.0.1:${port}/healthz`);
          up = res.ok;
        } catch {
          await Bun.sleep(200);
        }
      }
      expect(up).toBe(true);

      // envia >3MiB em chunked SEM o chunk final: se o servidor lesse
      // o corpo inteiro antes de medir, nenhuma resposta viria
      const response = await new Promise<string>((resolve, reject) => {
        const socket = connect(port, "127.0.0.1", () => {
          socket.write(
            "POST /actions HTTP/1.1\r\n" +
              `Host: 127.0.0.1:${port}\r\n` +
              "Content-Type: application/json\r\n" +
              "Transfer-Encoding: chunked\r\n" +
              "Connection: close\r\n\r\n",
          );
          const big = Buffer.alloc(3 * 1024 * 1024 + 4096, "a");
          socket.write(`${big.length.toString(16)}\r\n`);
          socket.write(big);
          socket.write("\r\n");
          // sem chunk 0 final de propósito
        });
        let data = "";
        const timer = setTimeout(() => {
          socket.destroy();
          reject(new Error(`sem resposta 413 em streaming; recebido: ${data.slice(0, 200)}`));
        }, 10_000);
        socket.on("data", (chunk) => {
          data += chunk.toString("utf8");
          if (data.includes("413")) {
            clearTimeout(timer);
            socket.destroy();
            resolve(data);
          }
        });
        socket.on("error", (e) => {
          clearTimeout(timer);
          reject(e);
        });
      });
      expect(response).toContain("413");

      const health = await fetch(`http://127.0.0.1:${port}/healthz`);
      expect(health.ok).toBe(true);
      // corpo normal continua funcionando
      const ok = await fetch(`http://127.0.0.1:${port}/actions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "getStoreOffers", args: {} }),
      });
      expect(ok.status).toBe(200);
    } finally {
      proc.kill();
      await proc.exited.catch(() => {});
      rmSync(dataDir, { recursive: true, force: true });
    }
  }, 30_000);
});
