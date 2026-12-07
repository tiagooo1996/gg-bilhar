# GG Bilhar — Subir no Render (hospedagem grátis)

Pacote pronto para o Render, versão **2.42** do jogo (cadastro com nome,
e-mail e senha; Supabase ligado; 7 links do InfinitePay colados na Recarga;
entrega automática via API da InfinitePay).

> **Servidor standalone pronto (2026-12-07) e modo Postgres ligado
> (2026-12-07).** Com `DATABASE_URL` configurada, o servidor usa o
> Postgres do Supabase de verdade (schema pg-core em
> `server/src/schema-pg.ts`, migrations aplicadas na subida) — os
> dados sobrevivem a redeploys. Sem ela, o jogo roda no SQLite local,
> que no plano free se perde a cada redeploy. O deploy no Render já
> está no ar em https://gg-bilhar.onrender.com/ — leia a seção 5
> antes de mexer nas variáveis.

## O que tem nesta pasta

| Arquivo | O que é |
|---|---|
| `gg-bilhar-render.zip` | Código-fonte completo do jogo v2.42, pronto para subir (ver seção 1). |
| `gg-bilhar-render/` | O mesmo código, já descompactado, para conferir antes de subir. |
| `render.yaml` | Serviço web no Render: plano free, build e start, variáveis vazias. (A mesma cópia vai dentro do zip, na raiz — é a que o Render lê.) |
| `README-RENDER.md` | Este arquivo. |
| `README-PUBLICAR.md` | Pacote geral de publicação (APK + site + Play Store). |
| `index.html` | Página de download (botão "Jogar no navegador" + "Baixar APK"). |
| `gg-bilhar-v238-teste.apk` | APK de teste v2.38 (o APK novo da v2.42 ainda não foi compilado). |

## 1. O que vai no zip

`gg-bilhar-render.zip` é a cópia exata do código-fonte do artefato
`gg-bilhar` na versão live atual (v2.42), com os arquivos **na raiz
do zip** (sem pasta intermediária): ao descompactar, `package.json`,
`render.yaml` etc. já ficam na raiz do repositório do GitHub, que é
onde o Render espera encontrá-los. Conteúdo:

- `client/` — o jogo no navegador (React, mesa 3D, loja, roleta, passe).
- `server/` — as ações do servidor (perfis, carteira, loja, AntiXit,
  roleta, entrega automática InfinitePay em `privileged.ts`) e o
  servidor standalone (`server/src/standalone.ts`).
- `vendor/space-sdk.tgz` — o SDK do Muse (`@hatch/space-sdk` 0.19.1)
  vendado: o `package.json` aponta para ele com `file:./vendor/...`,
  então o `bun install` funciona sem nenhum caminho local.
- `.bun-version` — versão do Bun pinada (1.4.4); o Render inclui o
  Bun no ambiente quando o repositório tem `bun.lock` na raiz.
- `render.yaml` — na raiz do zip, pronto para o Render ler.
- `drizzle/` — migrations do banco local (0001–0017).
- `supabase/` — migrations do Postgres (0001–0004) + README do banco.
- `apk/` — projeto Android + o APK compilado (`apk/gg-bilhar.apk`, servido pelo servidor em `/gg-bilhar.apk`).
- `package.json`, `bun.lock`, `space.json`, `DATA-PLAN.md`, `.env.example`.
- Os 7 links de pagamento do InfinitePay já estão no código
  (`server/src/actions.ts`, função que aplica os links do dono) — são
  links públicos de pagamento, feitos para serem abertos pelos jogadores.

**Fora do zip, de propósito:** `node_modules` (o Render instala),
`app.db` e `blobs` (banco local com os dados do dono), pastas de build
(`client/dist`, `server/dist`, `.space-build`), `audits/` e a pasta
`apk/build-manual/work` (arquivos temporários da compilação do APK).
A pasta `data/` (banco + blobs do servidor standalone) também fica
fora: no Render ela nasce vazia e o servidor cria o banco aplicando
as migrations na primeira subida.

**Nenhuma senha, chave de API ou string de conexão real está em nenhum
arquivo do pacote.** A única chave presente no código é a chave
**publicável** do Supabase (`sb_publishable_...`), que é pública por
desenho — ela só identifica o projeto e pode ficar no código do app.
A senha do banco e a chave da InfinitePay (começa com `inchk_`) **não**
estão aqui: elas só entram como variáveis de ambiente no Render.

## 2. Passo a passo pelo celular

1. **Crie a conta no Render:** abra o navegador do celular, entre em
   render.com e crie a conta (pode ser com a conta do Google ou do
   GitHub). É grátis, sem cartão.
2. **Coloque o código num repositório:** o Render lê o código do
   GitHub. Crie um repositório novo no GitHub pelo celular e suba o
   conteúdo do `gg-bilhar-render.zip` (ou da pasta `gg-bilhar-render/`).
   O `render.yaml` já vai dentro do zip, na raiz do repositório.
   Se preferir, peça à Sol para preparar o repositório quando chegar
   nesta etapa.
3. **Crie o serviço:** no painel do Render, toque em **New → Web
   Service** e escolha o repositório do passo 2. O Render encontra o
   `render.yaml` na raiz sozinho (Blueprint).
4. **Escolha o plano Free:** na parte de Instance Type, escolha
   **Free** (512 MB, 750 horas por mês). O serviço dorme depois de
   15 minutos sem ninguém jogar e demora uns 50 segundos para acordar
   na primeira visita — depois joga normal.
5. **Preencha as variáveis de ambiente** (aba Environment do serviço).
   Deixe os campos vazios no `render.yaml` e preencha só no painel:

   | Variável | O que colocar | Onde pegar |
   |---|---|---|
   | `DATABASE_URL` | String de conexão do Postgres do Supabase | Supabase → Settings → Database → Connection string → URI, trocando `[YOUR-PASSWORD]` pela senha do banco criada com o projeto |
   | `INFINITE_PAY_API_KEY` | Chave da API de Checkout da InfinitePay | App ou Conta Web da InfinitePay → Configurações do Checkout → Checkout Integrado → API Key |
   | `ADMIN_EMAIL` | E-mail de login do dono (o seu e-mail do cadastro no jogo) | O e-mail que você usou para criar a sua conta no GG Bilhar. Só a conta com esse e-mail abre o Painel Admin e roda ações de Admin. Se ficar vazio, o dono é a primeira conta criada no jogo — mas preencha para travar de vez. |
   | `SUPABASE_URL` | (vazio — já está no código) | Só preencher se o projeto Supabase mudar um dia |
   | `SUPABASE_ANON_KEY` | (vazio — já está no código) | Só preencher se o projeto Supabase mudar um dia |

   **Painel Admin travado para o dono:** qualquer jogador que tentar abrir o Painel Admin ou chamar uma ação de Admin sem ser o dono recebe "Acesso negado" e não vê nenhum dado de Admin — e a tentativa fica registrada na aba AntiXit do painel. O botão Admin nem aparece no lobby para quem não é dono. Não coloque e-mail ou senha em nenhum arquivo: só no campo `ADMIN_EMAIL` do painel do Render.

   **Nunca** cole a senha do banco nem a chave da InfinitePay em chat,
   print ou arquivo — só nesses campos do painel do Render.
6. **Deploy:** toque em **Create Web Service**. O Render vai instalar
   as dependências, compilar e subir o serviço. No fim, ele mostra a
   URL pública do jogo (algo como `https://gg-bilhar.onrender.com` —
   o endereço real só existe depois deste passo).
7. **Banco de dados — Postgres do Supabase.** O jogo usa o banco
   conforme a variável `DATABASE_URL`:
   - **Com `DATABASE_URL` preenchida (o certo para valer):** na
     primeira subida o servidor aplica sozinho as migrations
     `supabase/migrations/0001`, `0002`, `0003` e `0004` (são
     idempotentes — rodar de novo não apaga nada) e grava tudo no
     Postgres. Os perfis, moedas, pedidos e o resto sobrevivem a
     redeploys e reinícios. O Admin mostra o modo "supabase" e o
     `/healthz` responde `"mode":"postgres"`.
   - **Sem `DATABASE_URL`:** o jogo sobe com o banco local (SQLite)
     e as migrations `drizzle/` aplicadas sozinhas na primeira
     subida — mas no plano free os dados se perdem a cada redeploy.
   - **Passo manual recomendado (faça uma vez):** no Supabase, abra
     o SQL Editor, cole o arquivo
     `supabase/migrations/0001_gg_bilhar_schema.sql` inteiro e toque
     em Run; repita com a `0002`, a `0003` e a `0004` da mesma pasta.
     Depois confira com `select count(*) from information_schema.tables
     where table_schema = 'public';` — tem que dar 21 tabelas. Se
     você já rodou esses arquivos antes, não precisa rodar de novo:
     o servidor aplica as mesmas migrations na subida e não duplica
     nada.
   - **Para pegar a `DATABASE_URL`:** Supabase → Settings →
     Database → Connection string → URI, trocando
     `[YOUR-PASSWORD]` pela senha do banco criada com o projeto.
     Cole **só** no campo `DATABASE_URL` do painel do Render
     (aba Environment) — nunca em chat, print ou arquivo. Depois
     de salvar, o Render redeploya sozinho e o jogo passa a usar
     o Postgres. **Atenção:** perfis criados no modo local (SQLite)
     **não** migram sozinhos para o Postgres — o banco novo começa
     vazio e todo mundo se cadastra de novo.
   - **Fallback automático para o Session Pooler:** se a conexão
     direta falhar no Render (aconteceu em 2026-12-07: o host direto
     é IPv6-only — não tem registro A — e a conexão foi recusada),
     o servidor tenta sozinho os hosts do Session Pooler do Supabase
     (Supavisor, porta 6543, usuário `postgres.<ref>`) com a mesma
     senha da `DATABASE_URL` — sem precisar trocar a string no Render.
     O host do pooler não dá para derivar da região (o número é um
     índice de cluster, segundo a base de conhecimento do Supabase),
     então o servidor tenta em paralelo `aws-0` e `aws-1` nas regiões
     candidatas (us-west-2, sa-east-1, us-east-1, us-west-1,
     us-east-2) e para no primeiro que conectar. O log de boot diz
     qual caminho funcionou (`conexão direta (IPv4)` ou
     `Session Pooler em <host>`); se todos falharem, o log traz o
     código exato de cada tentativa (ex.: `ECONNREFUSED`,
     `28P01` = senha errada, `XX000` = tenant não encontrado naquele
     host). Se nenhum candidato conectar, o host exato está no painel
     do Supabase (Connect → Session pooler) e pode ser fixado com
     `SUPABASE_POOLER_HOST` ou a string completa com
     `SUPABASE_POOLER_URL` no Render.
8. **Coloque a URL no site:** abra o `index.html` desta pasta e troque
   `SUA-URL-PUBLICA-AQUI` pela URL do passo 6, no botão
   "Jogar no navegador".

## 3. O que o Render vai pedir

- Conta no Render (grátis, sem cartão).
- Repositório GitHub com o código (o zip desta pasta).
- Plano **Free** na criação do serviço.
- As 5 variáveis de ambiente da tabela acima (as 2 secretas são
  obrigatórias para o jogo valer de verdade; as 2 do Supabase já
  estão no código e podem ficar vazias; o `ADMIN_EMAIL` trava o
  Painel Admin para o dono).
- Nada de domínio: o Render dá um endereço `onrender.com` grátis com
  HTTPS. Domínio próprio é opcional, depois.

## 4. O que já está pronto neste pacote

- Código v2.42 completo, com cadastro nome/e-mail/senha, Supabase
  ligado, links InfinitePay colados e entrega automática preparada
  (a chave da InfinitePay só falta entrar como variável de ambiente).
- **Servidor standalone** (`server/src/standalone.ts`, script `start`):
  escuta em `process.env.PORT`, serve o cliente e despacha as ações
  do jogo com o mesmo `Ctx` do runtime do Muse (banco escolhido pela
  `DATABASE_URL` — Postgres do Supabase com migrations aplicadas na
  subida, ou SQLite local com migrations aplicadas na subida; blobs
  em disco, handlers privilegiados no mesmo processo). Testado
  localmente nos dois modos (seção 5).
- **Modo Postgres** (`server/src/schema-pg.ts` + `server/src/pg.ts`):
  espelho pg-core do schema SQLite — mesmos nomes de tabelas e
  colunas, mesmos defaults e índices únicos; carimbos de tempo
  continuam sendo `Date` no código e `bigint` (epoch ms) no banco,
  como a migration do Supabase já definia. Sem `DATABASE_URL`, o
  jogo continua no SQLite exatamente como antes.
- **SDK vendado** (`vendor/space-sdk.tgz`): `bun install` funciona
  numa cópia limpa, sem caminho local.
- `render.yaml` com o serviço, o plano free e as variáveis, dentro
  do zip na raiz.
- `.env.example` com os campos vazios e as instruções de onde pegar
  cada valor.
- Migrations do Postgres prontas para rodar no Supabase.

## 5. O que foi resolvido, o que foi testado e o que ainda falta

### Resolvido em 2026-12-07: os 2 bloqueios do deploy

**1) Servidor standalone — existe agora.** O arquivo
`server/src/standalone.ts` (Bun + TypeScript) escuta em
`process.env.PORT`, serve o `client/dist` (com fallback SPA) e
despacha `POST /actions` para o mesmo `server/src/actions.ts` do
jogo, montando o mesmo `Ctx` do runtime do Muse: banco SQLite
local (libsql + drizzle, migrations `drizzle/0001–0016` aplicadas
na subida), blobs em disco (fotos de perfil em `/blobs/...`) e os
handlers privilegiados (`server/src/privileged.ts`) rodando no
mesmo processo — a chave da InfinitePay continua sendo lida só do
ambiente e nunca é logada nem devolvida. O `package.json` ganhou
o script `"start": "bun run server/src/standalone.ts"` e o
`render.yaml` usa `bun run start`. Nenhuma ação do jogo foi
reescrita: o despachante valida argumentos e respostas com os
mesmos schemas zod das definições. Detalhe de build: o script
`build:client` define `HATCH_SPACES_BUILD_DRIVER=1` ao chamar o
`buildClient()` do SDK — essa variável é a trava do pipeline do
artefato ao vivo; aqui ela é usada de propósito no build
standalone desta cópia (que não é o artefato ao vivo e nunca
volta para ele).

**2) SDK vendado — `bun install` funciona numa cópia limpa.** O
`package.json` aponta para `"@hatch/space-sdk":
"file:./vendor/space-sdk.tgz"` (cópia do `.tgz` 0.19.1 dentro do
repositório, com o mesmo hash do original) e não há mais nenhum
caminho `/opt/hatch` no `package.json` nem no `bun.lock`. A única
outra dependência local era o próprio SDK — não há `base-ui.tgz`,
`muse-ui.tgz` ou outro `file:` no projeto.

### Testado localmente, de verdade (2026-12-07)

Numa **cópia limpa** da pasta (em `/tmp/gg-standalone-test`, sem
nada de `/opt/hatch`, sem segredos no ambiente), rodado na ordem:

```
bun install        # 88 pacotes instalados, sem erro
bun run build      # servidor (actions.js) + cliente (client/dist)
PORT=3000 bun run start
```

E conferido com curl, com o servidor no ar:

| Teste | Resultado |
|---|---|
| `GET /` | HTTP 200, HTML do jogo |
| `GET /healthz` | HTTP 200, `{"ok":true,"mode":"local"}` |
| `POST /actions getSupabaseStatus` | HTTP 200, `mode:"local"`, `authOk:true`, `authStatus:200`, `databaseUrlConfigured:false` (o check ao vivo no Supabase rodou e o handler privilegiado `readDatabaseEnv` respondeu) |
| `POST /actions createProfile` | HTTP 200, `{"profileId":1}` |
| `POST /actions loginProfile` | HTTP 200, mesmo perfil |
| `POST /actions getState` | HTTP 200, perfil nível 1 com 1.000 moedas, 6 missões, 1 linha no ledger (bônus de boas-vindas) |
| `POST /actions setProfilePhoto` | HTTP 200, `photoUrl:"/blobs/profile-photo/1"`; `GET /blobs/profile-photo/1` devolve o PNG (`image/png`) |
| `POST /actions` com ação inexistente | HTTP 404, `{"error":"Ação desconhecida: ..."}` |
| E-mail duplicado no cadastro | HTTP 400 com a mensagem em português do jogo |
| Reinício do servidor | perfil e foto continuam lá (`listPlayers` mostra o perfil com a `photoUrl`) |
| Banco | `data/app.db` criado com as 23 tabelas (21 do jogo + controle das migrations) |

### O que ainda falta — com honestidade

**a) O deploy no Render já está no ar.** O primeiro deploy falhou
no build (Bun 1.3.10 não entendia o `bun.lock` v2); a correção foi
fixar a `.bun-version` em 1.4.4 (commit `8f3a430`) e o segundo deploy
(auto-deploy, 39,5s) passou. O jogo está ao vivo em
https://gg-bilhar.onrender.com/ (página inicial conferida). O plano
é free: o serviço dorme após 15 minutos sem tráfego e demora ~50s
para acordar na primeira visita.

**b) Modo Postgres — LIGADO em 2026-12-07.** O que foi feito:
`server/src/schema-pg.ts` (espelho pg-core do schema SQLite, mesmos
nomes/defaults/índices; carimbos de tempo como `Date` no código e
`bigint` epoch ms no banco), `server/src/schema.ts` (escolhe o
dialeto pela `DATABASE_URL`), `server/src/pg.ts` (pool `pg` com no
máx. 5 conexões e SSL, aplica as migrations `supabase/migrations/
0001–0004` na subida, de forma idempotente) e `standalone.ts`
(sobe em modo Postgres quando a variável existe; se a conexão
falhar ou faltar tabela, o servidor morre com erro claro no log em
vez de subir fingindo que o banco está ligado). Sem a variável,
continua no SQLite exatamente como antes.

Testado de verdade contra um Postgres 16 local (não o Supabase do
dono — a senha dele não foi usada aqui): subida com `DATABASE_URL`
aplicou as 4 migrations (21/21 tabelas), `GET /healthz` respondeu
`"mode":"postgres"`, e um teste ponta a ponta com 26 verificações
passou — cadastro e login (senha errada rejeitada), saldo inicial
de 1.000 moedas, partida registrada, giro diário e giro da roleta,
pedido de recarga criado e confirmado pelo Admin (+60 diamantes),
amigo adicionado, convite criado, passe e torneio. Os dados foram
conferidos direto no Postgres (`created_at` bigint com epoch ms) e
sobreviveram a um reinício do servidor; nenhum `app.db` local foi
criado no modo Postgres. O modo local também foi retestado
(`"mode":"local"`, SQLite independente). O que **não** foi testado:
o Postgres real do Supabase do dono (falta ele rodar a migration
e colar a `DATABASE_URL` no Render) e um pagamento real com a
entrega automática.

**c) Disco efêmero no plano free — só no modo local.** Sem
`DATABASE_URL`, o `data/` (banco local + fotos) vive no disco da
instância e **se perde a cada redeploy ou reinício**. Com o modo
Postgres ligado, os dados do jogo vivem no Supabase e sobrevivem;
só as fotos de perfil (blobs em disco) continuam efêmeras no plano
free — perfis, moedas e pedidos não se perdem mais. Não jogue
valendo no modo local achando que os perfis vão durar.

**d) Pagamento real ainda não testado.** A entrega automática só
funciona de verdade com a `INFINITE_PAY_API_KEY` no ambiente do
Render e um pagamento real — o caminho automático foi testado
antes sem a chave (modo manual), não com a chave.

**e) Download do app e bônus de 30 diamantes (Versão 2.44).** A tela
inicial tem um link pequeno e discreto, "Baixar o app para Android ·
jogue no app e ganhe 30 diamantes", que baixa o APK em
`/gg-bilhar.apk` (servido pelo próprio servidor a partir de
`apk/gg-bilhar.apk`). O botão só aparece quando o APK existe no
servidor e some dentro do próprio aplicativo. Quem abre o jogo no
app pela primeira vez ganha **30 diamantes** (ação `claimAppReward`,
uma vez por perfil e uma vez por aparelho — tabela `app_rewards` com
índice único nos dois — com linha no ledger). O APK precisa ser
compilado pela pipeline em `apk/build-manual/` e colocado em
`apk/gg-bilhar.apk` antes do deploy; o vídeo real de anúncio
(AdMob e Unity Ads) ainda depende dos plugins nativos no APK — ver
`apk/UNITY-ADS.md` e `apk/GERAR-APK.md`.

**f) APK da v2.42 ainda não compilado.** O APK de teste na pasta
é o da v2.38; o da v2.42 precisa ser compilado à parte.

