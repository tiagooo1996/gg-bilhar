-- GG Bilhar — migração 0028 (Liga GG, v2.66):
-- pontos da liga por perfil, temporada atual da liga e melhor divisão
-- já alcançada. A temporada dura 7 dias (id = períodos de 7 dias desde
-- 2026-12-14, uma segunda-feira, em UTC); no fim da temporada o
-- servidor paga o prêmio da divisão e zera os pontos (liquidação
-- preguiçosa, no getLeague/getState e no próximo resultado online).
-- league_season_id = 0 significa "nunca tocado": a primeira leitura
-- só carimba a temporada atual, sem prêmio.
ALTER TABLE profiles ADD COLUMN league_points integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE profiles ADD COLUMN league_season_id integer NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE profiles ADD COLUMN league_best_division integer NOT NULL DEFAULT 0;
