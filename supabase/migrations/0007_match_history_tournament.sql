-- GG Bilhar — migração 0007 (Versão 2.46, AntiXit): prova de torneio no
-- histórico de partidas. Espelho Postgres de server/drizzle/0020.
alter table match_history add column if not exists tournament_id integer;
alter table match_history add column if not exists tournament_stage text;
create index if not exists match_history_tournament_idx
  on match_history (profile_id, tournament_id, tournament_stage);
