// GG Bilhar v4.0 — 12 tacos personalizados do dono no servidor:
// compra em moedas e em diamantes debita o preço certo, entra no
// inventário, equipa no slot de taco e sem saldo é recusada sem
// mudar nada. SQLite em memória, nenhuma conta no live.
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
const call = (name: string, args: Record<string, unknown>) => action(name).handler(ctx, args);
async function callErr(name: string, args: Record<string, unknown>): Promise<Error> {
  try {
    await call(name, args);
  } catch (e) {
    return e instanceof Error ? e : new Error(String(e));
  }
  throw new Error(`esperava erro em ${name}, mas a chamada passou`);
}
let seq = 0;
async function makeProfile(coins: number, gems: number): Promise<{ id: number; token: string }> {
  seq += 1;
  const passwordHash = await Bun.password.hash("senha123", { algorithm: "argon2id" });
  const rows = await db
    .insert(schema.profiles)
    .values({ name: `V400_${seq}`, email: `v400_${seq}@exemplo.com`, passwordHash, coins, gems })
    .returning({ id: schema.profiles.id });
  const id = rows[0]!.id;
  const res = (await call("loginProfile", { email: `v400_${seq}@exemplo.com`, password: "senha123" })) as {
    sessionToken: string;
  };
  return { id, token: res.sessionToken };
}
const getProfile = async (id: number) =>
  (await db.select().from(schema.profiles).where(eq(schema.profiles.id, id)).limit(1))[0]!;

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
});

describe("v4.0 tacos personalizados — servidor", () => {
  test("raro em moedas: Bola 8 Royal 4.500, inventário e equipar", async () => {
    const p = await makeProfile(10000, 0);
    await call("buyItem", { profileId: p.id, sessionToken: p.token, itemId: "cue-bola-8-royal" });
    expect((await getProfile(p.id)).coins).toBe(5500);
    const inv = await db.select().from(schema.inventory).where(eq(schema.inventory.profileId, p.id));
    expect(inv.map((r) => r.itemId)).toContain("cue-bola-8-royal");
    await call("equipItem", { profileId: p.id, sessionToken: p.token, itemId: "cue-bola-8-royal" });
    expect((await getProfile(p.id)).equippedCue).toBe("cue-bola-8-royal");
  });

  test("lendário em diamantes: Rei de Ouro 6.000 (abaixo do teto 6.500)", async () => {
    const p = await makeProfile(0, 7000);
    await call("buyItem", { profileId: p.id, sessionToken: p.token, itemId: "cue-rei-de-ouro" });
    expect((await getProfile(p.id)).gems).toBe(1000);
    await call("equipItem", { profileId: p.id, sessionToken: p.token, itemId: "cue-rei-de-ouro" });
    expect((await getProfile(p.id)).equippedCue).toBe("cue-rei-de-ouro");
  });

  test("sem saldo a compra é recusada e nada muda", async () => {
    const p = await makeProfile(100, 100);
    const err = await callErr("buyItem", { profileId: p.id, sessionToken: p.token, itemId: "cue-dragao-de-gelo" });
    expect(err.message.length).toBeGreaterThan(0);
    const row = await getProfile(p.id);
    expect(row.coins).toBe(100);
    expect(row.gems).toBe(100);
    const inv = await db.select().from(schema.inventory).where(eq(schema.inventory.profileId, p.id));
    expect(inv.map((r) => r.itemId)).not.toContain("cue-dragao-de-gelo");
  });
});
