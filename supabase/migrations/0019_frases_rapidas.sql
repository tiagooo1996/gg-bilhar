-- GG Bilhar — migração 0019 (v2.93, frases rápidas vendáveis na loja).
-- Idempotente, como as migrations anteriores. As frases compradas
-- moram no inventário (itemId "frase-<id>") e o catálogo editável em
-- game_settings ("quickPhrasesConfig"); aqui só a seleção equipada.

alter table profiles add column if not exists quick_phrases text not null default '';
