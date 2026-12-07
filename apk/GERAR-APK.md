# Gerar o APK do GG Bilhar — passo a passo

**Não precisa dos dados do banco definitivo**: o APK de teste usa os
dados atuais do jogo (ver `README.md`).

O APK de teste atual — **`gg-bilhar-teste.apk`**, nesta pasta — foi
gerado pelo **caminho A (sem Gradle)**, porque o Gradle não compila
no ambiente da Sol (motivo no fim deste arquivo). O caminho B
(Android Studio) continua válido pra quem tiver um computador.

## Instalar o APK pronto no celular

1. Enviar `gg-bilhar-teste.apk` pro celular (WhatsApp, cabo, nuvem).
2. Abrir o arquivo no celular e confirmar a instalação — se o
   Android pedir, autorizar "instalar de fontes desconhecidas" pro
   aplicativo que abriu o arquivo.
3. O app aparece como **GG Bilhar**, com a logo oficial, em retrato.

## Caminho A — sem Gradle, sem daemon, sem PC (foi assim que saiu)

A pipeline fica em `build-manual/` e usa só JDK 17 + Android SDK 35
(build-tools 35.0.0) + Python 3:

```bash
cd ~/workspace/ts-spaces/gg-bilhar/apk/build-manual
python3 resolve_deps.py   # baixa AndroidX/Cordova dos Mavens oficiais
./build.sh                # sai ../gg-bilhar-teste.apk, assinado (debug)
```

O que o `build.sh` faz, na ordem:

1. Extrai os AARs das dependências (47 artefatos resolvidos dos POMs
   oficiais do Google Maven e do Maven Central, transitivas
   incluídas, sempre a maior versão — como o Gradle faria).
2. `aapt2 compile` nos recursos do app, do Capacitor e de cada
   biblioteca; o estilo `AppTheme.NoActionBar` duplicado da lib do
   Capacitor sai da cópia da lib, porque no AGP a definição do app é
   a que vale.
3. `aapt2 link` com o manifesto mesclado (`build-manual/AndroidManifest.xml`:
   app + FileProvider + permission do androidx.core + App Startup +
   ProfileInstaller) gerando os IDs finais e a classe `R` de cada
   pacote (`--extra-packages`).
4. `javac` no `MainActivity`, nas fontes Java do Capacitor e nas
   classes `R` geradas.
5. `d8` em tudo (multidex: `classes.dex` + `classes2.dex`). Os jars
   antigos `kotlin-stdlib-jdk7/jdk8` ficam de fora — desde o Kotlin
   1.8 essas classes moram dentro do `kotlin-stdlib`, e dexar as
   duas cópias dá classe duplicada.
6. Empacota o dex + a build atual do jogo (`client/dist` →
   `assets/public`, o mesmo que o `cap sync` faz) + `native-bridge.js`.
7. `zipalign` + `apksigner` com a chave de teste
   (`build-manual/debug.keystore`, gerada na primeira vez) e confere
   a assinatura no final.

Rode de novo sempre que o jogo atualizar: o passo 6 copia a build
atual automaticamente.

## Caminho B — Android Studio (PC)

Pré-requisitos: Node.js + Bun e Android Studio (com Android SDK e
JDK 17). A base já está montada: o projeto Android existe em
`android/`, o jogo já foi sincronizado para dentro dele, o
ícone/splash já são a logo oficial e a orientação já está travada
em retrato.

1. **Instalar as dependências do Capacitor**
   ```bash
   cd ~/workspace/ts-spaces/gg-bilhar/apk
   bun install
   ```

2. **(Opcional) Apontar para o servidor do jogo**
   - Sem URL: o APK abre a build embutida do jogo.
   - Com a URL pública do jogo: copiar `.env.example` para `.env` e
     preencher `GG_BACKEND_URL` — o app abre o jogo desse endereço,
     com perfis, loja e partidas do servidor atual. Quando o backend
     definitivo chegar, é esta URL que muda; nada no jogo muda.

3. **Sincronizar o jogo atual para dentro do app**
   ```bash
   bun run cap:sync
   ```
   (Rode de novo sempre que o jogo atualizar, antes de compilar.)

4. **APK de teste (debug) — é este que vai para o amigo**
   ```bash
   bun run apk:debug
   # sai em android/app/build/outputs/apk/debug/app-debug.apk
   ```
   Instala direto no Android (pode precisar autorizar "instalar de
   fontes desconhecidas"). Não precisa de keystore.

5. **Versão de publicação (release)**
   - Criar a keystore uma única vez e guardá-la com o Tiago:
     ```bash
     keytool -genkeypair -v -keystore gg-bilhar.keystore \
       -alias ggbilhar -keyalg RSA -keysize 2048 -validity 10000
     ```
   - Configurar a assinatura no `android/app/build.gradle`
     (signingConfigs.release lendo a keystore).
   - Gerar o AAB (Google Play) ou o APK assinado:
     ```bash
     bun run aab:release   # android/app/build/outputs/bundle/release/
     bun run apk:release   # android/app/build/outputs/apk/release/
     ```

## Por que o Gradle não compila no ambiente da Sol

Tentativas documentadas (Versões 2.32–2.34):

- Com daemon: o cliente Java não recebe mensagem do daemon —
  `Could not receive a message from the daemon`.
- Com `--no-daemon` (Versão 2.34): **também bifurca**. O log avisa
  "a single-use Daemon process will be forked", e o bytecode do
  `SingleUseDaemonClient` do Gradle 8.11.1 confirma: ele chama
  `startSingleUseDaemon()` incondicionalmente — no Gradle atual não
  existe modo de compilar no próprio processo do cliente. Alinhar os
  argumentos da JVM do cliente com os do daemon (heap, `--add-opens`,
  encoding) não muda nada: a bifurcação é incondicional.
- A conexão cliente↔daemon é um socket TCP em 127.0.0.1, e conexão
  TCP local de processo Java é o que a permissão `other_tcp` em
  **Negar** bloqueia (provado na Versão 2.33 com um cliente Java de
  teste: recebeu o aviso da plataforma; um cliente Python no mesmo
  servidor respondeu normal). No celular do Tiago a opção nem
  aparece nas Permissões, e ele não tem PC — por isso o caminho A
  acima, que não usa Gradle nem conexão nenhuma.

## AdMob (Versão 2.37) — onde cada ID mora

- **ID do app** `ca-app-pub-6698872499975353~9549878804`: gravado como
  meta-data `com.google.android.gms.ads.APPLICATION_ID` dentro de
  `<application>` nos DOIS manifestos — `android/app/src/main/AndroidManifest.xml`
  (projeto Capacitor, caminho da Play Store) e
  `build-manual/AndroidManifest.xml` (pipeline sem Gradle do APK de
  teste, copiado pra `work/` pelo `build.sh`). É lá que o SDK do
  AdMob lê na inicialização; sem esse meta-data nenhum anúncio carrega.
- **ID do bloco Premiado "Roleta Premiada"**
  `ca-app-pub-6698872499975353/5942193320`: NÃO vai no manifesto — ele é
  o parâmetro do pedido de anúncio recompensado. O servidor o devolve
  em `getRoulette` (`admobRewardedUnitId`), a tela da roleta o usa pra
  chamar o plugin nativo (`@capacitor-community/admob`:
  `prepareRewardVideoAd({ adId })` + `showRewardVideoAd()`), e o dono
  confere/edita os dois IDs no Painel Admin → aba Roleta.
- **Prêmio:** 2 Rodadas por anúncio assistido até o fim — o mesmo
  valor configurado no bloco no painel do AdMob (valor 2, item
  "Rodadas") e creditado pelo servidor em `watchRouletteAd`, com o
  limite de 15 anúncios a cada 12h por conta.
- **Segundo bloco Premiado — Assistir e Ganhar**
  `ca-app-pub-6698872499975353/6614266260`: também NÃO vai no
  manifesto — mesmo App ID, outro bloco, separado do da roleta. O
  servidor o devolve em `getStoreOffers` (`admobWatchUnitId`), a
  tela Assistir e Ganhar pede o anúncio recompensado com ele pelo
  mesmo plugin, e cada visualização assistida até o fim conta 1 na
  trilha via `watchAd` — moedas/diamantes nas etapas e a Pele do
  Dragão do Fogo na final (30 visualizações). O dono confere/edita
  este bloco no Painel Admin → Recarga → Anúncios — Assistir e Ganhar.
- Pra versão com anúncio real no aparelho: `bun add @capacitor-community/admob`
  nesta pasta + `bun run cap:sync` antes de compilar. Enquanto o app
  estiver "Requer revisão"/sem loja vinculada no AdMob, a veiculação
  pode ficar limitada pelo Google — isso é do painel do AdMob, não
  do jogo.

## Unity Ads (Versão 2.43) — segunda rede premiada

- **Game ID (Android)** `800494368` e **placement Rewarded**
  `BP_Rewarded_Android` (um só placement pros dois fluxos: roleta
  e Assistir e Ganhar), criados no Unity Cloud Monetization do
  dono. O Unity Ads pode pagar sem a Play Store — por isso ele é
  a reserva do AdMob no aplicativo: se o vídeo do AdMob não
  carregar, o jogo tenta o vídeo do Unity Ads.
- Os IDs **não** vão no manifesto nem no config: o servidor os
  devolve em `getRoulette` / `getStoreOffers` (`unityGameId` /
  `unityPlacementId`), o dono edita os dois no Painel Admin →
  Recarga → Unity Ads, e o jogo os passa pro plugin nativo
  `UnityAds` (`initialize({ gameId })` + `loadRewarded` /
  `showRewarded({ placementId })`, com o evento de recompensa só
  no fim do vídeo).
- **Não existe plugin oficial do Capacitor pro Unity Ads direto:**
  o `@openanime/capacitor-plugin-unityads` é beta e só tem
  interstitial, e o `capacitor-levelplay` é mediação (LevelPlay,
  com app key própria — não estes IDs). Antes do APK com vídeo
  real da Unity, é preciso um plugin pequeno embrulhando o SDK
  oficial (`com.unity3d.ads:unity-ads`) — detalhes, interface
  esperada e passos em `apk/UNITY-ADS.md`. Sem o plugin, o jogo
  tenta o AdMob e cai na prévia simulada, e o crédito continua
  no servidor (2 rodadas por anúncio na roleta, 1 visualização
  na trilha do Assistir e Ganhar).
- Vídeo real da Unity **não testado em aparelho ainda**: depende
  do plugin + APK novo, igual ao vídeo real do AdMob.

## Observações

- O jogo é portrait: a partida é vertical e fixa; o manifesto já
  está com `android:screenOrientation="portrait"` na tela do jogo.
- Moedas e diamantes continuam moeda virtual do jogo: sem apostas,
  sem saques e sem conversão de volta para dinheiro — o APK não muda
  isso.
- Pagamentos reais (recarga e Passe Elite) continuam pelos links de
  pagamento que o Tiago configura no Painel Admin do jogo.
