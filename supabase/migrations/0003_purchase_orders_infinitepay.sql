-- GG Bilhar — Versão 2.42 (espelho Postgres da migration local 0016).
-- Colunas da entrega automática InfinitePay em purchase_orders: o link
-- de checkout criado pela API pra este pedido, o nosso order_nsu, e o
-- transaction_nsu / capture_method que o payment_check confirmou.
-- Idempotente: pode rodar de novo sem erro. Não executada nesta build —
-- é o mesmo passo manual das migrations 0001/0002 (SQL Editor do
-- Supabase ou psql "$DATABASE_URL").

ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS checkout_url text NOT NULL DEFAULT '';
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS order_nsu text NOT NULL DEFAULT '';
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS transaction_nsu text NOT NULL DEFAULT '';
ALTER TABLE purchase_orders ADD COLUMN IF NOT EXISTS capture_method text NOT NULL DEFAULT '';
