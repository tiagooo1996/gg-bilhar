-- GG Bilhar — migração 0014 (Sequência de Login Diária, v2.64):
-- espelho Postgres da drizzle/0027. Idempotente (IF NOT EXISTS), como
-- as demais migrations do Supabase: pode rodar toda vez que o servidor
-- sobe e também no SQL Editor do Supabase.
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS login_streak integer NOT NULL DEFAULT 0;
