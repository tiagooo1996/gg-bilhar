// GG Bilhar — Avisos globais + Baú drop do dono.
// SQLite em memória com migrations drizzle. Sem rede/live/contas reais.

import { describe, test, expect, beforeAll } from "bun:test";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { and, eq } from "drizzle-orm";
import { Actions } from "./actions";
import * as schema from "./schema";
import type { Ctx } from "@hatch/space-sdk";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const OWNER_PIN = "4321";
let db: LibSQLDatabase<typeof schema>;
let ctx: Ctx;
let ownerId = 0;
let ownerToken = "";
let staffId = 0;
let staffToken = "";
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
function staffAuth() {
  return { callerProfileId: staffId, sessionToken: staffToken };
}
async function makeProfile(opts?: { coins?: number; gems?: number; role?: string }): Promise<number> {
  profileSeq += 1;
  const n = profileSeq;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db.insert(schema.profiles).values({
    name: `Aviso${n}`,
    email: `aviso${n}@exemplo.com`,
    passwordHash,
    coins: opts?.coins ?? 1000,
    gems: opts?.gems ?? 0,
    ...(opts?.role ? { role: opts.role } : {}),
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
async function player(): Promise<{ id: number; token: string }> {
  const id = await makeProfile();
  return { id, token: await login(id) };
}
async function notices(id: number, token: string): Promise<any> {
  return call("getHomeNotices", { profileId: id, sessionToken: token });
}
async function sendBroadcast(title = "Aviso teste", minutes = 60): Promise<any> {
  return call("adminSendBroadcast", {
    ...adminAuth(), title, message: "Mensagem do dono para todos.", durationMinutes: minutes,
  });
}
async function createDrop(patch: Record<string, unknown> = {}): Promise<any> {
  return call("adminCreateChestDrop", {
    ...adminAuth(),
    rewardKind: "coins", rewardAmount: 500, rewardItemId: "",
    totalQuantity: 0, durationMinutes: 30,
    ...patch,
  });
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
  staffId = await makeProfile({ role: "admin" });
  staffToken = await login(staffId);
});

describe("aviso global (broadcast)", () => {
  test("dono envia, jogador vê, fecha e não vê de novo; outro jogador continua vendo", async () => {
    const a = await player();
    const b = await player();
    const sent = await sendBroadcast("Evento hoje!");
    expect(sent.title).toBe("Evento hoje!");
    expect(sent.expiresAt).toBeGreaterThan(Date.now());

    const seenA = await notices(a.id, a.token);
    expect(seenA.broadcasts.some((x: any) => x.id === sent.id)).toBe(true);

    await call("dismissBroadcast", { profileId: a.id, sessionToken: a.token, broadcastId: sent.id });
    // fechar de novo não dá erro nem duplica a dispensa
    await call("dismissBroadcast", { profileId: a.id, sessionToken: a.token, broadcastId: sent.id });
    const afterA = await notices(a.id, a.token);
    expect(afterA.broadcasts.some((x: any) => x.id === sent.id)).toBe(false);
    const rows = await db.select().from(schema.broadcastDismissals)
      .where(and(eq(schema.broadcastDismissals.broadcastId, sent.id), eq(schema.broadcastDismissals.profileId, a.id)));
    expect(rows).toHaveLength(1);

    const seenB = await notices(b.id, b.token);
    expect(seenB.broadcasts.some((x: any) => x.id === sent.id)).toBe(true);
    await call("adminEndBroadcast", { ...adminAuth(), broadcastId: sent.id });
  });

  test("quem entra depois vê o aviso ao abrir (ainda no ar)", async () => {
    const sent = await sendBroadcast("Bem-vindos");
    const late = await player();
    const seen = await notices(late.id, late.token);
    expect(seen.broadcasts.some((x: any) => x.id === sent.id)).toBe(true);
    await call("adminEndBroadcast", { ...adminAuth(), broadcastId: sent.id });
  });

  test("encerrar some para todos; expirado também some", async () => {
    const p = await player();
    const sent = await sendBroadcast("Vai encerrar");
    await call("adminEndBroadcast", { ...adminAuth(), broadcastId: sent.id });
    let seen = await notices(p.id, p.token);
    expect(seen.broadcasts.some((x: any) => x.id === sent.id)).toBe(false);

    const exp = await sendBroadcast("Vai expirar");
    await db.update(schema.broadcasts).set({ expiresAt: Date.now() - 1000 })
      .where(eq(schema.broadcasts.id, exp.id));
    seen = await notices(p.id, p.token);
    expect(seen.broadcasts.some((x: any) => x.id === exp.id)).toBe(false);
  });

  test("staff NÃO envia nem encerra aviso (bloqueado no servidor)", async () => {
    expect(await callErr("adminSendBroadcast", {
      ...staffAuth(), title: "Staff", message: "não pode", durationMinutes: 10,
    })).toMatch(/somente do dono|negado/i);
    const sent = await sendBroadcast("Do dono");
    expect(await callErr("adminEndBroadcast", { ...staffAuth(), broadcastId: sent.id }))
      .toMatch(/somente do dono|negado/i);
    expect(await callErr("adminGetNotices", staffAuth())).toMatch(/somente do dono|negado/i);
    await call("adminEndBroadcast", { ...adminAuth(), broadcastId: sent.id });
  });

  test("sem sessão o jogador não lê avisos", async () => {
    const p = await player();
    expect(await callErr("getHomeNotices", { profileId: p.id })).toMatch(/sessão|login|autent/i);
  });

  test("admin vê contadores de dispensa", async () => {
    const p = await player();
    const sent = await sendBroadcast("Contador");
    await call("dismissBroadcast", { profileId: p.id, sessionToken: p.token, broadcastId: sent.id });
    const list = await call("adminGetNotices", adminAuth());
    const row = list.broadcasts.find((x: any) => x.id === sent.id);
    expect(row.dismissedCount).toBe(1);
    expect(row.endedAt).toBe(0);
    await call("adminEndBroadcast", { ...adminAuth(), broadcastId: sent.id });
  });
});

describe("baú drop flutuante", () => {
  test("drop de moedas: aparece, resgata uma vez, some para quem pegou e credita", async () => {
    const p = await player();
    const before = (await getProfile(p.id)).coins;
    const drop = await createDrop({ rewardAmount: 750 });
    const seen = await notices(p.id, p.token);
    expect(seen.drops.some((d: any) => d.id === drop.id)).toBe(true);

    const res = await call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: drop.id });
    expect(res.rewardKind).toBe("coins");
    expect(res.coins).toBe(before + 750);
    expect((await getProfile(p.id)).coins).toBe(before + 750);

    const after = await notices(p.id, p.token);
    expect(after.drops.some((d: any) => d.id === drop.id)).toBe(false);
    expect(await callErr("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: drop.id }))
      .toMatch(/já pegou/i);
    expect((await getProfile(p.id)).coins).toBe(before + 750);
    await call("adminEndChestDrop", { ...adminAuth(), dropId: drop.id });
  });

  test("duplo clique/corrida do mesmo jogador credita uma vez só", async () => {
    const p = await player();
    const before = (await getProfile(p.id)).coins;
    const drop = await createDrop({ rewardAmount: 300 });
    const results = await Promise.allSettled([
      call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: drop.id }),
      call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: drop.id }),
      call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: drop.id }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await getProfile(p.id)).coins).toBe(before + 300);
    const claims = await db.select().from(schema.chestDropClaims)
      .where(eq(schema.chestDropClaims.dropId, drop.id));
    expect(claims).toHaveLength(1);
    const row = (await db.select().from(schema.chestDrops).where(eq(schema.chestDrops.id, drop.id)))[0]!;
    expect(row.claimedCount).toBe(1);
    await call("adminEndChestDrop", { ...adminAuth(), dropId: drop.id });
  });

  test("quantidade limitada: esgotou, some para todos e o próximo é recusado", async () => {
    const a = await player();
    const b = await player();
    const c = await player();
    const drop = await createDrop({ rewardAmount: 100, totalQuantity: 2 });
    await call("claimChestDrop", { profileId: a.id, sessionToken: a.token, dropId: drop.id });
    await call("claimChestDrop", { profileId: b.id, sessionToken: b.token, dropId: drop.id });
    const seenC = await notices(c.id, c.token);
    expect(seenC.drops.some((d: any) => d.id === drop.id)).toBe(false);
    expect(await callErr("claimChestDrop", { profileId: c.id, sessionToken: c.token, dropId: drop.id }))
      .toMatch(/acabaram/i);
    const list = await call("adminGetNotices", adminAuth());
    expect(list.drops.find((d: any) => d.id === drop.id).claimedCount).toBe(2);
  });

  test("corrida pelo último baú: só um ganha", async () => {
    const players = await Promise.all([player(), player(), player(), player()]);
    const drop = await createDrop({ rewardAmount: 999, totalQuantity: 1 });
    const results = await Promise.allSettled(players.map((p) =>
      call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: drop.id })));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const row = (await db.select().from(schema.chestDrops).where(eq(schema.chestDrops.id, drop.id)))[0]!;
    expect(row.claimedCount).toBe(1);
    const claims = await db.select().from(schema.chestDropClaims)
      .where(eq(schema.chestDropClaims.dropId, drop.id));
    expect(claims).toHaveLength(1);
  });

  test("expirado e encerrado recusam sem creditar", async () => {
    const p = await player();
    const before = (await getProfile(p.id)).coins;
    const exp = await createDrop({ rewardAmount: 111 });
    await db.update(schema.chestDrops).set({ expiresAt: Date.now() - 1000 })
      .where(eq(schema.chestDrops.id, exp.id));
    expect(await callErr("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: exp.id }))
      .toMatch(/saiu do ar/i);
    const seen = await notices(p.id, p.token);
    expect(seen.drops.some((d: any) => d.id === exp.id)).toBe(false);

    const ended = await createDrop({ rewardAmount: 222 });
    await call("adminEndChestDrop", { ...adminAuth(), dropId: ended.id });
    expect(await callErr("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: ended.id }))
      .toMatch(/encerrou/i);
    expect((await getProfile(p.id)).coins).toBe(before);
  });

  test("prêmios além de moedas: diamantes, fragmentos, VIP, baú guardado, item e frase", async () => {
    const p = await player();
    const gemsDrop = await createDrop({ rewardKind: "gems", rewardAmount: 25 });
    const gemsRes = await call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: gemsDrop.id });
    expect(gemsRes.gems).toBe(25);

    const fragDrop = await createDrop({ rewardKind: "fragment", rewardAmount: 3, rewardItemId: "cue-frag-bambu" });
    const fragRes = await call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: fragDrop.id });
    expect(fragRes.fragment).toMatchObject({ cueId: "cue-frag-bambu", amount: 3, progress: 3 });

    const vipDrop = await createDrop({ rewardKind: "vip-days", rewardAmount: 7 });
    const vipRes = await call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: vipDrop.id });
    expect(vipRes.vipUntil).toBeGreaterThan(Date.now() + 6 * 24 * 3600 * 1000);
    const invVip = await db.select().from(schema.inventory)
      .where(and(eq(schema.inventory.profileId, p.id), eq(schema.inventory.itemId, "frame-vip")));
    expect(invVip).toHaveLength(1);

    const chestDrop = await createDrop({ rewardKind: "chest", rewardAmount: 2 });
    const chestRes = await call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: chestDrop.id });
    expect(chestRes.chestCount).toBe(2);
    expect((await getProfile(p.id)).chestCount).toBe(2);

    const itemDrop = await createDrop({ rewardKind: "item", rewardAmount: 1, rewardItemId: "cue-neon" });
    const itemRes = await call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: itemDrop.id });
    expect(itemRes.converted).toBe(false);
    const inv = await db.select().from(schema.inventory)
      .where(and(eq(schema.inventory.profileId, p.id), eq(schema.inventory.itemId, "cue-neon")));
    expect(inv).toHaveLength(1);

    // item repetido converte em moedas (preço do item)
    const coinsBefore = (await getProfile(p.id)).coins;
    const dupDrop = await createDrop({ rewardKind: "item", rewardAmount: 1, rewardItemId: "cue-neon" });
    const dupRes = await call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: dupDrop.id });
    expect(dupRes.converted).toBe(true);
    expect(dupRes.convertedAmount).toBeGreaterThan(0);
    expect((await getProfile(p.id)).coins).toBe(coinsBefore + dupRes.convertedAmount);

    const phraseDrop = await createDrop({ rewardKind: "phrase", rewardAmount: 1, rewardItemId: "me-respeita" });
    const phraseRes = await call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: phraseDrop.id });
    expect(phraseRes.converted).toBe(false);
    const invPhrase = await db.select().from(schema.inventory)
      .where(and(eq(schema.inventory.profileId, p.id), eq(schema.inventory.itemId, "frase-me-respeita")));
    expect(invPhrase).toHaveLength(1);

    for (const d of [gemsDrop, fragDrop, vipDrop, chestDrop, itemDrop, dupDrop, phraseDrop]) {
      await call("adminEndChestDrop", { ...adminAuth(), dropId: d.id });
    }
  });

  test("prêmio inválido é recusado na criação (foto travada, taco de fragmento, frase grátis, item inexistente)", async () => {
    expect(await callErr("adminCreateChestDrop", {
      ...adminAuth(), rewardKind: "item", rewardAmount: 1, rewardItemId: "foto-dono-gg",
      totalQuantity: 0, durationMinutes: 10,
    })).toMatch(/travada|exclusiva|desconhecido/i);
    expect(await callErr("adminCreateChestDrop", {
      ...adminAuth(), rewardKind: "item", rewardAmount: 1, rewardItemId: "cue-frag-bambu",
      totalQuantity: 0, durationMinutes: 10,
    })).toMatch(/fragmentos/i);
    expect(await callErr("adminCreateChestDrop", {
      ...adminAuth(), rewardKind: "phrase", rewardAmount: 1, rewardItemId: "boa-sorte",
      totalQuantity: 0, durationMinutes: 10,
    })).toMatch(/grátis/i);
    expect(await callErr("adminCreateChestDrop", {
      ...adminAuth(), rewardKind: "item", rewardAmount: 1, rewardItemId: "item-que-nao-existe",
      totalQuantity: 0, durationMinutes: 10,
    })).toMatch(/desconhecido/i);
  });

  test("staff NÃO cria nem encerra baú drop (bloqueado no servidor)", async () => {
    expect(await callErr("adminCreateChestDrop", {
      ...staffAuth(), rewardKind: "coins", rewardAmount: 100, rewardItemId: "",
      totalQuantity: 0, durationMinutes: 10,
    })).toMatch(/somente do dono|negado/i);
    const drop = await createDrop();
    expect(await callErr("adminEndChestDrop", { ...staffAuth(), dropId: drop.id }))
      .toMatch(/somente do dono|negado/i);
    await call("adminEndChestDrop", { ...adminAuth(), dropId: drop.id });
  });

  test("ilimitado: vários jogadores pegam enquanto estiver no ar", async () => {
    const drop = await createDrop({ rewardAmount: 50, totalQuantity: 0 });
    for (let i = 0; i < 3; i++) {
      const p = await player();
      const res = await call("claimChestDrop", { profileId: p.id, sessionToken: p.token, dropId: drop.id });
      expect(res.rewardAmount).toBe(50);
    }
    const list = await call("adminGetNotices", adminAuth());
    expect(list.drops.find((d: any) => d.id === drop.id).claimedCount).toBe(3);
    await call("adminEndChestDrop", { ...adminAuth(), dropId: drop.id });
  });
});
