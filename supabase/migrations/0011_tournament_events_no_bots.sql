-- GG Bilhar — migração 0011 (Versão 2.48, torneio sem bots + rank só online).
-- Espelho Postgres de server/drizzle/0024.
alter table match_history add column if not exists origin text not null default 'ia';
alter table tournaments add column if not exists prize_coins integer not null default 5000;
alter table tournaments add column if not exists prize_gems integer not null default 0;
alter table tournaments add column if not exists prize_item_id text;
alter table tournaments add column if not exists min_level integer;
alter table tournaments add column if not exists invited_ids text not null default '[]';
alter table tournaments add column if not exists event_date text;
update tournaments set prize_coins = prize;
-- O CHECK antigo (0001) só aceita ('active','champion','eliminated'):
-- soltar ele ANTES de migrar os status, senão os UPDATEs abaixo
-- violam o CHECK e a migration falha no banco com torneios existentes.
alter table tournaments drop constraint if exists tournaments_status_check;
update tournaments set status = 'finished' where status = 'champion';
update tournaments set status = 'cancelled' where status in ('eliminated', 'active');
alter table tournaments add constraint tournaments_status_check
  check (status in ('draft', 'open', 'active', 'finished', 'cancelled'));
