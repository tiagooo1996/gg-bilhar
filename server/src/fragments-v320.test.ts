// GG Bilhar v3.2 — fragmentos de tacos + Fênix online.
// SQLite em memória com migrations drizzle. Sem rede/live/contas reais.

import { describe, test, expect, beforeAll } from "bun:test";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { and, eq } from "drizzle-orm";
import { Actions, FRAGMENT_CUES, todayKey } from "./actions";
import * as schema from "./schema";
import { buildRack, type LiveState } from "./live";
import type { Ctx } from "@hatch/space-sdk";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OWNER_PIN = "4321";
let db: LibSQLDatabase<typeof schema>;
let ctx: Ctx;
let ownerId = 0;
let ownerToken = "";
let profileSeq = 0;

type Handler = (ctx: Ctx, args: Record<string, unknown>) => Promise<unknown>;
function action(name: string): { handler: Handler } {
  const entry = (Actions as unknown as Record<string, { handler: Handler }>)[name];
  if (!entry) throw new Error(`ação desconhecida no teste: ${name}`);
  return entry;
}
async function call(name: string, args: Record<string, unknown>): Promise<any> {
  return action(name).handler(ctx, args);
}
async function callErr(name: string, args: Record<string, unknown>): Promise<string> {
  try {
    await call(name, args);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  throw new Error(`${name} deveria ter falhado`);
}
function adminAuth() {
  return { callerProfileId: ownerId, sessionToken: ownerToken, pin: OWNER_PIN };
}
async function makeProfile(opts?: { coins?: number; gems?: number }): Promise<number> {
  profileSeq += 1;
  const n = profileSeq;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db.insert(schema.profiles).values({
    name: `Frag${n}`,
    email: `frag${n}@exemplo.com`,
    passwordHash,
    coins: opts?.coins ?? 10000,
    gems: opts?.gems ?? 0,
  }).returning({ id: schema.profiles.id });
  return rows[0]!.id;
}
async function getProfile(id: number) {
  const rows = await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1);
  return rows[0]!;
}
async function login(id: number): Promise<string> {
  const row = await getProfile(id);
  const res = await call("loginProfile", { email: row.email, password: "senha123" });
  return res.sessionToken as string;
}
async function fragState(id: number, token: string): Promise<any[]> {
  const res = await call("getFragments", { profileId: id, sessionToken: token });
  return res.cues as any[];
}
function cueOf(cues: any[], cueId: string): any {
  const cue = cues.find((c) => c.cueId === cueId);
  if (!cue) throw new Error(`taco ausente: ${cueId}`);
  return cue;
}
function defaultFragmentsConfig(): any {
  return {
    cues: FRAGMENT_CUES.map((c) => ({ cueId: c.cueId, required: c.required, active: true, dupCoins: c.dupCoins })),
    onlineDrop: { enabled: true, chancePct: 15, min: 1, max: 3, cueIds: FRAGMENT_CUES.map((c) => c.cueId) },
    mission: { enabled: true, amount: 1, cueIds: FRAGMENT_CUES.map((c) => c.cueId) },
  };
}
async function setFragments(mutator: (cfg: any) => void): Promise<any> {
  const cfg = defaultFragmentsConfig();
  mutator(cfg);
  await call("adminUpdateFragments", { ...adminAuth(), config: cfg });
  return cfg;
}
async function resetFragments(): Promise<void> {
  await call("adminUpdateFragments", { ...adminAuth(), config: defaultFragmentsConfig() });
}
async function giveFragments(profileId: number, cueId: string, amount: number): Promise<void> {
  await db.insert(schema.cueFragments).values({ profileId, cueId, amount, updatedAt: Date.now() })
    .onConflictDoUpdate({
      target: [schema.cueFragments.profileId, schema.cueFragments.cueId],
      set: { amount, updatedAt: Date.now() },
    });
}
async function inventoryCount(profileId: number, itemId: string): Promise<number> {
  const rows = await db.select().from(schema.inventory).where(
    and(eq(schema.inventory.profileId, profileId), eq(schema.inventory.itemId, itemId)),
  );
  return rows.length;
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
    blobs: { put: async () => {}, getUrl: async (key: string) => `/blobs/${key}`, delete: async () => {}, head: async () => null, list: async () => [] },
    executePrivileged: (async () => { throw new Error("privileged indisponível nos testes"); }) as Ctx["executePrivileged"],
    invalidateQueries: () => {},
    emit: () => {},
    agent: {}, inference: {}, tool: {},
  } as unknown as Ctx;
  ownerId = await makeProfile();
  ownerToken = await login(ownerId);
  await call("adminChangePin", { ...adminAuth(), pin: "1234", newPin: OWNER_PIN });
});

describe("fragmentos v3.2 — base, sessão e não-vendável", () => {
  test("padrões 5/5/12/12/40/40/40/100/100 e drop online 15% 1–3", async () => {
    const res = await call("adminGetFragments", adminAuth());
    expect(res.cues.map((c: any) => c.required)).toEqual([5, 5, 12, 12, 40, 40, 40, 100, 100]);
    expect(res.onlineDrop).toMatchObject({ enabled: true, chancePct: 15, min: 1, max: 3 });
    const id = await makeProfile();
    const token = await login(id);
    const cues = await fragState(id, token);
    expect(cues).toHaveLength(9);
    expect(cues.every((c) => c.amount === 0 && !c.owned && !c.canForge)).toBe(true);
  });

  test("sem sessão: getFragments e forgeCue recusam", async () => {
    const id = await makeProfile();
    expect(await callErr("getFragments", { profileId: id })).toMatch(/sessão|login|autent/i);
    expect(await callErr("forgeCue", { profileId: id, cueId: "cue-frag-bambu" })).toMatch(/sessão|login|autent/i);
    expect(await callErr("getFragments", { profileId: id, sessionToken: "token-inventado" })).toMatch(/sessão|login|autent/i);
  });

  test("taco de fragmentos não é vendável por moedas nem diamantes", async () => {
    const id = await makeProfile({ coins: 999999, gems: 999999 });
    const token = await login(id);
    const err = await callErr("buyItem", { profileId: id, sessionToken: token, itemId: "cue-frag-rei-gg" });
    expect(err).toMatch(/fragmento/i);
    expect(await inventoryCount(id, "cue-frag-rei-gg")).toBe(0);
  });

  test("Admin edita valendo na hora; staff é bloqueado no servidor", async () => {
    const staffId = await makeProfile();
    const staffToken = await login(staffId);
    await call("adminSetRole", { ...adminAuth(), profileId: staffId, role: "admin" });
    expect(await callErr("adminGetFragments", { callerProfileId: staffId, sessionToken: staffToken, pin: OWNER_PIN })).toMatch(/dono|permiss|admin/i);
    expect(await callErr("adminUpdateFragments", { callerProfileId: staffId, sessionToken: staffToken, pin: OWNER_PIN, config: defaultFragmentsConfig() })).toMatch(/dono|permiss|admin/i);

    await setFragments((cfg) => {
      const bambu = cfg.cues.find((c: any) => c.cueId === "cue-frag-bambu");
      bambu.required = 2;
      bambu.dupCoins = 333;
      cfg.onlineDrop.chancePct = 25;
    });
    const id = await makeProfile();
    const token = await login(id);
    expect(cueOf(await fragState(id, token), "cue-frag-bambu")).toMatchObject({ required: 2, dupCoins: 333 });
    const admin = await call("adminGetFragments", adminAuth());
    expect(admin.onlineDrop.chancePct).toBe(25);
    await resetFragments();
  });

  test("config inválida de drop (min > max) é recusada", async () => {
    const cfg = defaultFragmentsConfig();
    cfg.onlineDrop.min = 3;
    cfg.onlineDrop.max = 1;
    expect(await callErr("adminUpdateFragments", { ...adminAuth(), config: cfg })).toMatch(/mín|máx|quantidade|drop/i);
  });
});

describe("fragmentos v3.2 — fontes server-authoritative", () => {
  test("roleta: prêmio de fragmento credita e jogador não vê chance/cueIds", async () => {
    await resetFragments();
    await call("adminUpdateRoulette", {
      ...adminAuth(),
      prizes: [
        { id: "fragmento-1", kind: "fragment", amount: 2, chance: 100, color: "#a855f7", cueIds: ["cue-frag-bambu"] },
        { id: "moedas-100", kind: "coins", amount: 100, chance: 0, color: "#f5c542" },
      ],
      adLink: "",
    });
    const id = await makeProfile();
    const token = await login(id);
    const pub = await call("getRoulette", { profileId: id, sessionToken: token });
    const fragPrize = pub.prizes.find((p: any) => p.kind === "fragment");
    expect(fragPrize).toBeTruthy();
    expect("chance" in fragPrize).toBe(false);
    expect("cueIds" in fragPrize).toBe(false);
    await db.insert(schema.rouletteState).values({ profileId: id, spins: 1, lastSpinAt: 0 })
      .onConflictDoUpdate({ target: schema.rouletteState.profileId, set: { spins: 1, lastSpinAt: 0 } });
    const spin = await call("spinRoulette", { profileId: id, sessionToken: token });
    expect(spin.fragment).toMatchObject({ cueId: "cue-frag-bambu", amount: 2, progress: 2, required: 5, convertedCoins: 0, owned: false, canForge: false });
    expect(cueOf(await fragState(id, token), "cue-frag-bambu").amount).toBe(2);
  });

  test("Admin da roleta recusa fragmento sem taco ou com taco desconhecido", async () => {
    const base = { ...adminAuth(), adLink: "" };
    expect(await callErr("adminUpdateRoulette", {
      ...base,
      prizes: [
        { id: "fragmento-1", kind: "fragment", amount: 1, chance: 50, color: "#a855f7", cueIds: [] },
        { id: "moedas-100", kind: "coins", amount: 100, chance: 50, color: "#f5c542" },
      ],
    })).toMatch(/taco|fragmento/i);
    expect(await callErr("adminUpdateRoulette", {
      ...base,
      prizes: [
        { id: "fragmento-1", kind: "fragment", amount: 1, chance: 50, color: "#a855f7", cueIds: ["cue-inventado"] },
        { id: "moedas-100", kind: "coins", amount: 100, chance: 50, color: "#f5c542" },
      ],
    })).toMatch(/taco|fragmento|inválid/i);
  });

  test("baú GG: fragmento de taco já possuído converte em moedas com aviso", async () => {
    await setFragments((cfg) => {
      for (const cue of cfg.cues) cue.active = cue.cueId === "cue-frag-bambu";
    });
    const settings = await call("adminGetSettings", adminAuth());
    const premium = structuredClone(settings.premiumConfig);
    premium.chest.prizes = [{ kind: "fragment", amount: 3, chance: 100 }];
    await call("adminUpdatePremiumShop", { ...adminAuth(), config: premium });
    const id = await makeProfile({ coins: 0 });
    const token = await login(id);
    await db.insert(schema.inventory).values({ profileId: id, itemId: "cue-frag-bambu" });
    await call("adminGrantChest", { ...adminAuth(), profileId: id, quantity: 1 });
    const opened = await call("openChest", { profileId: id, sessionToken: token });
    expect(opened.fragment).toMatchObject({ cueId: "cue-frag-bambu", amount: 3, convertedCoins: 750, owned: true });
    expect(opened.prizeLabel).toMatch(/fragmento/i);
    expect((await getProfile(id)).coins).toBe(750);
    await resetFragments();
  });

  test("missão diária credita fragmento sorteado no servidor", async () => {
    await setFragments((cfg) => {
      cfg.mission = { enabled: true, amount: 2, cueIds: ["cue-frag-retro"] };
    });
    const id = await makeProfile();
    const token = await login(id);
    await db.insert(schema.missionProgress).values({
      profileId: id, missionId: "daily-play-1", periodKey: todayKey(), progress: 1, claimed: 0,
    });
    const claimed = await call("claimMission", { profileId: id, sessionToken: token, missionId: "daily-play-1" });
    expect(claimed.fragment).toMatchObject({ cueId: "cue-frag-retro", amount: 2, progress: 2, required: 5 });
    await resetFragments();
  });

  test("missão de evento: taco fixo e sorteio entre participantes", async () => {
    const before = await call("adminGetEvents", adminAuth());
    const original = structuredClone(before.events.find((e: any) => e.id === before.activeEventId) ?? before.events[0]);
    const event = structuredClone(original);
    event.enabled = true;
    event.startsAt = Date.now() - 60_000;
    event.endsAt = Date.now() + 86_400_000;
    event.missions[0] = { ...event.missions[0], target: 1, rewardCoins: 0, rewardGems: 0, rewardFragments: 2, fragmentCueId: "cue-frag-tsunami" };
    event.missions[1] = { ...event.missions[1], target: 1, rewardCoins: 0, rewardGems: 0, rewardFragments: 1 };
    delete event.missions[1].fragmentCueId;
    await setFragments((cfg) => {
      for (const cue of cfg.cues) cue.active = cue.cueId === "cue-frag-vulcao";
    });
    try {
      await call("adminSaveEvent", { ...adminAuth(), event });
      const id = await makeProfile();
      const token = await login(id);
      const missionIds = event.id === "natal-2026"
        ? ["natal-jogar", "natal-encaixapar"]
        : ["evento-jogar", "evento-encaixapar"];
      for (const missionId of missionIds) {
        await db.insert(schema.missionProgress).values({
          profileId: id, missionId, periodKey: event.id, progress: 1, claimed: 0,
        });
      }
      const fixed = await call("claimChristmasMission", { profileId: id, sessionToken: token, missionId: missionIds[0] });
      expect(fixed.fragment).toMatchObject({ cueId: "cue-frag-tsunami", amount: 2, progress: 2, required: 12 });
      const random = await call("claimChristmasMission", { profileId: id, sessionToken: token, missionId: missionIds[1] });
      expect(random.fragment).toMatchObject({ cueId: "cue-frag-vulcao", amount: 1, progress: 1, required: 12 });
    } finally {
      await call("adminSaveEvent", { ...adminAuth(), event: original });
      await resetFragments();
    }
  });

  test("partida contra IA não dropa fragmento", async () => {
    await setFragments((cfg) => {
      cfg.onlineDrop = { enabled: true, chancePct: 100, min: 3, max: 3, cueIds: ["cue-frag-samurai"] };
      cfg.mission.enabled = false;
    });
    const id = await makeProfile();
    const token = await login(id);
    await call("recordMatch", {
      profileId: id, sessionToken: token, mode: "8ball", won: true, difficulty: "dificil",
      ballsPotted: 8,
      shots: [
        { angle: 0, power: 0.5, spinX: 0, spinY: 0 },
        { angle: 0.2, power: 0.6, spinX: 0, spinY: 0 },
        { angle: -0.2, power: 0.4, spinX: 0, spinY: 0 },
      ],
    });
    expect((await fragState(id, token)).every((c) => c.amount === 0)).toBe(true);
    await resetFragments();
  });
});

describe("fragmentos v3.2 — forjar", () => {
  test("forjar entrega uma vez só, sobra converte e corrida não duplica", async () => {
    await resetFragments();
    const id = await makeProfile({ coins: 1000 });
    const token = await login(id);
    await giveFragments(id, "cue-frag-bambu", 7);
    const results = await Promise.allSettled([
      call("forgeCue", { profileId: id, sessionToken: token, cueId: "cue-frag-bambu" }),
      call("forgeCue", { profileId: id, sessionToken: token, cueId: "cue-frag-bambu" }),
    ]);
    const fulfilled = results.filter((r) => r.status === "fulfilled") as PromiseFulfilledResult<any>[];
    const rejected = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(fulfilled[0]!.value).toMatchObject({ cueId: "cue-frag-bambu", convertedCoins: 500, remaining: 0 });
    expect(await inventoryCount(id, "cue-frag-bambu")).toBe(1);
    expect((await getProfile(id)).coins).toBe(1500);
    expect(cueOf(await fragState(id, token), "cue-frag-bambu")).toMatchObject({ amount: 0, owned: true, canForge: false });
    expect(await callErr("forgeCue", { profileId: id, sessionToken: token, cueId: "cue-frag-bambu" })).toMatch(/já possui|inventário/i);
  });

  test("forjar sem saldo suficiente recusa sem debitar", async () => {
    const id = await makeProfile();
    const token = await login(id);
    await giveFragments(id, "cue-frag-rei-gg", 37);
    expect(await callErr("forgeCue", { profileId: id, sessionToken: token, cueId: "cue-frag-rei-gg" })).toMatch(/37.*100|faltam/i);
    expect(cueOf(await fragState(id, token), "cue-frag-rei-gg").amount).toBe(37);
    expect(await inventoryCount(id, "cue-frag-rei-gg")).toBe(0);
  });
});

// ---------------------------------------------------------- online helpers --

const SHOT_PARAMS = { angle: 0, power: 0.5, spinX: 0, spinY: 0, speedFactor: 1 };

async function pairedPair(): Promise<{ a: number; b: number; tokenA: string; tokenB: string; sessionId: number }> {
  const a = await makeProfile();
  const b = await makeProfile();
  const tokenA = await login(a);
  const tokenB = await login(b);
  await call("joinMatchmaking", { profileId: a, sessionToken: tokenA, mode: "8ball" });
  const joined = await call("joinMatchmaking", { profileId: b, sessionToken: tokenB, mode: "8ball" });
  expect(joined.status).toBe("matched");
  const ensured = await call("ensureLiveSession", { profileId: a, sessionToken: tokenA, opponentProfileId: b, mode: "8ball" });
  expect(ensured.session.status).toBe("playing");
  expect(ensured.session.turnProfileId).toBe(a);
  await call("confirmLivePlacement", {
    profileId: a, sessionToken: tokenA, sessionId: ensured.session.sessionId,
    baseVersion: ensured.session.version, x: -0.6, z: 0,
  });
  return { a, b, tokenA, tokenB, sessionId: ensured.session.sessionId };
}

async function mutateLiveState(sessionId: number, turnProfileId: number, mutator: (state: LiveState) => void): Promise<number> {
  const rows = await db.select().from(schema.liveSessions).where(eq(schema.liveSessions.id, sessionId)).limit(1);
  const row = rows[0]!;
  const state = JSON.parse(row.state) as LiveState;
  mutator(state);
  state.lastSeen = [Date.now(), Date.now()];
  await db.update(schema.liveSessions).set({
    state: JSON.stringify(state),
    turnProfileId,
    turnDeadlineMs: Date.now() + 45_000,
    updatedAt: new Date(),
  }).where(eq(schema.liveSessions.id, sessionId));
  return row.version;
}

function endgameState(state: LiveState, ownRemaining: number[] = []): void {
  const rack = buildRack("8ball");
  state.balls = rack.map((b) => {
    if (b.n === 0) return { ...b, x: -0.5, z: 0.1, active: true };
    if (b.n === 8 || ownRemaining.includes(b.n) || b.n === 9) return { ...b, active: true };
    return { ...b, active: false };
  });
  state.groups = ["solids", "stripes"];
  state.pottedBy = [[1, 2, 3, 4, 5, 6, 7].filter((n) => !ownRemaining.includes(n)), [10, 11, 12, 13, 14, 15]];
  state.turnSeat = 0;
  state.ballInHandSeat = null;
  state.winnerSeat = null;
  state.shotCount = 4;
  state.aim = null;
  state.shotInFlight = null;
}

function potEightResult(ownRemaining: number[] = []): any {
  const rack = buildRack("8ball");
  return {
    potted: [8],
    cuePotted: false,
    firstHit: 8,
    anyHit: true,
    railAfterHit: true,
    balls: rack.map((b) => {
      if (b.n === 0) return { ...b, x: -0.4, z: 0.1, active: true };
      if (ownRemaining.includes(b.n) || b.n === 9) return { ...b, active: true };
      return { ...b, active: false };
    }),
  };
}

describe("fragmentos v3.2 — drop online e Fênix", () => {
  test("vitória online contra jogador real dropa; perdedor não recebe", async () => {
    await setFragments((cfg) => {
      cfg.onlineDrop = { enabled: true, chancePct: 100, min: 2, max: 2, cueIds: ["cue-frag-samurai"] };
      cfg.mission.enabled = false;
    });
    const pair = await pairedPair();
    const version = await mutateLiveState(pair.sessionId, pair.a, (state) => endgameState(state));
    const submitted = await call("submitLiveShot", {
      profileId: pair.a, sessionToken: pair.tokenA, sessionId: pair.sessionId, baseVersion: version,
      shot: SHOT_PARAMS, result: potEightResult(), shotStartedAt: Date.now(),
    });
    expect(submitted.session.status).toBe("finished");
    expect(submitted.session.winnerSeat).toBe(0);
    expect(submitted.session.myRewards.fragment).toMatchObject({ cueId: "cue-frag-samurai", amount: 2, progress: 2, required: 40 });
    const loser = await call("getLiveSession", { profileId: pair.b, sessionToken: pair.tokenB });
    expect(loser.session.myRewards.fragment).toBeNull();
    expect(cueOf(await fragState(pair.a, pair.tokenA), "cue-frag-samurai").amount).toBe(2);
    expect(cueOf(await fragState(pair.b, pair.tokenB), "cue-frag-samurai").amount).toBe(0);
    await resetFragments();
  });

  test("Fênix equipada salva da 8 cedo uma vez; segunda vez perde", async () => {
    await resetFragments();
    const pair = await pairedPair();
    await db.update(schema.profiles).set({ equippedCue: "cue-frag-fenix" }).where(eq(schema.profiles.id, pair.a));
    let version = await mutateLiveState(pair.sessionId, pair.a, (state) => endgameState(state, [7]));
    const saved = await call("submitLiveShot", {
      profileId: pair.a, sessionToken: pair.tokenA, sessionId: pair.sessionId, baseVersion: version,
      shot: { ...SHOT_PARAMS, fenixArmed: true }, result: potEightResult([7]), shotStartedAt: Date.now(),
    });
    expect(saved.session.status).toBe("playing");
    expect(saved.session.winnerSeat).toBeNull();
    expect(saved.session.ballInHandSeat).toBe(1);
    expect(saved.session.foulMessage).toMatch(/Fênix/);
    expect(saved.session.balls.find((b: any) => b.n === 8).active).toBe(true);

    await call("confirmLivePlacement", {
      profileId: pair.b, sessionToken: pair.tokenB, sessionId: pair.sessionId,
      baseVersion: saved.session.version, x: -0.6, z: 0,
    });
    const afterPlacement = await call("getLiveSession", { profileId: pair.b, sessionToken: pair.tokenB });
    const missBalls = afterPlacement.session.balls.map((b: any) => b.n === 0 ? { ...b, x: -0.5, z: 0.1 } : b);
    const missed = await call("submitLiveShot", {
      profileId: pair.b, sessionToken: pair.tokenB, sessionId: pair.sessionId,
      baseVersion: afterPlacement.session.version,
      shot: SHOT_PARAMS,
      result: { potted: [], cuePotted: false, firstHit: 9, anyHit: true, railAfterHit: true, balls: missBalls },
      shotStartedAt: Date.now(),
    });
    expect(missed.session.turnSeat).toBe(0);

    version = await mutateLiveState(pair.sessionId, pair.a, (state) => {
      endgameState(state, [7]);
      state.shotCount = 7;
      state.fenixUsed = [true, false];
    });
    const second = await call("submitLiveShot", {
      profileId: pair.a, sessionToken: pair.tokenA, sessionId: pair.sessionId, baseVersion: version,
      shot: { ...SHOT_PARAMS, fenixArmed: true }, result: potEightResult([7]), shotStartedAt: Date.now(),
    });
    expect(second.session.status).toBe("finished");
    expect(second.session.winnerSeat).toBe(1);
  });

  test("fenixArmed sem Taco Fênix equipado não salva", async () => {
    const pair = await pairedPair();
    const version = await mutateLiveState(pair.sessionId, pair.a, (state) => endgameState(state, [7]));
    const submitted = await call("submitLiveShot", {
      profileId: pair.a, sessionToken: pair.tokenA, sessionId: pair.sessionId, baseVersion: version,
      shot: { ...SHOT_PARAMS, fenixArmed: true }, result: potEightResult([7]), shotStartedAt: Date.now(),
    });
    expect(submitted.session.status).toBe("finished");
    expect(submitted.session.winnerSeat).toBe(1);
  });
});
