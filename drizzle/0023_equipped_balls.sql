-- GG Bilhar — migração 0023 (lote 2026-12-08, novos itens): conjunto de
-- bolas equipado. Perfis novos já nascem com "balls-classic" (default da
-- coluna); perfis antigos ganham o clássico automaticamente.
alter table profiles add column equipped_balls text not null default 'balls-classic';
