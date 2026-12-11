-- GG Bilhar — migração 0027 (Sequência de Login Diária, v2.64):
-- coluna login_streak no perfil: quantos dias seguidos o jogador
-- coletou a recompensa diária. A data da última coleta já existia
-- (last_daily) e continua sendo a autoridade: o claim calcula a
-- sequência a partir dela (ontem = +1, outro dia = recomeça em 1),
-- então a coluna é só o contador, nunca a fonte da data.
ALTER TABLE profiles ADD COLUMN login_streak integer NOT NULL DEFAULT 0;
