# GG Bilhar × Supabase — banco de dados

O GG Bilhar está ligado ao projeto Supabase do dono, **GG BILHAR**:

- **URL do projeto:** `https://pljpphsisfjequmhtxzx.supabase.co`
- **Chave publicável (publishable key):** configurada no código —
  `client/src/supabase.ts` (app) e `server/src/supabase.ts` (servidor).
  Chave publicável é **pública por design**: ela só identifica o projeto
  e pode ficar no código do app. Ela **não** é a senha do banco e **não**
  é a chave secreta (service role).
- A ligação foi conferida ao vivo: `GET /auth/v1/health` com a chave
  publicável responde **200** — projeto no ar e chave válida. O status
  também aparece no jogo, em **Painel Admin → Banco de dados**, com o
  botão "Testar conexão".

## O que falta para o jogo usar o banco de verdade: `DATABASE_URL`

O servidor do jogo fala com o **Postgres** do Supabase pela variável de
ambiente **`DATABASE_URL`** — e ela **nunca** vai escrita no código,
porque a string de conexão contém a **senha do banco**.

1. No painel do Supabase: **Settings → Database → Connection string →
   URI**. A string vem com `[YOUR-PASSWORD]` no lugar da senha: troque
   pela senha do banco criada junto com o projeto.
2. Na hospedagem do servidor do jogo, crie a variável de ambiente
   `DATABASE_URL` com essa string completa.
3. Pronto: com `DATABASE_URL` presente no ambiente, o modo do banco vira
   **Supabase** (o Painel Admin → Banco de dados mostra isso). Sem a
   variável, o jogo continua no **modo local/de teste** atual — nada
   quebra e nenhum dado se perde.

> A senha do banco e a string de conexão **não** devem ser coladas em
> código, chat ou prints — só na configuração de variáveis da hospedagem.

## Criar as tabelas no Supabase (migration)

O arquivo **`migrations/0001_gg_bilhar_schema.sql`** é o schema completo
do jogo traduzido para Postgres: as 21 tabelas atuais (perfis,
inventário, carteira, missões, conquistas, anúncios, Admin, passe,
recarga, matchmaking, convites, AntiXit, histórico, amigos, rank global,
roleta, torneios e o bônus do app), com os mesmos nomes, padrões e índices únicos do
banco local.

Rodar **uma vez**, por um destes caminhos:

- **Pelo painel (mais fácil):** Supabase → **SQL Editor** → cole o
  conteúdo do arquivo inteiro → **Run**.
- **Pelo terminal:** `psql "$DATABASE_URL" -f supabase/migrations/0001_gg_bilhar_schema.sql`

O arquivo é idempotente (`IF NOT EXISTS`): rodar de novo não apaga nem
duplica nada. No fim dele, o **RLS fica ligado em todas as tabelas, sem
policies** — o servidor (que conecta como dono via `DATABASE_URL`)
trabalha normalmente, e a chave publicável sozinha não lê nem escreve
nessas tabelas pela Data API. Depois da `0001`, rode a `0002`, a `0003`
e a `0004` da mesma pasta, do mesmo jeito. **Atalho:** o servidor standalone
também aplica as quatro migrations sozinho na subida quando a
`DATABASE_URL` está configurada — o passo manual é recomendado para
deixar o banco pronto antes, mas não é obrigatório.

## Variáveis de ambiente (resumo)

| Variável | Onde fica | Secreta? |
| --- | --- | --- |
| `SUPABASE_URL` | já está no código (`server/src/supabase.ts` / `client/src/supabase.ts`) | não |
| `SUPABASE_PUBLISHABLE_KEY` | já está no código, junto da URL | não — pública por design |
| `DATABASE_URL` | **só na hospedagem** (string de conexão do Postgres) | **sim — contém a senha** |
| `SUPABASE_SERVICE_ROLE_KEY` | só na hospedagem, se um dia for necessária | **sim — nunca no app** |

Veja também o `.env.example` na raiz do projeto: ele lista os campos
**vazios**, para preencher na hospedagem — nenhuma string de conexão de
verdade fica salva no repositório.

## Estado atual

- Projeto Supabase: **criado e no ar**, chave publicável válida (auth 200).
- Cliente Supabase: **configurado** no app e no servidor (URL + chave
  publicável).
- Migration Postgres: **pronta** neste diretório (`0001–0004`), aguardando
  ser rodada no projeto (SQL Editor ou `psql`) — ou aplicada sozinha
  pelo servidor na primeira subida com `DATABASE_URL`.
- `DATABASE_URL`: **aguardando** ser preenchida na hospedagem.
- Servidor standalone: **modo Postgres ligado** (schema pg-core +
  pool + migrations na subida, testado contra Postgres 16 local).
  O jogo no Render (https://gg-bilhar.onrender.com/) ainda roda no
  **modo local** até a `DATABASE_URL` entrar no painel do Render —
  quando entrar, o Render redeploya e o banco passa a ser o Postgres.
  Atenção: perfis criados no modo local não migram sozinhos; o banco
  novo começa vazio.
- Nenhum outro banco foi conectado, e nenhum domínio próprio foi
  criado nesta etapa.
