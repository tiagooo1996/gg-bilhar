// GG Bilhar — Supabase client configuration (Versão 2.39).
//
// The owner's Supabase project "GG BILHAR": the owner sent this URL and
// publishable key in chat (2026-12-07) and the key was confirmed valid
// against the live project (auth health 200). A publishable key is PUBLIC
// by design — it ships inside the app and only identifies the project.
// The database password and the secret/service-role key are NEVER here:
// the Postgres connection string (DATABASE_URL) lives only in the hosting
// environment (see server/src/supabase.ts and supabase/README.md).
//
// Today the game still reads and writes through the game's own server
// actions (local/test store). This module is the configured client entry
// point for the hosted phase: when the server runs with DATABASE_URL set,
// the same project below is the game's database.

export const SUPABASE_URL = "https://pljpphsisfjequmhtxzx.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_59Ty6TdVFngODJC6kc4e-g_M0fIF-BX";

/** Base URL of the project's PostgREST API. */
export const SUPABASE_REST_URL = `${SUPABASE_URL}/rest/v1`;

/** Headers for a direct Data API call with the publishable key. */
export function supabaseHeaders(extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: SUPABASE_PUBLISHABLE_KEY,
    Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
    ...extra,
  };
}
