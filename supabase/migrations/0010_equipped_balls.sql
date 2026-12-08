-- GG Bilhar — migração 0010 (lote 2026-12-08, novos itens): conjunto de
-- bolas equipado. Espelho Postgres de server/drizzle/0023.
alter table profiles add column if not exists equipped_balls text not null default 'balls-classic';
