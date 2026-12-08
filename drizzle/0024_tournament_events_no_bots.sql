-- GG Bilhar — migração 0024 (Versão 2.48, torneio sem bots + rank só online):
-- match_history ganha a origem da partida ("ia" | "online" | "local") —
-- só "online" alimenta o Rank Global. Torneios viram eventos com
-- premiação configurável (moedas + diamantes + item), rank mínimo,
-- lista de convidados, data do evento e ciclo
-- draft → open → active → finished/cancelled. Torneios antigos (solo
-- contra bots) não continuam: os ativos viram "cancelled" — o jogador
-- entra num evento novo, com jogadores de verdade.
alter table match_history add column origin text not null default 'ia';
--> statement-breakpoint
alter table tournaments add column prize_coins integer not null default 5000;
--> statement-breakpoint
alter table tournaments add column prize_gems integer not null default 0;
--> statement-breakpoint
alter table tournaments add column prize_item_id text;
--> statement-breakpoint
alter table tournaments add column min_level integer;
--> statement-breakpoint
alter table tournaments add column invited_ids text not null default '[]';
--> statement-breakpoint
alter table tournaments add column event_date text;
--> statement-breakpoint
update tournaments set prize_coins = prize;
--> statement-breakpoint
update tournaments set status = 'finished' where status = 'champion';
--> statement-breakpoint
update tournaments set status = 'cancelled' where status in ('eliminated', 'active');
