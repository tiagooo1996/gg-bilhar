-- GG Bilhar — migração 0020 (Versão 2.46, AntiXit): prova de torneio no
-- histórico de partidas. updateTournament só coroa campeão quando existe
-- uma linha de final vencida neste torneio (tournament_id + stage final
-- + won=1) — o chaveamento enviado pelo cliente não basta mais.
alter table match_history add column tournament_id integer;
--> statement-breakpoint
alter table match_history add column tournament_stage text;
--> statement-breakpoint
create index if not exists match_history_tournament_idx
  on match_history (profile_id, tournament_id, tournament_stage);
