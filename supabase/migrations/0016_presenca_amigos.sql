-- GG Bilhar — migração 0016 (v2.76, presença online de amigos).
-- profiles ganha last_seen_at (epoch ms da última atividade
-- autenticada). Online = atividade nos últimos 2 minutos; o status
-- só é devolvido para quem tem o jogador na lista de amigos
-- (getFriends) — estranhos não veem presença de ninguém.
-- Idempotente, como as migrations anteriores.

alter table profiles
  add column if not exists last_seen_at bigint not null default 0;
