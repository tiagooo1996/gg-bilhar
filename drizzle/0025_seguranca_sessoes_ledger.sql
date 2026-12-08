-- GG Bilhar — migração 0025 (auditoria de segurança 2026-12-08):
-- sessões obrigatórias, ledger com moeda e idempotência, auditoria
-- Admin, e-mail único e travas atômicas de recompensa.
--
-- M6 — e-mail único: antes de criar o índice, resolve duplicados
-- existentes SEM apagar conta nenhuma. Regra: o e-mail fica com a
-- conta mais antiga (menor id); as outras contas perdem o e-mail e a
-- senha (não são apagadas — continuam com nome, moedas, itens e
-- histórico) e o dono delas pode definir e-mail + senha novos pelo
-- fluxo de migração de perfil legado (setProfilePassword). Se o banco
-- não tiver duplicados, este UPDATE não mexe em nada.
UPDATE profiles SET email = '', password_hash = '' WHERE id IN (
  SELECT p.id FROM profiles p WHERE p.email <> '' AND p.id NOT IN (
    SELECT MIN(id) FROM profiles WHERE email <> '' GROUP BY email
  )
);
--> statement-breakpoint
CREATE UNIQUE INDEX profiles_email_uq ON profiles (email) WHERE email <> '';
--> statement-breakpoint
-- M1 — adminDeleteProfile marca o perfil como apagado em vez de
-- apagar a linha (o ledger e o histórico ficam para auditoria).
ALTER TABLE profiles ADD COLUMN deleted integer NOT NULL DEFAULT 0;
--> statement-breakpoint
-- M4 — ledger com moeda explícita e chave de idempotência.
ALTER TABLE ledger ADD COLUMN currency text NOT NULL DEFAULT 'coins';
--> statement-breakpoint
ALTER TABLE ledger ADD COLUMN idempotency_key text;
--> statement-breakpoint
CREATE UNIQUE INDEX ledger_idempotency_uq ON ledger (idempotency_key) WHERE idempotency_key IS NOT NULL;
--> statement-breakpoint
-- M1 — trilha de auditoria de quem fez o quê no Painel Admin.
CREATE TABLE admin_audit_log (
  id integer PRIMARY KEY AUTOINCREMENT,
  admin_profile_id integer NOT NULL,
  action text NOT NULL,
  target_profile_id integer,
  detail text NOT NULL DEFAULT '',
  created_at integer NOT NULL
);
--> statement-breakpoint
-- C2 — claimPassReward: uma linha por recompensa resgatada; o índice
-- único impede o duplo claim do mesmo nível.
CREATE TABLE pass_claims (
  id integer PRIMARY KEY AUTOINCREMENT,
  profile_id integer NOT NULL,
  season text NOT NULL,
  tier integer NOT NULL,
  track text NOT NULL,
  created_at integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX pass_claims_uq ON pass_claims (profile_id, season, tier, track);
--> statement-breakpoint
-- C2 — bônus de fase de torneio por jogador (antes o paidStages era
-- um JSON global por torneio: só o primeiro vencedor de cada fase
-- recebia).
CREATE TABLE tournament_stage_bonuses (
  id integer PRIMARY KEY AUTOINCREMENT,
  tournament_id integer NOT NULL,
  profile_id integer NOT NULL,
  stage text NOT NULL,
  created_at integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX tournament_stage_bonuses_uq ON tournament_stage_bonuses (tournament_id, profile_id, stage);
