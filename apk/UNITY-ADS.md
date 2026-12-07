# Unity Ads — GG Bilhar (Versão 2.43)

Segunda rede de anúncios premiados do jogo, criada no Unity Cloud
Monetization do dono. O Unity Ads foi escolhido porque pode pagar
sem a Play Store — o vídeo real do AdMob exige o app publicado e
aprovado numa loja compatível.

## Os IDs (reais, criados pelo dono)

- **App:** GG Bilhar (Android, sem URL de loja ainda, não
  direcionado a crianças)
- **Game ID:** `800494368`
- **Placement Rewarded:** `BP_Rewarded_Android`
- Um só placement pros dois fluxos (Roleta Premiada e Assistir e
  Ganhar) — diferente do AdMob, que tem um bloco por fluxo.

Os IDs moram no **servidor**, não no APK: `getRoulette` e
`getStoreOffers` devolvem `unityGameId` / `unityPlacementId`, e o
dono confere/edita os dois no **Painel Admin → Recarga → Unity
Ads** (a aba Roleta mostra os mesmos IDs só pra conferência).
Nenhum ID aparece na tela do jogador — eles chegam ao cliente só
como argumento da chamada do SDK nativo, igual aos IDs do AdMob
desde a Versão 2.38.

## Como o jogo usa

No aplicativo, ao tocar em “Assistir anúncio” o jogo tenta, nesta
ordem:

1. **AdMob** — plugin `@capacitor-community/admob`, bloco
   “Roleta Premiada” / “Assistir e Ganhar”;
2. **Unity Ads** — plugin `UnityAds` (ver abaixo), Game ID +
   placement `BP_Rewarded_Android`;
3. **Prévia simulada** — o intervalo da tela, com o crédito no
   servidor.

Na web (prévia do Space) sempre cai no passo 3: não há SDK
nativo. O crédito nunca muda de rede: 2 rodadas por anúncio na
roleta (limite 15 anúncios a cada 12h por conta) e 1 visualização
na trilha do Assistir e Ganhar — sempre via `watchRouletteAd` /
`watchAd` no servidor, só depois de assistir até o fim.

## O que falta pro vídeo real aparecer no APK

**Não existe plugin oficial do Capacitor pro Unity Ads direto.**
Verificado em 2026-12-07:

- `@openanime/capacitor-plugin-unityads` — beta, **só tem
  interstitial** (rewarded planejado) e iOS ainda em
  desenvolvimento. Não serve pro premiado.
- `capacitor-levelplay` — plugin de **mediação** Unity LevelPlay
  (antigo ironSource), com rewarded e interstitial, mas usa
  credenciais próprias (app key e ad units do LevelPlay), **não**
  o Game ID / Placement ID do Unity Ads direto. Usar ele seria
  criar outro cadastro (LevelPlay), não ligar estes IDs.

O caminho é um **plugin Capacitor pequeno, feito sob medida**,
embrulhando o SDK oficial do Unity Ads pra Android
(`com.unity3d.ads:unity-ads`, no Maven Central). O jogo já está
preparado pra ele (`tryShowNativeUnityRewardedAd` em
`client/src/App.tsx`): ele procura o plugin em
`window.Capacitor.Plugins["UnityAds"]` e espera esta interface:

```ts
initialize({ gameId: string; testMode?: boolean }): Promise<void>
loadRewarded({ placementId: string }): Promise<void>
showRewarded({ placementId?: string }): Promise<void>
addListener("onUnityAdsReward", () => void): Promise<{ remove: () => void }>
```

Regras do plugin (o crédito do jogador depende delas):

- `initialize` chama `UnityAds.initialize(activity, gameId,
  testMode, listener)`;
- `loadRewarded` chama `UnityAds.load(placementId, loadListener)`;
- `showRewarded` chama `UnityAds.show(activity, placementId,
  showListener)`;
- o evento `onUnityAdsReward` só pode disparar quando o Unity
  reportar `UnityAdsShowCompletionState.COMPLETED` em
  `onUnityAdsShowComplete`. `SKIPPED`, falha ou fechamento
  antecipado **não** disparam o evento — senão o jogador ganharia
  a recompensa sem assistir até o fim.

Passos depois do plugin pronto:

1. `bun add <plugin>` nesta pasta (`apk/`) + `bun run cap:sync`;
2. compilar o APK novo (pipeline em `build-manual/`, como o
   APK de teste atual);
3. testar primeiro com `testMode: true` (o jogo chama com
   `testMode: false`; trocar temporariamente no teste, ou expor
   o modo de teste no plugin) e confirmar que o vídeo abre e
   que o crédito só cai no fim;
4. no painel da Unity, conferir o status do app/serving e
   configurar os dados de pagamento (recebimento) no dashboard
   de Monetization — enquanto o app não tiver URL de loja nem
   passar pela revisão da Unity, a veiculação pode ficar
   limitada, igual ao AdMob com o app “Requer revisão”.

## Estado atual (honesto)

- IDs ligados no servidor e no Admin, fluxo de crédito
  inalterado e testado no servidor local.
- **Versão 2.44 (2026-12-07): plugin criado e APK novo compilado.**
  O plugin `UnityAds` vive em
  `android/app/src/main/java/com/ggbilhar/unityads/UnityAdsPlugin.java`
  (Java, embrulhando `com.unity3d.ads:unity-ads:4.22.0`), é
  registrado em `android/app/src/main/assets/capacitor.plugins.json`
  e compilado pela pipeline em `build-manual/` junto com o
  `@capacitor-community/admob` 7.0.0 (play-services-ads 23.0.0).
  O APK v2.44 (`gg-bilhar-v244-teste.apk`) contém os dois plugins.
- **Vídeo real NÃO foi visto em nenhum aparelho ainda:** nem o da
  Unity nem o do AdMob foram testados num celular. O próximo passo
  é instalar o APK v2.44 num aparelho, assistir a um anúncio
  premiado até o fim e confirmar o crédito (2 rodadas na roleta /
  1 visualização no Assistir e Ganhar). Testar primeiro com
  `testMode: true` é mais seguro; o jogo chama com `testMode:
  false`. No painel da Unity, conferir o status do app/serving e
  configurar os dados de pagamento — enquanto o app não tiver URL
  de loja nem passar pela revisão da Unity, a veiculação pode ficar
  limitada, igual ao AdMob com o app “Requer revisão”.
