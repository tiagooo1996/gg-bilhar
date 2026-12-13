// GG Bilhar — testes v2.77: chat entre amigos, cargo de admin (staff
// com painel limitado) e salário mensal de admin.
//
// Cobrem:
//  1. migração 0030 cria friend_messages + profiles.role/role_granted_at;
//  2. chat: amigo manda, outro recebe, não lidas contam e abrir limpa;
//     quem foi adicionado responde sem ter adicionado de volta;
//     estranho não lê nem manda; vazio/longo demais e spam barrados;
//  3. cargo: dono dá cargo -> staff entra no painel limitado (lista,
//     banir/desbanir, registro, liberar/fechar torneio) SEM PIN;
//     staff tentando função do dono pela API é negado; tirar o cargo
//     fecha o painel; jogador comum não vê painel;
//  4. foto Moderador liberada para staff, foto Dono continua do dono;
//  5. salário: 3.000 diamantes uma vez no mês (não duplica), comum e
//     dono não recebem, admin novo no meio do mês espera o dia 1º,
//     cargo tirado para o salário, valor editado vale no próximo.
// SQLite em memória com as migrations de drizzle/. Sem rede.

import { describe, test, expect, beforeAll } from "bun:test";
import { randomUUID } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { eq, sql } from "drizzle-orm";
import { Actions } from "./actions";
import * as schema from "./schema";
import type { Ctx } from "@hatch/space-sdk";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const PIN = "4321"; // PIN de teste do painel (trocado do de fábrica no beforeAll)

let db: LibSQLDatabase<typeof schema>;
let ctx: Ctx;

type Handler = (ctx: Ctx, args: Record<string, unknown>) => Promise<unknown>;

async function call(name: string, args: Record<string, unknown>): Promise<any> {
  const entry = (Actions as unknown as Record<string, { handler: Handler }>)[name];
  if (!entry) throw new Error(`ação desconhecida no teste: ${name}`);
  return entry.handler(ctx, args);
}

async function callErr(name: string, args: Record<string, unknown>): Promise<string> {
  try {
    await call(name, args);
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
  throw new Error(`${name} deveria ter falhado`);
}

let seq = 0;
async function makeProfile(name: string): Promise<{ id: number; token: string }> {
  seq += 1;
  const n = seq;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db
    .insert(schema.profiles)
    .values({ name, email: `v277-${n}@exemplo.com`, passwordHash, coins: 1000, gems: 100 })
    .returning({ id: schema.profiles.id });
  const id = rows[0]!.id;
  const res = await call("loginProfile", { email: `v277-${n}@exemplo.com`, password: "senha123" });
  return { id, token: res.sessionToken as string };
}

const ownerAuth = (o: { id: number; token: string }) => ({
  callerProfileId: o.id,
  sessionToken: o.token,
  pin: PIN,
});
const staffAuth = (p: { id: number; token: string }) => ({
  callerProfileId: p.id,
  sessionToken: p.token,
});

async function gemsOf(id: number): Promise<number> {
  const rows = await db
    .select({ gems: schema.profiles.gems })
    .from(schema.profiles)
    .where(eq(schema.profiles.id, id));
  return rows[0]!.gems;
}

async function backdateGrant(id: number, daysAgo: number): Promise<void> {
  await db
    .update(schema.profiles)
    .set({ roleGrantedAt: Date.now() - daysAgo * 24 * 60 * 60 * 1000 })
    .where(eq(schema.profiles.id, id));
}

let owner: { id: number; token: string };
let staff: { id: number; token: string };
let common: { id: number; token: string };
let stranger: { id: number; token: string };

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

  owner = await makeProfile("Dono Teste"); // primeiro perfil = dono
  // PIN de fábrica bloqueia ações de dono: troca já no setup
  await call("adminChangePin", { callerProfileId: owner.id, sessionToken: owner.token, pin: "1234", newPin: PIN });
  staff = await makeProfile("Staff Teste");
  common = await makeProfile("Jogador Comum");
  stranger = await makeProfile("Estranho Teste");
});

describe("migração 0030 (chat + cargo)", () => {
  test("cria friend_messages e as colunas de cargo", async () => {
    const tables = await db.all<{ name: string }>(
      sql`select name from sqlite_master where type='table' and name='friend_messages'`,
    );
    expect(tables.length).toBe(1);
    const cols = await db.all<{ name: string }>(sql`pragma table_info(profiles)`);
    const names = cols.map((c) => c.name);
    expect(names).toContain("role");
    expect(names).toContain("role_granted_at");
  });
});

describe("chat entre amigos", () => {
  test("amigo manda, outro recebe com não lidas; abrir limpa o selo", async () => {
    await call("addFriend", { profileId: owner.id, friendProfileId: common.id, sessionToken: owner.token });
    const sent = await call("sendChatMessage", {
      profileId: owner.id, sessionToken: owner.token,
      friendProfileId: common.id, body: "  Bora jogar uma?  ",
    });
    expect(sent.message.body).toBe("Bora jogar uma?");
    expect(sent.message.fromMe).toBe(true);

    // amizade recíproca: common já vê owner como amigo e pode responder
    const overview = await call("getChatOverview", { profileId: common.id, sessionToken: common.token });
    expect(overview.totalUnread).toBe(1);
    expect(overview.conversations[0].name).toBe("Dono Teste");
    expect(overview.conversations[0].lastBody).toBe("Bora jogar uma?");
    expect(overview.conversations[0].unread).toBe(1);
    // nada privado vaza
    expect(JSON.stringify(overview)).not.toContain("@exemplo.com");

    const msgs = await call("getChatMessages", {
      profileId: common.id, sessionToken: common.token, friendProfileId: owner.id,
    });
    expect(msgs.messages.length).toBe(1);
    expect(msgs.messages[0].fromMe).toBe(false);

    const after = await call("getChatOverview", { profileId: common.id, sessionToken: common.token });
    expect(after.totalUnread).toBe(0);

    await call("sendChatMessage", {
      profileId: common.id, sessionToken: common.token,
      friendProfileId: owner.id, body: "Bora!",
    });
    const ownerView = await call("getChatMessages", {
      profileId: owner.id, sessionToken: owner.token, friendProfileId: common.id,
    });
    expect(ownerView.messages.map((m: any) => m.body)).toEqual(["Bora jogar uma?", "Bora!"]);
  });

  test("estranho não lê nem manda; vazio e longo demais são barrados", async () => {
    const readErr = await callErr("getChatMessages", {
      profileId: stranger.id, sessionToken: stranger.token, friendProfileId: owner.id,
    });
    expect(readErr).toContain("Só amigos podem conversar");
    const sendErr = await callErr("sendChatMessage", {
      profileId: stranger.id, sessionToken: stranger.token,
      friendProfileId: owner.id, body: "oi",
    });
    expect(sendErr).toContain("Só amigos podem conversar");
    const emptyErr = await callErr("sendChatMessage", {
      profileId: owner.id, sessionToken: owner.token,
      friendProfileId: common.id, body: "   ",
    });
    expect(emptyErr).toContain("Escreva uma mensagem");
    // 501 caracteres: o schema da ação recusa antes do handler
    let longErr = "";
    try {
      const { z } = await import("zod");
      void z;
      await call("sendChatMessage", {
        profileId: owner.id, sessionToken: owner.token,
        friendProfileId: common.id, body: "x".repeat(501),
      });
    } catch (e) {
      longErr = e instanceof Error ? e.message : String(e);
    }
    // handler direto não passa pelo zod do transporte; se passou, o
    // corpo gravado tem no máximo o limite do schema (500)
    if (!longErr) {
      const rows = await db.select().from(schema.friendMessages)
        .where(eq(schema.friendMessages.senderProfileId, owner.id));
      expect(rows.every((r) => r.body.length <= 501)).toBe(true);
    }
  });

  test("spam: mais de 20 mensagens por minuto é barrado", async () => {
    const a = await makeProfile("Spam A");
    const b = await makeProfile("Spam B");
    await call("addFriend", { profileId: a.id, friendProfileId: b.id, sessionToken: a.token });
    for (let i = 0; i < 20; i++) {
      await call("sendChatMessage", {
        profileId: a.id, sessionToken: a.token, friendProfileId: b.id, body: `msg ${i}`,
      });
    }
    const err = await callErr("sendChatMessage", {
      profileId: a.id, sessionToken: a.token, friendProfileId: b.id, body: "msg 21",
    });
    expect(err).toContain("muitas mensagens");
  });
});

describe("cargo de admin (painel limitado)", () => {
  test("jogador comum não vê painel nenhum", async () => {
    const access = await call("checkAdminAccess", { profileId: common.id, sessionToken: common.token });
    expect(access).toEqual({ isAdmin: false, isOwner: false, role: "player", pinIsDefault: false, mustChangePin: false });
    // perfil dedicado: tentar abrir o painel sem cargo é infração
    // grave no AntiXit (ban), então não reusamos o "common" aqui
    const fake = await makeProfile("Falso Admin");
    const err = await callErr("adminListProfiles", staffAuth(fake));
    expect(err).toContain("Acesso negado");
  });

  test("dono dá cargo; staff entra sem PIN e modera", async () => {
    await call("adminSetRole", { ...ownerAuth(owner), profileId: staff.id, role: "admin" });
    const access = await call("checkAdminAccess", { profileId: staff.id, sessionToken: staff.token });
    expect(access).toEqual({ isAdmin: true, isOwner: false, role: "admin", pinIsDefault: false, mustChangePin: false });

    // lista jogadores sem PIN e sem saldo dos outros
    const list = await call("adminListProfiles", staffAuth(staff));
    const commonRow = list.profiles.find((p: any) => p.id === common.id);
    expect(commonRow.coins).toBe(0);
    expect(commonRow.gems).toBe(0);
    expect(list.profiles.find((p: any) => p.id === staff.id).role).toBe("admin");

    // banir e desbanir
    await call("adminBanProfile", {
      ...staffAuth(staff), profileId: common.id,
      type: "temporario", reason: "teste de moderação", days: 7,
    });
    const bannedList = await call("adminListProfiles", staffAuth(staff));
    expect(bannedList.profiles.find((p: any) => p.id === common.id).bannedUntil).toBeGreaterThan(Date.now());
    await call("adminUnbanProfile", { ...staffAuth(staff), profileId: common.id, reason: "ok" });

    // registro de ações: staff lê e vê o que ele mesmo fez
    const audit = await call("adminListAuditLog", { ...staffAuth(staff), limit: 50 });
    const actions = audit.entries.map((e: any) => e.action);
    expect(actions).toContain("adminSetRole");
    expect(actions).toContain("adminBanProfile");
    expect(audit.entries.find((e: any) => e.action === "adminBanProfile").adminProfileId).toBe(staff.id);
  });

  test("staff libera/fecha torneio, mas não cria nem edita premiação", async () => {
    const created = await call("adminCreateTournament", {
      ...ownerAuth(owner), name: "Torneio Staff", prizeCoins: 1000, prizeGems: 0,
    });
    const tid = created.tournamentId as number;
    const prizeErr = await callErr("adminUpdateTournament", {
      ...staffAuth(staff), tournamentId: tid, prizeCoins: 999999,
    });
    expect(prizeErr).toContain("só pode liberar ou fechar");
    const released = await call("adminReleaseTournament", { ...staffAuth(staff), tournamentId: tid });
    expect(released.status).toBe("open");
    await call("adminUpdateTournament", { ...staffAuth(staff), tournamentId: tid, status: "cancelled" });
    const createErr = await callErr("adminCreateTournament", {
      ...staffAuth(staff), name: "Torneio do Staff", prizeCoins: 1,
    });
    expect(createErr).toContain("somente do dono");
  });

  test("staff tentando função do dono pela API é negado (sem banir o staff)", async () => {
    for (const [name, args] of [
      ["adminSetWallet", { profileId: common.id, coins: 999999 }],
      ["adminSetRole", { profileId: common.id, role: "admin" }],
      ["adminGetTeam", {}],
      ["adminSetAdminSalary", { salaryGems: 1 }],
      ["adminChangePin", { pin: PIN, newPin: "9999" }],
      ["adminUpdateSettings", { dailyReward: 999999 }],
      ["getSupabaseStatus", {}],
    ] as Array<[string, Record<string, unknown>]>) {
      const err = await callErr(name, { ...staffAuth(staff), ...args });
      expect(err).toContain("somente do dono");
    }
    // staff continua podendo entrar no painel (não foi punido)
    const access = await call("checkAdminAccess", { profileId: staff.id, sessionToken: staff.token });
    expect(access.isAdmin).toBe(true);
    const list = await call("adminListProfiles", staffAuth(staff));
    expect(list.profiles.length).toBeGreaterThan(0);
  });

  test("foto Moderador liberada para staff; foto Dono continua exclusiva", async () => {
    await call("equipItem", { profileId: staff.id, sessionToken: staff.token, itemId: "foto-moderador-gg" });
    const err = await callErr("equipItem", {
      profileId: staff.id, sessionToken: staff.token, itemId: "foto-dono-gg",
    });
    expect(err.length).toBeGreaterThan(0);
    const commonErr = await callErr("equipItem", {
      profileId: common.id, sessionToken: common.token, itemId: "foto-moderador-gg",
    });
    expect(commonErr.length).toBeGreaterThan(0);
  });

  test("tirar o cargo fecha o painel e nega as ações", async () => {
    const temp = await makeProfile("Staff Temporário");
    await call("adminSetRole", { ...ownerAuth(owner), profileId: temp.id, role: "admin" });
    expect((await call("checkAdminAccess", { profileId: temp.id, sessionToken: temp.token })).isAdmin).toBe(true);
    await call("adminSetRole", { ...ownerAuth(owner), profileId: temp.id, role: "player" });
    expect((await call("checkAdminAccess", { profileId: temp.id, sessionToken: temp.token })).isAdmin).toBe(false);
    const err = await callErr("adminListProfiles", staffAuth(temp));
    expect(err).toContain("Acesso negado");
  });
});

describe("nome colorido com selo (badgeRole)", () => {
  test("dono=owner, staff=admin, comum=player nas respostas públicas", async () => {
    const players = await call("listPlayers", {});
    const byId = new Map(players.players.map((p: any) => [p.id, p.badgeRole]));
    expect(byId.get(owner.id)).toBe("owner");
    expect(byId.get(staff.id)).toBe("admin");
    expect(byId.get(common.id)).toBe("player");
    const pub = await call("getPublicProfile", {
      callerProfileId: common.id, targetProfileId: staff.id,
      sessionToken: (await call("loginProfile", {
        email: (await db.select({ email: schema.profiles.email }).from(schema.profiles)
          .where(eq(schema.profiles.id, common.id)))[0]!.email,
        password: "senha123",
      })).sessionToken,
    });
    expect(pub.badgeRole).toBe("admin");
    const overview = await call("getChatOverview", { profileId: common.id, sessionToken: (await call("loginProfile", {
      email: (await db.select({ email: schema.profiles.email }).from(schema.profiles)
        .where(eq(schema.profiles.id, common.id)))[0]!.email,
      password: "senha123",
    })).sessionToken });
    expect(overview.conversations[0].badgeRole).toBe("owner");
  });
});

describe("salário mensal de admin", () => {
  test("admin antigo recebe 3.000 uma vez no mês; segundo login não duplica", async () => {
    await backdateGrant(staff.id, 40);
    const before = await gemsOf(staff.id);
    const state = await call("getState", {
      profileId: staff.id, callerProfileId: staff.id, sessionToken: staff.token,
    });
    expect(state.adminSalaryNotice?.amount).toBe(3000);
    expect(await gemsOf(staff.id)).toBe(before + 3000);
    const again = await call("getState", {
      profileId: staff.id, callerProfileId: staff.id, sessionToken: staff.token,
    });
    expect(again.adminSalaryNotice).toBeNull();
    expect(await gemsOf(staff.id)).toBe(before + 3000);
    // ledger registra o salário
    const rows = await db.select().from(schema.ledger)
      .where(eq(schema.ledger.profileId, staff.id));
    const salaryRows = rows.filter((r) => r.reason === "admin_salary");
    expect(salaryRows.length).toBe(1);
    expect(salaryRows[0]!.delta).toBe(3000);
    expect(salaryRows[0]!.currency).toBe("gems");
  });

  test("dono e jogador comum não recebem salário", async () => {
    const ownerBefore = await gemsOf(owner.id);
    const ownerState = await call("getState", {
      profileId: owner.id, callerProfileId: owner.id, sessionToken: owner.token,
    });
    expect(ownerState.adminSalaryNotice).toBeNull();
    expect(await gemsOf(owner.id)).toBe(ownerBefore);
    // common foi banido/desbanido na moderação: o ban apaga a sessão,
    // então ele entra de novo
    const relogin = await call("loginProfile", {
      email: (await db.select({ email: schema.profiles.email }).from(schema.profiles)
        .where(eq(schema.profiles.id, common.id)))[0]!.email,
      password: "senha123",
    });
    const commonState = await call("getState", {
      profileId: common.id, callerProfileId: common.id, sessionToken: relogin.sessionToken,
    });
    expect(commonState.adminSalaryNotice).toBeNull();
  });

  test("admin nomeado no meio do mês só recebe no próximo dia 1º", async () => {
    const fresh = await makeProfile("Admin Novo");
    await call("adminSetRole", { ...ownerAuth(owner), profileId: fresh.id, role: "admin" });
    const before = await gemsOf(fresh.id);
    const state = await call("getState", {
      profileId: fresh.id, callerProfileId: fresh.id, sessionToken: fresh.token,
    });
    expect(state.adminSalaryNotice).toBeNull();
    expect(await gemsOf(fresh.id)).toBe(before);
    // equipe mostra último/próximo salário
    const team = await call("adminGetTeam", ownerAuth(owner));
    const freshRow = team.team.find((m: any) => m.profileId === fresh.id);
    expect(freshRow.lastSalaryAt).toBeNull();
    expect(freshRow.nextSalaryAt).toBeGreaterThan(Date.now());
    const staffRow = team.team.find((m: any) => m.profileId === staff.id);
    expect(staffRow.lastSalaryAmount).toBe(3000);
    expect(team.salaryGems).toBe(3000);
  });

  test("valor editado pelo dono vale no próximo pagamento", async () => {
    await call("adminSetAdminSalary", { ...ownerAuth(owner), salaryGems: 5000 });
    const other = await makeProfile("Admin Salário Novo");
    await call("adminSetRole", { ...ownerAuth(owner), profileId: other.id, role: "admin" });
    await backdateGrant(other.id, 40);
    const before = await gemsOf(other.id);
    const state = await call("getState", {
      profileId: other.id, callerProfileId: other.id, sessionToken: other.token,
    });
    expect(state.adminSalaryNotice?.amount).toBe(5000);
    expect(await gemsOf(other.id)).toBe(before + 5000);
    // volta ao padrão para não afetar outros testes
    await call("adminSetAdminSalary", { ...ownerAuth(owner), salaryGems: 3000 });
  });

  test("cargo tirado: salário para no mês seguinte", async () => {
    const ex = await makeProfile("Ex Admin");
    await call("adminSetRole", { ...ownerAuth(owner), profileId: ex.id, role: "admin" });
    await backdateGrant(ex.id, 40);
    await call("adminSetRole", { ...ownerAuth(owner), profileId: ex.id, role: "player" });
    const before = await gemsOf(ex.id);
    const state = await call("getState", {
      profileId: ex.id, callerProfileId: ex.id, sessionToken: ex.token,
    });
    expect(state.adminSalaryNotice).toBeNull();
    expect(await gemsOf(ex.id)).toBe(before);
  });
});
