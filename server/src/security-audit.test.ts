// GG Bilhar — testes da auditoria de segurança (v2.53).
//
// Cobrem C1 (sessão obrigatória + migração de perfil legado), C2
// (atomicidade de saldo e de recompensas), A3 (shots obrigatório no
// recordMatch), A1 (argon2id + re-hash do legado), A5 (rate limiting),
// M1 (auditoria Admin, reset/delete), M2 (tentativas de PIN), M3
// (logout), M4 (ledger com moeda), M6 (e-mail único) e M7 (SSV sem
// strike na vítima).
//
// Roda contra um SQLite em memória com as migrations de drizzle/
// aplicadas — ou seja, a migração 0025 também é exercitada aqui.
// Sem rede, sem Render, sem tocar no ao vivo.
//
// NOTA: os baldes de rate limit e de PIN vivem em memória no módulo
// de ações e NÃO são zerados entre testes — por isso os testes usam
// e-mails/perfis distintos por caso, e o teste de bloqueio de PIN é
// o ÚLTIMO do arquivo.

import { describe, test, expect, beforeAll } from "bun:test";
import { createHash, randomUUID } from "node:crypto";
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

function legacySha256(password: string): string {
  return createHash("sha256").update(`gg-bilhar:${password}`, "utf8").digest("hex");
}

let profileSeq = 0;

/** Insere um perfil direto no banco (sem passar pela ação, para não
 * gastar o rate limit de criação). Devolve o id. */
async function makeProfile(opts?: {
  email?: string;
  password?: string;
  legacyPassword?: string;
  coins?: number;
  gems?: number;
}): Promise<number> {
  profileSeq += 1;
  const n = profileSeq;
  const email = opts?.email ?? `teste${n}@exemplo.com`;
  let passwordHash = "";
  if (opts?.password) passwordHash = await Bun.password.hash(opts.password, { algorithm: "argon2id" });
  if (opts?.legacyPassword) passwordHash = legacySha256(opts.legacyPassword);
  const rows = await db
    .insert(schema.profiles)
    .values({
      name: `Jogador${n}`,
      email,
      passwordHash,
      coins: opts?.coins ?? 1000,
      gems: opts?.gems ?? 0,
    })
    .returning({ id: schema.profiles.id });
  return rows[0]!.id;
}

async function getProfile(id: number) {
  const rows = await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1);
  return rows[0]!;
}

async function login(email: string, password: string): Promise<{ profileId: number; sessionToken: string }> {
  const res = (await call("loginProfile", { email, password })) as { profileId: number; sessionToken: string };
  return res;
}

// Sessão do dono cacheada: o rate limit de login é 10/15min por
// e-mail e o arquivo já loga o dono várias vezes (v3.0/G6).
let ownerSessionCache: Promise<{ profileId: number; sessionToken: string }> | null = null;
function ownerLogin() {
  ownerSessionCache ??= login("dono@exemplo.com", "dono1234");
  return ownerSessionCache;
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
  // O primeiro perfil criado é o dono (ADMIN_EMAIL vazio nos testes).
  await makeProfile({ email: "dono@exemplo.com", password: "dono1234", coins: 100000, gems: 10000 });
  // PIN de fábrica bloqueia ações de dono: troca já no setup
  const ownerSetup = await login("dono@exemplo.com", "dono1234");
  await call("adminChangePin", { callerProfileId: 1, sessionToken: ownerSetup.sessionToken, pin: "1234", newPin: "4321" });
});

describe("migração 0025 aplicada", () => {
  test("tabelas novas existem e ledger tem currency/idempotency", async () => {
    const tables = await db.all<{ name: string }>(
      "select name from sqlite_master where type='table' and name in ('admin_audit_log','pass_claims','tournament_stage_bonuses')",
    );
    expect(tables.map((t) => t.name).sort()).toEqual([
      "admin_audit_log",
      "pass_claims",
      "tournament_stage_bonuses",
    ]);
    const cols = await db.all<{ name: string }>("pragma table_info(ledger)");
    const names = cols.map((c) => c.name);
    expect(names).toContain("currency");
    expect(names).toContain("idempotency_key");
    const pcols = await db.all<{ name: string }>("pragma table_info(profiles)");
    expect(pcols.map((c) => c.name)).toContain("deleted");
  });
});

describe("C1 — sessão obrigatória", () => {
  test("ação mutante sem token é recusada", async () => {
    const id = await makeProfile({ password: "senha123", coins: 5000 });
    const err = await callErr("buyItem", { profileId: id, itemId: "cue-pro-black" });
    expect(err.message).toMatch(/Sessão expirada/);
    expect((await getProfile(id)).coins).toBe(5000);
  });

  test("ação mutante com token de outro perfil é recusada", async () => {
    const victim = await makeProfile({ password: "senha123", coins: 5000 });
    const attackerId = await makeProfile({ password: "senha123", coins: 5000 });
    const attackerRow = await getProfile(attackerId);
    const attacker = await login(attackerRow.email, "senha123");
    const err = await callErr("buyItem", {
      profileId: victim,
      sessionToken: attacker.sessionToken,
      itemId: "cue-pro-black",
    });
    expect(err.message).toMatch(/Sessão expirada/);
    expect((await getProfile(victim)).coins).toBe(5000);
  });

  test("ação mutante com o próprio token funciona", async () => {
    const id = await makeProfile({ password: "senha123", coins: 5000 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    const res = (await call("buyItem", { profileId: id, sessionToken, itemId: "cue-pro-black" })) as {
      coins: number;
      gems: number;
    };
    expect(res.coins).toBe(3800);
    expect((await getProfile(id)).coins).toBe(3800);
  });

  test("getState de conta com senha sem token é recusado; com token passa", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1000 });
    const row = await getProfile(id);
    const err = await callErr("getState", { profileId: id });
    expect(err.message).toMatch(/Sessão expirada/);
    const { sessionToken } = await login(row.email, "senha123");
    const state = (await call("getState", { profileId: id, callerProfileId: id, sessionToken })) as {
      profile: { id: number };
    };
    expect(state.profile.id).toBe(id);
    const bad = await callErr("getState", { profileId: id, callerProfileId: id, sessionToken: "token-invalido-12345678" });
    expect(bad.message).toMatch(/Sessão expirada/);
  });

  test("getState de perfil legado sem senha NÃO é legível sem token (G6 v3.0)", async () => {
    const id = await makeProfile({ email: "", coins: 1000 });
    const err = await callErr("getState", { profileId: id });
    expect(err.message).toMatch(/recuperação assistida/);
    // o dono autenticado continua podendo ler (recuperação assistida)
    const owner = await ownerLogin();
    const state = (await call("getState", {
      profileId: id, callerProfileId: 1, sessionToken: owner.sessionToken,
    })) as { profile: { hasPassword: boolean } };
    expect(state.profile.hasPassword).toBe(false);
  });

  test("sessão inválida repetida grava um evento só no registro (v2.77)", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1000 });
    for (let i = 0; i < 3; i += 1) {
      const err = await callErr("getState", {
        profileId: id,
        callerProfileId: id,
        sessionToken: "token-morto-12345678",
      });
      expect(err.message).toMatch(/Sessão expirada/);
    }
    // G6/G1 (v3.0): sem sessão válida o evento NÃO é atribuído ao id
    // alegado (profileId null) e o estrangulamento continua valendo.
    const attributed = await db
      .select()
      .from(schema.securityEvents)
      .where(
        and(
          eq(schema.securityEvents.profileId, id),
          eq(schema.securityEvents.kind, "sessao_invalida_leitura"),
        ),
      );
    expect(attributed.length).toBe(0);
    const unattributed = (await db
      .select()
      .from(schema.securityEvents)
      .where(eq(schema.securityEvents.kind, "sessao_invalida_leitura")))
      .filter((e) => e.profileId === null);
    expect(unattributed.length).toBe(1);
  });

  test("site e app logados ao mesmo tempo; sair de um não derruba o outro (v2.77)", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1000 });
    const row = await getProfile(id);
    const site = await login(row.email, "senha123");
    const app = await login(row.email, "senha123");
    expect(site.sessionToken).not.toBe(app.sessionToken);
    for (const sessionToken of [site.sessionToken, app.sessionToken]) {
      const state = (await call("getState", { profileId: id, callerProfileId: id, sessionToken })) as {
        profile: { id: number };
      };
      expect(state.profile.id).toBe(id);
    }
    await call("logoutProfile", { profileId: id, sessionToken: site.sessionToken });
    const siteErr = await callErr("getState", {
      profileId: id,
      callerProfileId: id,
      sessionToken: site.sessionToken,
    });
    expect(siteErr.message).toMatch(/Sessão expirada/);
    const appState = (await call("getState", {
      profileId: id,
      callerProfileId: id,
      sessionToken: app.sessionToken,
    })) as { profile: { id: number } };
    expect(appState.profile.id).toBe(id);
  });

  test("banimento derruba todas as sessões (site + app) (v2.77)", async () => {
    const owner = await ownerLogin();
    const id = await makeProfile({ password: "senha123", coins: 1000 });
    const row = await getProfile(id);
    const site = await login(row.email, "senha123");
    const app = await login(row.email, "senha123");
    await call("adminBanProfile", {
      callerProfileId: 1,
      sessionToken: owner.sessionToken,
      pin: "4321",
      profileId: id,
      type: "temporario",
      days: 7,
      reason: "teste v2.77",
    });
    expect(await db.select().from(schema.sessions).where(eq(schema.sessions.profileId, id))).toEqual([]);
    for (const sessionToken of [site.sessionToken, app.sessionToken]) {
      const err = await callErr("getState", { profileId: id, callerProfileId: id, sessionToken });
      expect(err.message).toMatch(/Sessão expirada|banida/i);
    }
  });

  test("listProfiles não devolve coins", async () => {
    const res = (await call("listProfiles", {})) as { profiles: Array<Record<string, unknown>> };
    expect(res.profiles.length).toBeGreaterThan(0);
    for (const p of res.profiles) expect(p).not.toHaveProperty("coins");
  });

  test("checkAdminAccess sem token não revela o dono", async () => {
    const owner = (await call("checkAdminAccess", { profileId: 1 })) as { isAdmin: boolean };
    expect(owner.isAdmin).toBe(false);
    const { sessionToken } = await login("dono@exemplo.com", "dono1234");
    const ownerOk = (await call("checkAdminAccess", { profileId: 1, sessionToken })) as { isAdmin: boolean };
    expect(ownerOk.isAdmin).toBe(true);
  });
});

describe("C1 — migração de perfil legado", () => {
  test("perfil sem senha define senha uma vez e passa a usar sessão", async () => {
    const id = await makeProfile({ email: "", coins: 1000 });
    // sem senha, a ação mutante pede para definir a senha
    const err = await callErr("claimDaily", { profileId: id });
    expect(err.message).toMatch(/ainda não tem senha/);
    // G6 (v3.0): sem prova de identidade a migração é recusada
    const semProva = await callErr("setProfilePassword", {
      profileId: id,
      email: `legado${id}@exemplo.com`,
      password: "nova-senha-1",
    });
    expect(semProva.message).toMatch(/recuperação assistida/);
    expect((await getProfile(id)).passwordHash).toBe("");
    // migração assistida pelo dono autenticado: define e-mail + senha
    const owner = await ownerLogin();
    const migrated = (await call("setProfilePassword", {
      profileId: id,
      callerProfileId: 1,
      sessionToken: owner.sessionToken,
      email: `legado${id}@exemplo.com`,
      password: "nova-senha-1",
    })) as { profileId: number; sessionToken: string };
    expect(migrated.profileId).toBe(id);
    expect(migrated.sessionToken.length).toBeGreaterThan(10);
    // segunda tentativa de migração é recusada
    const err2 = await callErr("setProfilePassword", {
      profileId: id,
      callerProfileId: 1,
      sessionToken: owner.sessionToken,
      email: `outro${id}@exemplo.com`,
      password: "outra-senha-1",
    });
    expect(err2.message).toMatch(/já tem senha/);
    // login com a senha nova funciona e a ação mutante passa
    const { sessionToken } = await login(`legado${id}@exemplo.com`, "nova-senha-1");
    const daily = (await call("claimDaily", { profileId: id, sessionToken })) as { coins: number };
    expect(daily.coins).toBeGreaterThan(1000);
  });

  test("migração com e-mail já usado é recusada", async () => {
    const id = await makeProfile({ email: "", coins: 1000 });
    const owner = await ownerLogin();
    const err = await callErr("setProfilePassword", {
      profileId: id,
      callerProfileId: 1,
      sessionToken: owner.sessionToken,
      email: "dono@exemplo.com",
      password: "senha-qualquer-1",
    });
    expect(err.message).toMatch(/já está cadastrado/);
  });
});

describe("A1 — senhas argon2id + re-hash do legado", () => {
  test("login com hash SHA-256 legado funciona e re-escreve para argon2id", async () => {
    const id = await makeProfile({ legacyPassword: "senha-legada-1", coins: 1000 });
    const before = await getProfile(id);
    expect(before.passwordHash).toMatch(/^[0-9a-f]{64}$/);
    const row = before;
    const { sessionToken } = await login(row.email, "senha-legada-1");
    expect(sessionToken.length).toBeGreaterThan(10);
    const after = await getProfile(id);
    expect(after.passwordHash.startsWith("$argon2id$")).toBe(true);
    // o login continua funcionando com o hash novo
    const again = await login(row.email, "senha-legada-1");
    expect(again.sessionToken.length).toBeGreaterThan(10);
  });

  test("senha errada não entra", async () => {
    const id = await makeProfile({ password: "senha-certa-1", coins: 1000 });
    const row = await getProfile(id);
    const err = await callErr("loginProfile", { email: row.email, password: "senha-errada-1" });
    expect(err.message).toMatch(/E-mail ou senha incorretos/);
  });

  test("createProfile guarda argon2id, não SHA-256", async () => {
    const res = (await call("createProfile", {
      name: "Novo",
      email: `novo${Date.now()}@exemplo.com`,
      password: "senha-nova-1",
    })) as { profileId: number };
    const row = await getProfile(res.profileId);
    expect(row.passwordHash.startsWith("$argon2id$")).toBe(true);
  });
});

describe("C2 — atomicidade", () => {
  test("duas compras concorrentes de 1200 com saldo 1500: só uma passa, saldo nunca negativo", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1500 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    const results = await Promise.allSettled([
      call("buyItem", { profileId: id, sessionToken, itemId: "cue-pro-black" }),
      call("buyItem", { profileId: id, sessionToken, itemId: "avatar-queen" }),
    ]);
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");
    expect(ok.length).toBe(1);
    expect(failed.length).toBe(1);
    const after = await getProfile(id);
    expect(after.coins).toBe(300);
    expect(after.coins).toBeGreaterThanOrEqual(0);
    const inv = await db.select().from(schema.inventory).where(eq(schema.inventory.profileId, id));
    expect(inv.length).toBe(1);
  });

  test("compra duplicada do mesmo item com saldo para duas: debita uma e estorna a outra", async () => {
    const id = await makeProfile({ password: "senha123", coins: 3000 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    const results = await Promise.allSettled([
      call("buyItem", { profileId: id, sessionToken, itemId: "cue-pro-black" }),
      call("buyItem", { profileId: id, sessionToken, itemId: "cue-pro-black" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    const after = await getProfile(id);
    expect(after.coins).toBe(1800);
    const inv = await db
      .select()
      .from(schema.inventory)
      .where(and(eq(schema.inventory.profileId, id), eq(schema.inventory.itemId, "cue-pro-black")));
    expect(inv.length).toBe(1);
  });

  test("câmbio concorrente não lucra nem negativa: 20000 moedas, dois pack-gemas-l", async () => {
    const id = await makeProfile({ password: "senha123", coins: 20000 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    const results = await Promise.allSettled([
      call("exchangePack", { profileId: id, sessionToken, packId: "pack-gemas-l" }),
      call("exchangePack", { profileId: id, sessionToken, packId: "pack-gemas-l" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    const after = await getProfile(id);
    expect(after.coins).toBe(0);
    expect(after.gems).toBe(200);
  });

  test("ciclo de câmbio não lucra: 20000 moedas viram no máximo 200 gemas sem volta lucrativa", async () => {
    const id = await makeProfile({ password: "senha123", coins: 20000 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    await call("exchangePack", { profileId: id, sessionToken, packId: "pack-gemas-l" });
    const mid = await getProfile(id);
    expect(mid.coins).toBe(0);
    expect(mid.gems).toBe(200);
    // 200 gemas compram 4000 + 9600 moedas (packs de 50 e 120 gemas)
    await call("exchangePack", { profileId: id, sessionToken, packId: "pack-moedas-s" });
    await call("exchangePack", { profileId: id, sessionToken, packId: "pack-moedas-m" });
    const after = await getProfile(id);
    // valor final em moedas (gema vale 100 na compra): 13600 + 30*100
    const value = after.coins + after.gems * 100;
    expect(value).toBeLessThan(20000);
    expect(after.coins).toBe(13600);
    expect(after.gems).toBe(30);
  });

  test("duplo claim do mesmo nível do passe paga uma vez só", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1000 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    await db.insert(schema.passProgress).values({ profileId: id, season: "temporada-1", points: 20000 });
    const results = await Promise.allSettled([
      call("claimPassReward", { profileId: id, sessionToken, tier: 1, track: "free" }),
      call("claimPassReward", { profileId: id, sessionToken, tier: 1, track: "free" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBe(1);
    expect(results.filter((r) => r.status === "rejected").length).toBe(1);
    const after = await getProfile(id);
    expect(after.coins).toBe(1200); // +200 do nível 1, uma vez só
    const claims = await db.select().from(schema.passClaims).where(eq(schema.passClaims.profileId, id));
    expect(claims.length).toBe(1);
  });
});

describe("A3 — recordMatch exige shots", () => {
  test("schema recusa recordMatch sem o campo shots", () => {
    expect(() =>
      action("recordMatch").request.parse({
        profileId: 1,
        mode: "8ball",
        won: true,
        difficulty: "medio",
        ballsPotted: 5,
      }),
    ).toThrow();
  });

  test("shots vazio com bolas encaçapadas é NEGADO sem crédito (T8, v2.54)", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1000 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    const err = await callErr("recordMatch", {
      profileId: id,
      sessionToken,
      mode: "8ball",
      won: true,
      difficulty: "medio",
      ballsPotted: 5,
      shots: [],
    });
    expect(err.message).toMatch(/nenhuma tacada registrada/);
    const after = await getProfile(id);
    expect(after.coins).toBe(1000); // nada creditado (antes: +210)
    expect(after.xp).toBe(0);
    expect(after.level).toBe(1);
    expect(after.strikes).toBe(1); // strike leve, como a telemetria incoerente
    const history = await db
      .select()
      .from(schema.matchHistory)
      .where(eq(schema.matchHistory.profileId, id));
    expect(history.length).toBe(0); // sem registro de vitória
  });

  test("derrota com 0 bolas e shots vazio continua aceita (nada a negar)", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1000 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    await call("recordMatch", {
      profileId: id,
      sessionToken,
      mode: "8ball",
      won: false,
      difficulty: "medio",
      ballsPotted: 0,
      shots: [],
    });
    expect((await getProfile(id)).strikes).toBe(0);
  });

  test("bolas demais para as tacadas (shots não vazio) continua aceita com strike", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1000 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    await call("recordMatch", {
      profileId: id,
      sessionToken,
      mode: "8ball",
      won: false,
      difficulty: "medio",
      ballsPotted: 6,
      shots: [{ angle: 1.2, power: 0.5, spinX: 0, spinY: 0 }],
    });
    const after = await getProfile(id);
    expect(after.strikes).toBe(1);
    const history = await db
      .select()
      .from(schema.matchHistory)
      .where(eq(schema.matchHistory.profileId, id));
    expect(history.length).toBe(1); // aceita (só marcada para revisão)
  });

  test("shots coerentes não geram strike", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1000 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    await call("recordMatch", {
      profileId: id,
      sessionToken,
      mode: "8ball",
      won: true,
      difficulty: "medio",
      ballsPotted: 5,
      shots: [
        { angle: 1.2, power: 0.5, spinX: 0, spinY: 0 },
        { angle: 2.1, power: 0.7, spinX: 0.1, spinY: 0 },
      ],
    });
    expect((await getProfile(id)).strikes).toBe(0);
  });
});

describe("M4 — ledger com moeda", () => {
  test("claimAppReward registra gemas com currency=gems e balanceAfter de gemas", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1000, gems: 10 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    const res = (await call("claimAppReward", {
      profileId: id,
      sessionToken,
      deviceId: `aparelho-${id}-teste`,
    })) as { credited: boolean; gems: number };
    expect(res.credited).toBe(true);
    expect(res.gems).toBe(40);
    const led = await db
      .select()
      .from(schema.ledger)
      .where(eq(schema.ledger.profileId, id));
    expect(led.length).toBe(1);
    expect(led[0]!.currency).toBe("gems");
    expect(led[0]!.delta).toBe(30);
    expect(led[0]!.balanceAfter).toBe(40);
    expect(led[0]!.idempotencyKey).toBe(`app-reward:${id}`);
  });

  test("segundo claimAppReward não paga de novo", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1000, gems: 0 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    await call("claimAppReward", { profileId: id, sessionToken, deviceId: `aparelho-${id}-b` });
    const res = (await call("claimAppReward", { profileId: id, sessionToken, deviceId: `aparelho-${id}-b` })) as {
      credited: boolean;
      alreadyClaimed: boolean;
    };
    expect(res.credited).toBe(false);
    expect(res.alreadyClaimed).toBe(true);
    expect((await getProfile(id)).gems).toBe(30);
  });
});

describe("M6 — e-mail único", () => {
  test("dois cadastros com o mesmo e-mail: o segundo é recusado", async () => {
    const email = `duplicado${Date.now()}@exemplo.com`;
    await call("createProfile", { name: "Primeiro", email, password: "senha-1234" });
    const err = await callErr("createProfile", { name: "Segundo", email, password: "senha-1234" });
    expect(err.message).toMatch(/já está cadastrado/);
  });

  test("o índice único existe no banco (insert direto duplica e falha)", async () => {
    const email = `direto${Date.now()}@exemplo.com`;
    await db.insert(schema.profiles).values({ name: "A", email, passwordHash: "x" });
    let threw: unknown = null;
    try {
      await db.insert(schema.profiles).values({ name: "B", email, passwordHash: "y" });
    } catch (e) {
      threw = e;
    }
    expect(threw).not.toBeNull();
    const detail = String((threw as Error)?.message ?? threw) +
      String(((threw as { cause?: unknown } | null)?.cause as Error | undefined)?.message ?? "");
    expect(detail).toMatch(/unique/i);
  });
});

describe("M7 — SSV não emoldura a vítima", () => {
  test("assinatura inválida não dá strike no perfil alegado", async () => {
    const id = await makeProfile({ password: "senha123", coins: 1000 });
    const before = await db
      .select()
      .from(schema.punishments)
      .where(eq(schema.punishments.profileId, id));
    expect(before.length).toBe(0);
    process.env.ADMOB_SSV_KEY = "chave-de-teste-ssv";
    try {
      const err = await callErr("verifyAdReward", {
        profileId: id,
        provider: "admob",
        placementId: "qualquer",
        reward: "1",
        timestamp: Math.floor(Date.now() / 1000),
        signature: "assinatura-falsa-1234567890",
      });
      expect(err.message).toMatch(/Assinatura do callback/);
    } finally {
      delete process.env.ADMOB_SSV_KEY;
    }
    const after = await db
      .select()
      .from(schema.punishments)
      .where(eq(schema.punishments.profileId, id));
    expect(after.length).toBe(0);
    expect((await getProfile(id)).strikes).toBe(0);
    const events = await db
      .select()
      .from(schema.securityEvents)
      .where(eq(schema.securityEvents.kind, "ssv_assinatura_invalida"));
    expect(events.length).toBeGreaterThan(0);
  });

  test("sem chave configurada, verifyAdReward não credita nem pune", async () => {
    delete process.env.ADMOB_SSV_KEY;
    delete process.env.UNITY_SSV_SECRET;
    const id = await makeProfile({ password: "senha123", coins: 1000 });
    const res = (await call("verifyAdReward", {
      profileId: id,
      provider: "admob",
      placementId: "qualquer",
      reward: "1",
      timestamp: Math.floor(Date.now() / 1000),
      signature: "qualquer-assinatura-123456",
    })) as { configured: boolean; credited: boolean };
    expect(res.configured).toBe(false);
    expect(res.credited).toBe(false);
  });
});

describe("M3 — logout revoga a sessão", () => {
  test("logout apaga a sessão: o token morre", async () => {
    const id = await makeProfile({ password: "senha123", coins: 5000 });
    const row = await getProfile(id);
    const { sessionToken } = await login(row.email, "senha123");
    await call("buyItem", { profileId: id, sessionToken, itemId: "cue-pro-black" });
    await call("logout", { profileId: id, sessionToken });
    const err = await callErr("buyItem", { profileId: id, sessionToken, itemId: "skin-aipo" });
    expect(err.message).toMatch(/Sessão expirada/);
  });

  test("logoutAll encerra todas as sessões do perfil", async () => {
    const id = await makeProfile({ password: "senha123", coins: 5000 });
    const row = await getProfile(id);
    const s1 = await login(row.email, "senha123");
    const s2 = await login(row.email, "senha123");
    expect(s1.sessionToken).not.toBe(s2.sessionToken);
    await call("logoutAll", { profileId: id, sessionToken: s1.sessionToken });
    for (const token of [s1.sessionToken, s2.sessionToken]) {
      const err = await callErr("buyItem", { profileId: id, sessionToken: token, itemId: "skin-aipo" });
      expect(err.message).toMatch(/Sessão expirada/);
    }
  });
});

describe("A5 — rate limiting", () => {
  test("11 logins errados no mesmo e-mail: o 11º é 429", async () => {
    const email = `forca${Date.now()}@exemplo.com`;
    let last: Error | null = null;
    for (let i = 0; i < 11; i++) {
      last = await callErr("loginProfile", { email, password: "errada" });
    }
    expect((last as unknown as { statusCode?: number }).statusCode).toBe(429);
    expect(last!.message).toMatch(/Muitas tentativas/);
  });
});

describe("M1 — Admin: auditoria, reset e delete", () => {
  test("adminSetWallet só de gemas grava ledger de gemas e auditoria", async () => {
    const { sessionToken } = await login("dono@exemplo.com", "dono1234");
    const victim = await makeProfile({ password: "senha123", coins: 100, gems: 5 });
    await call("adminSetWallet", {
      callerProfileId: 1,
      sessionToken,
      pin: "4321",
      profileId: victim,
      gems: 50,
    });
    const led = await db
      .select()
      .from(schema.ledger)
      .where(eq(schema.ledger.profileId, victim));
    const gemsLines = led.filter((l) => l.currency === "gems");
    expect(gemsLines.length).toBe(1);
    expect(gemsLines[0]!.delta).toBe(45);
    expect(gemsLines[0]!.balanceAfter).toBe(50);
    const audit = await db
      .select()
      .from(schema.adminAuditLog)
      .where(eq(schema.adminAuditLog.action, "adminSetWallet"));
    expect(audit.length).toBeGreaterThan(0);
    expect(audit[0]!.adminProfileId).toBe(1);
    expect(audit[0]!.targetProfileId).toBe(victim);
  });

  test("adminResetProfile zera passe, histórico, strikes e sessões", async () => {
    const { sessionToken } = await login("dono@exemplo.com", "dono1234");
    const victim = await makeProfile({ password: "senha123", coins: 100, gems: 5 });
    const vrow = await getProfile(victim);
    const vsession = await login(vrow.email, "senha123");
    await db.insert(schema.passProgress).values({ profileId: victim, season: "temporada-1", points: 9999, eliteOwned: 1 });
    await db.insert(schema.matchHistory).values({
      profileId: victim, mode: "8ball", won: 1, difficulty: "medio",
      opponentName: "IA", ballsPotted: 3, coinsEarned: 100, xpEarned: 50,
    });
    await db.update(schema.profiles).set({ strikes: 2, deviceId: "aparelho-x" }).where(eq(schema.profiles.id, victim));
    await call("adminResetProfile", { callerProfileId: 1, sessionToken, pin: "4321", profileId: victim });
    const after = await getProfile(victim);
    expect(after.strikes).toBe(0);
    expect(after.deviceId).toBe("");
    expect(after.level).toBe(1);
    expect(await db.select().from(schema.passProgress).where(eq(schema.passProgress.profileId, victim))).toEqual([]);
    expect(await db.select().from(schema.matchHistory).where(eq(schema.matchHistory.profileId, victim))).toEqual([]);
    expect(await db.select().from(schema.sessions).where(eq(schema.sessions.profileId, victim))).toEqual([]);
    // a sessão do alvo morreu: o token antigo não vale mais
    const err = await callErr("buyItem", { profileId: victim, sessionToken: vsession.sessionToken, itemId: "skin-aipo" });
    expect(err.message).toMatch(/Sessão expirada/);
  });

  test("adminDeleteProfile preserva o ledger e marca o perfil como apagado", async () => {
    const { sessionToken } = await login("dono@exemplo.com", "dono1234");
    const victim = await makeProfile({ password: "senha123", coins: 5000 });
    const vrow = await getProfile(victim);
    const vsession = await login(vrow.email, "senha123");
    await call("buyItem", { profileId: victim, sessionToken: vsession.sessionToken, itemId: "cue-pro-black" });
    const ledBefore = await db.select().from(schema.ledger).where(eq(schema.ledger.profileId, victim));
    expect(ledBefore.length).toBeGreaterThan(0);
    await call("adminDeleteProfile", { callerProfileId: 1, sessionToken, pin: "4321", profileId: victim });
    const after = await getProfile(victim);
    expect(after.deleted).toBe(1);
    expect(after.name).toBe("Conta removida");
    expect(after.email).toBe("");
    const ledAfter = await db.select().from(schema.ledger).where(eq(schema.ledger.profileId, victim));
    expect(ledAfter.length).toBe(ledBefore.length);
    // a conta apagada não entra mais nem é listada
    const loginErr = await callErr("loginProfile", { email: vrow.email, password: "senha123" });
    expect(loginErr.message).toMatch(/E-mail ou senha incorretos/);
    const listed = (await call("listProfiles", {})) as { profiles: Array<{ id: number }> };
    expect(listed.profiles.some((p) => p.id === victim)).toBe(false);
  });

  test("reset/delete não aceitam o próprio dono como alvo", async () => {
    const { sessionToken } = await login("dono@exemplo.com", "dono1234");
    const resetErr = await callErr("adminResetProfile", { callerProfileId: 1, sessionToken, pin: "4321", profileId: 1 });
    expect(resetErr.message).toMatch(/própria conta/);
    const delErr = await callErr("adminDeleteProfile", { callerProfileId: 1, sessionToken, pin: "4321", profileId: 1 });
    expect(delErr.message).toMatch(/própria conta/);
    expect((await getProfile(1)).deleted).toBe(0);
  });

  test("adminListAuditLog devolve a trilha", async () => {
    const { sessionToken } = await login("dono@exemplo.com", "dono1234");
    const res = (await call("adminListAuditLog", {
      callerProfileId: 1,
      sessionToken,
      pin: "4321",
      limit: 50,
    })) as { total: number; entries: Array<{ action: string }> };
    expect(res.total).toBeGreaterThan(0);
    expect(res.entries.some((e) => e.action === "adminSetWallet")).toBe(true);
  });
});

// M2 — POR ÚLTIMO: depois de 5 PINs errados o dono fica bloqueado por
// 15 min (o balde é em memória e compartilhado com os testes acima).
describe("M2 — tentativas de PIN", () => {
  test("5 PINs errados bloqueiam o 6º por 15 minutos", async () => {
    const { sessionToken } = await login("dono@exemplo.com", "dono1234");
    for (let i = 0; i < 5; i++) {
      const err = await callErr("adminVerifyPin", { callerProfileId: 1, sessionToken, pin: "9999" });
      expect(err.message).toMatch(/PIN incorreto/);
    }
    const blocked = await callErr("adminVerifyPin", { callerProfileId: 1, sessionToken, pin: "9999" });
    expect(blocked.message).toMatch(/Muitas tentativas de PIN/);
    const evenRight = await callErr("adminVerifyPin", { callerProfileId: 1, sessionToken, pin: "4321" });
    expect(evenRight.message).toMatch(/Muitas tentativas de PIN/);
  });
});
