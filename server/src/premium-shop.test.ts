// GG Bilhar — testes da Loja Premium (v2.91): VIP GG, Pacote
// Iniciante e Baú GG. SQLite em memória com as migrations de
// drizzle/ (a 0031 também é exercitada). Sem rede, sem live.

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
  if (!entry) throw new Error(`ação desconhecida: ${name}`);
  return entry;
}
const call = (name: string, args: Record<string, unknown>) => action(name).handler(ctx, args);
async function callErr(name: string, args: Record<string, unknown>): Promise<Error> {
  try { await call(name, args); } catch (e) { return e instanceof Error ? e : new Error(String(e)); }
  throw new Error(`esperava erro em ${name}`);
}
let seq = 0;
async function makeProfile(opts?: { coins?: number; gems?: number }) {
  seq += 1;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db.insert(schema.profiles).values({
    name: `Premium${seq}`, email: `premium${seq}@exemplo.com`, passwordHash,
    coins: opts?.coins ?? 1000, gems: opts?.gems ?? 0,
  }).returning({ id: schema.profiles.id });
  const id = rows[0]!.id;
  const login = (await call("loginProfile", { email: `premium${seq}@exemplo.com`, password: "senha123" })) as { sessionToken: string };
  return { id, token: login.sessionToken };
}
const getProfile = async (id: number) =>
  (await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1))[0]!;
const inventoryOf = async (id: number) =>
  (await db.select().from(schema.inventory).where(eq(schema.inventory.profileId, id))).map((r) => r.itemId);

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
    executePrivileged: (async () => { throw new Error("sem privileged nos testes"); }) as Ctx["executePrivileged"],
    invalidateQueries: () => {}, emit: () => {}, agent: {}, inference: {}, tool: {},
  } as unknown as Ctx;
  owner = await makeProfile();
  await call("adminChangePin", { callerProfileId: owner.id, sessionToken: owner.token, pin: "1234", newPin: OWNER_PIN });
});

describe("VIP GG (v2.91)", () => {
  test("compra com diamantes, moldura, diário uma vez, renovação estende", async () => {
    const p = await makeProfile({ gems: 2000 });
    const before = Date.now();
    const r = (await call("buyVipWithGems", { profileId: p.id, sessionToken: p.token })) as { gems: number; vipUntil: number };
    expect(r.gems).toBe(1100);
    expect(r.vipUntil).toBeGreaterThan(before + 29 * 86400000);
    expect(await inventoryOf(p.id)).toContain("frame-vip");
    const state = (await call("getPremiumShop", { profileId: p.id, sessionToken: p.token })) as { vipActive: boolean; vipDailyAvailable: boolean };
    expect(state.vipActive).toBe(true);
    expect(state.vipDailyAvailable).toBe(true);
    const daily = (await call("claimVipDaily", { profileId: p.id, sessionToken: p.token })) as { amount: number };
    expect(daily.amount).toBe(15);
    expect((await callErr("claimVipDaily", { profileId: p.id, sessionToken: p.token })).message).toContain("já foram coletados");
    // renovação soma 30 dias ao fim atual, sem perder dias
    const r2 = (await call("buyVipWithGems", { profileId: p.id, sessionToken: p.token })) as { vipUntil: number };
    expect(r2.vipUntil - r.vipUntil).toBe(30 * 86400000);
  });

  test("VIP expirado não coleta diário e bônus de vitória só com VIP ativo", async () => {
    const p = await makeProfile({ gems: 0 });
    await db.update(schema.profiles).set({ vipUntil: Date.now() - 1000 }).where(eq(schema.profiles.id, p.id));
    expect((await callErr("claimVipDaily", { profileId: p.id, sessionToken: p.token })).message).toContain("não está ativo");
    const shots = [{ angle: 0, power: 0.5, spinX: 0, spinY: 0 }, { angle: 0.2, power: 0.6, spinX: 0, spinY: 0 }, { angle: -0.2, power: 0.4, spinX: 0, spinY: 0 }];
    const semVip = (await call("recordMatch", { profileId: p.id, sessionToken: p.token, mode: "8ball", won: true, difficulty: "medio", ballsPotted: 3, shots })) as { coinsEarned: number };
    expect(semVip.coinsEarned).toBe(210); // 150 + 60 dificuldade
    await db.update(schema.profiles).set({ vipUntil: Date.now() + 86400000, lastMatchAt: 0 }).where(eq(schema.profiles.id, p.id));
    const comVip = (await call("recordMatch", { profileId: p.id, sessionToken: p.token, mode: "8ball", won: true, difficulty: "medio", ballsPotted: 3, shots })) as { coinsEarned: number };
    expect(comVip.coinsEarned).toBe(252); // +20% VIP sobre 210
  });

  test("pedido VIP em R$ só entrega após confirmação do pagamento", async () => {
    const p = await makeProfile();
    const order = (await call("createPurchaseOrder", { profileId: p.id, sessionToken: p.token, packId: "vip-gg" })) as { orderId: number; amountCents: number };
    expect(order.amountCents).toBe(1490);
    expect((await getProfile(p.id)).vipUntil).toBe(0);
    await call("adminConfirmOrder", { ...adminAuth(), orderId: order.orderId });
    expect((await getProfile(p.id)).vipUntil).toBeGreaterThan(Date.now());
  });
});

describe("Pacote Iniciante (v2.91)", () => {
  test("entrega moedas+diamantes+item uma única vez e some depois", async () => {
    const p = await makeProfile({ coins: 1000, gems: 0 });
    const state = (await call("getPremiumShop", { profileId: p.id, sessionToken: p.token })) as { starterAvailable: boolean };
    expect(state.starterAvailable).toBe(true);
    const order = (await call("createPurchaseOrder", { profileId: p.id, sessionToken: p.token, packId: "pacote-iniciante" })) as { orderId: number; amountCents: number };
    expect(order.amountCents).toBe(499);
    await call("adminConfirmOrder", { ...adminAuth(), orderId: order.orderId });
    const after = await getProfile(p.id);
    expect(after.coins).toBe(21000);
    expect(after.gems).toBe(120);
    expect(await inventoryOf(p.id)).toContain("cue-neon");
    const state2 = (await call("getPremiumShop", { profileId: p.id, sessionToken: p.token })) as { starterAvailable: boolean };
    expect(state2.starterAvailable).toBe(false);
    expect((await callErr("createPurchaseOrder", { profileId: p.id, sessionToken: p.token, packId: "pacote-iniciante" })).message).toContain("oferta única");
  });

  test("quem já comprou qualquer coisa não vê o pacote", async () => {
    const p = await makeProfile();
    await db.insert(schema.purchaseOrders).values({
      profileId: p.id, kind: "gemas", packId: "brl-gemas-60", title: "Pacote", amountCents: 490, gems: 60, status: "pago",
    });
    const state = (await call("getPremiumShop", { profileId: p.id, sessionToken: p.token })) as { starterAvailable: boolean };
    expect(state.starterAvailable).toBe(false);
  });
});

describe("Baú GG (v2.91)", () => {
  test("compra, abre com prêmio registrado e histórico", async () => {
    const p = await makeProfile({ gems: 500 });
    const bought = (await call("buyChest", { profileId: p.id, sessionToken: p.token })) as { gems: number; chestCount: number };
    expect(bought).toEqual({ gems: 350, chestCount: 1 });
    const opened = (await call("openChest", { profileId: p.id, sessionToken: p.token })) as { prizeLabel: string; chestCount: number };
    expect(opened.prizeLabel.length).toBeGreaterThan(0);
    expect(opened.chestCount).toBe(0);
    const state = (await call("getPremiumShop", { profileId: p.id, sessionToken: p.token })) as { history: unknown[]; config: { chest: { prizes: Array<{ chance: number }> } } };
    expect(state.history.length).toBe(1);
    expect(state.config.chest.prizes.reduce((s, x) => s + x.chance, 0)).toBe(100);
    expect((await callErr("openChest", { profileId: p.id, sessionToken: p.token })).message).toContain("não tem Baú GG");
  });

  test("duplicado converte em moedas (chances editáveis no Admin)", async () => {
    const p = await makeProfile({ coins: 0, gems: 0 });
    // dono força 100% item raro e entrega baú; jogador já tem todos os raros
    const settings = (await call("adminGetSettings", adminAuth())) as { premiumConfig: Record<string, unknown> };
    const cfg = structuredClone(settings.premiumConfig) as { chest: { prizes: Array<{ kind: string; amount: number; chance: number }> } };
    cfg.chest.prizes = [{ kind: "item-raro", amount: 0, chance: 100 }];
    await call("adminUpdatePremiumShop", { ...adminAuth(), config: cfg });
    const raros = ["cue-pro-black", "cue-silver", "table-green", "table-madeira-clara", "avatar-fox", "avatar-shark", "fx-fire", "fx-ice", "skin-foguete"];
    for (const itemId of raros) await db.insert(schema.inventory).values({ profileId: p.id, itemId });
    await call("adminGrantChest", { ...adminAuth(), profileId: p.id, quantity: 1 });
    const opened = (await call("openChest", { profileId: p.id, sessionToken: p.token })) as { converted: boolean; amount: number; coins: number };
    expect(opened.converted).toBe(true);
    expect(opened.amount).toBe(1500);
    expect(opened.coins).toBe(1500);
    // restaura o padrão para os outros testes
    cfg.chest.prizes = [
      { kind: "coins", amount: 5000, chance: 35 }, { kind: "coins", amount: 15000, chance: 20 },
      { kind: "gems", amount: 30, chance: 18 }, { kind: "gems", amount: 80, chance: 10 },
      { kind: "item-raro", amount: 0, chance: 9 }, { kind: "item-epico", amount: 0, chance: 6 },
      { kind: "item-lendario", amount: 0, chance: 2 },
    ];
    await call("adminUpdatePremiumShop", { ...adminAuth(), config: cfg });
  });

  test("sem sessão não compra nem abre", async () => {
    const p = await makeProfile({ gems: 1000 });
    expect((await callErr("buyChest", { profileId: p.id })).message.length).toBeGreaterThan(0);
    expect((await callErr("buyVipWithGems", { profileId: p.id })).message.length).toBeGreaterThan(0);
  });
});
