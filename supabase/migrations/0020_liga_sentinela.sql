-- GG Bilhar — migração 0020 (v3.0, achado M13 da auditoria):
-- a sentinela "perfil nunca tocado pela liga" era league_season_id = 0,
-- mas a temporada 0 é REAL (2027-01-06 a 2027-02-05): na virada 0 -> 1
-- o servidor só carimbava a nova temporada, sem pagar prêmio nem zerar
-- pontos. A sentinela passa a ser -999 (fora do intervalo de
-- temporadas reais -1, 0, 1, ...).
-- Idempotente e segura para rodar a cada subida: o UPDATE de conversão
-- só vale ANTES do início da temporada 0 (antes disso, todo 0 é perfil
-- intocado); depois do epoch ele vira no-op e nunca toca temporada real.
-- IMPORTANTE: este arquivo TEM que estar na lista PG_MIGRATION_FILES
-- em server/src/pg.ts — em modo Postgres o servidor só aplica os
-- arquivos dessa lista.
ALTER TABLE profiles ALTER COLUMN league_season_id SET DEFAULT -999;
UPDATE profiles
   SET league_season_id = -999
 WHERE league_season_id = 0
   AND now() < TIMESTAMPTZ '2027-01-06 00:00:00+00';
