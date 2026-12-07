-- GG Bilhar — Versão 2.40: login local com nome, e-mail e senha.
-- Espelha a migration local 0015 (drizzle/0015_profile_login_email_and_password.sql).
-- O e-mail é guardado em minúsculas; a senha NUNCA em texto puro — só o hash.
-- Idempotente: pode rodar de novo sem apagar nada.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email text NOT NULL DEFAULT '';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS password_hash text NOT NULL DEFAULT '';
