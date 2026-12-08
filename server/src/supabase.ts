// GG Bilhar — Supabase integration (Versão 2.39).
//
// The owner created the Supabase project "GG BILHAR" and sent its URL and
// publishable key in chat (2026-12-07); the key was confirmed valid against
// the live project (GET /auth/v1/health → 200 with the key as `apikey`).
//
// What lives where — deliberately:
// - SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are configured here (and
//   mirrored in client/src/supabase.ts). A publishable key is PUBLIC by
//   design: it ships inside every Supabase app and only identifies the
//   project to the API gateway. It is NOT the database password and NOT
//   the service-role/secret key.
// - The Postgres connection string is NEVER in code. The hosted server
//   reads it from the DATABASE_URL environment variable, which the owner
//   fills in on the hosting platform with the string from the Supabase
//   dashboard (Settings → Database → Connection string → URI, with the
//   database password he created with the project). Until DATABASE_URL
//   exists in the environment, the game keeps running on its local/test
//   store (ctx.db) exactly as before — this module only reports status.
//   Whether the variable exists is answered by the privileged host
//   handler in server/src/privileged.ts (booleans only, never the value).
// - SUPABASE_SERVICE_ROLE_KEY is likewise env-only and never shipped to
//   the client; nothing in the game needs it yet.

export const SUPABASE_URL = "https://pljpphsisfjequmhtxzx.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_59Ty6TdVFngODJC6kc4e-g_M0fIF-BX";

/** The Postgres version of the game's schema, ready to run on the
 * Supabase project (Supabase SQL Editor or psql "$DATABASE_URL"). */
export const POSTGRES_MIGRATION_FILE = "supabase/migrations/0001_gg_bilhar_schema.sql";
export const POSTGRES_TABLE_COUNT = 25;

export interface SupabaseHealth {
  /** GET /auth/v1/health answered 200 with the publishable key. */
  authOk: boolean;
  authStatus: number;
  /** PostgREST answered at all. Its root answers 401 "Secret API key
   * required" to publishable keys by design — that still proves the REST
   * API is up; the game talks to Postgres directly, not through the root. */
  restReachable: boolean;
  restStatus: number;
}

/** Live connectivity check against the owner's Supabase project, using
 * only the publishable key. Never throws: a network failure is reported
 * as status 0 so the Admin panel can show it and retry. */
export async function checkSupabaseHealth(): Promise<SupabaseHealth> {
  const headers = { apikey: SUPABASE_PUBLISHABLE_KEY };
  let authStatus = 0;
  let restStatus = 0;
  try {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/health`, { headers });
    authStatus = res.status;
  } catch {
    authStatus = 0;
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/`, {
      headers: { ...headers, Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}` },
    });
    restStatus = res.status;
  } catch {
    restStatus = 0;
  }
  return {
    authOk: authStatus === 200,
    authStatus,
    restReachable: restStatus > 0,
    restStatus,
  };
}
