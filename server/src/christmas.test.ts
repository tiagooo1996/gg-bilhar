// GG Bilhar — testes do Evento de Natal GG (v2.72).
//
// Cobrem o evento autoritativo no servidor:
//  1. presente diário paga uma vez; o segundo resgate no mesmo dia é
//     recusado e o saldo não muda (marcador único em ad_claims);
//  2. nos dias configurados o presente também paga diamantes;
//  3. partida aceita alimenta o progresso das missões (jogar,
//     encaçapar, vencer) — e vitória contra a IA não conta na
//     missão online;
//  4. missão concluída paga uma vez e entrega a skin exclusiva
//     Rena do Noel no inventário; segundo resgate é recusado;
//  5. evento expirado/desligado não paga presente nem missão, o
//     getState mostra active=false e a compra de item de Natal é
//     recusada;
//  6. durante o evento o item de Natal é comprável e a skin
//     exclusiva nunca está à venda (rewardOnly).
// Roda contra um SQLite em memória com as migrations de drizzle/
// aplicadas. A janela do evento é configurada em volta de "agora"
// via game_settings, então o teste não depende da data real.

import { describe, test, expect, beforeAll } from "bun:test";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { eq } from "drizzle-orm";
import { Actions, christmasLocalDay } from "./actions";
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

let profileSeq = 0;

async function makeProfile(opts?: { coins?: number; gems?: number }): Promise<number> {
  profileSeq += 1;
  const n = profileSeq;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db
    .insert(schema.profiles)
    .values({ name: `Natal${n}`, email: `natal${n}@exemplo.com`, passwordHash, coins: opts?.coins ?? 1000, gems: opts?.gems ?? 0 })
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

type ChristmasConfig = {
  enabled: boolean;
  startsAt: number;
  endsAt: number;
  giftCoins: number;
  giftGems: number;
  giftGemDays: number[];
  missions: Array<{ target: number; rewardCoins: number; rewardGems: number; itemId?: string }>;
};

function activeConfig(patch?: Partial<ChristmasConfig>): ChristmasConfig {
  const now = Date.now();
  return {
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
    ...patch,
  };
}

async function setConfig(config: ChristmasConfig): Promise<void> {
  await db
    .insert(schema.gameSettings)
    .values({ key: "christmasConfig", value: JSON.stringify(config) })
    .onConflictDoUpdate({ target: schema.gameSettings.key, set: { value: JSON.stringify(config) } });
}

type ChristmasView = {
  active: boolean;
  giftCoins: number;
  giftGems: number;
  giftClaimed: boolean;
  missions: Array<{
    missionId: string;
    progress: number;
    target: number;
    rewardCoins: number;
    rewardGems: number;
    itemId: string | null;
    claimed: boolean;
  }>;
};

async function christmasOf(id: number, token: string): Promise<ChristmasView> {
  const state = (await call("getState", { profileId: id, callerProfileId: id, sessionToken: token })) as {
    christmas: ChristmasView;
  };
  return state.christmas;
}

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
  await setConfig(activeConfig());
});

describe("Evento de Natal — presente diário (v2.72)", () => {
  test("presente paga uma vez; segundo resgate no dia é recusado sem mudar o saldo", async () => {
    await setConfig(activeConfig());
    const id = await makeProfile({ coins: 1000, gems: 0 });
    const token = await login(id);
    const view = await christmasOf(id, token);
    expect(view.active).toBe(true);
    expect(view.giftClaimed).toBe(false);
    expect(view.giftCoins).toBe(400);

    const res = (await call("claimChristmasGift", { profileId: id, sessionToken: token })) as {
      coins: number;
      rewardCoins: number;
      rewardGems: number;
    };
    expect(res.rewardCoins).toBe(400);
    expect(res.coins).toBe(1400);
    expect((await christmasOf(id, token)).giftClaimed).toBe(true);

    const err = await callErr("claimChristmasGift", { profileId: id, sessionToken: token });
    expect(err.message).toContain("já resgatou o presente");
    expect((await getProfile(id)).coins).toBe(1400);
  });

  test("dia configurado paga diamantes junto com as moedas", async () => {
    const today = christmasLocalDay(Date.now()).dayOfMonth;
    await setConfig(activeConfig({ giftGemDays: [today] }));
    const id = await makeProfile({ coins: 0, gems: 0 });
    const token = await login(id);
    const res = (await call("claimChristmasGift", { profileId: id, sessionToken: token })) as {
      coins: number;
      gems: number;
      rewardGems: number;
    };
    expect(res.rewardGems).toBe(5);
    expect(res.coins).toBe(400);
    expect(res.gems).toBe(5);
    await setConfig(activeConfig());
  });

  test("sem sessão o presente é recusado", async () => {
    const id = await makeProfile();
    const err = await callErr("claimChristmasGift", { profileId: id });
    expect(err.message.length).toBeGreaterThan(0);
  });
});

describe("Evento de Natal — missões (v2.72)", () => {
  test("partida aceita alimenta jogar/encaixapar/vencer; IA não conta na missão online", async () => {
    await setConfig(activeConfig());
    const id = await makeProfile();
    const token = await login(id);
    await call("recordMatch", {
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
    });
    const view = await christmasOf(id, token);
    const byId = new Map(view.missions.map((m) => [m.missionId, m]));
    expect(byId.get("natal-jogar")!.progress).toBe(1);
    expect(byId.get("natal-encaixapar")!.progress).toBe(3);
    expect(byId.get("natal-online")!.progress).toBe(0);
    expect(byId.get("natal-vencer")!.progress).toBe(1);
  });

  test("missão concluída paga uma vez e entrega a Rena do Noel; segundo resgate é recusado", async () => {
    await setConfig(activeConfig());
    const id = await makeProfile({ coins: 1000, gems: 0 });
    const token = await login(id);
    // progresso completo da missão final, como se tivesse vencido 10
    await db.insert(schema.missionProgress).values({
      profileId: id,
      missionId: "natal-vencer",
      periodKey: "natal-2026",
      progress: 10,
      claimed: 0,
    });
    const res = (await call("claimChristmasMission", {
      profileId: id,
      sessionToken: token,
      missionId: "natal-vencer",
    })) as { coins: number; rewardCoins: number; itemId: string | null };
    expect(res.rewardCoins).toBe(1000);
    expect(res.coins).toBe(2000);
    expect(res.itemId).toBe("skin-rena-noel");
    const inv = await db
      .select()
      .from(schema.inventory)
      .where(eq(schema.inventory.profileId, id));
    expect(inv.map((r) => r.itemId)).toContain("skin-rena-noel");

    const err = await callErr("claimChristmasMission", {
      profileId: id,
      sessionToken: token,
      missionId: "natal-vencer",
    });
    expect(err.message).toContain("já coletada");
    expect((await getProfile(id)).coins).toBe(2000);
  });

  test("missão incompleta não paga", async () => {
    const id = await makeProfile({ coins: 1000 });
    const token = await login(id);
    const err = await callErr("claimChristmasMission", {
      profileId: id,
      sessionToken: token,
      missionId: "natal-jogar",
    });
    expect(err.message).toContain("ainda não concluída");
    expect((await getProfile(id)).coins).toBe(1000);
  });
});

describe("Evento de Natal — fora da janela (v2.72)", () => {
  test("evento expirado: presente e missão recusados, active=false, compra recusada", async () => {
    const now = Date.now();
    await setConfig(activeConfig({ startsAt: now - 20 * 24 * 60 * 60 * 1000, endsAt: now - 60_000 }));
    const id = await makeProfile({ coins: 10000 });
    const token = await login(id);
    await db.insert(schema.missionProgress).values({
      profileId: id,
      missionId: "natal-jogar",
      periodKey: "natal-2026",
      progress: 5,
      claimed: 0,
    });
    expect((await christmasOf(id, token)).active).toBe(false);
    expect((await callErr("claimChristmasGift", { profileId: id, sessionToken: token })).message).toContain(
      "não está ativo",
    );
    expect(
      (await callErr("claimChristmasMission", { profileId: id, sessionToken: token, missionId: "natal-jogar" }))
        .message,
    ).toContain("não está ativo");
    expect(
      (await callErr("buyItem", { profileId: id, sessionToken: token, itemId: "cue-noel" })).message,
    ).toContain("só está à venda durante o evento");
    expect((await getProfile(id)).coins).toBe(10000);
    await setConfig(activeConfig());
  });

  test("evento desligado no Admin também não paga", async () => {
    await setConfig(activeConfig({ enabled: false }));
    const id = await makeProfile();
    const token = await login(id);
    expect((await christmasOf(id, token)).active).toBe(false);
    expect((await callErr("claimChristmasGift", { profileId: id, sessionToken: token })).message).toContain(
      "não está ativo",
    );
    await setConfig(activeConfig());
  });
});

describe("Evento de Natal — loja (v2.72)", () => {
  test("durante o evento o Taco Noel é comprável; a Rena nunca está à venda", async () => {
    await setConfig(activeConfig());
    const id = await makeProfile({ coins: 10000 });
    const token = await login(id);
    await call("buyItem", { profileId: id, sessionToken: token, itemId: "cue-noel" });
    expect((await getProfile(id)).coins).toBe(3500);
    const inv = await db.select().from(schema.inventory).where(eq(schema.inventory.profileId, id));
    expect(inv.map((r) => r.itemId)).toContain("cue-noel");

    const err = await callErr("buyItem", { profileId: id, sessionToken: token, itemId: "skin-rena-noel" });
    expect(err.message.length).toBeGreaterThan(0);
  });
});
