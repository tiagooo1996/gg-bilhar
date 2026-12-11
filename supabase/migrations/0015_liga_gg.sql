-- GG Bilhar — migração 0015 (Liga GG, v2.66):
-- pontos da liga por perfil, temporada atual da liga e melhor divisão
-- já alcançada. A temporada dura 7 dias (id = períodos de 7 dias desde
-- 2026-12-14, uma segunda-feira, em UTC); no fim da temporada o
-- servidor paga o prêmio da divisão e zera os pontos (liquidação
-- preguiçosa, no getLeague/getState e no próximo resultado online).
-- league_season_id = 0 significa "nunca tocado": a primeira leitura
-- só carimba a temporada atual, sem prêmio.
-- Idempotente (IF NOT EXISTS), como as demais migrations do Supabase:
-- pode rodar toda vez que o servidor sobe e também no SQL Editor.
-- IMPORTANTE: este arquivo TEM que estar na lista PG_MIGRATION_FILES
-- em server/src/pg.ts — em modo Postgres o servidor só aplica os
-- arquivos dessa lista (ver o comentário lá).
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS league_points integer NOT NULL DEFAULT 0;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS league_season_id integer NOT NULL DEFAULT 0;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS league_best_division integer NOT NULL DEFAULT 0;
