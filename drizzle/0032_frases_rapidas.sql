-- GG Bilhar — migração 0032 (v2.93, frases rápidas vendáveis):
-- profiles ganha quick_phrases (JSON com até 5 ids equipados; vazio =
-- as grátis padrão). As frases compradas moram no inventário como
-- itemId "frase-<id>"; o catálogo editável fica em game_settings.
ALTER TABLE `profiles` ADD `quick_phrases` text DEFAULT '' NOT NULL;
