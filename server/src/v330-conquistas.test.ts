// GG Bilhar v3.3 — 2 conquistas difíceis (Lenda Viva GG: 500
// vitórias online; Imortal da Mesa: 5.000 bolas), recompensa única.
// SQLite em memória com migrations drizzle. Sem rede/live.

import { describe, test, expect, beforeAll } from "bun:test";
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
let seq = 0;

type Handler = (ctx: Ctx, args: Record<string, unknown>) => Promise<any>;
async function call(name: string, args: Record<string, unknown>): Promise<any> {
  const entry = (Actions as unknown as Record<string, { handler: Handler }>)[name];
  if (!entry) throw new Error(`ação desconhecida no teste: ${name}`);
  return entry.handler(ctx, args);
}

async function makeProfile(opts: { ballsPotted?: number; onlineWins?: number }): Promise<{ id: number; token: string }> {
  seq += 1;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db.insert(schema.profiles).values({
    name: `Lenda${seq}`,
    email: `lenda${seq}@exemplo.com`,
    passwordHash,
    coins: 1000,
    gems: 0,
    ballsPotted: opts.ballsPotted ?? 0,
  }).returning({ id: schema.profiles.id });
  const id = rows[0]!.id;
  for (let i = 0; i < (opts.onlineWins ?? 0); i++) {
    await db.insert(schema.matchHistory).values({
      profileId: id, mode: "8ball", won: 1, difficulty: "medio",
      opponentName: "Rival", ballsPotted: 8, coinsEarned: 0, xpEarned: 0, origin: "online",
    });
  }
  const res = await call("loginProfile", { email: `lenda${seq}@exemplo.com`, password: "senha123" });
  return { id, token: res.sessionToken as string };
}

async function profile(id: number) {
  const rows = await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1);
  return rows[0]!;
}

beforeAll(async () => {
  const libsql = createClient({ url: ":memory:" });
  db = drizzle(libsql, { schema });
  await migrate(db, { migrationsFolder: join(ROOT, "drizzle") });
  ctx = {
    slug: "gg-bilhar",
    invocationId: "v330-test",
    spaceDir: ROOT,
    db: (() => db) as Ctx["db"],
    blobs: { put: async () => {}, getUrl: async (key: string) => `/blobs/${key}`, delete: async () => {}, head: async () => null, list: async () => [] },
    executePrivileged: (async () => { throw new Error("privileged indisponível nos testes"); }) as Ctx["executePrivileged"],
    invalidateQueries: () => {},
    emit: () => {},
    agent: {}, inference: {}, tool: {},
  } as unknown as Ctx;
});

describe("v3.3 conquistas difíceis", () => {
  test("quem já passou das metas desbloqueia e recebe uma vez só", async () => {
    const { id, token } = await makeProfile({ ballsPotted: 5000, onlineWins: 500 });
    const state = await call("getState", { profileId: id, sessionToken: token });
    expect(state.achievements).toContain("online-wins-500");
    expect(state.achievements).toContain("pot-5000");
    expect(state.onlineWins).toBe(500);
    let p = await profile(id);
    expect(p.coins).toBe(1000 + 50000 + 25000);
    expect(p.gems).toBe(250 + 100);
    // abrir de novo não paga de novo
    await call("getState", { profileId: id, sessionToken: token });
    p = await profile(id);
    expect(p.coins).toBe(1000 + 50000 + 25000);
    expect(p.gems).toBe(350);
  });

  test("abaixo da meta não desbloqueia nem paga", async () => {
    const { id, token } = await makeProfile({ ballsPotted: 4999, onlineWins: 499 });
    const state = await call("getState", { profileId: id, sessionToken: token });
    expect(state.achievements).not.toContain("online-wins-500");
    expect(state.achievements).not.toContain("pot-5000");
    const p = await profile(id);
    expect(p.coins).toBe(1000);
    expect(p.gems).toBe(0);
  });

  test("vitória contra IA não conta para Lenda Viva", async () => {
    const { id, token } = await makeProfile({ ballsPotted: 0, onlineWins: 0 });
    for (let i = 0; i < 500; i++) {
      await db.insert(schema.matchHistory).values({
        profileId: id, mode: "8ball", won: 1, difficulty: "medio",
        opponentName: "IA", ballsPotted: 8, coinsEarned: 0, xpEarned: 0, origin: "ia",
      });
    }
    const state = await call("getState", { profileId: id, sessionToken: token });
    expect(state.onlineWins).toBe(0);
    expect(state.achievements).not.toContain("online-wins-500");
  });
});
