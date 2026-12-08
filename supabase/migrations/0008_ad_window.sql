-- GG Bilhar — migração 0008 (Versão 2.46, AntiXit): janela de 12h do
-- Assistir e Ganhar. Espelho Postgres de server/drizzle/0021.
alter table profiles add column if not exists ad_window_start bigint not null default 0;
alter table profiles add column if not exists ads_in_window integer not null default 0;
