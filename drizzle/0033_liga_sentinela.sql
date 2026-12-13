-- v3.0 (M13): sentinela da liga -999 no lugar do 0 (temporada 0 é real).
-- Roda uma vez (journal do drizzle): perfis com 0 são intocados.
UPDATE profiles SET league_season_id = -999 WHERE league_season_id = 0;
