// GG Bilhar — testes da v2.79 (central de eventos, limpeza de contas
// de teste e mira online em memória).
//
//  1. Eventos: a config legada do Natal vira o evento ativo
//     "natal-2026" sem perder nada; criar/trocar evento funciona;
//     presente do evento novo paga uma vez e não mistura com o
//     marcador do Natal; staff não mexe em eventos.
//  2. Limpeza: prévia classifica manter/teste/duvidosa; a execução
//     apaga só as de teste (com amigos/mensagens/sessões), mantém
//     dono/Roberto/Mariele e a duvidosa; staff não executa.
//  3. Lag: liveAim responde só { ok: true }, não grava a mira no
//     banco e o adversário enxerga a mira pelo getLiveSession.
// Roda contra SQLite em memória com as migrations de drizzle/.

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

function action(name: string): { handler: Handler } {
  const entry = (Actions as unknown as Record<string, { handler: Handler }>)[name];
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

let seq = 0;
async function makeProfile(name: string, opts?: { role?: string; matches?: number; wins?: number; level?: number }): Promise<number> {
  seq += 1;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db
    .insert(schema.profiles)
    .values({
      name,
      email: `v279-${seq}@exemplo.com`,
      passwordHash,
      coins: 5000,
      gems: 0,
      role: opts?.role ?? "player",
      matches: opts?.matches ?? 0,
      wins: opts?.wins ?? 0,
      level: opts?.level ?? 1,
    })
    .returning({ id: schema.profiles.id });
  return rows[0]!.id;
}

async function login(id: number): Promise<string> {
  const rows = await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1);
  const res = (await call("loginProfile", { email: rows[0]!.email, password: "senha123" })) as { sessionToken: string };
  return res.sessionToken;
}

async function coinsOf(id: number): Promise<number> {
  const rows = await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1);
  return rows[0]!.coins;
}

let ownerId = 0;
let ownerToken = "";
let robertoId = 0;
let robertoToken = "";
let marieleId = 0;
let marieleToken = "";
let smokeId = 0;

const ownerAuth = () => ({ callerProfileId: ownerId, sessionToken: ownerToken, pin: "4321" });

beforeAll(async () => {
  const libsql = createClient({ url: ":memory:" });
  db = drizzle(libsql, { schema });
  await migrate(db, { migrationsFolder: join(ROOT, "drizzle") });
  ctx = {
    slug: "gg-bilhar",
    invocationId: randomUUID(),
    spaceDir: ROOT,
    db: () => db,
    invalidateQueries: () => {},
  } as unknown as Ctx;

  // config legada do Natal (como está ao vivo antes da v2.79)
  const now = Date.now();
  const legacy = {
    enabled: true,
    startsAt: now - 60_000,
    endsAt: now + 14 * 24 * 60 * 60 * 1000,
    giftCoins: 400,
    giftGems: 5,
    giftGemDays: [24, 25, 26],
    missions: [
      { target: 5, rewardCoins: 600, rewardGems: 0 },
      { target: 25, rewardCoins: 900, rewardGems: 0 },
      { target: 3, rewardCoins: 0, rewardGems: 15 },
      { target: 10, rewardCoins: 1000, rewardGems: 0, itemId: "skin-rena-noel" },
    ],
  };
  await db.insert(schema.gameSettings).values({ key: "christmasConfig", value: JSON.stringify(legacy) });

  ownerId = await makeProfile("ADMIN GG", { matches: 20, wins: 10, level: 3 });
  robertoId = await makeProfile("Roberto", { role: "admin", matches: 19, wins: 14, level: 3 });
  marieleId = await makeProfile("Maridill", { matches: 3, wins: 2 });
  smokeId = await makeProfile("SmokeV279");
  await makeProfile("GsErr-abc123");
  await makeProfile("JogadorDeVerdade");
  await makeProfile("SmokeComPartida", { matches: 2 });
  ownerToken = await login(ownerId);
  // PIN de fábrica bloqueia ações de dono: troca já no setup
  await call("adminChangePin", { callerProfileId: ownerId, sessionToken: ownerToken, pin: "1234", newPin: "4321" });
  robertoToken = await login(robertoId);
  marieleToken = await login(marieleId);
});

describe("Central de eventos (v2.79)", () => {
  test("Natal legado vira o evento ativo intacto", async () => {
    const res = (await call("adminGetEvents", ownerAuth())) as {
      activeEventId: string;
      events: Array<{ id: string; name: string; theme: string; giftCoins: number; missions: unknown[] }>;
    };
    expect(res.activeEventId).toBe("natal-2026");
    expect(res.events).toHaveLength(1);
    expect(res.events[0]!.theme).toBe("natal");
    expect(res.events[0]!.giftCoins).toBe(400);
    expect(res.events[0]!.missions).toHaveLength(4);
    const state = (await call("getState", { profileId: marieleId, callerProfileId: marieleId, sessionToken: marieleToken })) as {
      christmas: { id: string; name: string; theme: string; active: boolean };
    };
    expect(state.christmas.id).toBe("natal-2026");
    expect(state.christmas.theme).toBe("natal");
    expect(state.christmas.active).toBe(true);
  });

  test("criar Ano Novo, tornar ativo, presente paga uma vez e não mistura com o Natal", async () => {
    const now = Date.now();
    const event = {
      id: "ano-novo-teste",
      name: "Evento de Ano Novo GG",
      nameEn: "GG New Year Event",
      theme: "padrao",
      enabled: true,
      startsAt: now - 60_000,
      endsAt: now + 7 * 24 * 60 * 60 * 1000,
      giftCoins: 500,
      giftGems: 0,
      giftGemDays: [],
      missions: [
        { target: 5, rewardCoins: 600, rewardGems: 0 },
        { target: 25, rewardCoins: 900, rewardGems: 0 },
        { target: 3, rewardCoins: 0, rewardGems: 15 },
        { target: 10, rewardCoins: 1000, rewardGems: 0 },
      ],
    };
    await call("adminSaveEvent", { ...ownerAuth(), event });
    const active = (await call("adminSetActiveEvent", { ...ownerAuth(), eventId: "ano-novo-teste" })) as {
      activeEventId: string;
      events: unknown[];
    };
    expect(active.activeEventId).toBe("ano-novo-teste");
    expect(active.events).toHaveLength(2);

    const state = (await call("getState", { profileId: marieleId, callerProfileId: marieleId, sessionToken: marieleToken })) as {
      christmas: { name: string; theme: string; active: boolean; giftCoins: number };
    };
    expect(state.christmas.name).toBe("Evento de Ano Novo GG");
    expect(state.christmas.theme).toBe("padrao");
    expect(state.christmas.giftCoins).toBe(500);

    const before = await coinsOf(marieleId);
    await call("claimChristmasGift", { profileId: marieleId, sessionToken: marieleToken });
    expect(await coinsOf(marieleId)).toBe(before + 500);
    const err = await callErr("claimChristmasGift", { profileId: marieleId, sessionToken: marieleToken });
    expect(err.message).toContain("já resgatou");
    expect(await coinsOf(marieleId)).toBe(before + 500);

    // volta o Natal: o presente do Natal é outro marcador, paga normal
    await call("adminSetActiveEvent", { ...ownerAuth(), eventId: "natal-2026" });
    await call("claimChristmasGift", { profileId: marieleId, sessionToken: marieleToken });
    expect(await coinsOf(marieleId)).toBe(before + 500 + 400);
  });

  test("staff não mexe em eventos", async () => {
    const err = await callErr("adminGetEvents", { callerProfileId: robertoId, sessionToken: robertoToken });
    expect(err.message.length).toBeGreaterThan(0);
    const err2 = await callErr("adminSetActiveEvent", {
      callerProfileId: robertoId,
      sessionToken: robertoToken,
      eventId: "natal-2026",
    });
    expect(err2.message.length).toBeGreaterThan(0);
  });
});

describe("Limpeza de contas de teste (v2.79)", () => {
  test("prévia classifica manter/teste/duvidosa sem apagar nada", async () => {
    const preview = (await call("adminPreviewTestCleanup", ownerAuth())) as {
      keep: Array<{ name: string }>;
      test: Array<{ name: string }>;
      doubtful: Array<{ name: string }>;
    };
    expect(preview.keep.map((x) => x.name).sort()).toEqual(["ADMIN GG", "Maridill", "Roberto"]);
    expect(preview.test.map((x) => x.name).sort()).toEqual(["GsErr-abc123", "SmokeV279"]);
    // nome de jogador e conta de teste COM partidas ficam duvidosas
    expect(preview.doubtful.map((x) => x.name).sort()).toEqual(["JogadorDeVerdade", "SmokeComPartida"]);
  });

  test("execução apaga só as de teste, com amigos/mensagens, e mantém os três", async () => {
    await db.insert(schema.friends).values({ profileId: marieleId, friendProfileId: smokeId });
    await db.insert(schema.friends).values({ profileId: smokeId, friendProfileId: marieleId });
    await db.insert(schema.friendMessages).values({ senderProfileId: smokeId, recipientProfileId: marieleId, body: "oi", createdAt: Date.now() });

    const res = (await call("adminRunTestCleanup", ownerAuth())) as {
      deletedCount: number;
      keepNames: string[];
      doubtfulNames: string[];
    };
    expect(res.deletedCount).toBe(2);
    expect(res.keepNames.sort()).toEqual(["ADMIN GG", "Maridill", "Roberto"]);
    expect(res.doubtfulNames.sort()).toEqual(["JogadorDeVerdade", "SmokeComPartida"]);

    const smoke = await db.select().from(schema.profiles).where(eq(schema.profiles.id, smokeId)).limit(1);
    expect(smoke[0]!.deleted).toBe(1);
    expect(smoke[0]!.email ?? "").toBe("");
    const friendsLeft = await db.select().from(schema.friends).where(eq(schema.friends.friendProfileId, smokeId));
    expect(friendsLeft).toHaveLength(0);
    const msgsLeft = await db.select().from(schema.friendMessages).where(eq(schema.friendMessages.senderProfileId, smokeId));
    expect(msgsLeft).toHaveLength(0);

    // os três intactos e logando
    for (const id of [ownerId, robertoId, marieleId]) {
      const row = await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1);
      expect(row[0]!.deleted).toBe(0);
    }
    const players = (await call("listPlayers", {})) as { players: Array<{ name: string }> };
    const names = players.players.map((p) => p.name);
    expect(names).not.toContain("SmokeV279");
    expect(names).toContain("Maridill");
    expect(names).toContain("Roberto");
  });

  test("staff não executa a limpeza", async () => {
    const err = await callErr("adminRunTestCleanup", { callerProfileId: robertoId, sessionToken: robertoToken });
    expect(err.message.length).toBeGreaterThan(0);
    const err2 = await callErr("adminPreviewTestCleanup", { callerProfileId: robertoId, sessionToken: robertoToken });
    expect(err2.message.length).toBeGreaterThan(0);
  });
});

describe("Mira online em memória (v2.79)", () => {
  test("liveAim responde { ok: true }, não grava no banco e o adversário vê a mira", async () => {
    const a = await makeProfile("JogadorA279", { matches: 1 });
    const b = await makeProfile("JogadorB279", { matches: 1 });
    const tokenA = await login(a);
    const tokenB = await login(b);
    await call("joinMatchmaking", { profileId: a, sessionToken: tokenA, mode: "8ball" });
    const joined = (await call("joinMatchmaking", { profileId: b, sessionToken: tokenB, mode: "8ball" })) as {
      sessionId?: number;
      matched?: boolean;
    };
    const sessionId = joined.sessionId;
    expect(sessionId).toBeGreaterThan(0);

    type View = { session: { turn: number; aim: { angle: number; power: number } | null; yourSeat: number } };
    const viewA = (await call("getLiveSession", { profileId: a, sessionId, sessionToken: tokenA })) as View;
    const turnIsA = viewA.session.turn === viewA.session.yourSeat;
    const turnId = turnIsA ? a : b;
    const turnToken = turnIsA ? tokenA : tokenB;
    const otherId = turnIsA ? b : a;
    const otherToken = turnIsA ? tokenB : tokenA;

    const res = (await call("liveAim", {
      profileId: turnId,
      sessionId,
      sessionToken: turnToken,
      angle: 1.25,
      power: 0.4,
      cueX: 0.05,
      cueZ: 0.4,
    })) as Record<string, unknown>;
    expect(res).toEqual({ ok: true });

    // nada gravado no banco: a mira vive só na memória do servidor
    const rows = await db.select().from(schema.liveSessions).where(eq(schema.liveSessions.id, sessionId!)).limit(1);
    const stored = JSON.parse(rows[0]!.state) as { aim: unknown };
    expect(stored.aim).toBeNull();

    const viewOther = (await call("getLiveSession", {
      profileId: otherId,
      sessionId,
      sessionToken: otherToken,
    })) as View;
    expect(viewOther.session.aim?.angle).toBeCloseTo(1.25);
    expect(viewOther.session.aim?.power).toBeCloseTo(0.4);
  });
});
