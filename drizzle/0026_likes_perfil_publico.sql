-- GG Bilhar — migração 0026 (perfil público + likes, 2026-12-08):
-- tabela de likes (popularidade do perfil) com índice único
-- (liker, liked) — uma conta só curte outra uma vez; e coluna
-- opponent_profile_id no histórico, para abrir o card do adversário
-- a partir de uma partida online.
CREATE TABLE likes (
  id integer PRIMARY KEY AUTOINCREMENT,
  liker_profile_id integer NOT NULL,
  liked_profile_id integer NOT NULL,
  created_at integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX likes_liker_liked_uq ON likes (liker_profile_id, liked_profile_id);
--> statement-breakpoint
ALTER TABLE match_history ADD COLUMN opponent_profile_id integer;
