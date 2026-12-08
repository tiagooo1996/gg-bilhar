-- GG Bilhar — migração 0021 (Versão 2.46, AntiXit): janela de 12h do
-- Assistir e Ganhar. O teto é 15 anúncios premiados por janela de 12h,
-- igual ao teto da roleta — sem ele, dá para farmar Assistir e Ganhar
-- sem parar (6 "anúncios" em 30s, com 5s de intervalo).
alter table profiles add column ad_window_start integer not null default 0;
--> statement-breakpoint
alter table profiles add column ads_in_window integer not null default 0;
