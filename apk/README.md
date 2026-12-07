# GG Bilhar — APK de teste (Android)

Aplicativo Android do GG Bilhar, montado com **Capacitor** sobre o
mesmo jogo web do Space `gg-bilhar`. Atualizado na Versão 2.34
(2026-12-07).

## O APK de teste ESTÁ COMPILADO: `gg-bilhar-teste.apk`

O arquivo **`gg-bilhar-teste.apk`** (nesta pasta, ~16,9 MB) foi gerado
e verificado em 2026-12-07:

- Pacote `com.ggbilhar.app`, versão 1.0 (versionCode 1), minSdk 23,
  targetSdk 35, orientação retrato, ícone e splash da logo oficial.
- Assinatura de teste (debug) verificada — esquemas v1, v2 e v3
  válidos no `apksigner verify`.
- Conteúdo conferido por dentro: `classes.dex` + `classes2.dex`
  (5.450 classes, incluindo `MainActivity`, a ponte do Capacitor e o
  framework Cordova), manifesto mesclado com os componentes das
  bibliotecas (FileProvider, App Startup, ProfileInstaller) e a
  build atual do jogo em `assets/public`.
- **Instalar:** enviar o arquivo pro celular e abrir — pode precisar
  autorizar "instalar de fontes desconhecidas" pro app de arquivos/
  WhatsApp. Não precisa de keystore nem de loja.

### Como ele foi compilado (sem Gradle, sem daemon, sem PC)

O Gradle não compila no ambiente da Sol de jeito nenhum: o cliente
dele — **com ou sem `--no-daemon`** — sempre abre um processo daemon
separado e fala com ele por socket TCP local (127.0.0.1); conferido
no bytecode do `SingleUseDaemonClient` do Gradle 8.11.1, que chama
`startSingleUseDaemon()` sem nenhum caminho no próprio processo. E
conexão TCP local de processo Java é exatamente o que a permissão
`other_tcp` (em Negar, e sem opção visível no celular) bloqueia.

A saída foi compilar **sem Gradle**: a pipeline em
[`build-manual/`](build-manual/) chama direto as mesmas ferramentas
que o Android Gradle Plugin usa por baixo — `aapt2` (recursos e
manifesto), `javac` (o app e as fontes do Capacitor), `d8` (dex),
`zipalign` e `apksigner` — baixando as dependências AndroidX/Cordova
dos repositórios Maven oficiais com um resolvedor próprio
(`resolve_deps.py`, sem Java, via proxy normal). Nenhum processo se
conecta em outro: nada de daemon, nada de TCP local, nada de PC.
O passo a passo completo está em `GERAR-APK.md`.

## Precisa do banco de dados definitivo antes? NÃO.

O APK de teste **não depende** do banco de dados/backend definitivo:

- O jogo já roda hoje com os dados atuais (perfis, moedas, diamantes,
  loja, matchmaking e convites vivem no servidor do próprio jogo).
- Quando o backend definitivo chegar, é só trocar a URL no `.env`,
  rodar `bun run cap:sync` e gerar o APK de novo. Nenhuma linha do
  jogo muda.

## O que falta para o amigo jogar com os dados ao vivo

**Uma URL pública do jogo.** Este APK embute a build atual do jogo
(abre e roda a casca completa do jogo no aparelho). Mas perfis, loja
e partidas vivem no servidor: para o celular do amigo conversar com
ele, o jogo precisa de um endereço público (publicar o Space ou, no
futuro, o backend definitivo). Com a URL em mãos: preencher
`GG_BACKEND_URL` no `.env`, sincronizar e recompilar — a
`capacitor.config.ts` já está pronta pra abrir o jogo direto desse
endereço, sempre atualizado.

## O que está pronto nesta base

- Projeto Android gerado em `android/` (`bun x cap add android`),
  appId `com.ggbilhar.app`, nome "GG Bilhar".
- Jogo atual sincronizado para dentro do app — a mesma build
  publicada do Space (a pipeline manual copia `client/dist` pra
  `assets/public`, igual ao `cap sync`).
- Orientação travada em **retrato** no manifesto (a partida é
  vertical e fixa).
- Ícone do app e splash gerados a partir da logo oficial do jogo
  (GG dourado com coroa, tacos cruzados e bola 8), fundo `#07030D`.
- Pipeline de compilação sem Gradle em `build-manual/`
  (`resolve_deps.py` + `build.sh` + manifesto mesclado).

## Ícone e splash

Gerados da logo oficial (`client/src/assets/logo-gg-bilhar.webp` do
projeto do jogo) para `android/app/src/main/res/` — adaptativo
(foreground + fundo `#07030D`), legado/redondo e splashes portrait e
landscape em todas as densidades.
