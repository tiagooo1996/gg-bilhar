-- GG Bilhar — migração 0019 (Versão 2.46, AntiXit): sessões de login.
-- O token cru NUNCA é guardado: só o hash SHA-256 dele. Uma sessão vale
-- 30 dias; o cliente guarda o token no aparelho (localStorage gg-session).
create table if not exists sessions (
  id integer primary key autoincrement,
  profile_id integer not null,
  token_hash text not null,
  created_at integer not null,
  expires_at integer not null,
  last_used_at integer not null
);
--> statement-breakpoint
create unique index if not exists sessions_token_uq on sessions (token_hash);
--> statement-breakpoint
create index if not exists sessions_profile_idx on sessions (profile_id);
