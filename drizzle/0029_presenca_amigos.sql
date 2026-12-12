-- GG Bilhar — migração 0029 (v2.76, presença online de amigos):
-- profiles ganha last_seen_at (epoch ms da última atividade
-- autenticada). Online = atividade nos últimos 2 minutos; o status
-- só é devolvido para quem tem o jogador na lista de amigos
-- (getFriends) — estranhos não veem presença de ninguém.
ALTER TABLE `profiles` ADD COLUMN `last_seen_at` integer DEFAULT 0 NOT NULL;
