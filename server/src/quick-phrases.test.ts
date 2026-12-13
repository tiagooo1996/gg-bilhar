// GG Bilhar — testes das frases rápidas vendáveis (v2.93): comprar com
// moedas/diamantes, equipar no máximo 5, enviar na partida só frase
// equipada e Admin editando o catálogo. SQLite em memória com as
// migrations de drizzle/ (a 0032 também é exercitada). Sem rede.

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
    name: `Frases${seq}`, email: `frases${seq}@exemplo.com`, passwordHash,
    coins: opts?.coins ?? 10000, gems: opts?.gems ?? 0,
  }).returning({ id: schema.profiles.id });
  const id = rows[0]!.id;
  const login = (await call("loginProfile", { email: `frases${seq}@exemplo.com`, password: "senha123" })) as { sessionToken: string };
  return { id, token: login.sessionToken };
}
const getProfile = async (id: number) =>
  (await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1))[0]!;

type PhrasesState = {
  phrases: Array<{ id: string; text: string; price: number; currency: string; free: boolean }>;
  ownedIds: string[];
  equippedIds: string[];
  maxEquipped: number;
};
const phrasesOf = async (p: { id: number; token: string }) =>
  (await call("getQuickPhrases", { profileId: p.id, sessionToken: p.token })) as PhrasesState;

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

describe("catálogo e compra (v2.93)", () => {
  test("conta nova nasce com as 5 clássicas grátis equipadas", async () => {
    const p = await makeProfile();
    const state = await phrasesOf(p);
    expect(state.maxEquipped).toBe(5);
    expect(state.equippedIds).toEqual(["boa-sorte", "boa-jogada", "valeu", "ops", "boa-partida"]);
    expect(state.ownedIds).toEqual([]);
    // catálogo inicial: 5 grátis + compráveis em moedas e diamantes
    expect(state.phrases.filter((ph) => ph.free)).toHaveLength(5);
    expect(state.phrases.some((ph) => ph.text === "Me Respeita!" && ph.currency === "coins")).toBe(true);
    expect(state.phrases.some((ph) => ph.text === "Muito Fácil!" && ph.currency === "coins")).toBe(true);
    expect(state.phrases.some((ph) => !ph.free && ph.currency === "gems")).toBe(true);
  });

  test("comprar com moedas debita uma vez só; repetir é recusado sem cobrar", async () => {
    const p = await makeProfile({ coins: 10000 });
    const r = (await call("buyQuickPhrase", { profileId: p.id, sessionToken: p.token, phraseId: "me-respeita" })) as { coins: number; ownedIds: string[] };
    expect(r.coins).toBe(8500); // 10.000 - 1.500
    expect(r.ownedIds).toContain("me-respeita");
    expect((await callErr("buyQuickPhrase", { profileId: p.id, sessionToken: p.token, phraseId: "me-respeita" })).message)
      .toContain("já possui");
    expect((await getProfile(p.id)).coins).toBe(8500);
  });

  test("comprar com diamantes; sem saldo e frase grátis são recusados", async () => {
    const p = await makeProfile({ coins: 0, gems: 200 });
    const r = (await call("buyQuickPhrase", { profileId: p.id, sessionToken: p.token, phraseId: "gg" })) as { gems: number };
    expect(r.gems).toBe(50); // 200 - 150
    const pobre = await makeProfile({ coins: 100, gems: 0 });
    expect((await callErr("buyQuickPhrase", { profileId: pobre.id, sessionToken: pobre.token, phraseId: "me-respeita" })).message)
      .toContain("Moedas insuficientes");
    expect((await callErr("buyQuickPhrase", { profileId: pobre.id, sessionToken: pobre.token, phraseId: "lenda-viva" })).message)
      .toContain("Diamantes insuficientes");
    expect((await callErr("buyQuickPhrase", { profileId: pobre.id, sessionToken: pobre.token, phraseId: "boa-sorte" })).message)
      .toContain("grátis");
    expect((await callErr("buyQuickPhrase", { profileId: pobre.id, sessionToken: pobre.token, phraseId: "nao-existe" })).message)
      .toContain("não está à venda");
  });
});

describe("equipar no máximo 5 (v2.93)", () => {
  test("troca equipadas, trava na 6ª e recusa frase não comprada", async () => {
    const p = await makeProfile({ coins: 20000 });
    await call("buyQuickPhrase", { profileId: p.id, sessionToken: p.token, phraseId: "me-respeita" });
    await call("buyQuickPhrase", { profileId: p.id, sessionToken: p.token, phraseId: "muito-facil" });
    const r = (await call("setEquippedPhrases", {
      profileId: p.id, sessionToken: p.token,
      phraseIds: ["me-respeita", "muito-facil", "boa-sorte", "boa-jogada", "valeu"],
    })) as { equippedIds: string[] };
    expect(r.equippedIds).toHaveLength(5);
    expect((await phrasesOf(p)).equippedIds).toEqual(r.equippedIds);
    // 6ª frase: o schema da ação nem deixa passar (max 5) — chama o
    // handler direto com 6 e espera recusa do zod OU do handler
    let recusou = false;
    try {
      const entry = (Actions as unknown as Record<string, { request: { parse: (a: unknown) => unknown } }>).setEquippedPhrases!;
      entry.request.parse({
        profileId: p.id, sessionToken: p.token,
        phraseIds: ["me-respeita", "muito-facil", "boa-sorte", "boa-jogada", "valeu", "ops"],
      });
    } catch { recusou = true; }
    expect(recusou).toBe(true);
    // frase não comprada não equipa
    expect((await callErr("setEquippedPhrases", {
      profileId: p.id, sessionToken: p.token, phraseIds: ["sem-choro"],
    })).message).toContain("ainda não comprou");
    // repetida também não
    expect((await callErr("setEquippedPhrases", {
      profileId: p.id, sessionToken: p.token, phraseIds: ["valeu", "valeu"],
    })).message).toContain("repetida");
  });
});

describe("enviar na partida (v2.93)", () => {
  test("frase equipada chega ao adversário; não equipada é recusada", async () => {
    const a = await makeProfile({ coins: 20000 });
    const b = await makeProfile({ coins: 20000 });
    await call("buyQuickPhrase", { profileId: a.id, sessionToken: a.token, phraseId: "me-respeita" });
    await call("setEquippedPhrases", {
      profileId: a.id, sessionToken: a.token,
      phraseIds: ["me-respeita", "boa-sorte", "boa-jogada", "valeu", "ops"],
    });
    await call("joinMatchmaking", { profileId: a.id, sessionToken: a.token, mode: "8ball" });
    const joined = (await call("joinMatchmaking", { profileId: b.id, sessionToken: b.token, mode: "8ball" })) as { status: string };
    expect(joined.status).toBe("matched");
    const ensured = (await call("ensureLiveSession", {
      profileId: a.id, sessionToken: a.token, opponentProfileId: b.id, mode: "8ball",
    })) as { session: { sessionId: number; status: string } };
    const sessionId = ensured.session.sessionId;
    // frase comprada mas NÃO equipada não envia (anti-xit)
    await call("buyQuickPhrase", { profileId: a.id, sessionToken: a.token, phraseId: "muito-facil" });
    expect((await callErr("sendLivePhrase", {
      profileId: a.id, sessionToken: a.token, sessionId, phraseId: "muito-facil",
    })).message).toContain("não está equipada");
    // frase que nem comprou também não
    expect((await callErr("sendLivePhrase", {
      profileId: b.id, sessionToken: b.token, sessionId, phraseId: "me-respeita",
    })).message).toContain("não está equipada");
    // equipada envia e o adversário vê na visão da sessão
    const sent = (await call("sendLivePhrase", {
      profileId: a.id, sessionToken: a.token, sessionId, phraseId: "me-respeita",
    })) as { ok: boolean; phrase: { text: string; seat: number } };
    expect(sent.ok).toBe(true);
    expect(sent.phrase.text).toBe("Me Respeita!");
    const viewB = (await call("getLiveSession", { profileId: b.id, sessionToken: b.token })) as {
      session: { phrase: { text: string; seat: number } | null; mySeat: number };
    };
    expect(viewB.session.phrase?.text).toBe("Me Respeita!");
    expect(viewB.session.phrase?.seat).not.toBe(viewB.session.mySeat);
    // spam: segunda frase seguida do mesmo jogador é segurada
    expect((await callErr("sendLivePhrase", {
      profileId: a.id, sessionToken: a.token, sessionId, phraseId: "boa-sorte",
    })).message).toContain("Espere um pouco");
  });
});

describe("Admin edita o catálogo (v2.93)", () => {
  test("editar texto/preço, adicionar, desativar e remover vale na hora", async () => {
    const settings = (await call("adminGetSettings", { ...adminAuth() })) as {
      quickPhrasesConfig: { phrases: Array<Record<string, unknown>> };
    };
    const phrases = settings.quickPhrasesConfig.phrases.map((ph) =>
      ph.id === "me-respeita" ? { ...ph, text: "Me Respeita, campeão!", price: 999 } : ph,
    );
    phrases.push({
      id: "frase-do-dono", text: "Frase do dono!", price: 10, currency: "gems",
      free: false, active: true, rarity: "lendario",
    });
    const semQuase = phrases
      .filter((ph) => ph.id !== "quase")
      .map((ph) => (ph.id === "ops" ? { ...ph, active: false } : ph));
    await call("adminUpdateQuickPhrases", { ...adminAuth(), config: { phrases: semQuase } });
    const p = await makeProfile({ coins: 5000, gems: 50 });
    const state = await phrasesOf(p);
    expect(state.phrases.find((ph) => ph.id === "me-respeita")?.text).toBe("Me Respeita, campeão!");
    expect(state.phrases.find((ph) => ph.id === "me-respeita")?.price).toBe(999);
    expect(state.phrases.some((ph) => ph.id === "frase-do-dono")).toBe(true);
    expect(state.phrases.some((ph) => ph.id === "quase")).toBe(false); // removida
    expect(state.phrases.some((ph) => ph.id === "ops")).toBe(false); // desativada some
    // equipadas padrão sem a desativada
    expect(state.equippedIds).not.toContain("ops");
    // compra pelo preço novo
    const r = (await call("buyQuickPhrase", { profileId: p.id, sessionToken: p.token, phraseId: "me-respeita" })) as { coins: number };
    expect(r.coins).toBe(5000 - 999);
    // sem nenhuma grátis ativa o Admin não salva
    const semGratis = semQuase.map((ph) => ({ ...ph, free: false }));
    expect((await callErr("adminUpdateQuickPhrases", { ...adminAuth(), config: { phrases: semGratis } })).message)
      .toContain("grátis ativa");
    // id duplicado também não
    const duplicada = [...semQuase, { ...semQuase[0] }];
    expect((await callErr("adminUpdateQuickPhrases", { ...adminAuth(), config: { phrases: duplicada } })).message)
      .toContain("mesmo id");
  });

  test("sem sessão é recusado", async () => {
    const p = await makeProfile();
    expect((await callErr("getQuickPhrases", { profileId: p.id })).message).toBeTruthy();
    expect((await callErr("buyQuickPhrase", { profileId: p.id, phraseId: "me-respeita" })).message).toBeTruthy();
  });
});
