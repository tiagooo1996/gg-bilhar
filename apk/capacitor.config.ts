import type { CapacitorConfig } from "@capacitor/cli";

// GG Bilhar — configuração do app Android (Capacitor).
//
// O jogo é o mesmo web app do Space `gg-bilhar`: a WebView abre o jogo
// publicado e todas as ações (perfis, loja, matchmaking, convites)
// falam com o mesmo servidor. O APK de teste NÃO espera o banco de
// dados definitivo: sem GG_BACKEND_URL ele embute a build atual do
// jogo; com a URL pública do jogo (variável GG_BACKEND_URL no .env)
// ele conversa com o servidor atual — e quando o backend definitivo
// chegar, é só trocar essa URL e rodar `cap sync`.
// Google AdMob (Versão 2.37) — IDs reais do dono:
//   App ID:        ca-app-pub-6698872499975353~9549878804
//                  (gravado no AndroidManifest.xml como meta-data
//                  com.google.android.gms.ads.APPLICATION_ID — vale
//                  pro APK de teste e pra Play Store)
//   Bloco Premiado "Roleta Premiada":
//                  ca-app-pub-6698872499975353/5942193320
//                  (o jogo recebe este ID do servidor, em getRoulette,
//                  e pede o anúncio recompensado com ele; prêmio de
//                  2 Rodadas por anúncio assistido até o fim, limite
//                  de 15 anúncios a cada 12h por conta)
//   Bloco Premiado do Assistir e Ganhar (o SEGUNDO bloco, separado):
//                  ca-app-pub-6698872499975353/6614266260
//                  (o jogo recebe este ID do servidor, em
//                  getStoreOffers; cada visualização assistida até o
//                  fim conta 1 na trilha de recompensas — moedas,
//                  diamantes e a Pele do Dragão do Fogo no final)
// O plugin nativo é o @capacitor-community/admob: instalar com
// `bun add @capacitor-community/admob` nesta pasta e rodar
// `bun run cap:sync` antes de compilar a versão com anúncios reais
// no aparelho — sem o plugin, o jogo cai pro intervalo da roleta e
// o crédito continua no servidor.
//
// Unity Ads (Versão 2.43) — SEGUNDA rede premiada, reserva do
// AdMob, porque pode pagar sem a Play Store:
//   Game ID (Android):  800494368
//   Placement Rewarded: BP_Rewarded_Android (um só placement pros
//                       dois fluxos: roleta e Assistir e Ganhar)
//   Os IDs NÃO vão no manifesto nem no config — o servidor os
//   devolve em getRoulette / getStoreOffers (unityGameId /
//   unityPlacementId) e o jogo os passa pro plugin nativo
//   "UnityAds" (ver apk/UNITY-ADS.md). Não existe plugin oficial
//   do Capacitor pro Unity Ads direto: é preciso um plugin pequeno
//   embrulhando o SDK oficial (com.unity3d.ads:unity-ads) antes de
//   compilar a versão com vídeo real da Unity no aparelho — sem
//   ele, o jogo tenta o AdMob e cai na prévia simulada, e o
//   crédito continua no servidor.
const backendUrl = process.env.GG_BACKEND_URL ?? "";

const config: CapacitorConfig = {
  appId: "com.ggbilhar.app",
  appName: "GG Bilhar",
  // Build web do jogo (gerado pelo projeto do Space); o Capacitor copia
  // estes arquivos para dentro do app quando não há server.url.
  webDir: "../client/dist",
  server: {
    // Com a URL preenchida, o app abre o jogo direto do backend (mesmo
    // comportamento do Space publicado, sempre atualizado).
    ...(backendUrl ? { url: backendUrl } : {}),
    androidScheme: "https",
  },
  android: {
    // O jogo é portrait: a partida é vertical e fixa.
    backgroundColor: "#07030d",
  },
};

export default config;
