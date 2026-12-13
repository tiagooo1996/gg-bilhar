// GG Bilhar — testes de sessão longa com renovação (v2.78).
//
// Contexto: o dono relatou "minha sessão fica só expirando" logo
// depois da v2.77. A causa era o editor de jogador do Admin chamando
// getState do ALVO com callerProfileId = alvo e o token do dono — o
// servidor recusava a sessão do alvo e a saída limpa do cliente
// apagava a sessão válida do dono. A correção do caller é no
// cliente (Admin.tsx); aqui cobrimos o lado do servidor:
//
//  1. login cria sessão de ~30 dias, guardada no banco (sobrevive a
//     deploy/reinício — não mora em memória);
//  2. validade desliza com o uso: faltando <15 dias, getState do
//     próprio perfil e ação mutante (requireSession) renovam p/ 30;
//  3. faltando >=15 dias, o uso NÃO mexe na validade;
//  4. sessão vencida continua morta (uso não ressuscita) e o erro é
//     o de sessão expirada;
//  5. dois aparelhos ao mesmo tempo: login novo não derruba o
//     anterior; sair de um não derruba o outro;
//  6. leitura do Admin: dono lendo outro perfil com
//     callerProfileId = dono funciona; callerProfileId = alvo com
//     token do dono é recusado (era o bug do cliente).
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
const DAY = 24 * 60 * 60 * 1000;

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

let profileSeq = 0;

async function makeProfile(name: string): Promise<{ id: number; token: string; email: string }> {
  profileSeq += 1;
  const n = profileSeq;
  const email = `sessao${n}@exemplo.com`;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db
    .insert(schema.profiles)
    .values({ name, email, passwordHash, coins: 1000, gems: 0 })
    .returning({ id: schema.profiles.id });
  const id = rows[0]!.id;
  const res = (await call("loginProfile", { email, password: "senha123" })) as {
    sessionToken: string;
  };
  return { id, token: res.sessionToken, email };
}

async function sessionRows(profileId: number) {
  return db.select().from(schema.sessions).where(eq(schema.sessions.profileId, profileId));
}

async function setAllSessionsExpiry(profileId: number, expiresAtMs: number): Promise<void> {
  await db
    .update(schema.sessions)
    .set({ expiresAt: new Date(expiresAtMs) })
    .where(eq(schema.sessions.profileId, profileId));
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

describe("Sessão longa com renovação deslizante (v2.78)", () => {
  test("login cria sessão de ~30 dias guardada no banco", async () => {
    const p = await makeProfile("Dono Sessao");
    const rows = await sessionRows(p.id);
    expect(rows.length).toBe(1);
    const remaining = rows[0]!.expiresAt.getTime() - Date.now();
    expect(remaining).toBeGreaterThan(29 * DAY);
    expect(remaining).toBeLessThan(31 * DAY);
  });

  test("uso com menos de 15 dias restantes renova para ~30 (getState próprio)", async () => {
    const p = await makeProfile("Renova GetState");
    await setAllSessionsExpiry(p.id, Date.now() + 10 * DAY);
    await call("getState", { profileId: p.id, callerProfileId: p.id, sessionToken: p.token });
    const rows = await sessionRows(p.id);
    const remaining = rows[0]!.expiresAt.getTime() - Date.now();
    expect(remaining).toBeGreaterThan(29 * DAY);
  });

  test("ação mutante também renova (requireSession)", async () => {
    const p = await makeProfile("Renova Mutante");
    await setAllSessionsExpiry(p.id, Date.now() + 5 * DAY);
    await call("renameProfile", { profileId: p.id, sessionToken: p.token, name: "Renova Mutante 2" });
    const rows = await sessionRows(p.id);
    const remaining = rows[0]!.expiresAt.getTime() - Date.now();
    expect(remaining).toBeGreaterThan(29 * DAY);
  });

  test("uso com 20 dias restantes não mexe na validade", async () => {
    const p = await makeProfile("Sem Renovar");
    const target = Date.now() + 20 * DAY;
    await setAllSessionsExpiry(p.id, target);
    await call("getState", { profileId: p.id, callerProfileId: p.id, sessionToken: p.token });
    const rows = await sessionRows(p.id);
    expect(Math.abs(rows[0]!.expiresAt.getTime() - target)).toBeLessThan(60_000);
  });

  test("sessão vencida continua morta e o erro é de sessão expirada", async () => {
    const p = await makeProfile("Vencida");
    await setAllSessionsExpiry(p.id, Date.now() - DAY);
    await expect(
      call("getState", { profileId: p.id, callerProfileId: p.id, sessionToken: p.token }),
    ).rejects.toThrow("Sessão expirada");
    const rows = await sessionRows(p.id);
    expect(rows[0]!.expiresAt.getTime()).toBeLessThan(Date.now());
  });

  test("dois aparelhos: login novo não derruba o anterior; sair de um não derruba o outro", async () => {
    const p = await makeProfile("Dois Aparelhos");
    const second = (await call("loginProfile", {
      email: p.email,
      password: "senha123",
    })) as { sessionToken: string };
    expect(second.sessionToken).not.toBe(p.token);
    // token do primeiro aparelho continua válido
    await call("getState", { profileId: p.id, callerProfileId: p.id, sessionToken: p.token });
    await call("getState", {
      profileId: p.id,
      callerProfileId: p.id,
      sessionToken: second.sessionToken,
    });
    // sair do primeiro não derruba o segundo
    await call("logoutProfile", { profileId: p.id, sessionToken: p.token });
    await expect(
      call("getState", { profileId: p.id, callerProfileId: p.id, sessionToken: p.token }),
    ).rejects.toThrow("Sessão expirada");
    await call("getState", {
      profileId: p.id,
      callerProfileId: p.id,
      sessionToken: second.sessionToken,
    });
  });

  test("Admin lendo outro perfil: caller = dono funciona; caller = alvo com token do dono é recusado", async () => {
    // o primeiro perfil deste banco é o dono (ADMIN_EMAIL não setado)
    const all = await db.select({ id: schema.profiles.id }).from(schema.profiles);
    const ownerId = Math.min(...all.map((r) => r.id));
    const ownerLogin = (await call("loginProfile", {
      email: "sessao1@exemplo.com",
      password: "senha123",
    })) as { sessionToken: string };
    const target = await makeProfile("Alvo Do Admin");
    // jeito corrigido (v2.78): callerProfileId é o dono
    const state = (await call("getState", {
      profileId: target.id,
      callerProfileId: ownerId,
      sessionToken: ownerLogin.sessionToken,
    })) as { profile: { id: number } };
    expect(state.profile.id).toBe(target.id);
    // jeito antigo (bug): callerProfileId = alvo com token do dono
    await expect(
      call("getState", {
        profileId: target.id,
        callerProfileId: target.id,
        sessionToken: ownerLogin.sessionToken,
      }),
    ).rejects.toThrow("Sessão expirada");
    // e a sessão do dono continua viva depois da recusa
    await call("getState", {
      profileId: ownerId,
      callerProfileId: ownerId,
      sessionToken: ownerLogin.sessionToken,
    });
  });

  test("fluxo do painel: PIN errado não derruba a sessão; painel abre e volta logado", async () => {
    const all = await db.select({ id: schema.profiles.id }).from(schema.profiles);
    const ownerId = Math.min(...all.map((r) => r.id));
    const ownerLogin = (await call("loginProfile", {
      email: "sessao1@exemplo.com",
      password: "senha123",
    })) as { sessionToken: string };
    const token = ownerLogin.sessionToken;

    const access = (await call("checkAdminAccess", {
      profileId: ownerId,
      sessionToken: token,
    })) as { isAdmin: boolean; isOwner: boolean };
    expect(access.isAdmin).toBe(true);
    expect(access.isOwner).toBe(true);

    // PIN errado: erro de painel, sessão intacta
    await expect(
      call("adminVerifyPin", { callerProfileId: ownerId, sessionToken: token, pin: "9999" }),
    ).rejects.toThrow("PIN incorreto");
    await call("getState", { profileId: ownerId, callerProfileId: ownerId, sessionToken: token });

    // PIN certo mas ainda o de fábrica: sinaliza mustChangePin e as
    // ações de dono ficam bloqueadas até trocar (sem trancar fora:
    // a troca vale com sessão do dono + PIN atual)
    const verify = (await call("adminVerifyPin", {
      callerProfileId: ownerId, sessionToken: token, pin: "1234",
    })) as { ok: boolean; pinIsDefault: boolean; mustChangePin: boolean };
    expect(verify.pinIsDefault).toBe(true);
    expect(verify.mustChangePin).toBe(true);
    await expect(
      call("adminListProfiles", { callerProfileId: ownerId, sessionToken: token, pin: "1234" }),
    ).rejects.toThrow(/Troque o PIN/);
    await call("adminChangePin", {
      callerProfileId: ownerId, sessionToken: token, pin: "1234", newPin: "4321",
    });
    const verify2 = (await call("adminVerifyPin", {
      callerProfileId: ownerId, sessionToken: token, pin: "4321",
    })) as { pinIsDefault: boolean; mustChangePin: boolean };
    expect(verify2.mustChangePin).toBe(false);
    const list = (await call("adminListProfiles", {
      callerProfileId: ownerId,
      sessionToken: token,
      pin: "4321",
    })) as { profiles: unknown[] };
    expect(list.profiles.length).toBeGreaterThan(0);

    // aba Cargos/Equipe
    await call("adminGetTeam", { callerProfileId: ownerId, sessionToken: token, pin: "4321" });

    // voltar para o jogo: continua logado
    await call("getState", { profileId: ownerId, callerProfileId: ownerId, sessionToken: token });
  });
});
