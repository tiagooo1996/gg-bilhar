-- GG Bilhar — migração 0022 (Versão 2.47, sistema de banimento):
-- tabela de punições (strikes e bans) + campos de banimento no perfil
-- + recibos de SSV de anúncios (anti-replay do callback
-- servidor-para-servidor do AdMob/Unity).
--
-- Escalonamento (ver server/src/actions.ts, recordInfraction):
-- infração leve = 1 strike (3 strikes = ban de 7 dias); infração
-- grave = ban de 7 dias direto; reincidência depois de já ter sido
-- banido = ban permanente. O ban em vigor também vive no perfil
-- (banned_until / banned_permanent) para a checagem ser uma leitura
-- só; esta tabela é o histórico que o Admin lê.
alter table profiles add column strikes integer not null default 0;
--> statement-breakpoint
alter table profiles add column banned_until integer not null default 0;
--> statement-breakpoint
alter table profiles add column banned_permanent integer not null default 0;
--> statement-breakpoint
alter table profiles add column device_id text not null default '';
--> statement-breakpoint
create table if not exists punishments (
  id integer primary key autoincrement,
  profile_id integer not null,
  type text not null,
  reason text not null default '',
  evidence text not null default '',
  applied_by text not null default 'sistema',
  active integer not null default 0,
  expires_at integer not null default 0,
  created_at integer not null
);
--> statement-breakpoint
create index if not exists punishments_profile_idx on punishments (profile_id);
--> statement-breakpoint
create table if not exists ad_ssv_receipts (
  id integer primary key autoincrement,
  profile_id integer not null,
  provider text not null,
  signature_hash text not null,
  created_at integer not null
);
--> statement-breakpoint
create unique index if not exists ad_ssv_receipts_sig_uq on ad_ssv_receipts (signature_hash);
