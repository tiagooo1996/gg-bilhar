// GG Bilhar — server actions: local profiles, virtual coin wallet, shop,
// inventory, missions, achievements and demo tournaments. Coins are purely
// virtual: no betting, deposits, withdrawals or transfers exist here.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { createHash, createHmac, randomBytes, randomUUID, scrypt as nodeScrypt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, inArray, lt, ne, or, sql } from "drizzle-orm";
import * as schema from "./schema";
import {
  POSTGRES_MIGRATION_FILE,
  POSTGRES_TABLE_COUNT,
  SUPABASE_PUBLISHABLE_KEY,
  SUPABASE_URL,
  checkSupabaseHealth,
} from "./supabase";
import { Privileged } from "@space/privileged";
import {
  ANTIXIT_VERSION,
  LIMITS as ANTIXIT_LIMITS,
  evaluateShot,
  isRateLimited,
  scoreSignals,
  validateMatchRequest,
} from "./antixit";
import {
  applyTimeoutFoul,
  difficultyForLevel,
  initialLiveState,
  isPlacementFree,
  LIVE_ABANDON_MS,
  LIVE_AIM_MIN_MS,
  LIVE_PLAY_H,
  LIVE_PLAY_W,
  LIVE_REMATCH_MAX,
  LIVE_REMATCH_OFFER_MS,
  LIVE_RESULT_TTL_MS,
  LIVE_SHOT_SETTLE_MS,
  LIVE_STALE_MS,
  LIVE_SUSPICIOUS_POTTED,
  LIVE_TURN_MS,
  livePairKey,
  nextTurnDeadline,
  resolveLiveShot,
  validateLiveShot,
  wagerStakeForLevel,
  type LiveAim,
  type LiveMode,
  type LiveSeat,
  type LiveState,
} from "./live";

// Cargo público do nome colorido (v2.77): dono vermelho + ✓, admin
// amarelo + ✓, jogador comum normal. Ver badgeRoleOf.
const badgeRoleSchema = z.enum(["owner", "admin", "player"]);

// ---------------------------------------------------------------- catalog --
// Server-side copy of the shop catalog (id -> price/category). The client
// renders names/rarity from its own catalog; prices are always validated here.
type PriceDef = {
  price: number;
  slot: "cue" | "table" | "avatar" | "effect" | "frame" | "balls";
  currency?: "coins" | "gems";
  eventOnly?: boolean;
  rewardOnly?: boolean;
  passOnly?: boolean;
  // Fotos do jogo (Versão 2.59): travadas — não estão à venda (buyItem
  // recusa) e equipar é grátis, sem precisar possuir (equipItem deixa
  // passar sem ownership). Um override do Admin nunca destrava.
  locked?: boolean;
  // Fotos com requisito (Versão 2.60): o desbloqueio é decidido no
  // servidor — unlockOnlineWins: vitórias ONLINE (IA não conta);
  // staffOnly: só moderador/staff; ownerOnly: só o dono.
  unlockOnlineWins?: number;
  staffOnly?: boolean;
  ownerOnly?: boolean;
  // v3.2: taco exclusivo de fragmentos — buyItem recusa sempre;
  // override do Admin nunca destrava (resolveItemDef preserva).
  fragmentOnly?: boolean;
};

const ITEM_PRICES: Record<string, PriceDef> = {
  "cue-classic": { price: 0, slot: "cue" },
  "cue-pro-black": { price: 1200, slot: "cue" },
  "cue-gold": { price: 8000, slot: "cue" },
  "cue-neon": { price: 4000, slot: "cue" },
  "cue-crystal": { price: 2800, slot: "cue", currency: "gems" },
  "cue-legend": { price: 4200, slot: "cue", currency: "gems" },
  "cue-silver": { price: 2500, slot: "cue" },
  "cue-red": { price: 5000, slot: "cue" },
  "table-blue": { price: 0, slot: "table" },
  "table-black": { price: 4500, slot: "table" },
  "table-neon": { price: 5000, slot: "table" },
  "table-green": { price: 1500, slot: "table" },
  // Lote 2026-12-08: mesas e bolas desenhadas fora do jogo + 2 tacos.
  // A Neon Roxa é item novo, distinto da "Mesa Violeta Neon" (table-neon)
  // que já existia; a Moldura Dourada da Coroa é distinta da Moldura
  // Dourada simples (frame-gold) — a desenhada tem coroa.
  "table-neon-roxa": { price: 5500, slot: "table" },
  "table-madeira-clara": { price: 1800, slot: "table" },
  "balls-classic": { price: 0, slot: "balls" },
  "balls-neon": { price: 2600, slot: "balls" },
  "balls-douradas": { price: 600, slot: "balls", currency: "gems" },
  "frame-coroa-dourada": { price: 500, slot: "frame", currency: "gems" },
  "cue-aurora": { price: 6500, slot: "cue" },
  "cue-eclipse": { price: 900, slot: "cue", currency: "gems" },
  "avatar-astro": { price: 0, slot: "avatar" },
  "avatar-shark": { price: 600, slot: "avatar" },
  "avatar-queen": { price: 1200, slot: "avatar" },
  "avatar-robot": { price: 900, slot: "avatar" },
  "avatar-fox": { price: 700, slot: "avatar" },
  "avatar-skull": { price: 3500, slot: "avatar" },
  "fx-none": { price: 0, slot: "effect" },
  "fx-fire": { price: 1100, slot: "effect" },
  "fx-ice": { price: 1100, slot: "effect" },
  "fx-bolt": { price: 1600, slot: "effect" },
  "fx-star": { price: 2200, slot: "effect" },
  "frame-none": { price: 0, slot: "frame" },
  "frame-gold": { price: 1500, slot: "frame" },
  "frame-neon": { price: 1300, slot: "frame" },
  "frame-diamond": { price: 8000, slot: "frame" },
  // Skins (cue skins): equip into the cue slot like any other cue.
  "skin-sabre-pixel": { price: 3500, slot: "cue", currency: "gems" },
  "skin-caneta-dourada": { price: 0, slot: "cue", eventOnly: true },
  "skin-dragao-fogo": { price: 0, slot: "cue", rewardOnly: true },
  "skin-tridente": { price: 8000, slot: "cue" },
  "skin-luva-boxe": { price: 2000, slot: "cue" },
  "skin-guarda-chuva": { price: 1500, slot: "cue" },
  "skin-foguete": { price: 2500, slot: "cue" },
  "skin-raquete": { price: 1200, slot: "cue" },
  "skin-aipo": { price: 800, slot: "cue" },
  // Coleção Elemental (Versão 2.11): 12 elemental skins, cue slot.
  "skin-inferno": { price: 3200, slot: "cue", currency: "gems" },
  "skin-frostbite": { price: 7000, slot: "cue" },
  "skin-thunder": { price: 8000, slot: "cue" },
  "skin-phantom": { price: 7000, slot: "cue" },
  "skin-dragon-king": { price: 2500, slot: "cue", currency: "gems" },
  "skin-phoenix": { price: 3400, slot: "cue", currency: "gems" },
  "skin-divine": { price: 2200, slot: "cue", currency: "gems" },
  "skin-venom": { price: 6000, slot: "cue" },
  "skin-blood-moon": { price: 2000, slot: "cue", currency: "gems" },
  "skin-arcane": { price: 7500, slot: "cue" },
  "skin-ocean-soul": { price: 6500, slot: "cue" },
  "skin-diamond": { price: 2800, slot: "cue", currency: "gems" },
  // Loja de Diamantes: premium items priced in gems.
  "cue-prisma": { price: 2400, slot: "cue", currency: "gems" },
  "skin-gelo-eterno": { price: 1600, slot: "cue", currency: "gems" },
  "table-diamond": { price: 800, slot: "table", currency: "gems" },
  "avatar-dragon": { price: 350, slot: "avatar", currency: "gems" },
  "fx-diamond": { price: 450, slot: "effect", currency: "gems" },
  "frame-prism": { price: 300, slot: "frame", currency: "gems" },
  // Passe de Elite exclusives: granted by pass rewards, never sold.
  "frame-elite": { price: 0, slot: "frame", passOnly: true },
  "cue-elite": { price: 0, slot: "cue", passOnly: true },
  // Passe Dragon (Versão 2.30): the themed first season's items — the
  // free cue, the paid Gohan cue, the sphere profile picture, the gem
  // frame and the Saiyan medal. Granted by the pass, never sold.
  "cue-dragon-free": { price: 0, slot: "cue", passOnly: true },
  "cue-dragon-elite": { price: 0, slot: "cue", passOnly: true },
  "avatar-dragon-sphere": { price: 0, slot: "avatar", passOnly: true },
  "frame-dragon": { price: 0, slot: "frame", passOnly: true },
  "medal-dragon": { price: 0, slot: "frame", passOnly: true },
  // Fotos do pódio do campeonato (Versão 2.59): as 3 imagens do pódio
  // na loja, na parte de Fotos. Travadas — não estão à venda (buyItem
  // recusa) e escolher uma como foto de perfil é grátis (equipItem
  // deixa passar sem ownership). O avatar gravado é o próprio id.
  "foto-campeao-gg": { price: 0, slot: "avatar", locked: true },
  "foto-vice-campeao-gg": { price: 0, slot: "avatar", locked: true },
  "foto-3-lugar-gg": { price: 0, slot: "avatar", locked: true },
  // Fotos de vitórias e exclusivas (Versão 2.60): travadas para compra
  // como as do pódio, mas com requisito de desbloqueio — o servidor é
  // a autoridade (ver photoUnlockStatus): vitórias ONLINE (vitória
  // contra a IA não conta), moderador/staff e dono.
  "foto-veterano-gg": { price: 0, slot: "avatar", locked: true, unlockOnlineWins: 100 },
  "foto-mestre-gg": { price: 0, slot: "avatar", locked: true, unlockOnlineWins: 500 },
  "foto-lenda-gg": { price: 0, slot: "avatar", locked: true, unlockOnlineWins: 10000 },
  "foto-moderador-gg": { price: 0, slot: "avatar", locked: true, staffOnly: true },
  "foto-dono-gg": { price: 0, slot: "avatar", locked: true, ownerOnly: true },
  // Evento de Natal GG (Versão 2.72): itens temáticos compráveis só
  // durante o evento (o servidor recusa a compra fora da janela —
  // ver CHRISTMAS_ITEM_IDS em buyItem) e a skin exclusiva das
  // missões de Natal (rewardOnly, nunca à venda). Quem comprou/ganhou
  // continua podendo equipar depois que o evento acaba.
  "cue-noel": { price: 6500, slot: "cue" },
  "table-natal": { price: 5500, slot: "table" },
  "balls-natal": { price: 3200, slot: "balls" },
  "frame-natal": { price: 1800, slot: "frame" },
  "fx-neve": { price: 1400, slot: "effect" },
  "skin-rena-noel": { price: 0, slot: "cue", rewardOnly: true },
  // Versão 2.74: três tacos personalizados (Vassoura, Foguete
  // Espacial e Katana) — editáveis no Admin como os outros itens.
  "cue-vassoura": { price: 5500, slot: "cue" },
  "cue-foguete-espacial": { price: 1500, slot: "cue", currency: "gems" },
  "cue-katana": { price: 1800, slot: "cue", currency: "gems" },
  "cue-black-anime": { price: 2100, slot: "cue", currency: "gems" },
  // VIP GG (v2.91): moldura exclusiva entregue na compra do VIP.
  "frame-vip": { price: 0, slot: "frame", rewardOnly: true },
  // v3.0 (Lote D): set GG combinando (vitrine), degraus raros,
  // avatares Gato/Leão, moldura premium e Carnaval — espelho exato
  // do catálogo do cliente; editáveis no Admin como os demais.
  "cue-coroa-gg": { price: 6500, slot: "cue", currency: "gems" },
  "table-gg-arena": { price: 1200, slot: "table", currency: "gems" },
  // v4.2: 3 mesas verticais do pacote do dono — espelho do catálogo.
  "table-verde-ouro": { price: 6000, slot: "table" },
  "table-azul-diamante": { price: 900, slot: "table", currency: "gems" },
  "table-vermelha-fogo": { price: 6500, slot: "table" },
  "balls-gg-neon-dourado": { price: 900, slot: "balls", currency: "gems" },
  "fx-coroa-dourada": { price: 700, slot: "effect", currency: "gems" },
  "cue-madeira-nobre": { price: 900, slot: "cue" },
  "balls-cristal-azul": { price: 1400, slot: "balls" },
  "fx-roxo-neon": { price: 1300, slot: "effect" },
  "avatar-gato": { price: 800, slot: "avatar" },
  "avatar-leao": { price: 1500, slot: "avatar" },
  "frame-neon-roxo-gg": { price: 400, slot: "frame", currency: "gems" },
  "skin-carnaval": { price: 6500, slot: "cue" },
  // v3.2: tacos de fragmentos — nunca vendáveis, só forjando.
  "cue-frag-bambu": { price: 0, slot: "cue", fragmentOnly: true },
  "cue-frag-retro": { price: 0, slot: "cue", fragmentOnly: true },
  "cue-frag-tsunami": { price: 0, slot: "cue", fragmentOnly: true },
  "cue-frag-vulcao": { price: 0, slot: "cue", fragmentOnly: true },
  "cue-frag-fenix": { price: 0, slot: "cue", fragmentOnly: true },
  "cue-frag-tempestade": { price: 0, slot: "cue", fragmentOnly: true },
  "cue-frag-samurai": { price: 0, slot: "cue", fragmentOnly: true },
  "cue-frag-dragao-celestial": { price: 0, slot: "cue", fragmentOnly: true },
  "cue-frag-rei-gg": { price: 0, slot: "cue", fragmentOnly: true },
  // v4.0: 12 tacos personalizados do dono — espelho do catálogo.
  "cue-rei-de-ouro": { price: 6000, slot: "cue", currency: "gems" },
  "cue-dragao-de-fogo": { price: 5200, slot: "cue", currency: "gems" },
  "cue-lobo-de-gelo": { price: 2100, slot: "cue", currency: "gems" },
  "cue-pantera-roxa": { price: 2200, slot: "cue", currency: "gems" },
  "cue-alien-venom": { price: 2300, slot: "cue", currency: "gems" },
  "cue-bola-8-royal": { price: 4500, slot: "cue" },
  "cue-sakura-dourada": { price: 4800, slot: "cue" },
  "cue-escorpiao-rubro": { price: 2400, slot: "cue", currency: "gems" },
  "cue-raio-cosmico": { price: 2500, slot: "cue", currency: "gems" },
  "cue-galaxia-estelar": { price: 5000, slot: "cue", currency: "gems" },
  "cue-serpente-dourada": { price: 5400, slot: "cue", currency: "gems" },
  "cue-dragao-de-gelo": { price: 5600, slot: "cue", currency: "gems" },
};

/** Itens compráveis do Evento de Natal: fora da janela do evento a
 * compra é recusada no servidor (a skin exclusiva já é rewardOnly). */
const CHRISTMAS_ITEM_IDS = new Set([
  "cue-noel",
  "table-natal",
  "balls-natal",
  "frame-natal",
  "fx-neve",
]);

/** Itens do Evento de Carnaval GG (v3.0): mesmo gate do Natal —
 * fora da janela do evento de tema "carnaval" a compra é recusada;
 * quem comprou continua equipando depois. */
const CARNIVAL_ITEM_IDS = new Set(["skin-carnaval"]);

// ------------------------------------------------------------- recarga -----
// Área de Recarga: fixed virtual exchange packs. Gems buy coin packs and
// coins buy gem packs — everything stays inside the game's virtual economy
// (no real money, no deposits, no withdrawals).
const EXCHANGE_PACKS: Record<
  string,
  { payCurrency: "coins" | "gems"; pay: number; getCurrency: "coins" | "gems"; get: number; label: string }
> = {
  "pack-moedas-s": { payCurrency: "gems", pay: 50, getCurrency: "coins", get: 4000, label: "Pacote de 4.000 moedas" },
  "pack-moedas-m": { payCurrency: "gems", pay: 120, getCurrency: "coins", get: 9600, label: "Pacote de 9.600 moedas" },
  "pack-moedas-l": { payCurrency: "gems", pay: 300, getCurrency: "coins", get: 24000, label: "Pacote de 24.000 moedas" },
  "pack-gemas-s": { payCurrency: "coins", pay: 3000, getCurrency: "gems", get: 30, label: "Pacote de 30 diamantes" },
  "pack-gemas-m": { payCurrency: "coins", pay: 8000, getCurrency: "gems", get: 80, label: "Pacote de 80 diamantes" },
  "pack-gemas-l": { payCurrency: "coins", pay: 20000, getCurrency: "gems", get: 200, label: "Pacote de 200 diamantes" },
};

// --------------------------------------------------------- Passe de Elite --
// Season pass: points come from finished matches (win 100, loss 40, +5 per
// ball potted). Each tier unlocks a free-track reward and, for Elite owners,
// an elite-track reward. Mirrors PASS_TIERS in the client catalog.
const PASS_SEASON = "temporada-1";

interface PassReward {
  coins?: number;
  gems?: number;
  itemId?: string;
}

const PASS_TIERS: Array<{ tier: number; points: number; free: PassReward; elite: PassReward }> = [
  { tier: 1, points: 500, free: { coins: 200 }, elite: { gems: 25 } },
  { tier: 2, points: 1500, free: { coins: 300 }, elite: { coins: 500 } },
  { tier: 3, points: 3000, free: { coins: 400 }, elite: { gems: 40 } },
  { tier: 4, points: 4500, free: { coins: 500 }, elite: { coins: 800 } },
  { tier: 5, points: 6000, free: { coins: 700 }, elite: { itemId: "frame-dragon" } },
  { tier: 6, points: 8000, free: { coins: 900 }, elite: { gems: 60 } },
  { tier: 7, points: 10000, free: { coins: 1200 }, elite: { coins: 1200 } },
  { tier: 8, points: 12000, free: { coins: 1500 }, elite: { gems: 90, itemId: "avatar-dragon-sphere" } },
  { tier: 9, points: 15000, free: { coins: 2000 }, elite: { gems: 150, itemId: "medal-dragon" } },
  { tier: 10, points: 20000, free: { coins: 3000, itemId: "cue-dragon-free" }, elite: { itemId: "cue-dragon-elite", gems: 200 } },
];

// Pass configuration (Versão 2.30): the owner edits the pass itself in
// the Painel Admin — its name, season label, banner and every tier's
// rewards — stored as one JSON document in game_settings ("passConfig").
// The built-in default below is the PASSE DRAGON, the themed first
// season; anything the admin saves replaces it wholesale, and a
// corrupted document falls back to the default instead of breaking the
// pass screen or the claims.
const passRewardSchema = z.object({
  coins: z.number().int().min(0).max(100000).optional(),
  gems: z.number().int().min(0).max(10000).optional(),
  itemId: z.string().min(1).max(60).optional(),
});
const passTierSchema = z.object({
  tier: z.number().int().min(1).max(10),
  points: z.number().int().min(0).max(1000000),
  free: passRewardSchema,
  elite: passRewardSchema,
});
const passConfigSchema = z.object({
  name: z.string().trim().min(1).max(40),
  seasonLabel: z.string().trim().min(1).max(40),
  banner: z.enum(["dragon", "classico"]),
  tiers: z.array(passTierSchema).length(10),
});
type PassConfig = z.infer<typeof passConfigSchema>;

const DEFAULT_PASS_CONFIG: PassConfig = {
  name: "PASSE DRAGON",
  seasonLabel: "Primeira Temporada",
  banner: "dragon",
  tiers: PASS_TIERS,
};

async function getPassConfig(ctx: Ctx): Promise<PassConfig> {
  const raw = await getTextSetting(ctx, "passConfig");
  if (!raw) return DEFAULT_PASS_CONFIG;
  try {
    const parsed = passConfigSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {
    // corrupted JSON falls back to the built-in Dragon pass
  }
  return DEFAULT_PASS_CONFIG;
}

// Bônus do app (Versão 2.44): 30 diamantes para quem baixa o APK e
// joga pelo aplicativo — uma única vez por perfil e uma única vez por
// aparelho (ver claimAppReward).
const APP_REWARD_GEMS = 30;

// Assistir e Ganhar (Watch Ads Get Rewards): reward per total-views tier.
// Tier 10 grants a 1-hour trial of the golden cue; tier 30 grants the
// Fire Dragon cue skin permanently.
const AD_TIERS: Record<number, { coins?: number; gems?: number; trialHours?: number; itemId?: string }> = {
  3: { coins: 3000 },
  6: { gems: 30 },
  10: { trialHours: 1 },
  15: { coins: 10000 },
  20: { gems: 100 },
  25: { coins: 60000 },
  30: { itemId: "skin-dragao-fogo" },
};

// ------------------------------------------------------ Roleta de Prêmios --
// Versão 2.35 (versão de lançamento): the prize wheel. The prize table —
// what each segment pays and its chance percentage — is owner-edited
// data in game_settings ("rouletteConfig"), exactly like the pass
// config: the owner changes amounts, chances and the roulette ad link
// in the Painel Admin (Roleta tab) and it applies instantly. Spins come
// from three honest sources, all enforced server-side in roulette_state:
// 1 free spin per day, 1 spin per full hour of play (heartbeat ticks,
// credited from real elapsed time, capped per tick), and 2 spins per
// watched ad — at most 15 ads per 12-hour window per account. The draw
// itself is server-side: the client only animates the wheel to the
// segment the server picked.
interface RoulettePrize {
  id: string;
  // v3.2: "fragment" = fragmentos de taco (cueIds = quais tacos
  // podem cair; o sorteio do taco é do servidor).
  kind: "coins" | "gems" | "fragment";
  amount: number;
  chance: number; // percentage weight; the draw normalizes by the total
  color: string;
  cueIds?: string[];
}

// AdMob (Versão 2.37): IDs reais do dono, criados no painel do
// Google AdMob. O App ID vai TAMBÉM no AndroidManifest.xml do APK
// (meta-data com.google.android.gms.ads.APPLICATION_ID) — é lá que
// o SDK nativo lê na inicialização, tanto no APK de teste quanto
// na publicação da Play Store. O ID do bloco Premiado é o que o
// jogo pede ao SDK na hora de carregar o anúncio recompensado da
// roleta: bloco "Roleta Premiada", formato Premiado (Rewarded),
// prêmio configurado no AdMob como 2 Rodadas — exatamente o que o
// servidor credita aqui (ROULETTE_SPINS_PER_AD = 2).
const ADMOB_APP_ID = "ca-app-pub-6698872499975353~9549878804";
const ADMOB_REWARDED_UNIT_ID = "ca-app-pub-6698872499975353/5942193320";
const ADMOB_REWARDED_NAME = "Roleta Premiada";
// Segundo bloco (Versão 2.37): o Premiado do Assistir e Ganhar —
// OUTRO bloco, com ID próprio, separado do da roleta. Mesmo App ID
// (é o mesmo app no AdMob). Cada visualização assistida até o fim
// conta 1 na trilha de recompensas (moedas/diamantes, teste do Taco
// Dourado e, no fim, a Pele do Dragão do Fogo) via watchAd.
const ADMOB_WATCH_UNIT_ID = "ca-app-pub-6698872499975353/6614266260";
const ADMOB_WATCH_NAME = "Assistir e Ganhar";

// Unity Ads (Versão 2.43): SEGUNDA rede de anúncios premiados,
// criada no painel Unity Cloud Monetization do dono (projeto/app
// "GG Bilhar", sem URL de loja ainda, não direcionado a crianças).
// Foi escolhida porque o Unity Ads pode pagar sem a Play Store — o
// vídeo real do AdMob exige o app publicado e aprovado numa loja
// compatível. O Game ID identifica o app Android no Unity; o
// Placement ID "BP_Rewarded_Android" é o placement Rewarded criado
// no dashboard (um só placement, usado tanto na roleta quanto no
// Assistir e Ganhar — diferente do AdMob, que tem um bloco por
// fluxo). Na web a prévia continua simulada com crédito no servidor;
// no APK o jogo pede o vídeo ao SDK nativo do Unity Ads com estes
// dois IDs (ver apk/UNITY-ADS.md e tryShowNativeUnityRewardedAd
// em App.tsx). Os IDs nunca são renderizados na tela do jogador:
// chegam ao cliente só como argumento da chamada do SDK nativo,
// igual aos IDs do AdMob desde a Versão 2.38.
const UNITY_GAME_ID = "800494368";
const UNITY_REWARDED_PLACEMENT_ID = "BP_Rewarded_Android";

const ROULETTE_ADS_LIMIT = 15;
const ROULETTE_ADS_WINDOW_MS = 12 * 3600_000;
const ROULETTE_SPINS_PER_AD = 2;
const ROULETTE_HOUR_SECONDS = 3600;
const ROULETTE_TICK_CAP_MS = 90_000; // one heartbeat can credit at most 90s
const ROULETTE_SPIN_MIN_MS = 2_000; // the wheel animation takes ~5s

// Versão 2.36: the wheel alternates — one moedas segment, one diamante
// segment, and so on, with the values varying around the wheel instead
// of all the moedas grouped on one side and all the diamantes on the
// other (the owner's call from the launch screenshot).
const DEFAULT_ROULETTE_PRIZES: RoulettePrize[] = [
  { id: "moedas-100", kind: "coins", amount: 100, chance: 30, color: "#b97f10" },
  { id: "diamante-1", kind: "gems", amount: 1, chance: 18, color: "#0ea5e9" },
  { id: "moedas-500", kind: "coins", amount: 500, chance: 24, color: "#7c3aed" },
  { id: "diamantes-15", kind: "gems", amount: 15, chance: 9, color: "#0369a1" },
  { id: "moedas-2000", kind: "coins", amount: 2000, chance: 12, color: "#2563eb" },
  { id: "diamantes-90", kind: "gems", amount: 90, chance: 3, color: "#67e8f9" },
  { id: "moedas-5000", kind: "coins", amount: 5000, chance: 4, color: "#f5c542" },
  // v3.2: segmento de fragmento — o dono ajusta chance/quantidade/
  // tacos no Admin da Roleta (o % nunca aparece para o jogador).
  { id: "fragmento-1", kind: "fragment", amount: 1, chance: 5, color: "#a855f7", cueIds: ["cue-frag-bambu", "cue-frag-retro", "cue-frag-tsunami", "cue-frag-vulcao", "cue-frag-fenix", "cue-frag-tempestade", "cue-frag-samurai", "cue-frag-dragao-celestial", "cue-frag-rei-gg"] },
];

/** The wheel ALWAYS alternates moedas / diamantes (owner's rule):
 * interleave the two kinds keeping each kind's configured order, with
 * any leftovers of the longer side closing the wheel. Applied to every
 * config that leaves getRouletteConfig — the built-in default and any
 * table the owner saved in the Painel Admin alike — so the segments
 * never come out grouped by kind again. */
function interleaveRoulettePrizes(prizes: RoulettePrize[]): RoulettePrize[] {
  const coins = prizes.filter((p) => p.kind === "coins");
  const gems = prizes.filter((p) => p.kind === "gems");
  const out: RoulettePrize[] = [];
  const n = Math.max(coins.length, gems.length);
  for (let i = 0; i < n; i++) {
    const c = coins[i];
    if (c) out.push(c);
    const g = gems[i];
    if (g) out.push(g);
  }
  // v3.2: segmentos de fragmento espalhados pela roda, nunca agrupados
  const frags = prizes.filter((p) => p.kind === "fragment");
  frags.forEach((f, i) => {
    const pos = Math.min(out.length, Math.floor(((i + 1) * (out.length + 1)) / (frags.length + 1)));
    out.splice(pos, 0, f);
  });
  return out;
}

const roulettePrizeSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9-]+$/, "Use apenas letras minúsculas, números e hífens no id do prêmio."),
  kind: z.enum(["coins", "gems", "fragment"]),
  amount: z.number().int().min(1).max(1000000),
  chance: z.number().min(0).max(100),
  // v3.2: tacos que podem cair no prêmio de fragmento (Admin).
  cueIds: z.array(z.string().min(1).max(60)).max(9).optional(),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, "A cor do prêmio precisa ser um hexadecimal como #f5c542."),
});

const admobAppIdSchema = z
  .string()
  .regex(/^ca-app-pub-\d+~\d+$/, "O ID do app AdMob precisa ser no formato ca-app-pub-XXXX~YYYY.");
const admobUnitIdSchema = z
  .string()
  .regex(/^ca-app-pub-\d+\/\d+$/, "O ID do bloco AdMob precisa ser no formato ca-app-pub-XXXX/YYYY.");

const rouletteConfigSchema = z.object({
  prizes: z.array(roulettePrizeSchema).min(2).max(12),
  adLink: z.string().max(500),
  // AdMob Premiado da roleta (Versão 2.37). Optional on input so a
  // config saved before 2.37 (prizes + adLink only) still parses —
  // getRouletteConfig fills any missing field with the owner's
  // real IDs below.
  admobAppId: admobAppIdSchema.optional(),
  admobRewardedUnitId: admobUnitIdSchema.optional(),
  admobRewardedName: z.string().min(1).max(80).optional(),
});

type RouletteConfig = {
  prizes: RoulettePrize[];
  adLink: string;
  admobAppId: string;
  admobRewardedUnitId: string;
  admobRewardedName: string;
};

const DEFAULT_ROULETTE_CONFIG: RouletteConfig = {
  prizes: DEFAULT_ROULETTE_PRIZES,
  adLink: "",
  admobAppId: ADMOB_APP_ID,
  admobRewardedUnitId: ADMOB_REWARDED_UNIT_ID,
  admobRewardedName: ADMOB_REWARDED_NAME,
};

async function getRouletteConfig(ctx: Ctx): Promise<RouletteConfig> {
  const raw = await getTextSetting(ctx, "rouletteConfig");
  if (raw) {
    try {
      const parsed = rouletteConfigSchema.safeParse(JSON.parse(raw));
      if (parsed.success && parsed.data.prizes.some((p) => p.chance > 0)) {
        return {
          prizes: interleaveRoulettePrizes(parsed.data.prizes as RoulettePrize[]),
          adLink: parsed.data.adLink,
          admobAppId: parsed.data.admobAppId ?? ADMOB_APP_ID,
          admobRewardedUnitId: parsed.data.admobRewardedUnitId ?? ADMOB_REWARDED_UNIT_ID,
          admobRewardedName: parsed.data.admobRewardedName ?? ADMOB_REWARDED_NAME,
        };
      }
    } catch {
      // corrupted JSON falls back to the built-in prize table
    }
  }
  return { ...DEFAULT_ROULETTE_CONFIG, prizes: interleaveRoulettePrizes(DEFAULT_ROULETTE_CONFIG.prizes) };
}

/** AdMob do Assistir e Ganhar (Versão 2.37): the SECOND rewarded
 * block, stored as plain text settings next to the advertiser link
 * ("admobWatchUnitId" / "admobWatchName", edited in the Painel Admin
 * Recarga tab). The App ID is the app's single AdMob ID, shared with
 * the roulette block; only the unit ID differs. A stored value that
 * fails the AdMob format check falls back to the owner's real block
 * instead of breaking the ads screen. */
async function getWatchAdmob(ctx: Ctx): Promise<{
  admobAppId: string;
  admobWatchUnitId: string;
  admobWatchName: string;
}> {
  const unitRaw = (await getTextSetting(ctx, "admobWatchUnitId")) ?? "";
  const nameRaw = (await getTextSetting(ctx, "admobWatchName")) ?? "";
  return {
    admobAppId: ADMOB_APP_ID,
    admobWatchUnitId: admobUnitIdSchema.safeParse(unitRaw.trim()).success
      ? unitRaw.trim()
      : ADMOB_WATCH_UNIT_ID,
    admobWatchName: nameRaw.trim() ? nameRaw.trim().slice(0, 80) : ADMOB_WATCH_NAME,
  };
}

const unityGameIdSchema = z
  .string()
  .regex(/^\d{6,12}$/, "O Game ID do Unity Ads precisa ter só dígitos.");
const unityPlacementIdSchema = z
  .string()
  .regex(
    /^[A-Za-z0-9_-]+$/,
    "O Placement ID do Unity Ads usa só letras, números, hífens e underlines.",
  );

/** Unity Ads (Versão 2.43): mesma forma de leitura do AdMob do
 * Assistir e Ganhar — IDs guardados como configurações de texto
 * ("unityGameId" / "unityPlacementId", editáveis no Painel Admin,
 * aba Recarga) com fallback pros IDs reais do dono. Um valor
 * guardado fora do formato cai pro ID real em vez de quebrar a
 * tela de anúncios. */
async function getUnityAds(ctx: Ctx): Promise<{
  unityGameId: string;
  unityPlacementId: string;
}> {
  const gameRaw = (await getTextSetting(ctx, "unityGameId")) ?? "";
  const placementRaw = (await getTextSetting(ctx, "unityPlacementId")) ?? "";
  return {
    unityGameId: unityGameIdSchema.safeParse(gameRaw.trim()).success
      ? gameRaw.trim()
      : UNITY_GAME_ID,
    unityPlacementId: unityPlacementIdSchema.safeParse(placementRaw.trim()).success
      ? placementRaw.trim()
      : UNITY_REWARDED_PLACEMENT_ID,
  };
}

// Versão 2.36: what the PLAYER-facing actions may return about a prize —
// id, kind, amount and color only. The chance percentage is admin-only
// data (Painel Admin, Roleta tab): it never leaves the server in
// getRoulette or spinRoulette, so no screen can show it to the player.
const roulettePublicPrizeSchema = z.object({
  id: z.string(),
  kind: z.enum(["coins", "gems", "fragment"]),
  amount: z.number(),
  color: z.string(),
});

function publicPrize(p: RoulettePrize): z.infer<typeof roulettePublicPrizeSchema> {
  return { id: p.id, kind: p.kind, amount: p.amount, color: p.color };
}

type RouletteRow = typeof schema.rouletteState.$inferSelect;

/** Load (creating on first use) the profile's roulette row, applying
 * the lazy 12-hour ad-window reset so every reader sees the window the
 * player actually has right now. */
async function loadRouletteState(ctx: Ctx, profileId: number): Promise<RouletteRow> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.rouletteState)
    .where(eq(schema.rouletteState.profileId, profileId))
    .limit(1);
  let row = rows[0];
  if (!row) {
    try {
      const inserted = await db
        .insert(schema.rouletteState)
        .values({ profileId })
        .returning();
      row = inserted[0];
    } catch (e) {
      // v4.9: dois primeiros acessos concorrentes inserem a mesma
      // linha (profileId é PK) — quem perde relê a linha do vencedor
      // em vez de quebrar a abertura da roleta.
      if (!isUniqueViolation(e)) throw e;
      const reread = await db
        .select()
        .from(schema.rouletteState)
        .where(eq(schema.rouletteState.profileId, profileId))
        .limit(1);
      row = reread[0];
      if (!row) throw e;
    }
    if (!row) throw new Error("Não foi possível abrir a roleta.");
  }
  if (row.adsWindowStart > 0 && Date.now() - row.adsWindowStart >= ROULETTE_ADS_WINDOW_MS) {
    // CAS: só zera se a janela ainda for a lida — um reset concorrente
    // já aplicado (e anúncios novos contados) não é apagado por esta
    // leitura velha.
    const reset = await db
      .update(schema.rouletteState)
      .set({ adsWindowStart: 0, adsInWindow: 0 })
      .where(
        and(
          eq(schema.rouletteState.profileId, profileId),
          eq(schema.rouletteState.adsWindowStart, row.adsWindowStart),
          eq(schema.rouletteState.adsInWindow, row.adsInWindow),
        ),
      )
      .returning();
    if (reset[0]) {
      row = reset[0];
    } else {
      const reread = await db
        .select()
        .from(schema.rouletteState)
        .where(eq(schema.rouletteState.profileId, profileId))
        .limit(1);
      if (reread[0]) row = reread[0];
    }
  }
  return row;
}

function roulettePublicState(
  config: RouletteConfig,
  row: RouletteRow,
  adLink: string,
  unity: { unityGameId: string; unityPlacementId: string },
) {
  return {
    prizes: config.prizes.map(publicPrize),
    adLink,
    // AdMob Premiado (Versão 2.37): the client uses admobRewardedUnitId
    // to request the rewarded ad from the native SDK in the APK; the
    // App ID is returned too so the screen/Admin can confirm both IDs
    // are the owner's real ones. spinsPerAd mirrors the reward set in
    // the AdMob panel (2 Rodadas) and the server credit.
    admobAppId: config.admobAppId,
    admobRewardedUnitId: config.admobRewardedUnitId,
    admobRewardedName: config.admobRewardedName,
    // Unity Ads (Versão 2.43): segunda rede premiada — o cliente
    // pede o vídeo ao SDK nativo do Unity Ads com estes IDs quando o
    // AdMob não está disponível no APK; na web a prévia é a mesma.
    unityGameId: unity.unityGameId,
    unityPlacementId: unity.unityPlacementId,
    spinsPerAd: ROULETTE_SPINS_PER_AD,
    spins: row.spins,
    canClaimDaily: row.dailyDay !== todayKey(),
    playSecondsIntoHour: row.playSeconds % ROULETTE_HOUR_SECONDS,
    adsUsed: row.adsInWindow,
    adsLimit: ROULETTE_ADS_LIMIT,
    adsResetAt: row.adsWindowStart > 0 ? row.adsWindowStart + ROULETTE_ADS_WINDOW_MS : 0,
  };
}

const STARTER_ITEMS = [
  "cue-classic",
  "table-blue",
  "avatar-astro",
  "fx-none",
  "frame-none",
  "balls-classic",
];

const MISSION_DEFS: Record<string, { target: number; reward: number; rewardCurrency?: "coins" | "gems" }> = {
  "daily-play-1": { target: 1, reward: 150 },
  "daily-pot-5": { target: 5, reward: 200 },
  "daily-win-1": { target: 1, reward: 300 },
  "daily-win-3": { target: 3, reward: 5, rewardCurrency: "gems" },
  "daily-win-hard": { target: 1, reward: 500 },
  "weekly-win-5": { target: 5, reward: 1200 },
  "weekly-pot-40": { target: 40, reward: 900 },
};

// Conquistas conhecidas do servidor. Sem recompensa em moeda: o
// cliente nunca anunciou valor nenhum, então pagar agora mudaria a
// economia sem promessa — os antigos campos `reward` (definidos e
// nunca pagos nem mostrados) foram removidos como código morto.
const ACHIEVEMENT_DEFS: Record<string, true> = {
  "first-win": true,
  "wins-10": true,
  "wins-50": true,
  "pot-100": true,
  "pot-500": true,
  "win-hard": true,
  "win-9ball": true,
  "champion": true,
  "rich-5000": true,
  "collector-5": true,
  // v3.3 (pedido do dono): 2 conquistas bem difíceis, de longo prazo.
  "online-wins-500": true,
  "pot-5000": true,
};

// v3.3: as 2 conquistas difíceis pagam recompensa à altura, uma vez
// só — o índice único de achievements garante o desbloqueio único e
// a chave de idempotência do ledger garante o pagamento único.
const HARD_ACHIEVEMENTS: Record<string, { coins: number; gems: number; label: string }> = {
  "online-wins-500": { coins: 50000, gems: 250, label: "Lenda Viva GG" },
  "pot-5000": { coins: 25000, gems: 100, label: "Imortal da Mesa" },
};

async function checkHardAchievements(
  ctx: Ctx,
  profileId: number,
  counters: { onlineWins?: number; ballsPotted?: number },
): Promise<string[]> {
  const eligible: string[] = [];
  if ((counters.onlineWins ?? 0) >= 500) eligible.push("online-wins-500");
  if ((counters.ballsPotted ?? 0) >= 5000) eligible.push("pot-5000");
  const unlockedNow: string[] = [];
  for (const id of eligible) {
    if (!(await unlockAchievement(ctx, profileId, id))) continue;
    const reward = HARD_ACHIEVEMENTS[id]!;
    const db = ctx.db<typeof schema>();
    const after = await db
      .update(schema.profiles)
      .set({
        coins: sql`${schema.profiles.coins} + ${reward.coins}`,
        gems: sql`${schema.profiles.gems} + ${reward.gems}`,
      })
      .where(eq(schema.profiles.id, profileId))
      .returning({ coins: schema.profiles.coins, gems: schema.profiles.gems });
    await addLedger(ctx, profileId, reward.coins, `Conquista ${reward.label}`, after[0]?.coins ?? reward.coins, {
      currency: "coins",
      idempotencyKey: `ach:${id}:${profileId}:coins`,
    });
    await addLedger(ctx, profileId, reward.gems, `Conquista ${reward.label}`, after[0]?.gems ?? reward.gems, {
      currency: "gems",
      idempotencyKey: `ach:${id}:${profileId}:gems`,
    });
    unlockedNow.push(id);
  }
  return unlockedNow;
}

const STARTING_COINS = 1000;
const DAILY_REWARD = 250;

// ------------------------------------------------------------- admin panel --
// The owner edits the game live from the Painel Admin: shop items (edited,
// created or removed) live in item_overrides as full item JSON, and economy
// numbers live in game_settings. Everything below falls back to the built-in
// defaults above when the admin never changed anything.

const SETTING_DEFAULTS: Record<string, number> = {
  startingCoins: STARTING_COINS,
  dailyReward: DAILY_REWARD,
  winCoins: 150,
  levelUpGems: 10,
  elitePassGems: 450,
  // Passe de Elite price in BRL centavos for the real-money recharge —
  // the owner sets it in the Painel Admin (Recarga tab).
  elitePassBrl: 2490,
};

async function getSetting(ctx: Ctx, key: string): Promise<number> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.gameSettings)
    .where(eq(schema.gameSettings.key, key))
    .limit(1);
  const raw = rows[0]?.value;
  const n = raw != null ? Number(raw) : NaN;
  return Number.isFinite(n) ? n : (SETTING_DEFAULTS[key] ?? 0);
}

async function getAllSettings(ctx: Ctx) {
  const out: Record<string, number> = {};
  for (const key of Object.keys(SETTING_DEFAULTS)) {
    out[key] = await getSetting(ctx, key);
  }
  return out as {
    startingCoins: number;
    dailyReward: number;
    winCoins: number;
    levelUpGems: number;
    elitePassGems: number;
    elitePassBrl: number;
  };
}

// ------------------------------------------------- recarga com dinheiro --
// Versão 2.2: real-money recharge, prepared end-to-end for the payment
// provider the owner will connect later. The BRL-priced packs live as JSON
// in game_settings (key "rechargePacks") so the owner edits every price in
// the Painel Admin without an app update; the Elite Pass BRL price is the
// "elitePassBrl" numeric setting (centavos). Buying creates a
// purchase_orders row in "aguardando_pagamento" — NOTHING is credited at
// checkout. Credit happens only when the order flips to "pago", which the
// provider's webhook will do once the API keys are connected; until then
// the owner confirms orders manually in the Painel Admin (Recarga tab).

const rechargePackSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(40)
    .regex(/^[a-z0-9-]+$/, "Use apenas letras minúsculas, números e hífens no id."),
  kind: z.enum(["gemas", "moedas"]),
  amount: z.number().int().min(1).max(100000000),
  bonus: z.number().int().min(0).max(100000000),
  priceCents: z.number().int().min(50).max(100000000),
  tag: z.string().max(30).optional(),
  // Versão 2.14: the owner's own payment link for this pack (Mercado Pago,
  // Pix, Stripe — whatever page the owner pastes in the Painel Admin).
  // When set, the Área de Recarga sends the player to this link to pay;
  // the order still only credits on confirmation, exactly as before.
  payLink: z.string().max(500).optional(),
});

/** A payment/ad link the owner pastes must be a full http(s) URL — an
 * empty value simply means "no link". Anything else is rejected with a
 * message the owner can act on. */
function assertHttpLink(value: string, field: string) {
  const v = value.trim();
  if (!v) return;
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    throw new Error(`Link inválido em ${field}: cole o endereço completo, começando com https://`);
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error(`Link inválido em ${field}: o endereço precisa começar com https://`);
  }
}

type RechargePack = z.infer<typeof rechargePackSchema>;

const DEFAULT_RECHARGE_PACKS: RechargePack[] = [
  { id: "brl-gemas-60", kind: "gemas", amount: 60, bonus: 0, priceCents: 490 },
  { id: "brl-gemas-320", kind: "gemas", amount: 320, bonus: 30, priceCents: 1990, tag: "Mais popular" },
  { id: "brl-gemas-800", kind: "gemas", amount: 800, bonus: 120, priceCents: 4490 },
  { id: "brl-gemas-2200", kind: "gemas", amount: 2200, bonus: 500, priceCents: 9990, tag: "Melhor valor" },
  { id: "brl-moedas-12000", kind: "moedas", amount: 12000, bonus: 0, priceCents: 990 },
  { id: "brl-moedas-70000", kind: "moedas", amount: 70000, bonus: 10000, priceCents: 2990, tag: "Melhor valor" },
];

async function getTextSetting(ctx: Ctx, key: string): Promise<string | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.gameSettings)
    .where(eq(schema.gameSettings.key, key))
    .limit(1);
  return rows[0]?.value ?? null;
}

async function setTextSetting(ctx: Ctx, key: string, value: string) {
  const db = ctx.db<typeof schema>();
  const existing = await db
    .select()
    .from(schema.gameSettings)
    .where(eq(schema.gameSettings.key, key))
    .limit(1);
  if (existing[0]) {
    await db
      .update(schema.gameSettings)
      .set({ value })
      .where(eq(schema.gameSettings.key, key));
  } else {
    await db.insert(schema.gameSettings).values({ key, value });
  }
}

async function getRechargePacks(ctx: Ctx): Promise<RechargePack[]> {
  const raw = await getTextSetting(ctx, "rechargePacks");
  if (!raw) return DEFAULT_RECHARGE_PACKS;
  try {
    const parsed = z.array(rechargePackSchema).safeParse(JSON.parse(raw));
    if (parsed.success && parsed.data.length > 0) return parsed.data;
  } catch {
    // corrupted JSON falls back to the built-in packs
  }
  return DEFAULT_RECHARGE_PACKS;
}

/** Owner-pasted links (Versão 2.14), stored as text settings: the Elite
 * Pass payment link and the advertiser link for Assistir e Ganhar. */
async function getLinkSetting(ctx: Ctx, key: string): Promise<string> {
  return (await getTextSetting(ctx, key)) ?? "";
}

/** The payment link that applies to one order: the Elite Pass link for
 * the pass, otherwise the link set on that pack ("" when none). */
async function payLinkForPackId(ctx: Ctx, packId: string): Promise<string> {
  if (packId === "passe-elite") return getLinkSetting(ctx, "elitePassPayLink");
  if (packId === "vip-gg") return (await getPremiumConfig(ctx)).vip.payLink;
  if (packId === "pacote-iniciante") return (await getPremiumConfig(ctx)).starter.payLink;
  const packs = await getRechargePacks(ctx);
  return packs.find((p) => p.id === packId)?.payLink ?? "";
}

// --------------------------------------- entrega automática InfinitePay --
// Versão 2.42: the InfinitePay Checkout API is connected. When the
// hosting environment carries INFINITE_PAY_API_KEY (read only by the
// privileged host handlers — never by action code, never returned),
// createPurchaseOrder creates a per-order checkout link at InfinitePay
// (POST /links, handle below, price in centavos, our order_nsu) and the
// player pays on that link. The webhook carries NO signature, so
// nothing is ever credited from a webhook payload alone: every
// confirmation — the player's "Verificar pagamento", the webhook
// action, a future poll — goes through POST /payment_check first, and
// only a paid answer whose amount matches the order credits it, through
// the same atomic claim the manual Admin confirmation uses. Without the
// API key (or if the API call fails) the order falls back to the
// owner's manual payment links and manual Admin confirmation, unchanged.
// No public URL or domain exists yet: webhook_url is only sent when
// the owner configures one in the Painel Admin (Recarga tab).

const INFINITE_PAY_HANDLE_DEFAULT = "tiago-guilherme-467";

type InfinitePayConfig = { handle: string; webhookUrl: string; redirectUrl: string };

async function getInfinitePayConfig(ctx: Ctx): Promise<InfinitePayConfig> {
  const handle = (await getTextSetting(ctx, "infinitePayHandle"))?.trim();
  return {
    handle: handle || INFINITE_PAY_HANDLE_DEFAULT,
    webhookUrl: (await getTextSetting(ctx, "infinitePayWebhookUrl"))?.trim() ?? "",
    redirectUrl: (await getTextSetting(ctx, "infinitePayRedirectUrl"))?.trim() ?? "",
  };
}

type PurchaseOrderRow = typeof schema.purchaseOrders.$inferSelect;


// ------------------------------------------------------ Loja Premium --
// Versão 2.91: VIP GG (30 dias, renovável manualmente — SEM cobrança
// automática recorrente), Pacote Iniciante (oferta única até a
// primeira compra) e Baú GG (sorteio no servidor com chances
// mostradas ao jogador). Preços, benefícios e chances são dados
// editáveis pelo dono no Painel Admin (game_settings
// "premiumShopConfig"); os padrões abaixo valem até ele salvar.
// Moedas/diamantes continuam virtuais: sem saque nem conversão.

const premiumPrizeSchema = z.object({
  kind: z.enum(["coins", "gems", "item-raro", "item-epico", "item-lendario", "fragment"]),
  amount: z.number().int().min(0).max(10000000),
  chance: z.number().min(0).max(100),
});
const premiumConfigSchema = z.object({
  vip: z.object({
    priceCents: z.number().int().min(50).max(1000000),
    gemsPrice: z.number().int().min(1).max(100000),
    days: z.number().int().min(1).max(365),
    dailyGems: z.number().int().min(0).max(10000),
    winBonusPct: z.number().int().min(0).max(500),
    extraSpins: z.number().int().min(0).max(20),
    payLink: z.string().max(500),
  }),
  starter: z.object({
    priceCents: z.number().int().min(50).max(1000000),
    compareCents: z.number().int().min(0).max(1000000),
    coins: z.number().int().min(0).max(10000000),
    gems: z.number().int().min(0).max(100000),
    itemId: z.string().min(1).max(60),
    payLink: z.string().max(500),
  }),
  chest: z.object({
    gemsPrice: z.number().int().min(1).max(100000),
    prizes: z.array(premiumPrizeSchema).min(1).max(12),
    dupCoinsRaro: z.number().int().min(0).max(1000000),
    dupCoinsEpico: z.number().int().min(0).max(1000000),
    dupGemsLendario: z.number().int().min(0).max(100000),
  }),
});
type PremiumConfig = z.infer<typeof premiumConfigSchema>;

const DEFAULT_PREMIUM_CONFIG: PremiumConfig = {
  vip: { priceCents: 1490, gemsPrice: 900, days: 30, dailyGems: 15, winBonusPct: 20, extraSpins: 1, payLink: "" },
  starter: { priceCents: 499, compareCents: 1990, coins: 20000, gems: 120, itemId: "cue-neon", payLink: "" },
  chest: {
    gemsPrice: 150,
    prizes: [
      { kind: "coins", amount: 5000, chance: 30 },
      { kind: "fragment", amount: 2, chance: 5 },
      { kind: "coins", amount: 15000, chance: 20 },
      { kind: "gems", amount: 30, chance: 18 },
      { kind: "gems", amount: 80, chance: 10 },
      { kind: "item-raro", amount: 0, chance: 9 },
      { kind: "item-epico", amount: 0, chance: 6 },
      { kind: "item-lendario", amount: 0, chance: 2 },
    ],
    dupCoinsRaro: 1500,
    dupCoinsEpico: 4000,
    dupGemsLendario: 120,
  },
};

// Pools de itens do Baú GG por raridade — só itens reais do catálogo
// (nada de foto travada, item de passe ou de evento).
const CHEST_ITEM_POOLS: Record<string, string[]> = {
  "item-raro": ["cue-pro-black", "cue-silver", "table-green", "table-madeira-clara", "avatar-fox", "avatar-shark", "fx-fire", "fx-ice", "skin-foguete"],
  "item-epico": ["cue-neon", "cue-gold", "cue-red", "cue-aurora", "table-black", "balls-neon", "avatar-robot", "fx-bolt", "frame-gold", "skin-tridente", "skin-venom", "cue-vassoura"],
  "item-lendario": ["cue-crystal", "cue-legend", "cue-eclipse", "balls-douradas", "avatar-skull", "fx-star", "frame-diamond", "skin-inferno", "skin-dragon-king", "cue-katana"],
};
const PREMIUM_ITEM_NAMES: Record<string, string> = {
  "cue-pro-black": "Taco Profissional Preto", "cue-silver": "Taco Prata",
  "table-green": "Mesa Verde Clássica", "table-madeira-clara": "Mesa Madeira Clara",
  "avatar-fox": "Avatar Raposa", "avatar-shark": "Avatar Tubarão",
  "fx-fire": "Rastro de Fogo", "fx-ice": "Rastro de Gelo", "skin-foguete": "Foguete",
  "cue-neon": "Taco Roxo Neon", "cue-gold": "Taco Dourado da Coroa",
  "cue-red": "Taco Vermelho Chamas", "cue-aurora": "Taco Aurora Boreal",
  "table-black": "Mesa Preta Premium", "balls-neon": "Bolas Neon",
  "avatar-robot": "Avatar Robô", "fx-bolt": "Rastro de Raio",
  "frame-gold": "Moldura Dourada", "skin-tridente": "Tridente Flamejante",
  "skin-venom": "Venom", "cue-vassoura": "Taco Vassoura",
  "cue-crystal": "Taco de Cristal", "cue-legend": "Taco Lendário GG",
  "cue-eclipse": "Taco Eclipse Dourado", "balls-douradas": "Bolas Douradas",
  "avatar-skull": "Avatar Caveira", "fx-star": "Rastro de Estrelas",
  "frame-diamond": "Moldura Diamante", "skin-inferno": "Inferno",
  "skin-dragon-king": "Dragon King", "cue-katana": "Taco Katana",
  "frame-vip": "Moldura VIP GG",
};

async function getPremiumConfig(ctx: Ctx): Promise<PremiumConfig> {
  const raw = await getTextSetting(ctx, "premiumShopConfig");
  if (!raw) return DEFAULT_PREMIUM_CONFIG;
  try {
    const parsed = premiumConfigSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch { /* JSON corrompido cai no padrão */ }
  return DEFAULT_PREMIUM_CONFIG;
}

function vipActiveAt(profile: { vipUntil?: number | null }, nowMs: number = Date.now()): boolean {
  return (profile.vipUntil ?? 0) > nowMs;
}

/** Entrega o VIP: estende a partir do fim atual (renovação não perde
 * dias) ou de agora, e libera a Moldura VIP GG no inventário. */
async function grantVip(
  ctx: Ctx,
  profileId: number,
  config: PremiumConfig,
  opts?: { allowBanned?: boolean },
): Promise<number> {
  return grantVipDays(ctx, profileId, config.vip.days, opts);
}

/** VIP por N dias (compra usa os dias da config; o Baú drop do dono
 * pode dar qualquer quantidade de dias). Mesma extensão atômica.
 * `allowBanned` é só para liquidação de pedido já pago: dinheiro real
 * confirmado credita mesmo com a conta banida (o uso continua
 * bloqueado pelo loadProfile das ações do jogador). */
async function grantVipDays(
  ctx: Ctx,
  profileId: number,
  days: number,
  opts?: { allowBanned?: boolean },
): Promise<number> {
  const db = ctx.db<typeof schema>();
  if (opts?.allowBanned) await loadProfileRaw(ctx, profileId);
  else await loadProfile(ctx, profileId);
  // M9 (v3.0): extensão ATÔMICA no banco — compras concorrentes somam
  // os dois períodos (antes: ler vipUntil, calcular e gravar fazia a
  // segunda compra sobrescrever a primeira: cobrava 2x, entregava 1x).
  const now = Date.now();
  const durMs = days * 24 * 60 * 60 * 1000;
  const rows = await db
    .update(schema.profiles)
    .set({
      vipUntil: sql`CASE WHEN ${schema.profiles.vipUntil} > ${now} THEN ${schema.profiles.vipUntil} + ${durMs} ELSE ${now + durMs} END`,
    })
    .where(eq(schema.profiles.id, profileId))
    .returning({ vipUntil: schema.profiles.vipUntil });
  const vipUntil = rows[0]?.vipUntil;
  if (vipUntil === undefined || vipUntil === null) {
    throw new Error("Não foi possível ativar o VIP GG. Tente de novo.");
  }
  if (!(await ownsItem(ctx, profileId, "frame-vip"))) {
    await db.insert(schema.inventory).values({ profileId, itemId: "frame-vip" }).catch(() => {});
  }
  return vipUntil;
}

/** Pacote Iniciante disponível: nunca comprado E nenhuma compra com
 * dinheiro real paga ainda (a oferta some depois da primeira compra). */
async function starterAvailable(ctx: Ctx, profile: ProfileRow): Promise<boolean> {
  if ((profile.starterPackClaimed ?? 0) === 1) return false;
  const db = ctx.db<typeof schema>();
  const paid = await db
    .select({ id: schema.purchaseOrders.id })
    .from(schema.purchaseOrders)
    .where(and(eq(schema.purchaseOrders.profileId, profile.id), eq(schema.purchaseOrders.status, "pago")))
    .limit(1);
  return !paid[0];
}

/** Entrega o Pacote Iniciante uma única vez (trava atômica no
 * starter_pack_claimed): moedas + diamantes + item do pacote.
 * v4.9: cada etapa é idempotente (reserva no ledger ANTES do crédito
 * de saldo) e retomável — se uma entrega anterior morreu no meio
 * (claimed=1 mas etapa faltando), a nova chamada completa só o que
 * falta, sem creditar de novo o que já caiu. claimed=1 com TUDO já
 * entregue continua sendo "já comprado" (segunda compra). */
async function grantStarterPack(ctx: Ctx, profileId: number, config: PremiumConfig): Promise<void> {
  const db = ctx.db<typeof schema>();
  const flipped = await db
    .update(schema.profiles)
    .set({ starterPackClaimed: 1 })
    .where(and(eq(schema.profiles.id, profileId), eq(schema.profiles.starterPackClaimed, 0)))
    .returning({ id: schema.profiles.id });
  if (!flipped[0]) {
    const coinsDone =
      config.starter.coins <= 0 ||
      (await ledgerStepExists(ctx, `starter:${profileId}:coins`));
    const gemsDone =
      config.starter.gems <= 0 ||
      (await ledgerStepExists(ctx, `starter:${profileId}:gems`));
    const itemDone =
      !ITEM_PRICES[config.starter.itemId] ||
      (await ownsItem(ctx, profileId, config.starter.itemId));
    if (coinsDone && gemsDone && itemDone) {
      throw new Error("O Pacote Iniciante já foi comprado nesta conta.");
    }
    // entrega parcial anterior: cai para as etapas idempotentes abaixo
  }
  const profile = await loadProfileRaw(ctx, profileId);
  if (config.starter.coins > 0) {
    await creditWithLedgerReserve(
      ctx, profileId, config.starter.coins, "Pacote Iniciante", "coins",
      `starter:${profileId}:coins`, profile.coins,
    );
  }
  if (config.starter.gems > 0) {
    await creditWithLedgerReserve(
      ctx, profileId, config.starter.gems, "Pacote Iniciante", "gems",
      `starter:${profileId}:gems`, profile.gems,
    );
  }
  if (ITEM_PRICES[config.starter.itemId] && !(await ownsItem(ctx, profileId, config.starter.itemId))) {
    await db.insert(schema.inventory).values({ profileId, itemId: config.starter.itemId }).catch(() => {});
  }
}

const premiumPublicConfigSchema = premiumConfigSchema;
const premiumStateSchema = z.object({
  config: premiumPublicConfigSchema,
  vipActive: z.boolean(),
  vipUntil: z.number(),
  vipDailyAvailable: z.boolean(),
  starterAvailable: z.boolean(),
  chestCount: z.number(),
  history: z.array(z.object({
    id: z.number(), prizeKind: z.string(), prizeLabel: z.string(),
    amount: z.number(), itemId: z.string(), converted: z.boolean(), createdAt: z.number(),
  })),
});

async function premiumState(ctx: Ctx, profile: ProfileRow) {
  const db = ctx.db<typeof schema>();
  const config = await getPremiumConfig(ctx);
  const hist = await db
    .select()
    .from(schema.chestHistory)
    .where(eq(schema.chestHistory.profileId, profile.id))
    .orderBy(desc(schema.chestHistory.id))
    .limit(10);
  const active = vipActiveAt(profile);
  return {
    config,
    vipActive: active,
    vipUntil: profile.vipUntil ?? 0,
    vipDailyAvailable: active && profile.vipDailyDay !== todayKey(),
    starterAvailable: await starterAvailable(ctx, profile),
    chestCount: profile.chestCount ?? 0,
    history: hist.map((h) => ({
      id: h.id, prizeKind: h.prizeKind, prizeLabel: h.prizeLabel,
      amount: h.amount, itemId: h.itemId, converted: h.converted === 1,
      createdAt: h.createdAt,
    })),
  };
}

// ------------------------------------------------- Fragmentos de tacos --
// v3.2: 9 tacos exclusivos que NÃO se compram com moedas/diamantes —
// só forjando com fragmentos. Fragmento só nasce no servidor:
// roleta (prêmio configurável no Admin da Roleta), vitória online
// contra jogador real (drop editável), Baú GG (prêmio editável),
// missões diárias/semanais (config abaixo) e missões de evento
// (rewardFragments por missão). A config vive em game_settings
// ("fragmentsConfig"), editável pelo dono no Admin → Fragmentos e
// valendo na hora. O saldo vive em cue_fragments (migração
// 0021/0034); forjar debita atomicamente e entrega uma vez só.
// Fragmento de taco já possuído converte em moedas (dupCoins).

export const FRAGMENT_CUES = [
  { cueId: "cue-frag-bambu", name: "Taco de Bambu", rarity: "comum", required: 5, dupCoins: 250 },
  { cueId: "cue-frag-retro", name: "Taco Retrô", rarity: "comum", required: 5, dupCoins: 250 },
  { cueId: "cue-frag-tsunami", name: "Taco Tsunami", rarity: "raro", required: 12, dupCoins: 600 },
  { cueId: "cue-frag-vulcao", name: "Taco Vulcão", rarity: "raro", required: 12, dupCoins: 600 },
  { cueId: "cue-frag-fenix", name: "Taco Fênix", rarity: "epico", required: 40, dupCoins: 1500 },
  { cueId: "cue-frag-tempestade", name: "Taco Tempestade", rarity: "epico", required: 40, dupCoins: 1500 },
  { cueId: "cue-frag-samurai", name: "Taco Samurai", rarity: "epico", required: 40, dupCoins: 1500 },
  { cueId: "cue-frag-dragao-celestial", name: "Taco Dragão Celestial", rarity: "lendario", required: 100, dupCoins: 5000 },
  { cueId: "cue-frag-rei-gg", name: "Taco Rei GG", rarity: "lendario", required: 100, dupCoins: 5000 },
] as const;
const FRAGMENT_CUE_IDS = FRAGMENT_CUES.map((c) => c.cueId) as unknown as string[];
const fragmentCueIdSchema = z.enum([
  "cue-frag-bambu", "cue-frag-retro", "cue-frag-tsunami", "cue-frag-vulcao",
  "cue-frag-fenix", "cue-frag-tempestade", "cue-frag-samurai",
  "cue-frag-dragao-celestial", "cue-frag-rei-gg",
]);

const fragmentsConfigSchema = z.object({
  cues: z.array(z.object({
    cueId: fragmentCueIdSchema,
    required: z.number().int().min(1).max(100000),
    active: z.boolean(),
    dupCoins: z.number().int().min(0).max(1000000),
  })).length(9),
  onlineDrop: z.object({
    enabled: z.boolean(),
    chancePct: z.number().min(0).max(100),
    min: z.number().int().min(1).max(100),
    max: z.number().int().min(1).max(100),
    cueIds: z.array(fragmentCueIdSchema).max(9),
  }),
  mission: z.object({
    enabled: z.boolean(),
    amount: z.number().int().min(1).max(100),
    cueIds: z.array(fragmentCueIdSchema).max(9),
  }),
});
type FragmentsConfig = z.infer<typeof fragmentsConfigSchema>;

const DEFAULT_FRAGMENTS_CONFIG: FragmentsConfig = {
  cues: FRAGMENT_CUES.map((c) => ({
    cueId: c.cueId as FragmentsConfig["cues"][number]["cueId"],
    required: c.required,
    active: true,
    dupCoins: c.dupCoins,
  })),
  onlineDrop: {
    enabled: true,
    chancePct: 15,
    min: 1,
    max: 3,
    cueIds: [...FRAGMENT_CUE_IDS] as FragmentsConfig["onlineDrop"]["cueIds"],
  },
  mission: {
    enabled: true,
    amount: 1,
    cueIds: [...FRAGMENT_CUE_IDS] as FragmentsConfig["mission"]["cueIds"],
  },
};

async function getFragmentsConfig(ctx: Ctx): Promise<FragmentsConfig> {
  const raw = await getTextSetting(ctx, "fragmentsConfig");
  if (!raw) return DEFAULT_FRAGMENTS_CONFIG;
  try {
    const parsed = fragmentsConfigSchema.safeParse(JSON.parse(raw));
    if (parsed.success) {
      // normaliza: os 9 tacos sempre presentes, na ordem fixa
      const byId = new Map(parsed.data.cues.map((c) => [c.cueId, c]));
      return {
        ...parsed.data,
        cues: DEFAULT_FRAGMENTS_CONFIG.cues.map((d) => byId.get(d.cueId) ?? d),
      };
    }
  } catch { /* JSON corrompido cai no padrão */ }
  return DEFAULT_FRAGMENTS_CONFIG;
}

const fragmentAwardSchema = z.object({
  cueId: z.string(),
  amount: z.number(),
  progress: z.number(),
  required: z.number(),
  convertedCoins: z.number(),
  owned: z.boolean(),
  canForge: z.boolean(),
});
type FragmentAward = z.infer<typeof fragmentAwardSchema>;

function fragmentCueName(cueId: string): string {
  return FRAGMENT_CUES.find((c) => c.cueId === cueId)?.name ?? cueId;
}

async function fragmentBalance(ctx: Ctx, profileId: number, cueId: string): Promise<number> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select({ amount: schema.cueFragments.amount })
    .from(schema.cueFragments)
    .where(and(eq(schema.cueFragments.profileId, profileId), eq(schema.cueFragments.cueId, cueId)))
    .limit(1);
  return rows[0]?.amount ?? 0;
}

/** Credita fragmentos de UM taco (só o servidor chama). Se o jogador
 * já possui o taco, converte em moedas na hora (dupCoins por
 * fragmento). Devolve os dados do aviso "+N fragmentos X/Y". */
async function grantFragments(
  ctx: Ctx,
  profileId: number,
  cueId: string,
  amount: number,
  source: string,
): Promise<FragmentAward | null> {
  if (!FRAGMENT_CUE_IDS.includes(cueId) || amount <= 0) return null;
  const config = await getFragmentsConfig(ctx);
  const cueCfg = config.cues.find((c) => c.cueId === cueId);
  if (!cueCfg) return null;
  const db = ctx.db<typeof schema>();
  if (await ownsItem(ctx, profileId, cueId)) {
    const convertedCoins = amount * cueCfg.dupCoins;
    if (convertedCoins > 0) {
      const after = await creditCoins(ctx, profileId, convertedCoins);
      await addLedger(ctx, profileId, convertedCoins, `Fragmento repetido — ${fragmentCueName(cueId)} (${source})`, after ?? convertedCoins, { currency: "coins" });
    }
    return {
      cueId, amount, progress: await fragmentBalance(ctx, profileId, cueId),
      required: cueCfg.required, convertedCoins, owned: true, canForge: false,
    };
  }
  const rows = await db
    .insert(schema.cueFragments)
    .values({ profileId, cueId, amount, updatedAt: Date.now() })
    .onConflictDoUpdate({
      target: [schema.cueFragments.profileId, schema.cueFragments.cueId],
      set: {
        amount: sql`${schema.cueFragments.amount} + ${amount}`,
        updatedAt: Date.now(),
      },
    })
    .returning({ amount: schema.cueFragments.amount });
  const progress = rows[0]?.amount ?? amount;
  return {
    cueId, amount, progress, required: cueCfg.required,
    convertedCoins: 0, owned: false, canForge: progress >= cueCfg.required,
  };
}

/** Sorteia um taco participante (ativo e, se a fonte restringe, da
 * lista dela) e credita os fragmentos. Null se nenhum participa. */
async function grantRandomFragments(
  ctx: Ctx,
  profileId: number,
  amount: number,
  cueIds: string[] | undefined,
  source: string,
): Promise<FragmentAward | null> {
  const config = await getFragmentsConfig(ctx);
  const pool = config.cues
    .filter((c) => c.active && (!cueIds || cueIds.length === 0 || cueIds.includes(c.cueId)))
    .map((c) => c.cueId);
  if (pool.length === 0) return null;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  const cueId = pool[Math.floor(((buf[0] ?? 0) / 4294967296) * pool.length)] ?? pool[0]!;
  return grantFragments(ctx, profileId, cueId, amount, source);
}

/** v4.9: prêmio de fragmento sem taco elegível (todos inativos/fora
 * da lista) ou com amount=0 NÃO consome o giro/baú sem entregar —
 * converte em moedas no menor dupCoins (comum, 250/fragmento). */
const FRAGMENT_FALLBACK_COINS = 250;
async function grantFragmentOrFallback(
  ctx: Ctx,
  profileId: number,
  amount: number,
  cueIds: string[] | undefined,
  source: string,
): Promise<{ fragment: FragmentAward | null; fallbackCoins: number; coinsAfter: number | null }> {
  if (amount > 0) {
    const fragment = await grantRandomFragments(ctx, profileId, amount, cueIds, source);
    if (fragment) return { fragment, fallbackCoins: 0, coinsAfter: null };
  }
  const fallbackCoins = FRAGMENT_FALLBACK_COINS * Math.max(1, amount);
  const after = await creditCoins(ctx, profileId, fallbackCoins);
  await addLedger(
    ctx, profileId, fallbackCoins,
    `${source} — fragmento convertido em moedas`,
    after ?? fallbackCoins, { currency: "coins" },
  );
  return { fragment: null, fallbackCoins, coinsAfter: after };
}

/** Estado de fragmentos do jogador para a tela/loja. */
async function fragmentsState(ctx: Ctx, profileId: number) {
  const db = ctx.db<typeof schema>();
  const config = await getFragmentsConfig(ctx);
  const rows = await db
    .select()
    .from(schema.cueFragments)
    .where(eq(schema.cueFragments.profileId, profileId));
  const inv = await db
    .select({ itemId: schema.inventory.itemId })
    .from(schema.inventory)
    .where(eq(schema.inventory.profileId, profileId));
  const owned = new Set(inv.map((r) => r.itemId));
  const balances = new Map(rows.map((r) => [r.cueId, r.amount]));
  return {
    cues: config.cues.map((c) => {
      const amount = balances.get(c.cueId) ?? 0;
      const has = owned.has(c.cueId);
      return {
        cueId: c.cueId,
        required: c.required,
        active: c.active,
        dupCoins: c.dupCoins,
        amount,
        owned: has,
        canForge: !has && amount >= c.required,
      };
    }),
  };
}

/** Forja o taco: debita os fragmentos atomicamente (só se o saldo
 * cobrir), entrega UMA vez (índice único do inventário; corrida
 * perdedora recebe os fragmentos de volta) e converte o que sobrar
 * em moedas. */
async function forgeFragmentCue(ctx: Ctx, profileId: number, cueId: string) {
  if (!FRAGMENT_CUE_IDS.includes(cueId)) throw new Error("Taco de fragmentos desconhecido.");
  const config = await getFragmentsConfig(ctx);
  const cueCfg = config.cues.find((c) => c.cueId === cueId)!;
  const db = ctx.db<typeof schema>();
  if (await ownsItem(ctx, profileId, cueId)) {
    throw new Error("Você já possui este taco.");
  }
  const debited = await db
    .update(schema.cueFragments)
    .set({
      amount: sql`${schema.cueFragments.amount} - ${cueCfg.required}`,
      updatedAt: Date.now(),
    })
    .where(and(
      eq(schema.cueFragments.profileId, profileId),
      eq(schema.cueFragments.cueId, cueId),
      sql`${schema.cueFragments.amount} >= ${cueCfg.required}`,
    ))
    .returning({ amount: schema.cueFragments.amount });
  const leftover = debited[0]?.amount;
  if (leftover === undefined) {
    const have = await fragmentBalance(ctx, profileId, cueId);
    throw new Error(`Faltam fragmentos: você tem ${have} de ${cueCfg.required} para forjar o ${fragmentCueName(cueId)}.`);
  }
  try {
    await db.insert(schema.inventory).values({ profileId, itemId: cueId });
  } catch {
    // corrida: outra forja entregou primeiro — devolve os fragmentos
    await db
      .update(schema.cueFragments)
      .set({ amount: sql`${schema.cueFragments.amount} + ${cueCfg.required}`, updatedAt: Date.now() })
      .where(and(eq(schema.cueFragments.profileId, profileId), eq(schema.cueFragments.cueId, cueId)));
    throw new Error("Você já possui este taco.");
  }
  // sobra vira moedas (fragmento de taco possuído converte)
  let convertedCoins = 0;
  if (leftover > 0) {
    const zeroed = await db
      .update(schema.cueFragments)
      .set({ amount: sql`${schema.cueFragments.amount} - ${leftover}`, updatedAt: Date.now() })
      .where(and(
        eq(schema.cueFragments.profileId, profileId),
        eq(schema.cueFragments.cueId, cueId),
        sql`${schema.cueFragments.amount} >= ${leftover}`,
      ))
      .returning({ amount: schema.cueFragments.amount });
    if (zeroed[0]) {
      convertedCoins = leftover * cueCfg.dupCoins;
      if (convertedCoins > 0) {
        const after = await creditCoins(ctx, profileId, convertedCoins);
        await addLedger(ctx, profileId, convertedCoins, `Fragmentos restantes — ${fragmentCueName(cueId)}`, after ?? convertedCoins, { currency: "coins" });
      }
    }
  }
  const profile = await loadProfile(ctx, profileId);
  return { cueId, convertedCoins, coins: profile.coins, remaining: await fragmentBalance(ctx, profileId, cueId) };
}

// ------------------------------------------------- Frases rápidas --
// Versão 2.93: as frases do chat rápido da partida viram item de loja.
// As 5 clássicas continuam grátis para todo mundo; as novas são
// compráveis com moedas ou diamantes, entram no inventário
// (itemId "frase-<id>") e cada jogador equipa NO MÁXIMO 5 para usar
// na partida. Texto, preço, moeda, raridade e ativar/desativar são
// editáveis pelo dono no Admin (game_settings "quickPhrasesConfig");
// os padrões abaixo valem até ele salvar. Enviar frase na partida
// valida no servidor que ela está equipada (anti-xit).

const QUICK_PHRASE_MAX_EQUIPPED = 5;
const quickPhraseSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,39}$/),
  text: z.string().trim().min(1).max(40),
  price: z.number().int().min(0).max(1000000),
  currency: z.enum(["coins", "gems"]),
  free: z.boolean(),
  active: z.boolean(),
  rarity: z.enum(["comum", "raro", "epico", "lendario"]),
});
const quickPhrasesConfigSchema = z.object({
  phrases: z.array(quickPhraseSchema).min(1).max(60),
});
type QuickPhrasesConfig = z.infer<typeof quickPhrasesConfigSchema>;

const DEFAULT_QUICK_PHRASES: QuickPhrasesConfig = {
  phrases: [
    // as 5 clássicas — grátis para todo mundo, equipadas por padrão
    { id: "boa-sorte", text: "Boa sorte!", price: 0, currency: "coins", free: true, active: true, rarity: "comum" },
    { id: "boa-jogada", text: "Boa jogada!", price: 0, currency: "coins", free: true, active: true, rarity: "comum" },
    { id: "valeu", text: "Valeu!", price: 0, currency: "coins", free: true, active: true, rarity: "comum" },
    { id: "ops", text: "Ops!", price: 0, currency: "coins", free: true, active: true, rarity: "comum" },
    { id: "boa-partida", text: "Boa partida!", price: 0, currency: "coins", free: true, active: true, rarity: "comum" },
    // compráveis em moedas — zoeira saudável de sinuca
    { id: "me-respeita", text: "Me Respeita!", price: 1500, currency: "coins", free: false, active: true, rarity: "raro" },
    { id: "muito-facil", text: "Muito Fácil!", price: 1500, currency: "coins", free: false, active: true, rarity: "raro" },
    { id: "quase", text: "Quase!", price: 500, currency: "coins", free: false, active: true, rarity: "comum" },
    { id: "boa-tentativa", text: "Boa tentativa!", price: 500, currency: "coins", free: false, active: true, rarity: "comum" },
    { id: "vai-com-calma", text: "Vai com calma!", price: 800, currency: "coins", free: false, active: true, rarity: "comum" },
    { id: "essa-doeu", text: "Essa doeu!", price: 800, currency: "coins", free: false, active: true, rarity: "comum" },
    { id: "sorte-de-principiante", text: "Sorte de principiante!", price: 2000, currency: "coins", free: false, active: true, rarity: "raro" },
    { id: "treina-mais", text: "Treina mais um pouco!", price: 2500, currency: "coins", free: false, active: true, rarity: "raro" },
    { id: "a-mesa-e-minha", text: "A mesa é minha!", price: 3000, currency: "coins", free: false, active: true, rarity: "epico" },
    { id: "sem-choro", text: "Sem choro!", price: 3000, currency: "coins", free: false, active: true, rarity: "epico" },
    // compráveis em diamantes — as de status
    { id: "rei-da-mesa", text: "Rei da Mesa!", price: 60, currency: "gems", free: false, active: true, rarity: "epico" },
    { id: "lenda-viva", text: "Lenda Viva!", price: 120, currency: "gems", free: false, active: true, rarity: "lendario" },
    { id: "taco-de-ouro", text: "Meu taco é de ouro!", price: 90, currency: "gems", free: false, active: true, rarity: "epico" },
    { id: "gg", text: "GG!", price: 150, currency: "gems", free: false, active: true, rarity: "lendario" },
  ],
};

async function getQuickPhrasesConfig(ctx: Ctx): Promise<QuickPhrasesConfig> {
  const raw = await getTextSetting(ctx, "quickPhrasesConfig");
  if (!raw) return DEFAULT_QUICK_PHRASES;
  try {
    const parsed = quickPhrasesConfigSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch { /* JSON corrompido cai no padrão */ }
  return DEFAULT_QUICK_PHRASES;
}

const phraseItemId = (phraseId: string) => `frase-${phraseId}`;

/** Frases compradas do perfil (ids sem o prefixo do inventário). */
async function ownedPhraseIds(ctx: Ctx, profileId: number): Promise<string[]> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select({ itemId: schema.inventory.itemId })
    .from(schema.inventory)
    .where(eq(schema.inventory.profileId, profileId));
  return rows
    .map((r) => r.itemId)
    .filter((id) => id.startsWith("frase-"))
    .map((id) => id.slice("frase-".length));
}

/** As frases equipadas do perfil, já filtradas: só as que existem,
 * estão ativas e são grátis ou compradas. Coluna vazia (conta antiga
 * ou nunca mexeu) = as grátis ativas, até o limite de 5. */
function equippedPhraseIds(
  profile: { quickPhrases?: string | null },
  config: QuickPhrasesConfig,
  ownedIds: string[],
): string[] {
  const byId = new Map(config.phrases.map((ph) => [ph.id, ph]));
  const usable = (id: string) => {
    const ph = byId.get(id);
    return !!ph && ph.active && (ph.free || ownedIds.includes(id));
  };
  let saved: string[] = [];
  try {
    const parsed = JSON.parse(profile.quickPhrases ?? "[]") as unknown;
    if (Array.isArray(parsed)) saved = parsed.filter((x): x is string => typeof x === "string");
  } catch { /* JSON corrompido cai no padrão */ }
  const equipped = [...new Set(saved)].filter(usable).slice(0, QUICK_PHRASE_MAX_EQUIPPED);
  if (equipped.length > 0) return equipped;
  return config.phrases.filter((ph) => ph.free && ph.active).slice(0, QUICK_PHRASE_MAX_EQUIPPED).map((ph) => ph.id);
}

const quickPhrasesStateSchema = z.object({
  phrases: z.array(quickPhraseSchema),
  ownedIds: z.array(z.string()),
  equippedIds: z.array(z.string()),
  maxEquipped: z.number(),
});

async function quickPhrasesState(ctx: Ctx, profile: ProfileRow) {
  const config = await getQuickPhrasesConfig(ctx);
  const ownedIds = await ownedPhraseIds(ctx, profile.id);
  return {
    // jogador só vê frase ativa; desativada some da loja e do menu
    // (quem já comprou continua dono — se o dono reativar, volta)
    phrases: config.phrases.filter((ph) => ph.active),
    ownedIds,
    equippedIds: equippedPhraseIds(profile, config, ownedIds),
    maxEquipped: QUICK_PHRASE_MAX_EQUIPPED,
  };
}

// ------------------------------------------- Avisos + Baú drop --
// Pedido do dono: (1) painel de aviso global — ele escreve título e
// mensagem, define quanto tempo fica no ar e aparece para todos;
// quem fecha não vê de novo (dispensa gravada no servidor). (2) Baú
// drop flutuante — ele monta o prêmio (moedas, diamantes, item,
// fragmentos, dias de VIP, frase rápida ou Baú GG guardado), a
// quantidade total (ou ilimitado) e o tempo no ar; o jogador toca,
// abre e o baú some para ele. Um resgate por jogador por drop, com
// trava atômica no servidor (índice único + claimed_count
// condicional): corrida/duplo clique nunca duplica, expirado ou
// encerrado recusa, quantidade limitada esgotada some para todos.
// Só o dono cria/encerra (requireAdmin = dono+sessão+PIN, que inclui
// requireOwnerSession) — staff é bloqueado no servidor.

const dropRewardKindSchema = z.enum([
  "coins", "gems", "item", "fragment", "vip-days", "phrase", "chest",
]);
type DropRewardKind = z.infer<typeof dropRewardKindSchema>;

const broadcastViewSchema = z.object({
  id: z.number(), title: z.string(), message: z.string(),
  createdAt: z.number(), expiresAt: z.number(),
});
const chestDropViewSchema = z.object({
  id: z.number(), rewardKind: dropRewardKindSchema,
  rewardAmount: z.number(), rewardItemId: z.string(),
  totalQuantity: z.number(), claimedCount: z.number(),
  createdAt: z.number(), expiresAt: z.number(),
});

type BroadcastRow = typeof schema.broadcasts.$inferSelect;
type ChestDropRow = typeof schema.chestDrops.$inferSelect;

function broadcastView(row: BroadcastRow) {
  return {
    id: row.id, title: row.title, message: row.message,
    createdAt: row.createdAt, expiresAt: row.expiresAt,
  };
}
function chestDropView(row: ChestDropRow) {
  return {
    id: row.id,
    rewardKind: row.rewardKind as DropRewardKind,
    rewardAmount: row.rewardAmount,
    rewardItemId: row.rewardItemId,
    totalQuantity: row.totalQuantity,
    claimedCount: row.claimedCount,
    createdAt: row.createdAt,
    expiresAt: row.expiresAt,
  };
}

/** Avisos ativos que ESTE jogador ainda não fechou + baús drop no ar
 * que ele ainda não pegou (e que ainda têm quantidade). Leitura leve
 * para o polling curto da home/lobby — duas consultas indexadas por
 * linhas vivas, sem tocar em partida. */
async function homeNotices(ctx: Ctx, profileId: number) {
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  const activeBroadcasts = await db
    .select()
    .from(schema.broadcasts)
    .where(and(eq(schema.broadcasts.endedAt, 0), gt(schema.broadcasts.expiresAt, now)))
    .orderBy(schema.broadcasts.id)
    .limit(10);
  let broadcasts: ReturnType<typeof broadcastView>[] = [];
  if (activeBroadcasts.length > 0) {
    const dismissed = await db
      .select({ broadcastId: schema.broadcastDismissals.broadcastId })
      .from(schema.broadcastDismissals)
      .where(eq(schema.broadcastDismissals.profileId, profileId));
    const dismissedIds = new Set(dismissed.map((d) => d.broadcastId));
    broadcasts = activeBroadcasts.filter((b) => !dismissedIds.has(b.id)).map(broadcastView);
  }
  const activeDrops = await db
    .select()
    .from(schema.chestDrops)
    .where(and(eq(schema.chestDrops.endedAt, 0), gt(schema.chestDrops.expiresAt, now)))
    .orderBy(schema.chestDrops.expiresAt)
    .limit(10);
  let drops: ReturnType<typeof chestDropView>[] = [];
  if (activeDrops.length > 0) {
    const claims = await db
      .select({ dropId: schema.chestDropClaims.dropId })
      .from(schema.chestDropClaims)
      .where(eq(schema.chestDropClaims.profileId, profileId));
    const claimedIds = new Set(claims.map((c) => c.dropId));
    drops = activeDrops
      .filter((d) => !claimedIds.has(d.id))
      .filter((d) => d.totalQuantity === 0 || d.claimedCount < d.totalQuantity)
      .map(chestDropView);
  }
  return { broadcasts, drops, serverNow: now };
}

/** Valida o prêmio montado pelo dono ANTES de o drop ir ao ar: item
 * precisa existir no catálogo e não ser foto travada/exclusiva nem
 * taco de fragmentos (esses têm desbloqueio próprio — o drop não
 * pode vazar foto do dono/moderador nem furar a forja); frase precisa
 * existir, estar ativa e não ser das grátis. */
async function assertDropReward(
  ctx: Ctx,
  kind: DropRewardKind,
  amount: number,
  itemId: string,
): Promise<void> {
  if (kind === "item") {
    const def = ITEM_PRICES[itemId];
    if (!def) throw new Error("Item desconhecido no catálogo.");
    if (def.locked || def.ownerOnly || def.staffOnly) {
      throw new Error("Esse item é foto travada/exclusiva e não pode ir no baú drop.");
    }
    if (def.fragmentOnly) {
      throw new Error("Taco de fragmentos só sai forjando — no baú drop use fragmentos dele.");
    }
  } else if (kind === "fragment") {
    if (!FRAGMENT_CUE_IDS.includes(itemId)) {
      throw new Error("Escolha de qual taco são os fragmentos.");
    }
  } else if (kind === "phrase") {
    const config = await getQuickPhrasesConfig(ctx);
    const phrase = config.phrases.find((ph) => ph.id === itemId);
    if (!phrase || !phrase.active) throw new Error("Essa frase não está ativa na loja.");
    if (phrase.free) throw new Error("Essa frase já é grátis para todo mundo.");
  }
  if (kind !== "item" && kind !== "phrase" && amount < 1) {
    throw new Error("A quantidade do prêmio precisa ser pelo menos 1.");
  }
}

const dropClaimResultSchema = z.object({
  rewardKind: dropRewardKindSchema,
  rewardAmount: z.number(),
  rewardItemId: z.string(),
  // item/frase repetidos viram moeda (mesmo padrão do Baú GG)
  converted: z.boolean(),
  convertedAmount: z.number(),
  convertedCurrency: z.enum(["coins", "gems"]),
  coins: z.number(),
  gems: z.number(),
  chestCount: z.number(),
  vipUntil: z.number(),
  fragment: fragmentAwardSchema.nullable(),
});

/** Entrega o prêmio de um drop já reservado (claim + contagem já
 * garantidos por claimChestDrop). Reutiliza os mesmos helpers dos
 * outros prêmios: creditCoins/creditGems+ledger, grantFragments,
 * grantVipDays, inventário e chestCount guardado. */
async function deliverDropReward(ctx: Ctx, profile: ProfileRow, drop: ChestDropRow) {
  const db = ctx.db<typeof schema>();
  const kind = drop.rewardKind as DropRewardKind;
  const amount = drop.rewardAmount;
  let coins = profile.coins;
  let gems = profile.gems;
  let chestCount = profile.chestCount ?? 0;
  let vipUntil = profile.vipUntil ?? 0;
  let converted = false;
  let convertedAmount = 0;
  let convertedCurrency: "coins" | "gems" = "coins";
  let fragment: FragmentAward | null = null;
  const reason = "Baú drop do dono";
  if (kind === "coins") {
    coins = (await creditCoins(ctx, profile.id, amount)) ?? coins + amount;
    await addLedger(ctx, profile.id, amount, reason, coins, {
      currency: "coins", idempotencyKey: `chest-drop:${drop.id}:${profile.id}`,
    });
  } else if (kind === "gems") {
    gems = (await creditGems(ctx, profile.id, amount)) ?? gems + amount;
    await addLedger(ctx, profile.id, amount, reason, gems, {
      currency: "gems", idempotencyKey: `chest-drop:${drop.id}:${profile.id}`,
    });
  } else if (kind === "fragment") {
    fragment = await grantFragments(ctx, profile.id, drop.rewardItemId, amount, "baú drop");
    if (fragment && fragment.convertedCoins > 0) {
      converted = true;
      convertedAmount = fragment.convertedCoins;
      coins += fragment.convertedCoins;
    }
  } else if (kind === "vip-days") {
    vipUntil = await grantVipDays(ctx, profile.id, amount);
  } else if (kind === "chest") {
    const rows = await db
      .update(schema.profiles)
      .set({ chestCount: sql`${schema.profiles.chestCount} + ${amount}` })
      .where(eq(schema.profiles.id, profile.id))
      .returning({ chestCount: schema.profiles.chestCount });
    chestCount = rows[0]?.chestCount ?? chestCount + amount;
  } else {
    // item do catálogo ou frase rápida: inventário uma vez só;
    // repetido converte no preço dele (mínimo 100 moedas/10 diamantes)
    const inventoryId = kind === "phrase" ? phraseItemId(drop.rewardItemId) : drop.rewardItemId;
    if (await ownsItem(ctx, profile.id, inventoryId)) {
      converted = true;
      if (kind === "phrase") {
        const config = await getQuickPhrasesConfig(ctx);
        const phrase = config.phrases.find((ph) => ph.id === drop.rewardItemId);
        convertedCurrency = phrase?.currency ?? "coins";
        convertedAmount = Math.max(convertedCurrency === "gems" ? 10 : 100, phrase?.price ?? 0);
      } else {
        const def = ITEM_PRICES[drop.rewardItemId];
        convertedCurrency = def?.currency ?? "coins";
        convertedAmount = Math.max(convertedCurrency === "gems" ? 10 : 100, def?.price ?? 0);
      }
      if (convertedCurrency === "gems") {
        gems = (await creditGems(ctx, profile.id, convertedAmount)) ?? gems + convertedAmount;
        await addLedger(ctx, profile.id, convertedAmount, `${reason} — repetido`, gems, {
          currency: "gems", idempotencyKey: `chest-drop:${drop.id}:${profile.id}`,
        });
      } else {
        coins = (await creditCoins(ctx, profile.id, convertedAmount)) ?? coins + convertedAmount;
        await addLedger(ctx, profile.id, convertedAmount, `${reason} — repetido`, coins, {
          currency: "coins", idempotencyKey: `chest-drop:${drop.id}:${profile.id}`,
        });
      }
    } else {
      await db.insert(schema.inventory).values({ profileId: profile.id, itemId: inventoryId });
    }
  }
  return {
    rewardKind: kind,
    rewardAmount: amount,
    rewardItemId: drop.rewardItemId,
    converted,
    convertedAmount,
    convertedCurrency,
    coins,
    gems,
    chestCount,
    vipUntil,
    fragment,
  };
}

/** Resgate atômico do baú drop:
 * 1) reserva uma unidade com UPDATE condicional (no ar, não encerrado
 *    e com quantidade sobrando) — quem perde a corrida pelo último
 *    baú recebe "acabou", sem claim gravado;
 * 2) grava o claim (índice único drop+jogador) — duplo clique/corrida
 *    do mesmo jogador: o segundo devolve a reserva e recebe "já pegou";
 * 3) entrega o prêmio; se a entrega falhar, desfaz claim+reserva. */
async function claimChestDrop(ctx: Ctx, profile: ProfileRow, dropId: number) {
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  const reserved = await db
    .update(schema.chestDrops)
    .set({ claimedCount: sql`${schema.chestDrops.claimedCount} + 1` })
    .where(and(
      eq(schema.chestDrops.id, dropId),
      eq(schema.chestDrops.endedAt, 0),
      gt(schema.chestDrops.expiresAt, now),
      sql`(${schema.chestDrops.totalQuantity} = 0 OR ${schema.chestDrops.claimedCount} < ${schema.chestDrops.totalQuantity})`,
    ))
    .returning();
  const drop = reserved[0];
  if (!drop) {
    const rows = await db.select().from(schema.chestDrops).where(eq(schema.chestDrops.id, dropId)).limit(1);
    const existing = rows[0];
    if (!existing) throw new Error("Esse baú não existe mais.");
    if (existing.endedAt !== 0) throw new Error("O dono encerrou esse baú.");
    if (existing.expiresAt <= now) throw new Error("Esse baú já saiu do ar.");
    throw new Error("Os baús acabaram — outros jogadores pegaram primeiro.");
  }
  const releaseReservation = async () => {
    await db
      .update(schema.chestDrops)
      .set({ claimedCount: sql`${schema.chestDrops.claimedCount} - 1` })
      .where(and(eq(schema.chestDrops.id, dropId), sql`${schema.chestDrops.claimedCount} > 0`));
  };
  try {
    await db.insert(schema.chestDropClaims).values({
      dropId, profileId: profile.id, claimedAt: now,
    });
  } catch {
    await releaseReservation();
    throw new Error("Você já pegou esse baú.");
  }
  try {
    return await deliverDropReward(ctx, profile, drop);
  } catch (e) {
    await db.delete(schema.chestDropClaims).where(and(
      eq(schema.chestDropClaims.dropId, dropId),
      eq(schema.chestDropClaims.profileId, profile.id),
    )).catch(() => {});
    await releaseReservation();
    throw e;
  }
}

/** Credits a paid order exactly once: the atomic claim flips
 * aguardando_pagamento → pago and only the winning call credits
 * (diamantes/moedas on the profile + ledger line, or the Elite Pass).
 * Shared by the manual Admin confirmation and the automatic InfinitePay
 * confirmation, so both paths pay exactly the same way. */
async function creditPaidOrder(ctx: Ctx, order: PurchaseOrderRow): Promise<void> {
  const db = ctx.db<typeof schema>();
  const won = await db
    .update(schema.purchaseOrders)
    .set({ status: "pago" })
    .where(
      and(
        eq(schema.purchaseOrders.id, order.id),
        eq(schema.purchaseOrders.status, "aguardando_pagamento"),
      ),
    )
    .returning({ id: schema.purchaseOrders.id });
  if (won.length === 0) throw new Error("Este pedido já foi confirmado ou cancelado.");
  try {
    // v4.9: pedido PAGO credita mesmo com a conta banida (dinheiro
    // real confirmado; o ban continua bloqueando o uso nas ações do
    // jogador). loadProfileRaw só recusa perfil inexistente/apagado.
    const profile = await loadProfileRaw(ctx, order.profileId);
    if (order.kind === "vip") {
      // Reserva idempotente ANTES de estender o VIP: retry após falha
      // parcial encontra a reserva e não estende o período de novo.
      const reserved = await reserveLedgerStep(
        ctx, profile.id, 0, `Recarga: ${order.title}`, profile.gems, "gems",
        `order:${order.id}:vip`,
      );
      if (reserved) {
        const vipUntilBefore = profile.vipUntil ?? 0;
        try {
          await grantVip(ctx, profile.id, await getPremiumConfig(ctx), { allowBanned: true });
        } catch (e) {
          // Se o vipUntil comprovadamente não mudou, a entrega não
          // aconteceu: libera a reserva para o retry entregar. Se
          // mudou, a entrega caiu e a reserva fica (sem duplicar).
          const now = await loadProfileRaw(ctx, profile.id).catch(() => null);
          if (now && (now.vipUntil ?? 0) === vipUntilBefore) {
            await releaseLedgerStep(ctx, `order:${order.id}:vip`);
          }
          throw e;
        }
      }
    } else if (order.kind === "pacote-iniciante") {
      await grantStarterPack(ctx, profile.id, await getPremiumConfig(ctx));
    } else if (order.kind === "passe-elite") {
      const pass = await loadPass(ctx, profile.id);
      await db
        .update(schema.passProgress)
        .set({ eliteOwned: 1 })
        .where(eq(schema.passProgress.id, pass.id));
    } else {
      // v4.9: cada moeda é uma etapa com reserva no ledger ANTES do
      // crédito — falha parcial (gemas caíram, moedas não) + retry
      // completa só o que falta, nunca duplica a perna já creditada.
      if (order.gems > 0) {
        await creditWithLedgerReserve(
          ctx, profile.id, order.gems, `Recarga: ${order.title}`, "gems",
          `order:${order.id}:gems`, profile.gems,
        );
      }
      if (order.coins > 0) {
        await creditWithLedgerReserve(
          ctx, profile.id, order.coins, `Recarga: ${order.title}`, "coins",
          `order:${order.id}:coins`, profile.coins,
        );
      }
    }
  } catch (e) {
    // the credit failed after the claim: reopen the order so it can be
    // retried (CAS: só reabre se ainda estiver "pago" desta chamada).
    // As etapas já reservadas no ledger não duplicam no retry.
    await db
      .update(schema.purchaseOrders)
      .set({ status: "aguardando_pagamento" })
      .where(
        and(
          eq(schema.purchaseOrders.id, order.id),
          eq(schema.purchaseOrders.status, "pago"),
        ),
      )
      .catch(() => {});
    throw e;
  }
}

/** Verifies one order at InfinitePay via payment_check (through the
 * privileged handler, which holds the API key) and credits it when —
 * and only when — the API answers paid with the order's exact amount.
 * Returns what happened; API problems are reported, never credited. */
async function verifyAndCreditOrder(
  ctx: Ctx,
  order: PurchaseOrderRow,
): Promise<{ status: string; credited: boolean; message: string }> {
  if (order.status === "pago") {
    return { status: "pago", credited: false, message: "Este pedido já foi pago e creditado." };
  }
  if (order.status === "cancelado") {
    return { status: "cancelado", credited: false, message: "Este pedido está cancelado." };
  }
  if (!order.orderNsu) {
    return {
      status: order.status,
      credited: false,
      message:
        "Este pedido foi criado com o link manual de pagamento, que não confirma sozinho — a entrega é feita pela confirmação no Painel Admin.",
    };
  }
  const config = await getInfinitePayConfig(ctx);
  let check = await ctx.executePrivileged(Privileged.infinitePayCheckPayment, {
    handle: config.handle,
    orderNsu: order.orderNsu,
    transactionNsu: order.transactionNsu,
    slug: "",
  });
  // G8 (v3.0): se um transactionNsu envenenado por webhook antigo
  // estiver gravado, o payment_check com ele pode não achar o
  // pagamento. Sem confirmação, tenta de novo SEM o transactionNsu
  // (só order_nsu) — o valor autenticado da resposta sobrescreve o
  // gravado mais abaixo quando o pagamento confirma.
  if (check.ok && !check.paid && order.transactionNsu) {
    const retry = await ctx.executePrivileged(Privileged.infinitePayCheckPayment, {
      handle: config.handle,
      orderNsu: order.orderNsu,
      transactionNsu: "",
      slug: "",
    });
    if (retry.ok && retry.paid) check = retry;
  }
  if (!check.ok) {
    return {
      status: order.status,
      credited: false,
      message:
        check.error === "not-configured"
          ? "A confirmação automática ainda não está ligada no servidor (falta a chave da API da InfinitePay no ambiente). O dono pode confirmar o pedido manualmente no Painel Admin."
          : "Não foi possível consultar a InfinitePay agora. Tente de novo em instantes — nada foi creditado.",
    };
  }
  if (!check.paid) {
    return {
      status: order.status,
      credited: false,
      message: "Pagamento ainda não confirmado pela InfinitePay. Se você acabou de pagar, aguarde um pouco e verifique de novo.",
    };
  }
  // v4.9: valor EXATO e não nulo é obrigatório para creditar. Antes,
  // amountCents null (resposta sem paid_amount/amount) passava direto
  // e creditava sem conferir o valor pago.
  if (check.amountCents == null || check.amountCents !== order.amountCents) {
    await logSecurityEvent(
      ctx,
      order.profileId,
      "pagamento_valor_divergente",
      `Pedido #${order.id}: payment_check confirmou ${check.amountCents ?? "valor ausente"}, mas o pedido é de ${order.amountCents} centavos. Nada creditado.`,
    );
    return {
      status: order.status,
      credited: false,
      message:
        check.amountCents == null
          ? "A InfinitePay confirmou o pagamento sem informar o valor — nada foi creditado por segurança. Tente verificar de novo em instantes ou fale com o suporte do jogo."
          : "O valor confirmado pela InfinitePay é diferente do valor do pedido — nada foi creditado. Fale com o suporte do jogo.",
    };
  }
  const db = ctx.db<typeof schema>();
  if (check.transactionNsu || check.captureMethod) {
    await db
      .update(schema.purchaseOrders)
      .set({
        transactionNsu: check.transactionNsu || order.transactionNsu,
        captureMethod: check.captureMethod || order.captureMethod,
      })
      .where(eq(schema.purchaseOrders.id, order.id));
  }
  await creditPaidOrder(ctx, order);
  ctx.invalidateQueries();
  return { status: "pago", credited: true, message: "Pagamento confirmado — seu pacote já foi creditado!" };
}

// ----------------------------------------------------- matchmaking online --
// Versão 2.14: a real queue on the server. A player joins for a mode and
// the server pairs two WAITING players of the same mode whose levels are
// at most MATCH_LEVEL_WINDOW apart — never wider, the search simply keeps
// waiting. A queue row is only a candidate while its heartbeat
// (updated_at, refreshed by pollMatchmaking) is fresher than
// QUEUE_FRESH_MS, so a player who closed the app stops being paired
// within a minute and a half.
const MATCH_LEVEL_WINDOW = 10;
const QUEUE_FRESH_MS = 90_000;

/** Janela de nível da fila (Versão 2.48): começa em ±10 e ALARGA
 * com o tempo de espera — com poucos jogadores online, dois na fila
 * ao mesmo tempo têm que se encontrar de verdade, mesmo com níveis
 * distantes: 20 s esperando → ±20; 45 s → qualquer nível. */
export function matchLevelWindow(waitMs: number): number {
  if (waitMs >= 45_000) return Number.POSITIVE_INFINITY;
  if (waitMs >= 20_000) return 20;
  return MATCH_LEVEL_WINDOW;
}

type QueueRow = typeof schema.matchmakingQueue.$inferSelect;

const matchmakingResponse = z.object({
  status: z.enum(["idle", "waiting", "matched"]),
  sessionId: z.number().nullable(),
  level: z.number(),
  minLevel: z.number(),
  maxLevel: z.number(),
  opponent: z
    .object({
      profileId: z.number(),
      name: z.string(),
      avatar: z.string(),
      level: z.number(),
      photoUrl: z.string(),
      badgeRole: badgeRoleSchema,
      // v5.0 (versus): taco equipado, liga e retrospecto do adversário
      // para a tela "adversário encontrado" antes de entrar na mesa.
      equippedCue: z.string(),
      leagueDivision: z.number(),
      leaguePoints: z.number(),
      wins: z.number(),
      matches: z.number(),
    })
    .nullable(),
});

/** If the profile is paired, free its partner back to "waiting". */
async function freeQueuePartner(ctx: Ctx, profileId: number) {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.matchmakingQueue)
    .where(eq(schema.matchmakingQueue.profileId, profileId))
    .limit(1);
  const mine = rows[0];
  if (mine && mine.status === "matched" && mine.opponentProfileId != null) {
    await db
      .update(schema.matchmakingQueue)
      .set({ status: "waiting", opponentProfileId: null, updatedAt: new Date() })
      .where(
        and(
          eq(schema.matchmakingQueue.profileId, mine.opponentProfileId),
          eq(schema.matchmakingQueue.status, "matched"),
        ),
      );
  }
}

/** Try to pair one waiting row with the longest-waiting compatible
 * candidate. Both claims are conditional updates, so two players joining
 * at the same moment cannot both claim the same partner: the loser of
 * the race simply stays waiting. Returns the (possibly updated) row. */
async function tryPairQueue(ctx: Ctx, mine: QueueRow): Promise<QueueRow | null> {
  if (mine.status !== "waiting") return null;
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  const freshAfter = now - QUEUE_FRESH_MS;
  const candidates = await db
    .select()
    .from(schema.matchmakingQueue)
    .where(
      and(
        eq(schema.matchmakingQueue.mode, mine.mode),
        eq(schema.matchmakingQueue.status, "waiting"),
      ),
    )
    .orderBy(schema.matchmakingQueue.id);
  // Versão 2.48: a janela de nível alarga com o tempo de espera dos
  // dois lados — vale a maior das duas (quem espera há mais tempo
  // aceita mais diferença). A fila só casa quem está com o heartbeat
  // fresco (poll a cada 1,5 s); quem fechou o app sai em 90 s.
  // Versão 2.48 (aposta): o par só forma se os DOIS tiverem saldo
  // para a aposta do par (menor nível) — candidato sem saldo é
  // pulado, não emparelhado.
  const myWindow = matchLevelWindow(now - mine.createdAt.getTime());
  const myCoins = (await loadProfile(ctx, mine.profileId)).coins;
  let partner: QueueRow | null = null;
  for (const c of candidates) {
    if (c.profileId === mine.profileId) continue;
    if (c.updatedAt.getTime() < freshAfter) continue;
    const candWindow = matchLevelWindow(now - c.createdAt.getTime());
    if (Math.abs(c.level - mine.level) > Math.max(myWindow, candWindow)) continue;
    const stake = wagerStakeForLevel(Math.min(c.level, mine.level));
    if (myCoins < stake) continue;
    if (!(await canAffordWager(ctx, c.profileId, stake))) continue;
    partner = c;
    break;
  }
  if (!partner) return null;
  const claimed = await db
    .update(schema.matchmakingQueue)
    .set({ status: "matched", opponentProfileId: mine.profileId, updatedAt: new Date() })
    .where(
      and(
        eq(schema.matchmakingQueue.id, partner.id),
        eq(schema.matchmakingQueue.status, "waiting"),
      ),
    )
    .returning();
  if (claimed.length === 0) return null;
  const mineClaimed = await db
    .update(schema.matchmakingQueue)
    .set({ status: "matched", opponentProfileId: partner.profileId, updatedAt: new Date() })
    .where(
      and(
        eq(schema.matchmakingQueue.id, mine.id),
        eq(schema.matchmakingQueue.status, "waiting"),
      ),
    )
    .returning();
  if (mineClaimed.length === 0) {
    // lost the race for my own row (a simultaneous join paired me with
    // someone else): release the partner back to waiting if they were
    // paired with me, and report my current row as-is
    await db
      .update(schema.matchmakingQueue)
      .set({ status: "waiting", opponentProfileId: null, updatedAt: new Date() })
      .where(
        and(
          eq(schema.matchmakingQueue.id, partner.id),
          eq(schema.matchmakingQueue.opponentProfileId, mine.profileId),
        ),
      );
    const rows = await db
      .select()
      .from(schema.matchmakingQueue)
      .where(eq(schema.matchmakingQueue.id, mine.id))
      .limit(1);
    return rows[0] ?? null;
  }
  // Versão 2.45 (ao vivo): o par formado ganha a sessão da partida —
  // quem esperava mais tempo (partner) sai com a bola. Versão 2.48:
  // se a criação falhar (ex.: saldo insuficiente), o par é desfeito
  // para os dois voltarem a procurar — sem sessão não há partida.
  try {
    // A1: entrar nesta partida abandona qualquer outra sessão ativa
    // dos dois (liquida a aposta antiga para quem ficou) — sem
    // sessão órfã por trás do par novo.
    const pairKey = livePairKey(mine.profileId, partner.profileId, mine.mode);
    await settleOtherLiveSessions(ctx, mine.profileId, { exceptPairKey: pairKey });
    await settleOtherLiveSessions(ctx, partner.profileId, { exceptPairKey: pairKey });
    await createLiveSessionForPair(ctx, mine.profileId, partner.profileId, mine.mode, partner.profileId);
  } catch (e) {
    console.error(
      "[gg-bilhar] não consegui criar a sessão ao vivo do par:",
      e instanceof Error ? e.message : String(e),
    );
    await db
      .update(schema.matchmakingQueue)
      .set({ status: "waiting", opponentProfileId: null, updatedAt: new Date() })
      .where(eq(schema.matchmakingQueue.id, partner.id));
    await db
      .update(schema.matchmakingQueue)
      .set({ status: "waiting", opponentProfileId: null, updatedAt: new Date() })
      .where(eq(schema.matchmakingQueue.id, mine.id));
    return null;
  }
  return mineClaimed[0] ?? null;
}

/** Shape a queue row into the matchmaking response, resolving the
 * opponent's public identity when paired. */
async function matchmakingState(
  ctx: Ctx,
  row: QueueRow,
): Promise<z.infer<typeof matchmakingResponse>> {
  const db = ctx.db<typeof schema>();
  let opponent: z.infer<typeof matchmakingResponse>["opponent"] = null;
  if (row.status === "matched" && row.opponentProfileId != null) {
    const prof = await db
      .select()
      .from(schema.profiles)
      .where(eq(schema.profiles.id, row.opponentProfileId))
      .limit(1);
    const p = prof[0];
    if (p) {
      opponent = {
        profileId: p.id,
        name: p.name,
        avatar: p.avatar,
        level: p.level,
        photoUrl: await photoUrlFor(ctx, p),
        badgeRole: await badgeRoleOf(ctx, p),
        equippedCue: p.equippedCue,
        leagueDivision: leagueDivisionOf(p.leaguePoints ?? 0, await getLeagueConfig(ctx)),
        leaguePoints: p.leaguePoints ?? 0,
        wins: p.wins,
        matches: p.matches,
      };
    }
  }
  let sessionId: number | null = null;
  if (row.status === "matched" && row.opponentProfileId) {
    const live = await findActiveLiveSessionForPair(ctx, row.profileId, row.opponentProfileId, row.mode);
    sessionId = live?.id ?? null;
  }
  // Versão 2.48: a faixa mostrada na tela acompanha a janela real
  // (que alarga com o tempo de espera).
  const window = matchLevelWindow(Date.now() - row.createdAt.getTime());
  return {
    status: row.status,
    sessionId,
    level: row.level,
    minLevel: window === Number.POSITIVE_INFINITY ? 1 : Math.max(1, row.level - window),
    maxLevel: window === Number.POSITIVE_INFINITY ? 999 : row.level + window,
    opponent,
  };
}

// ------------------------------------------------------ convites de amigo --
// Versão 2.15: a direct friend invite. The inviter gets a short code to
// share; the friend opens Jogar Online, types the code and accepts —
// which pairs the two in the matchmaking queue as matched with each
// other, IGNORING the ±10 level window on purpose (a friend invite is
// not a public search). The inviter's screen polls getInvite and sees
// the guest the moment they accept. Codes live for 30 minutes.
const INVITE_TTL_MS = 30 * 60_000;
const INVITE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

const invitePerson = z.object({
  profileId: z.number(),
  name: z.string(),
  avatar: z.string(),
  level: z.number(),
  photoUrl: z.string(),
  badgeRole: badgeRoleSchema,
  // v5.0 (versus): mesmos dados da tela de adversário no convite.
  equippedCue: z.string(),
  leagueDivision: z.number(),
  leaguePoints: z.number(),
  wins: z.number(),
  matches: z.number(),
});

const inviteResponse = z.object({
  status: z.enum(["waiting", "accepted", "expired", "cancelled", "not_found"]),
  code: z.string(),
  mode: z.enum(["8ball", "9ball"]).nullable(),
  expiresAt: z.number(),
  inviter: invitePerson.nullable(),
  guest: invitePerson.nullable(),
});

type InviteRow = typeof schema.gameInvites.$inferSelect;

async function publicPerson(
  ctx: Ctx,
  profileId: number | null,
): Promise<z.infer<typeof invitePerson> | null> {
  if (profileId == null) return null;
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.id, profileId))
    .limit(1);
  const p = rows[0];
  if (!p) return null;
  return {
    profileId: p.id,
    name: p.name,
    avatar: p.avatar,
    level: p.level,
    photoUrl: await photoUrlFor(ctx, p),
    badgeRole: await badgeRoleOf(ctx, p),
    equippedCue: p.equippedCue,
    leagueDivision: leagueDivisionOf(p.leaguePoints ?? 0, await getLeagueConfig(ctx)),
    leaguePoints: p.leaguePoints ?? 0,
    wins: p.wins,
    matches: p.matches,
  };
}

/** Shape an invite row into the response, flipping a stale waiting
 * invite to "expired" lazily (and persisting that flip once). */
async function inviteState(
  ctx: Ctx,
  row: InviteRow,
): Promise<z.infer<typeof inviteResponse>> {
  const db = ctx.db<typeof schema>();
  let status = row.status;
  if (status === "waiting" && row.expiresAt <= Date.now()) {
    status = "expired";
    await db
      .update(schema.gameInvites)
      .set({ status: "expired" })
      .where(
        and(
          eq(schema.gameInvites.id, row.id),
          eq(schema.gameInvites.status, "waiting"),
        ),
      );
  }
  return {
    status,
    code: row.code,
    mode: row.mode,
    expiresAt: row.expiresAt,
    inviter: await publicPerson(ctx, row.inviterProfileId),
    guest: await publicPerson(ctx, row.guestProfileId),
  };
}

async function loadInviteByCode(ctx: Ctx, code: string): Promise<InviteRow | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.gameInvites)
    .where(eq(schema.gameInvites.code, code))
    .limit(1);
  return rows[0] ?? null;
}

const cueStatsSchema = z.object({
  precisao: z.number().int().min(0).max(100),
  forca: z.number().int().min(0).max(100),
  efeito: z.number().int().min(0).max(100),
  controle: z.number().int().min(0).max(100),
  sorte: z.number().int().min(0).max(100).optional(),
});

const abilitySchema = z.object({
  kind: z.enum([
    "mira-firme",
    "tacada-ouro",
    "mira-neon",
    "efeito-perfeito",
    "corte-luz",
    "assinatura-ouro",
    "furia-dragao",
    "chama-tripla",
    "sorte-aipo",
    "renascimento-fenix",
  ]),
  name: z.string().trim().min(1).max(60),
  desc: z.string().max(300),
  uses: z.number().int().min(1).max(9),
  cooldownSec: z.number().int().min(0).max(300),
  durationSec: z.number().int().min(0).max(60).optional(),
  powerMult: z.number().min(1).max(3).optional(),
  spinMult: z.number().min(1).max(5).optional(),
  color: z.string().min(1).max(30),
});

const shopItemSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9-]+$/, "Use apenas letras minúsculas, números e hífens no id."),
  name: z.string().trim().min(1).max(60),
  category: z.enum(["tacos", "mesas", "avatares", "efeitos", "molduras", "peles", "bolas", "fotos"]),
  rarity: z.enum(["comum", "raro", "epico", "lendario"]),
  price: z.number().int().min(0).max(1000000),
  blurb: z.string().max(400),
  stats: cueStatsSchema.optional(),
  ability: abilitySchema.optional(),
  rank: z.enum(["S", "A", "B", "C"]).optional(),
  currency: z.literal("gems").optional(),
  eventOnly: z.boolean().optional(),
  rewardOnly: z.boolean().optional(),
  passOnly: z.boolean().optional(),
  fragmentOnly: z.boolean().optional(),
  fragmentCost: z.number().int().min(1).max(100000).optional(),
  cueColors: z
    .object({
      shaft: z.string().min(1).max(30),
      wrap: z.string().min(1).max(30),
      tip: z.string().min(1).max(30),
    })
    .optional(),
  cueGlow: z.string().min(1).max(30).optional(),
  cueShape: z
    .enum([
      "trident", "glove", "umbrella", "rocket", "racket", "celery", "saber", "pen", "dragon", "ice", "prism",
      "inferno", "frostbite", "thunder", "phantom", "dragonking", "phoenix", "divine", "venom", "skullbat", "gohanstaff", "bloodmoon", "arcane", "ocean", "diamond", "reindeer", "broom", "rocketship", "katana", "blackanime", "fragmento",
    ])
    .optional(),
  cueDesign: z
    .enum([
      "wood", "carbon-pro", "gold-engraved", "silver-engraved", "red-flames", "neon-circuit", "crystal", "legend", "elite",
      "trident-regal", "dragon-scales", "pen-gold", "saber-energy", "rocket-art", "glove-art", "umbrella-art", "racket-art", "celery-art",
      "lava", "ice-crystal", "lightning", "phantom-art", "dragonking-art", "phoenix-art", "divine-art", "venom-art", "dragon-stars", "bloodmoon-art", "arcane-art", "ocean-art", "diamond-art", "ice-eternal",
      "aurora-art", "eclipse-art", "prism-art", "christmas-art", "broom-art", "rocketship-art", "katana-art", "coroa-gg-art", "madeira-nobre-art", "carnaval-art",
    ])
    .optional(),
  felt: z.string().min(1).max(30).optional(),
  rail: z.string().min(1).max(30).optional(),
  avatarKey: z.string().min(1).max(40).optional(),
  fxColor: z.string().max(30).optional(),
  frameCss: z.string().max(60).optional(),
  // moldura com coroa (Moldura Dourada da Coroa): o AvatarBadge desenha
  // a coroinha dourada sobre o anel quando equipada
  crown: z.boolean().optional(),
  // conjuntos de bolas: mapa de cores 1–15 (chaves chegam como string
  // no JSON) + cor do disco do número
  ballColors: z.record(z.string(), z.string().min(1).max(30)).optional(),
  ballDisc: z.string().min(1).max(30).optional(),
  // conjunto com halo/rastro neon (Bolas Neon) — sem isto um override
  // do Admin apagava o efeito ao salvar o item
  ballGlow: z.boolean().optional(),
  // Evento de Natal (Versão 2.72): selo "Natal" no card da loja,
  // guirlanda na moldura e feltro natalino da Mesa Natalina
  christmas: z.boolean().optional(),
  carnival: z.boolean().optional(),
  feltPattern: z.enum(["natal", "gg", "verde-ouro", "azul-diamante", "vermelha-fogo"]).optional(),
  modelKey: z.enum(["saiyanicon", "gemframe"]).optional(),
  // arte desenhada da moldura (pente fino B-A5): sem isto, salvar a
  // moldura no Admin apagava o anel de diamantes/medalha/neon dela
  frameArt: z
    .enum(["none", "neon", "elite", "gold", "crown", "diamond", "prism", "gems", "medal", "christmas", "vip", "neon-gg"])
    .optional(),
});

type ShopItemData = z.infer<typeof shopItemSchema>;

const CATEGORY_SLOT: Record<ShopItemData["category"], PriceDef["slot"]> = {
  tacos: "cue",
  peles: "cue",
  mesas: "table",
  avatares: "avatar",
  efeitos: "effect",
  molduras: "frame",
  bolas: "balls",
  fotos: "avatar",
};

// The price/slot definition the shop actually uses for an item: the admin's
// override when one exists, the built-in table otherwise. Returns null when
// the admin removed the item from the shop.
async function resolveItemDef(ctx: Ctx, itemId: string): Promise<PriceDef | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.itemOverrides)
    .where(eq(schema.itemOverrides.itemId, itemId))
    .limit(1);
  const row = rows[0];
  if (row) {
    if (row.removed === 1 || !row.data) return null;
    const item = JSON.parse(row.data) as ShopItemData;
    return {
      price: item.price,
      slot: CATEGORY_SLOT[item.category],
      currency: item.currency,
      eventOnly: item.eventOnly,
      rewardOnly: item.rewardOnly,
      passOnly: item.passOnly,
      // Fotos travadas (Versão 2.59): um override do Admin nunca
      // destrava uma foto do jogo — o locked embutido sobrevive.
      locked: ITEM_PRICES[itemId]?.locked,
      // Fotos com requisito (Versão 2.60): o requisito embutido também
      // sobrevive ao override — o Admin não consegue liberar uma foto
      // de vitória/moderador/dono editando o item.
      unlockOnlineWins: ITEM_PRICES[itemId]?.unlockOnlineWins,
      staffOnly: ITEM_PRICES[itemId]?.staffOnly,
      ownerOnly: ITEM_PRICES[itemId]?.ownerOnly,
      // v3.2: taco de fragmentos nunca vira vendável por override.
      fragmentOnly: ITEM_PRICES[itemId]?.fragmentOnly,
    };
  }
  return ITEM_PRICES[itemId] ?? null;
}

function xpForNextLevel(level: number): number {
  return level * 400;
}

/** Dia do jogador em America/Sao_Paulo (UTC-3 fixo, sem horário de
 * verão): missões diárias, sequência de login e rodada grátis viram
 * à meia-noite de Brasília, igual ao presente do evento — antes era
 * UTC e tudo resetava às 21h de Brasília, contra o texto da tela
 * ("renovam à meia-noite"). Transição: quem coletou na véspera pelo
 * relógio antigo (data UTC) pode ter lastDaily um dia à frente do dia
 * de Brasília nas primeiras horas; streakAfter/dailyStreakView tratam
 * "amanhã" como já coletado sem zerar a sequência (ver abaixo). */
export function brasiliaDayKey(nowMs: number = Date.now()): string {
  return new Date(nowMs - 3 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function todayKey(nowMs: number = Date.now()): string {
  return brasiliaDayKey(nowMs);
}

export function yesterdayKey(nowMs: number = Date.now()): string {
  return brasiliaDayKey(nowMs - 24 * 60 * 60 * 1000);
}

/** Amanhã em Brasília — só para a transição do relógio antigo (UTC). */
function tomorrowKey(nowMs: number = Date.now()): string {
  return brasiliaDayKey(nowMs + 24 * 60 * 60 * 1000);
}

// ------------------------------------------------- sequência de login ----
// Versão 2.64 — Sequência de Login Diária: cada dia consecutivo que o
// jogador coleta a recompensa diária aumenta a sequência; faltar um dia
// zera. A recompensa escala num ciclo de 7 dias (dia 7 paga bônus em
// diamantes). Os valores são multiplicadores sobre a recompensa base do
// dia 1 (configuração "dailyReward" do Admin, padrão 250): com a base
// padrão os valores são exatamente 250/300/400/500/600/750/1000.
// A data NUNCA vem do cliente: tudo é calculado no servidor a partir
// de last_daily (a data da última coleta) e de login_streak.
const DAILY_STREAK_MULT = [1, 1.2, 1.6, 2, 2.4, 3, 4];
const DAILY_STREAK_GEMS_DAY7 = 10;

export function streakDay(streak: number): number {
  return ((streak - 1) % 7) + 1;
}

export function streakReward(base: number, streak: number): { day: number; coins: number; gems: number } {
  const day = streakDay(streak);
  return {
    day,
    coins: Math.round(base * DAILY_STREAK_MULT[day - 1]!),
    gems: day === 7 ? DAILY_STREAK_GEMS_DAY7 : 0,
  };
}

/** Sequência resultante de um claim hoje, a partir da última coleta. */
export function streakAfter(lastDaily: string, streak: number, nowMs: number = Date.now()): number {
  if (lastDaily === todayKey(nowMs)) return streak;
  if (lastDaily === yesterdayKey(nowMs)) return streak + 1;
  // Transição UTC→Brasília: coleta feita entre 21h e 24h de Brasília
  // pelo relógio antigo gravou a data UTC (um dia à frente). Quando o
  // dia de Brasília alcança essa data ela vira "hoje"; no dia
  // seguinte é "ontem" e a sequência continua — nunca zera por isso.
  if (lastDaily === tomorrowKey(nowMs)) return streak;
  return 1;
}

/** Visão da sequência para a tela inicial: a sequência atual (0 quando
 * o jogador faltou um dia e ainda não coletou hoje), se pode coletar
 * hoje e qual é a próxima recompensa do ciclo. */
export function dailyStreakView(
  lastDaily: string,
  streak: number,
  base: number,
): {
  streak: number;
  canClaim: boolean;
  nextDay: number;
  nextCoins: number;
  nextGems: number;
  track: Array<{ day: number; coins: number; gems: number }>;
} {
  const collectedToday = lastDaily === todayKey() || lastDaily === tomorrowKey();
  const current = collectedToday || lastDaily === yesterdayKey() ? streak : 0;
  const next = streakReward(base, current + 1);
  // A trilha do ciclo: os 7 valores do ciclo, sempre a partir do dia 1,
  // para a tela inicial mostrar o que vem pela frente.
  const track = [1, 2, 3, 4, 5, 6, 7].map((day) => { const r = streakReward(base, day); return { day, coins: r.coins, gems: r.gems }; });
  return { streak: current, canClaim: !collectedToday, nextDay: next.day, nextCoins: next.coins, nextGems: next.gems, track };
}

// ---------------------------------------------------------------- Liga GG --
// Versão 2.66: escada de divisões por temporada de 30 dias, no mesmo
// espírito da tela de liga que o dono mandou de referência (tênis),
// mas limpa e nas cores do GG. Só partida ONLINE alimenta a liga —
// vitória contra a IA (ou local) não soma, igual ao Rank Global.
// Vitória +10 pontos, derrota -3 (mínimo 0). A divisão dá um bônus
// em moedas por vitória online, pago pelo servidor junto com as
// moedas da vitória. No fim da temporada o jogador recebe o prêmio
// da divisão que alcançou e os pontos zeram — a liquidação é
// preguiçosa (no getLeague/getState e no próximo resultado online),
// nunca por cron, e a trava é a atualização condicional por
// temporada: só o primeiro chamador liquida e paga o prêmio.

// Versão 2.67: a temporada passou de 7 para 30 dias. O epoch NÃO é
// o início da temporada 0 "redondo": ele é o fim da temporada -1,
// que começou em 2026-12-07 com 7 dias e foi estendida para 30 dias
// sem trocar o id nem zerar os pontos de ninguém — 2026-12-07 +
// 30 dias = 2027-01-06. Por isso o fim da temporada atual é
// 2027-01-06 00:00 UTC (terça-feira 2027-01-05 21:00 em Brasília) e
// as próximas temporadas duram 30 dias cada.
const LEAGUE_SEASON_MS = 30 * 24 * 60 * 60 * 1000;
// Quarta-feira 2027-01-06 00:00 UTC: fim da temporada -1 (a atual)
// e início da temporada 0.
const LEAGUE_EPOCH_MS = Date.UTC(2027, 0, 6);
const LEAGUE_WIN_POINTS = 10;
/** Sentinela "perfil nunca tocado pela liga" (M13, v3.0): fora do
 * intervalo de temporadas reais (-1, 0, 1, ...). Default da coluna
 * desde a migration 0020; a primeira leitura só carimba a temporada
 * atual, sem prêmio. */
export const LEAGUE_UNTOUCHED_SEASON = -999;
const LEAGUE_LOSS_POINTS = 3;

const leagueDivisionSchema = z.object({
  points: z.number().int().min(0).max(100000),
  bonusPct: z.number().int().min(0).max(500),
  prizeCoins: z.number().int().min(0).max(1000000),
  prizeGems: z.number().int().min(0).max(10000),
});
const leagueConfigSchema = z.object({
  divisions: z.array(leagueDivisionSchema).length(8),
});
type LeagueConfig = z.infer<typeof leagueConfigSchema>;

const DEFAULT_LEAGUE_CONFIG: LeagueConfig = {
  divisions: [
    { points: 0, bonusPct: 0, prizeCoins: 100, prizeGems: 0 },
    { points: 20, bonusPct: 10, prizeCoins: 300, prizeGems: 0 },
    { points: 50, bonusPct: 20, prizeCoins: 600, prizeGems: 5 },
    { points: 90, bonusPct: 30, prizeCoins: 1000, prizeGems: 10 },
    { points: 140, bonusPct: 40, prizeCoins: 1500, prizeGems: 15 },
    { points: 200, bonusPct: 50, prizeCoins: 2500, prizeGems: 25 },
    { points: 280, bonusPct: 75, prizeCoins: 4000, prizeGems: 40 },
    { points: 400, bonusPct: 100, prizeCoins: 7000, prizeGems: 75 },
  ],
};

/** Nomes das divisões (a ordem é a mesma do config). */
const LEAGUE_DIVISION_NAMES = [
  "Iniciante",
  "Amador I",
  "Amador II",
  "Profissional I",
  "Profissional II",
  "Mestre I",
  "Mestre II",
  "Lenda GG",
] as const;

async function getLeagueConfig(ctx: Ctx): Promise<LeagueConfig> {
  const raw = await getTextSetting(ctx, "leagueConfig");
  if (!raw) return DEFAULT_LEAGUE_CONFIG;
  try {
    const parsed = leagueConfigSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {
    // documento corrompido volta para o padrão em vez de quebrar a liga
  }
  return DEFAULT_LEAGUE_CONFIG;
}

/** Id da temporada que contém o instante (períodos de 30 dias desde o epoch). */
export function leagueSeasonIdOf(nowMs: number): number {
  return Math.floor((nowMs - LEAGUE_EPOCH_MS) / LEAGUE_SEASON_MS);
}

/** Fim da temporada em epoch-ms (o instante em que a próxima começa). */
export function leagueSeasonEndsAt(seasonId: number): number {
  return LEAGUE_EPOCH_MS + (seasonId + 1) * LEAGUE_SEASON_MS;
}

/** Índice da divisão (0–7) para a quantidade de pontos. */
export function leagueDivisionOf(points: number, config: LeagueConfig): number {
  let div = 0;
  for (let i = 0; i < config.divisions.length; i++) {
    if (points >= (config.divisions[i]?.points ?? 0)) div = i;
  }
  return div;
}

/** Liquida a temporada anterior de um perfil, se ela já virou: paga o
 * prêmio da divisão alcançada e zera os pontos para a nova temporada.
 * A trava é a atualização condicional por temporada — só o primeiro
 * chamador vira a temporada e paga o prêmio; os outros relêem o perfil
 * já liquidado e não pagam nada. Primeira leitura (season 0) só
 * carimba a temporada atual, sem prêmio. */
async function settleLeagueSeason(ctx: Ctx, profile: ProfileRow): Promise<{
  settled: boolean;
  points: number;
  seasonId: number;
  division: number;
  prizeCoins: number;
  prizeGems: number;
  prizeDivision: number;
}> {
  const db = ctx.db<typeof schema>();
  const config = await getLeagueConfig(ctx);
  const current = leagueSeasonIdOf(Date.now());
  const oldSeason = profile.leagueSeasonId ?? LEAGUE_UNTOUCHED_SEASON;
  const pointsNow = profile.leaguePoints ?? 0;
  if (oldSeason === current) {
    return {
      settled: false,
      points: pointsNow,
      seasonId: current,
      division: leagueDivisionOf(pointsNow, config),
      prizeCoins: 0,
      prizeGems: 0,
      prizeDivision: 0,
    };
  }
  // M13 (v3.0): "nunca tocado" é a sentinela -999, NÃO a temporada 0
  // (que é real: 2027-01-06 a 2027-02-05). O 0 legado só é tratado
  // como intocado enquanto a temporada atual ainda é anterior à 0 —
  // depois disso, 0 é temporada de verdade e liquida com prêmio.
  if (oldSeason === LEAGUE_UNTOUCHED_SEASON || (oldSeason === 0 && current < 0)) {
    await db
      .update(schema.profiles)
      .set({ leagueSeasonId: current })
      .where(
        and(
          eq(schema.profiles.id, profile.id),
          eq(schema.profiles.leagueSeasonId, oldSeason),
        ),
      );
    return {
      settled: false,
      points: pointsNow,
      seasonId: current,
      division: leagueDivisionOf(pointsNow, config),
      prizeCoins: 0,
      prizeGems: 0,
      prizeDivision: 0,
    };
  }
  const oldDivision = leagueDivisionOf(pointsNow, config);
  const prize = config.divisions[oldDivision]!;
  const flipped = await db
    .update(schema.profiles)
    .set({
      leaguePoints: 0,
      leagueSeasonId: current,
      leagueBestDivision: sql`CASE WHEN ${schema.profiles.leagueBestDivision} > ${oldDivision} THEN ${schema.profiles.leagueBestDivision} ELSE ${oldDivision} END`,
    })
    .where(
      and(
        eq(schema.profiles.id, profile.id),
        eq(schema.profiles.leagueSeasonId, oldSeason),
      ),
    )
    .returning({ id: schema.profiles.id });
  if (!flipped[0]) {
    // Outro chamador liquidou primeiro — relê o perfil já virado.
    // raw: liquidação de temporada/partida vale mesmo banido (v4.9)
    const fresh = await loadProfileRaw(ctx, profile.id);
    const freshPoints = fresh.leaguePoints ?? 0;
    return {
      settled: false,
      points: freshPoints,
      seasonId: fresh.leagueSeasonId ?? current,
      division: leagueDivisionOf(freshPoints, config),
      prizeCoins: 0,
      prizeGems: 0,
      prizeDivision: 0,
    };
  }
  if (prize.prizeCoins > 0) {
    const after = await creditCoins(ctx, profile.id, prize.prizeCoins);
    await addLedger(ctx, profile.id, prize.prizeCoins, `Liga GG — prêmio da temporada (${LEAGUE_DIVISION_NAMES[oldDivision]})`, after ?? profile.coins + prize.prizeCoins, {
      currency: "coins",
      idempotencyKey: `league-season:${profile.id}:${oldSeason}`,
    });
  }
  if (prize.prizeGems > 0) {
    const after = await creditGems(ctx, profile.id, prize.prizeGems);
    await addLedger(ctx, profile.id, prize.prizeGems, `Liga GG — prêmio da temporada (${LEAGUE_DIVISION_NAMES[oldDivision]})`, after ?? profile.gems + prize.prizeGems, {
      currency: "gems",
      idempotencyKey: `league-season-gems:${profile.id}:${oldSeason}`,
    });
  }
  return {
    settled: true,
    points: 0,
    seasonId: current,
    division: 0,
    prizeCoins: prize.prizeCoins,
    prizeGems: prize.prizeGems,
    prizeDivision: oldDivision,
  };
}

/** Aplica o resultado de UMA partida online na liga: liquida a
 * temporada se ela virou, soma +10 na vitória ou -3 na derrota
 * (mínimo 0, por incremento atômico no banco) e devolve o bônus da
 * divisão que o jogador tinha ANTES desta partida. Chamado só de
 * applyMatchResult com origin "online" — o recordMatch e a sessão ao
 * vivo já impedem a mesma partida de ser aplicada duas vezes, e o
 * incremento atômico impede a perda de pontos em corrida. */
async function applyLeagueMatch(ctx: Ctx, profile: ProfileRow, won: boolean): Promise<{
  bonusPct: number;
  points: number;
  division: number;
  divisionBefore: number;
  settledPrize: { coins: number; gems: number; division: number } | null;
}> {
  const db = ctx.db<typeof schema>();
  const config = await getLeagueConfig(ctx);
  const settled = await settleLeagueSeason(ctx, profile);
  const divisionBefore = settled.division;
  const delta = won ? LEAGUE_WIN_POINTS : -LEAGUE_LOSS_POINTS;
  const updated = await db
    .update(schema.profiles)
    .set({
      leaguePoints: sql`CASE WHEN ${schema.profiles.leaguePoints} + ${delta} > 0 THEN ${schema.profiles.leaguePoints} + ${delta} ELSE 0 END`,
    })
    .where(eq(schema.profiles.id, profile.id))
    .returning({ leaguePoints: schema.profiles.leaguePoints });
  const points = updated[0]?.leaguePoints ?? Math.max(0, settled.points + delta);
  const division = leagueDivisionOf(points, config);
  if (division > (profile.leagueBestDivision ?? 0)) {
    await db
      .update(schema.profiles)
      .set({ leagueBestDivision: division })
      .where(
        and(
          eq(schema.profiles.id, profile.id),
          sql`${schema.profiles.leagueBestDivision} < ${division}`,
        ),
      );
  }
  return {
    bonusPct: config.divisions[divisionBefore]?.bonusPct ?? 0,
    points,
    division,
    divisionBefore,
    settledPrize: settled.settled
      ? { coins: settled.prizeCoins, gems: settled.prizeGems, division: settled.prizeDivision }
      : null,
  };
}

/** Visão da liga para o getState (tela inicial): pontos e divisão
 * atuais, fim da temporada e pontos para a próxima divisão. */
async function leagueView(ctx: Ctx, profile: ProfileRow): Promise<{
  points: number;
  division: number;
  bestDivision: number;
  seasonEndsAt: number;
  nextPoints: number | null;
}> {
  const config = await getLeagueConfig(ctx);
  const settled = await settleLeagueSeason(ctx, profile);
  const next = config.divisions[settled.division + 1];
  return {
    points: settled.points,
    division: settled.division,
    bestDivision: Math.max(profile.leagueBestDivision ?? 0, settled.division),
    seasonEndsAt: leagueSeasonEndsAt(settled.seasonId),
    nextPoints: next ? next.points : null,
  };
}

// ------------------------------------------------------- Evento de Natal --
// Versão 2.72: evento de tempo limitado (12/12 a 26/12/2026, horário
// de Brasília) com presente diário, 4 missões e itens temáticos na
// loja. Tudo autoritativo no servidor e SEM migration nova:
// - a configuração (ligar/desligar, datas, presente, missões) vive
//   como JSON em game_settings ("christmasConfig"), editável no
//   Admin, com o padrão embutido abaixo;
// - o progresso das missões reaproveita mission_progress com
//   periodKey "natal-2026";
// - o resgate (presente do dia e cada missão) é travado por um
//   marcador único em ad_claims (índice único profile+tier):
//   insert-first — só o primeiro resgate paga, replay/concurrente
//   bate no índice e é recusado. Nenhuma data vem do cliente: o dia
//   do presente é calculado no servidor em America/Sao_Paulo
//   (UTC-3 fixo, o Brasil não tem mais horário de verão).

const christmasMissionSchema = z.object({
  target: z.number().int().min(1).max(100000),
  rewardCoins: z.number().int().min(0).max(1000000),
  rewardGems: z.number().int().min(0).max(10000),
  itemId: z.string().min(1).max(60).optional(),
  // v3.2: fragmentos de taco como prêmio da missão do evento
  // (0/ausente = sem fragmento; fragmentCueId vazio = sorteio).
  rewardFragments: z.number().int().min(0).max(1000).optional(),
  fragmentCueId: z.string().min(1).max(60).optional(),
});
const christmasConfigSchema = z.object({
  enabled: z.boolean(),
  // epoch-ms; endsAt é EXCLUSIVO (o primeiro instante fora do evento)
  startsAt: z.number().int().min(0),
  endsAt: z.number().int().min(0),
  giftCoins: z.number().int().min(0).max(1000000),
  giftGems: z.number().int().min(0).max(10000),
  // dias do mês (Brasília) em que o presente também paga diamantes
  giftGemDays: z.array(z.number().int().min(1).max(31)).max(31),
  missions: z.array(christmasMissionSchema).length(4),
});
type ChristmasConfig = z.infer<typeof christmasConfigSchema>;

/** Ids fixos das 4 missões (a ordem é a do config). */
const CHRISTMAS_MISSION_IDS = [
  "natal-jogar",
  "natal-encaixapar",
  "natal-online",
  "natal-vencer",
] as const;
const CHRISTMAS_PERIOD = "natal-2026";

const DEFAULT_CHRISTMAS_CONFIG: ChristmasConfig = {
  enabled: true,
  // 12/12/2026 00:00 em Brasília (UTC-3) até 26/12/2026 23:59
  startsAt: Date.UTC(2026, 11, 12, 3, 0, 0),
  endsAt: Date.UTC(2026, 11, 27, 3, 0, 0),
  giftCoins: 400,
  giftGems: 5,
  giftGemDays: [24, 25, 26],
  missions: [
    { target: 5, rewardCoins: 600, rewardGems: 0 },
    { target: 25, rewardCoins: 900, rewardGems: 0 },
    { target: 3, rewardCoins: 0, rewardGems: 15 },
    { target: 10, rewardCoins: 1000, rewardGems: 0, itemId: "skin-rena-noel" },
  ],
};

async function getChristmasConfig(ctx: Ctx): Promise<ChristmasConfig> {
  const raw = await getTextSetting(ctx, "christmasConfig");
  if (!raw) return DEFAULT_CHRISTMAS_CONFIG;
  try {
    const parsed = christmasConfigSchema.safeParse(JSON.parse(raw));
    if (parsed.success) return parsed.data;
  } catch {
    // documento corrompido volta para o padrão em vez de quebrar o evento
  }
  return DEFAULT_CHRISTMAS_CONFIG;
}

// ------------------------------------------------- central de eventos --
// v2.79: a aba "Natal" do Admin virou "Evento" — central de eventos do
// dono. Vários eventos guardados como JSON em game_settings
// ("eventsConfig", sem migration), um deles ATIVO. O Natal atual é o
// evento "natal-2026" semeado da config antiga (christmasConfig) com
// o MESMO periodKey e os MESMOS marcadores de resgate — progresso e
// presentes já resgatados não se perdem nem duplicam. Tema "natal"
// tem neve/luzes e itens de Natal na loja; tema "padrao" usa o visual
// GG normal. Só o dono mexe (requireAdmin nas ações admin*Event*).
const gameEventSchema = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{1,40}$/),
  name: z.string().trim().min(2).max(60),
  nameEn: z.string().trim().min(2).max(60),
  theme: z.enum(["natal", "carnaval", "padrao"]),
  enabled: z.boolean(),
  startsAt: z.number().int().min(0),
  endsAt: z.number().int().min(0),
  giftCoins: z.number().int().min(0).max(1000000),
  giftGems: z.number().int().min(0).max(10000),
  giftGemDays: z.array(z.number().int().min(1).max(31)).max(31),
  missions: z.array(christmasMissionSchema).length(4),
});
type GameEvent = z.infer<typeof gameEventSchema>;
const eventsDocSchema = z.object({
  activeEventId: z.string().min(1).max(60),
  events: z.array(gameEventSchema).min(1).max(24),
});
type EventsDoc = z.infer<typeof eventsDocSchema>;

const NATAL_EVENT_ID = "natal-2026";
function natalEventFrom(config: ChristmasConfig): GameEvent {
  return {
    id: NATAL_EVENT_ID,
    name: "Evento de Natal GG",
    nameEn: "GG Christmas Event",
    theme: "natal",
    ...config,
  };
}
async function getEventsDoc(ctx: Ctx): Promise<EventsDoc> {
  const raw = await getTextSetting(ctx, "eventsConfig");
  if (raw) {
    try {
      const parsed = eventsDocSchema.safeParse(JSON.parse(raw));
      if (parsed.success) return parsed.data;
    } catch {
      // documento corrompido cai para a semente do Natal abaixo
    }
  }
  // primeira leitura: o Natal vira o evento ativo, intacto
  return { activeEventId: NATAL_EVENT_ID, events: [natalEventFrom(await getChristmasConfig(ctx))] };
}
async function saveEventsDoc(ctx: Ctx, doc: EventsDoc): Promise<EventsDoc> {
  await setTextSetting(ctx, "eventsConfig", JSON.stringify(doc));
  // mantém a config antiga do Natal em sincronia (compatibilidade)
  const natal = doc.events.find((e) => e.id === NATAL_EVENT_ID);
  if (natal) {
    const { id: _id, name: _name, nameEn: _nameEn, theme: _theme, ...config } = natal;
    await setTextSetting(ctx, "christmasConfig", JSON.stringify(config));
  }
  return doc;
}
function activeEventOf(doc: EventsDoc): GameEvent {
  return doc.events.find((e) => e.id === doc.activeEventId) ?? doc.events[0]!;
}
function eventActiveAt(event: GameEvent, nowMs: number): boolean {
  return event.enabled && nowMs >= event.startsAt && nowMs < event.endsAt;
}
/** v3.0 agendamento: o evento que o JOGADOR vê agora. O ativo manual
 * manda enquanto estiver na janela; fora dela, um evento ligado cuja
 * janela começou assume sozinho (o dono agenda Carnaval/Páscoa e não
 * precisa lembrar de trocar na véspera) e evento futuro nunca aparece
 * antes da hora. Sem nenhum na janela, devolve o ativo manual com
 * active=false (banner some, tela diz que acabou). Empate de janelas:
 * o ativo manual ganha; senão o que começou por último. */
export function effectiveEventOf(doc: EventsDoc, nowMs: number): GameEvent {
  const manual = activeEventOf(doc);
  if (eventActiveAt(manual, nowMs)) return manual;
  const inWindow = doc.events
    .filter((e) => e.id !== manual.id && eventActiveAt(e, nowMs))
    .sort((a, b) => b.startsAt - a.startsAt);
  return inWindow[0] ?? manual;
}
async function getActiveEvent(ctx: Ctx): Promise<GameEvent> {
  return effectiveEventOf(await getEventsDoc(ctx), Date.now());
}
const GENERIC_EVENT_MISSION_IDS = ["evento-jogar", "evento-encaixapar", "evento-online", "evento-vencer"] as const;
function eventMissionIds(event: GameEvent): readonly string[] {
  return event.id === NATAL_EVENT_ID ? CHRISTMAS_MISSION_IDS : GENERIC_EVENT_MISSION_IDS;
}
function eventGiftMarker(event: GameEvent, day: string): string {
  return event.id === NATAL_EVENT_ID ? `natal-presente:${day}` : `evento-presente:${event.id}:${day}`;
}
function eventMissionMarker(event: GameEvent, missionId: string): string {
  return event.id === NATAL_EVENT_ID ? `natal-missao:${missionId}` : `evento-missao:${event.id}:${missionId}`;
}

export function christmasActiveAt(config: ChristmasConfig, nowMs: number): boolean {
  return config.enabled && nowMs >= config.startsAt && nowMs < config.endsAt;
}

/** Data de hoje em Brasília (YYYY-MM-DD) e o dia do mês — o presente
 * diário vira à meia-noite de Brasília, não em UTC. */
export function christmasLocalDay(nowMs: number): { key: string; dayOfMonth: number } {
  const key = brasiliaDayKey(nowMs);
  return { key, dayOfMonth: Number(key.slice(8, 10)) };
}

function christmasGiftReward(config: ChristmasConfig, nowMs: number): { coins: number; gems: number } {
  const { dayOfMonth } = christmasLocalDay(nowMs);
  return {
    coins: config.giftCoins,
    gems: config.giftGemDays.includes(dayOfMonth) ? config.giftGems : 0,
  };
}

/** Marcador único de resgate (ad_claims): true só para o primeiro. */
async function christmasClaimMarker(ctx: Ctx, profileId: number, tier: string): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  try {
    await db.insert(schema.adClaims).values({ profileId, tier });
    return true;
  } catch {
    return false; // índice único: já resgatado
  }
}

async function christmasClaimed(ctx: Ctx, profileId: number, tier: string): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select({ id: schema.adClaims.id })
    .from(schema.adClaims)
    .where(and(eq(schema.adClaims.profileId, profileId), eq(schema.adClaims.tier, tier)))
    .limit(1);
  return rows.length > 0;
}

/** Progresso de uma missão de Natal (mission_progress, período fixo). */
async function bumpChristmasMission(
  ctx: Ctx,
  profileId: number,
  missionId: string,
  by: number,
  target: number,
  periodKey: string = CHRISTMAS_PERIOD,
) {
  if (by <= 0) return;
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.missionProgress)
    .where(
      and(
        eq(schema.missionProgress.profileId, profileId),
        eq(schema.missionProgress.missionId, missionId),
        eq(schema.missionProgress.periodKey, periodKey),
      ),
    )
    .limit(1);
  const existing = rows[0];
  if (existing) {
    await db
      .update(schema.missionProgress)
      .set({ progress: Math.min(target, existing.progress + by) })
      .where(eq(schema.missionProgress.id, existing.id));
  } else {
    await db.insert(schema.missionProgress).values({
      profileId,
      missionId,
      periodKey,
      progress: Math.min(target, by),
      claimed: 0,
    });
  }
}

/** Alimenta as missões de Natal com uma partida aceita (só com o
 * evento ativo; partida fora da janela não conta). */
async function applyChristmasMatch(
  ctx: Ctx,
  profileId: number,
  input: { won: boolean; ballsPotted: number; origin: string },
) {
  const event = await getActiveEvent(ctx);
  if (!eventActiveAt(event, Date.now())) return;
  const ids = eventMissionIds(event);
  const [jogar, encaixapar, online, vencer] = event.missions;
  await bumpChristmasMission(ctx, profileId, ids[0]!, 1, jogar!.target, event.id);
  await bumpChristmasMission(ctx, profileId, ids[1]!, input.ballsPotted, encaixapar!.target, event.id);
  if (input.won && input.origin === "online") {
    await bumpChristmasMission(ctx, profileId, ids[2]!, 1, online!.target, event.id);
  }
  if (input.won) {
    await bumpChristmasMission(ctx, profileId, ids[3]!, 1, vencer!.target, event.id);
  }
}

/** Visão do evento para o getState (banner da home + tela do evento). */
async function christmasView(ctx: Ctx, profileId: number) {
  const event = await getActiveEvent(ctx);
  const config = event;
  const now = Date.now();
  const active = eventActiveAt(event, now);
  const { key: todayLocal } = christmasLocalDay(now);
  const gift = christmasGiftReward(config, now);
  const giftClaimed = active
    ? await christmasClaimed(ctx, profileId, eventGiftMarker(event, todayLocal))
    : false;
  const db = ctx.db<typeof schema>();
  const missions = [];
  const missionIds = eventMissionIds(event);
  for (let i = 0; i < missionIds.length; i++) {
    const missionId = missionIds[i]!;
    const def = config.missions[i]!;
    const rows = await db
      .select()
      .from(schema.missionProgress)
      .where(
        and(
          eq(schema.missionProgress.profileId, profileId),
          eq(schema.missionProgress.missionId, missionId),
          eq(schema.missionProgress.periodKey, event.id),
        ),
      )
      .limit(1);
    missions.push({
      missionId,
      progress: rows[0]?.progress ?? 0,
      target: def.target,
      rewardCoins: def.rewardCoins,
      rewardGems: def.rewardGems,
      itemId: def.itemId ?? null,
      rewardFragments: def.rewardFragments ?? 0,
      fragmentCueId: def.fragmentCueId ?? null,
      claimed: await christmasClaimed(ctx, profileId, eventMissionMarker(event, missionId)),
    });
  }
  return {
    id: event.id,
    name: event.name,
    nameEn: event.nameEn,
    theme: event.theme,
    active,
    startsAt: config.startsAt,
    endsAt: config.endsAt,
    serverNow: now,
    giftCoins: gift.coins,
    giftGems: gift.gems,
    giftClaimed,
    missions,
  };
}

/** Semana das missões semanais: segunda-feira em Brasília (mesmo
 * relógio do dia do jogador — antes virava domingo 21h de Brasília). */
export function weekKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs - 3 * 60 * 60 * 1000);
  const day = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - day);
  return `w-${d.toISOString().slice(0, 10)}`;
}

function periodFor(missionId: string): string {
  return missionId.startsWith("weekly") ? weekKey() : todayKey();
}

const profileShape = z.object({
  id: z.number(),
  name: z.string(),
  avatar: z.string(),
  // URL of the player's own uploaded profile photo ("" when they have
  // not uploaded one and the preset avatar is shown instead).
  photoUrl: z.string(),
  level: z.number(),
  xp: z.number(),
  xpNext: z.number(),
  coins: z.number(),
  gems: z.number(),
  adViews: z.number(),
  trialCueUntil: z.number(),
  wins: z.number(),
  losses: z.number(),
  matches: z.number(),
  ballsPotted: z.number(),
  lastDaily: z.string(),
  // Versão 2.64: dias seguidos de recompensa diária coletada.
  loginStreak: z.number(),
  equippedCue: z.string(),
  equippedTable: z.string(),
  equippedEffect: z.string(),
  equippedFrame: z.string(),
  equippedBalls: z.string(),
  // Sistema de banimento (Versão 2.47): strikes acumulados, fim do ban
  // temporário (epoch-ms, 0 = sem ban) e ban permanente (1 = banido).
  strikes: z.number(),
  bannedUntil: z.number(),
  bannedPermanent: z.number(),
  // Versão 2.53 (C1/M1): a conta tem senha definida (legado = false)
  // e se foi marcada como apagada pelo Admin.
  hasPassword: z.boolean(),
  deleted: z.boolean(),
  // Cargo (v2.77): 'player' comum ou 'admin' (staff, painel limitado).
  // isOwner é o dono de verdade (ADMIN_EMAIL/primeiro perfil) — vale
  // acima do cargo e nunca vem da coluna role.
  role: z.enum(["player", "admin"]),
  isOwner: z.boolean(),
  // VIP GG (v2.91): selo no nome/perfil e fim do período.
  vipActive: z.boolean(),
  vipUntil: z.number(),
});

type ProfileRow = typeof schema.profiles.$inferSelect;

async function photoUrlFor(ctx: Ctx, row: ProfileRow): Promise<string> {
  if (!row.photoBlobKey) return "";
  try {
    return await ctx.blobs.getUrl(row.photoBlobKey);
  } catch {
    return "";
  }
}

async function toProfile(ctx: Ctx, row: ProfileRow) {
  return {
    id: row.id,
    name: row.name,
    avatar: row.avatar,
    photoUrl: await photoUrlFor(ctx, row),
    level: row.level,
    xp: row.xp,
    xpNext: xpForNextLevel(row.level),
    coins: row.coins,
    gems: row.gems,
    adViews: row.adViews,
    trialCueUntil: row.trialCueUntil,
    wins: row.wins,
    losses: row.losses,
    matches: row.matches,
    ballsPotted: row.ballsPotted,
    lastDaily: row.lastDaily,
    loginStreak: row.loginStreak ?? 0,
    equippedCue: row.equippedCue,
    equippedTable: row.equippedTable,
    equippedEffect: row.equippedEffect,
    equippedFrame: row.equippedFrame,
    equippedBalls: row.equippedBalls,
    strikes: row.strikes ?? 0,
    bannedUntil: row.bannedUntil ?? 0,
    bannedPermanent: row.bannedPermanent ?? 0,
    // Versão 2.53 (C1): o cliente precisa saber se a conta já tem
    // senha — perfil legado sem senha precisa passar pelo fluxo de
    // migração (setProfilePassword) antes das ações mutantes.
    hasPassword: (row.passwordHash ?? "").length > 0,
    // Versão 2.53 (M1): conta marcada como apagada pelo Admin.
    deleted: (row.deleted ?? 0) === 1,
    role: row.role === "admin" ? ("admin" as const) : ("player" as const),
    isOwner: await isOwnerProfile(ctx, row.id),
    vipActive: vipActiveAt(row),
    vipUntil: row.vipUntil ?? 0,
  };
}

// Senhas (Versão 2.53, auditoria A1): argon2id com salt por usuário
// (Bun.password, nativo do runtime) — o SHA-256 rápido com prefixo
// fixo da 2.40 não aguenta vazamento de banco. Compatibilidade: os
// hashes antigos (64 hex de SHA-256 "gg-bilhar:senha") continuam
// válidos no login e são re-escritos para argon2id na hora (ver
// verifyPassword/loginProfile) — nenhuma senha existente é invalidada.
// Sem Bun.password (runtime sem Bun), o fallback é scrypt do
// node:crypto, no mesmo formato de versão. A comparação do legado usa
// timingSafeEqual.
const LEGACY_SHA256_RE = /^[0-9a-f]{64}$/;

function legacyPasswordHash(password: string): string {
  return createHash("sha256").update(`gg-bilhar:${password}`, "utf8").digest("hex");
}

async function scryptHash(password: string): Promise<string> {
  const salt = randomBytes(16);
  const derived = await new Promise<Buffer>((resolve, reject) => {
    nodeScrypt(password, salt, 64, (err, key) => {
      if (err) reject(err);
      else resolve(key);
    });
  });
  return `scrypt$${salt.toString("hex")}$${derived.toString("hex")}`;
}

async function hashPassword(password: string): Promise<string> {
  const bunPassword = (globalThis as { Bun?: { password?: {
    hash: (pw: string, opts?: { algorithm?: string }) => Promise<string>;
  } } }).Bun?.password;
  if (bunPassword) {
    return bunPassword.hash(password, { algorithm: "argon2id" });
  }
  return scryptHash(password);
}

/** Confere a senha contra o hash guardado, em qualquer formato.
/// Devolve se confere e se o hash precisa ser re-escrito (legado ou
/// scrypt antigo). Nunca revela qual formato falhou. */
async function verifyPassword(
  password: string,
  storedHash: string,
): Promise<{ ok: boolean; needsRehash: boolean }> {
  if (!storedHash) return { ok: false, needsRehash: false };
  if (LEGACY_SHA256_RE.test(storedHash)) {
    const candidate = legacyPasswordHash(password);
    const a = Buffer.from(candidate, "utf8");
    const b = Buffer.from(storedHash, "utf8");
    const ok = a.length === b.length && timingSafeEqual(a, b);
    return { ok, needsRehash: ok };
  }
  if (storedHash.startsWith("scrypt$")) {
    const [, saltHex, hashHex] = storedHash.split("$");
    if (!saltHex || !hashHex) return { ok: false, needsRehash: false };
    const derived = await new Promise<Buffer>((resolve, reject) => {
      nodeScrypt(password, Buffer.from(saltHex, "hex"), 64, (err, key) => {
        if (err) reject(err);
        else resolve(key);
      });
    });
    const a = Buffer.from(derived.toString("hex"), "utf8");
    const b = Buffer.from(hashHex, "utf8");
    return { ok: a.length === b.length && timingSafeEqual(a, b), needsRehash: false };
  }
  const bunPassword = (globalThis as { Bun?: { password?: {
    verify: (pw: string, hash: string) => Promise<boolean>;
  } } }).Bun?.password;
  if (bunPassword) {
    try {
      return { ok: await bunPassword.verify(password, storedHash), needsRehash: false };
    } catch {
      return { ok: false, needsRehash: false };
    }
  }
  return { ok: false, needsRehash: false };
}

async function loadProfileRaw(ctx: Ctx, profileId: number): Promise<ProfileRow> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.id, profileId))
    .limit(1);
  const row = rows[0];
  if (!row || row.deleted === 1) throw new Error("Perfil não encontrado. Entre novamente.");
  return row;
}

// Conta banida não joga: login e TODAS as ações passam por aqui, então
// o banimento é imposto num lugar só. Ban temporário vencido se limpa
// sozinho na primeira leitura (e zera os strikes — mas o histórico de
// bans fica na tabela punishments, então reincidir depois do ban ainda
// vira permanente). `allowBanned` é só para o Admin ler/gerenciar uma
// conta banida (desbanir, ver punições, ajustar carteira).
async function loadProfile(
  ctx: Ctx,
  profileId: number,
  opts?: { allowBanned?: boolean },
): Promise<ProfileRow> {
  const row = await loadProfileRaw(ctx, profileId);
  if (opts?.allowBanned) return row;
  await enforceBan(ctx, row);
  return row;
}

// Presença online de amigos (v2.76): last_seen_at guarda a última
// atividade AUTENTICADA do jogador (epoch ms, relógio do servidor).
// Online = atividade nos últimos 2 minutos. O heartbeat principal já
// existia: o cliente chama rouletteTick a cada 30s com o jogo aberto
// (inclusive em partida); login, getState do próprio perfil e
// getFriends também renovam. A escrita é estrangulada (no máximo uma
// a cada 30s por perfil) para não virar tráfego de banco. O status
// só sai do servidor em getFriends — ou seja, só para quem tem o
// jogador na lista de amigos; listPlayers (estranhos) nunca devolve
// presença.
const PRESENCE_ONLINE_MS = 2 * 60_000;
const PRESENCE_TOUCH_MS = 30_000;

async function touchPresence(ctx: Ctx, profileId: number, now = Date.now()): Promise<void> {
  const db = ctx.db<typeof schema>();
  try {
    await db
      .update(schema.profiles)
      .set({ lastSeenAt: now })
      .where(
        and(
          eq(schema.profiles.id, profileId),
          lt(schema.profiles.lastSeenAt, now - PRESENCE_TOUCH_MS),
        ),
      );
  } catch (e) {
    // Presença é best-effort: falhar aqui nunca pode quebrar o jogo.
    console.error("[gg-bilhar] falha ao renovar presença:", e instanceof Error ? e.message : String(e));
  }
}

function isOnlineAt(lastSeenAt: number, now: number): boolean {
  return lastSeenAt > 0 && now - lastSeenAt <= PRESENCE_ONLINE_MS;
}

// Chat entre amigos (v2.77): conversa 1 a 1 fora da partida. Só
// amigos MÚTUOS leem/mandam: adicionar cria a relação nos dois
// sentidos (ver addFriend) e relações antigas unilaterais são
// completadas na leitura (ensureReciprocalFriendships), então quem
// foi adicionado antes da reciprocidade passa a ver o amigo e a
// conversar — sem migration, só a linha inversa na mesma tabela.
// Limites anti-spam básicos: texto até 500 caracteres e no máximo
// 20 mensagens por minuto.
const CHAT_MAX_BODY = 500;
const CHAT_RATE_LIMIT = 20;
const CHAT_RATE_WINDOW_MS = 60_000;

/** Insere a linha de amizade se ainda não existir (índice único). */
async function insertFriendRow(ctx: Ctx, profileId: number, friendProfileId: number): Promise<void> {
  const db = ctx.db<typeof schema>();
  await db
    .insert(schema.friends)
    .values({ profileId, friendProfileId })
    .onConflictDoNothing();
}

/** Amizade recíproca: garante as DUAS linhas (a→b e b→a). */
async function ensureMutualFriendship(ctx: Ctx, a: number, b: number): Promise<void> {
  await insertFriendRow(ctx, a, b);
  await insertFriendRow(ctx, b, a);
}

/**
 * Completa relações antigas unilaterais que envolvem o perfil:
 * quem adicionou o perfil antes da reciprocidade ganha a linha
 * inversa, e quem o perfil adicionou também. Idempotente e barato
 * (duas leituras por índice + inserts só do que falta); chamado em
 * getFriends/getChatOverview/requireChatFriend para a correção
 * valer sem migration nem varredura global.
 */
async function ensureReciprocalFriendships(ctx: Ctx, profileId: number): Promise<void> {
  const db = ctx.db<typeof schema>();
  const [mine, theirs] = await Promise.all([
    db.select({ friendProfileId: schema.friends.friendProfileId }).from(schema.friends)
      .where(eq(schema.friends.profileId, profileId)),
    db.select({ profileId: schema.friends.profileId }).from(schema.friends)
      .where(eq(schema.friends.friendProfileId, profileId)),
  ]);
  const myIds = new Set(mine.map((r) => r.friendProfileId));
  const theirIds = new Set(theirs.map((r) => r.profileId));
  for (const id of theirIds) {
    if (id !== profileId && !myIds.has(id)) await insertFriendRow(ctx, profileId, id);
  }
  for (const id of myIds) {
    if (id !== profileId && !theirIds.has(id)) await insertFriendRow(ctx, id, profileId);
  }
}

/** Amigos mútuos de verdade: as duas linhas existem. Relações
 * antigas unilaterais são completadas antes da conferência. */
async function areFriends(ctx: Ctx, a: number, b: number): Promise<boolean> {
  await ensureReciprocalFriendships(ctx, a);
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select({ id: schema.friends.id })
    .from(schema.friends)
    .where(
      and(
        eq(schema.friends.profileId, a),
        eq(schema.friends.friendProfileId, b),
      ),
    )
    .limit(1);
  if (rows.length === 0) return false;
  const back = await db
    .select({ id: schema.friends.id })
    .from(schema.friends)
    .where(
      and(
        eq(schema.friends.profileId, b),
        eq(schema.friends.friendProfileId, a),
      ),
    )
    .limit(1);
  return back.length > 0;
}

async function requireChatFriend(ctx: Ctx, me: number, other: number): Promise<void> {
  if (other === me) throw new Error("Você não pode conversar com você mesmo.");
  await loadProfile(ctx, other);
  if (!(await areFriends(ctx, me, other))) {
    throw new Error("Só amigos podem conversar. Adicione esse jogador como amigo primeiro.");
  }
}

async function enforceBan(ctx: Ctx, row: ProfileRow): Promise<void> {
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  if (row.bannedPermanent === 1) {
    throw new Error("Conta banida permanentemente. Fale com o administrador do jogo.");
  }
  if (row.bannedUntil > 0) {
    if (row.bannedUntil <= now) {
      // ban temporário venceu: limpa as travas e desativa o ban no
      // histórico. Os strikes zeram; o ban em si continua registrado
      // e conta como reincidência se houver nova infração.
      await db
        .update(schema.profiles)
        .set({ bannedUntil: 0, strikes: 0 })
        .where(eq(schema.profiles.id, row.id));
      await db
        .update(schema.punishments)
        .set({ active: 0 })
        .where(
          and(
            eq(schema.punishments.profileId, row.id),
            eq(schema.punishments.type, "ban_temporario"),
            lt(schema.punishments.expiresAt, now),
          ),
        );
      row.bannedUntil = 0;
      row.strikes = 0;
      return;
    }
    const until = new Date(row.bannedUntil).toLocaleDateString("pt-BR");
    throw new Error(`Conta banida até ${until}. Tente de novo depois dessa data.`);
  }
}

// ------------------------------------------------------- GG AntiXit V2 --
// The game's own anti-cheat (V1 in Versão 2.19; V2 integrated in
// Versão 2.21 from the owner's standalone module), enforced HERE on
// the server — never in the client, which a cheater controls. Every
// economy action already validates against server-side truth (catalog
// prices, stored balances, stored progress); AntiXit adds the
// behavioural layer on top: rate stamps a script cannot fake (a real
// match takes time, a real ad takes time), plausibility caps per
// mode, one-payment-per-tournament-stage, a champion title that
// requires the final to be won in the stored bracket, and a security
// log of every blocked attempt that the owner can read in the Painel
// Admin.
//
// V2 changes (from server/rules.mjs of the delivered module, ported
// to ./antixit.ts): the match rate limit is now an ATOMIC reservation
// (a conditional UPDATE ... RETURNING claims the interval slot, so
// two concurrent recordMatch calls can never both pass), match
// payloads are judged by the pure validateMatchRequest rules, the ad
// rate check uses the pure isRateLimited rule, and every blocked
// attempt carries a conservative risk score from scoreSignals —
// signals flag and hold for review. Versão 2.47 adds the punishment
// layer on top (recordInfraction): a detected attempt is no longer
// just logged — a light infraction is 1 strike (3 = 7-day ban), a
// grave one is a 7-day ban at once, and reoffending after a ban is a
// permanent ban. The score itself still never bans anyone by itself.
const ANTIXIT = {
  name: "GG AntiXit V2",
  version: ANTIXIT_VERSION,
  // a real 8/9 Ball match cannot finish faster than this; recordMatch
  // calls arriving sooner are scripted farming, not play
  matchMinIntervalMs: ANTIXIT_LIMITS.matchMinIntervalMs,
  // the simulated ad runs 5s on screen; views stamped faster than this
  // never watched anything
  adMinIntervalMs: ANTIXIT_LIMITS.adMinIntervalMs,
} as const;

// Short risk suffix appended to security-log details (AntiXit V2
// signal scoring): makes the owner's review queue sortable at a
// glance without ever acting on the score automatically.
function riskNote(signals: string[]): string {
  const r = scoreSignals(signals);
  return ` [risco ${r.score}/100 · ${r.level} · ${r.action}]`;
}

// Estrangulamento do evento de sessão inválida na leitura (v2.77):
// um cliente antigo/preso repetindo getState com token morto gerava
// vários `sessao_invalida_leitura` em segundos e enchia o registro do
// Admin. O cliente novo sai limpo na primeira recusa; aqui, mesmo um
// cliente velho só grava 1 evento por perfil a cada 10 minutos. Os
// demais eventos de segurança não são estrangulados.
const INVALID_SESSION_LOG_WINDOW_MS = 10 * 60_000;
const invalidSessionLogByDb = new WeakMap<object, Map<number, number>>();

async function logSecurityEvent(
  ctx: Ctx,
  profileId: number | null,
  kind: string,
  detail: string,
): Promise<void> {
  if (kind === "sessao_invalida_leitura") {
    const dbKey = ctx.db() as object;
    let byProfile = invalidSessionLogByDb.get(dbKey);
    if (!byProfile) {
      byProfile = new Map();
      invalidSessionLogByDb.set(dbKey, byProfile);
    }
    const now = Date.now();
    const last = byProfile.get(profileId ?? 0) ?? 0;
    if (now - last < INVALID_SESSION_LOG_WINDOW_MS) return;
    byProfile.set(profileId ?? 0, now);
    if (byProfile.size > 10_000) {
      for (const [id, at] of byProfile) {
        if (now - at >= INVALID_SESSION_LOG_WINDOW_MS) byProfile.delete(id);
      }
    }
  }
  try {
    const db = ctx.db<typeof schema>();
    await db.insert(schema.securityEvents).values({ profileId, kind, detail });
  } catch (e) {
    // o log nunca pode quebrar a ação (B3): mas a falha não some em
    // silêncio — vai para o log do servidor para o dono ver.
    console.error("[gg-bilhar] falha ao gravar evento de segurança:", kind, e instanceof Error ? e.message : String(e));
  }
}

// ------------------------------------------------- sistema de banimento --
// Versão 2.47. Até a 2.46 o AntiXit só NEGAVA e registrava: um xit podia
// tentar para sempre, sem consequência. Agora cada tentativa detectada
// vira punição, com escalonamento automático:
//
// - infração LEVE (ex.: placar impossível, tacada com parâmetro
//   impossível, anúncio curto demais, vitória suspeita em sequência):
//   1 strike. 3 strikes = ban de 7 dias.
// - infração GRAVE (ex.: Admin falsificado, coroação fabricada,
//   teleporte de bola ao vivo, vitória inventada impossível): ban de 7
//   dias direto.
// - REINCIDÊNCIA (nova infração de quem já foi banido antes, durante
//   ou depois do ban): ban permanente.
//
// O histórico vive na tabela `punishments` (o Admin lê em
// adminListPunishments); o ban em vigor vive também no perfil
// (banned_until / banned_permanent) para o loadProfile impor num lugar
// só. Banir apaga as sessões do perfil, então nenhum token guardado no
// aparelho continua valendo.
const BAN_TEMP_MS = 7 * 24 * 60 * 60 * 1000;
const STRIKES_FOR_BAN = 3;

type PunishmentType = "strike" | "ban_temporario" | "ban_permanente";
type InfractionSeverity = "leve" | "grave";

async function applyPunishment(
  ctx: Ctx,
  profileId: number,
  type: PunishmentType,
  reason: string,
  evidence: string,
  appliedBy: "sistema" | "admin",
  expiresAtMs = 0,
): Promise<void> {
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  try {
    await db.insert(schema.punishments).values({
      profileId,
      type,
      reason,
      evidence: evidence.slice(0, 500),
      appliedBy,
      active: type === "strike" ? 0 : 1,
      expiresAt: expiresAtMs,
      createdAt: new Date(now),
    });
  } catch {
    // o histórico nunca pode quebrar a punição em si
  }
  if (type === "strike") {
    // Só o registro: o incremento do contador é de quem chama
    // (recordInfraction), que já incrementou atomicamente no banco e
    // decidiu o escalonamento com o total devolvido. Incrementar aqui
    // também contaria o mesmo strike duas vezes.
    return;
  }
  // banir apaga as sessões: o token guardado no aparelho morre junto
  try {
    await db.delete(schema.sessions).where(eq(schema.sessions.profileId, profileId));
  } catch {
    // sem sessões para apagar — segue o ban
  }
  if (type === "ban_temporario") {
    await db
      .update(schema.profiles)
      .set({ bannedUntil: expiresAtMs, bannedPermanent: 0, strikes: 0 })
      .where(eq(schema.profiles.id, profileId));
  } else {
    await db
      .update(schema.profiles)
      .set({ bannedUntil: 0, bannedPermanent: 1, strikes: 0 })
      .where(eq(schema.profiles.id, profileId));
  }
}

/** Já foi banido alguma vez (qualquer ban no histórico, ativo ou não)? */
async function hadPriorBan(ctx: Ctx, profileId: number): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select({ id: schema.punishments.id })
    .from(schema.punishments)
    .where(
      and(
        eq(schema.punishments.profileId, profileId),
        inArray(schema.punishments.type, ["ban_temporario", "ban_permanente"]),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * Registra uma infração detectada e aplica o escalonamento. Devolve o
 * que foi aplicado ("strike", "ban_temporario" ou "ban_permanente").
 * Nunca joga erro: a punição não pode quebrar a ação que a detectou
 * (a negação em si já é feita por quem chamou).
 */
async function recordInfraction(
  ctx: Ctx,
  profileId: number,
  severity: InfractionSeverity,
  kind: string,
  evidence: string,
): Promise<PunishmentType> {
  try {
    const fresh = await loadProfileRaw(ctx, profileId);
    const priorBan = await hadPriorBan(ctx, profileId);
    const currentlyBanned =
      fresh.bannedPermanent === 1 || fresh.bannedUntil > Date.now();
    const reason =
      severity === "grave"
        ? `Infração grave: ${kind}`
        : `Infração leve: ${kind}`;
    if (severity === "grave") {
      if (priorBan || currentlyBanned) {
        await applyPunishment(ctx, profileId, "ban_permanente", reason, evidence, "sistema");
        return "ban_permanente";
      }
      await applyPunishment(
        ctx, profileId, "ban_temporario", reason, evidence, "sistema",
        Date.now() + BAN_TEMP_MS,
      );
      return "ban_temporario";
    }
    // C2: o strike é incrementado atomicamente no banco e a decisão
    // (banir no 3º) usa o total DEVOLVIDO pelo banco — duas infrações
    // concorrentes não decidem sobre o mesmo total lido.
    const strikes = await incrementStrikes(ctx, profileId);
    if (strikes >= STRIKES_FOR_BAN) {
      if (priorBan || currentlyBanned) {
        await applyPunishment(ctx, profileId, "ban_permanente", `${reason} (3º strike, reincidência)`, evidence, "sistema");
        return "ban_permanente";
      }
      await applyPunishment(
        ctx, profileId, "ban_temporario", `${reason} (3º strike)`, evidence, "sistema",
        Date.now() + BAN_TEMP_MS,
      );
      return "ban_temporario";
    }
    await applyPunishment(ctx, profileId, "strike", reason, evidence, "sistema");
    return "strike";
  } catch (e) {
    console.error("[gg-bilhar] falha ao registrar infração:", e instanceof Error ? e.message : String(e));
    return "strike";
  }
}

// ------------------------------------------------------------ anúncios --
// Versão 2.47 (C5/SSV): o crédito de 1 view do Assistir e Ganhar
// (janela de 12h, teto de 15) extraído para cá, para o watchAd (chamada
// do cliente) e o verifyAdReward (callback SSV do AdMob/Unity) usarem O
// MESMO teto e a MESMA gravação condicional — sem duplicar a regra e sem
// deixar um caminho furar o outro. A gravação é condicional (só avança
// se a janela e a contagem ainda forem as lidas) e tenta de novo até 3
// vezes em caso de corrida, como a reserva atômica do recordMatch.
// G5 (v3.0): nonce de anúncio emitido pelo SERVIDOR, vinculado à
// sessão autenticada + placement, com tempo mínimo medido no
// servidor entre emitir e resgatar. O cliente pede startAdView antes
// de mostrar o anúncio e devolve o nonce no watchAd/watchRouletteAd
// (ou o relay SSV devolve o mesmo nonce no verifyAdReward — um nonce
// só credita UMA vez, fechando o crédito duplicado cliente+SSV).
// Memória do processo (mesma premissa do rate limit/mira ao vivo):
// restart invalida nonces pendentes e o cliente pede outro.
// Limite honesto: sem as chaves SSV nativas do dono, o nonce prova
// tempo+unicidade, NÃO prova que o anúncio rodou — SSV continua
// pendente. GG_REQUIRE_AD_NONCE=1 torna o nonce obrigatório quando o
// cliente novo estiver em campo.
type AdPlacement = "assistir" | "roleta";
type AdNonceEntry = { profileId: number; placement: AdPlacement; issuedAt: number; expiresAt: number };
const adNoncesByDb = new WeakMap<object, Map<string, AdNonceEntry>>();
const AD_NONCE_TTL_MS = 10 * 60_000;

function adNonceMap(ctx: Ctx): Map<string, AdNonceEntry> {
  const key = ctx.db() as object;
  let map = adNoncesByDb.get(key);
  if (!map) {
    map = new Map();
    adNoncesByDb.set(key, map);
  }
  return map;
}

function issueAdNonce(ctx: Ctx, profileId: number, placement: AdPlacement): { nonce: string; expiresAt: number } {
  const map = adNonceMap(ctx);
  const now = Date.now();
  // um nonce pendente por perfil+placement: emitir de novo invalida o anterior
  for (const [nonce, entry] of map) {
    if (entry.expiresAt <= now || (entry.profileId === profileId && entry.placement === placement)) {
      map.delete(nonce);
    }
  }
  const nonce = randomUUID();
  const expiresAt = now + AD_NONCE_TTL_MS;
  map.set(nonce, { profileId, placement, issuedAt: now, expiresAt });
  return { nonce, expiresAt };
}

function consumeAdNonce(
  ctx: Ctx,
  profileId: number,
  placement: AdPlacement,
  nonce: string,
): { ok: true } | { ok: false; reason: string } {
  const map = adNonceMap(ctx);
  const entry = map.get(nonce);
  if (!entry) return { ok: false, reason: "nonce desconhecido ou já usado" };
  if (entry.profileId !== profileId || entry.placement !== placement) {
    map.delete(nonce);
    return { ok: false, reason: "nonce de outro perfil/placement" };
  }
  const now = Date.now();
  if (entry.expiresAt <= now) {
    map.delete(nonce);
    return { ok: false, reason: "nonce expirado" };
  }
  if (now - entry.issuedAt < ANTIXIT_LIMITS.adMinIntervalMs) {
    // cedo demais: NÃO consome — o cliente pode resgatar quando o
    // tempo mínimo do servidor tiver passado de verdade
    return { ok: false, reason: "tempo mínimo de anúncio não cumprido no servidor" };
  }
  map.delete(nonce);
  return { ok: true };
}

/** Valida o nonce quando ele vem (e exige quando a flag está ligada). */
async function assertAdNonce(
  ctx: Ctx,
  profileId: number,
  placement: AdPlacement,
  nonce: string | undefined,
): Promise<void> {
  if (!nonce) {
    if (process.env.GG_REQUIRE_AD_NONCE === "1") {
      throw new Error("Anúncio sem confirmação do servidor. Tente de novo pelo aplicativo.");
    }
    return;
  }
  const verdict = consumeAdNonce(ctx, profileId, placement, nonce);
  if (!verdict.ok) {
    await logSecurityEvent(
      ctx,
      profileId,
      "anuncio_nonce_invalido",
      `Resgate de anúncio (${placement}) com nonce recusado: ${verdict.reason}.`,
    );
    throw new Error("Não foi possível confirmar o anúncio. Assista até o fim e tente de novo.");
  }
}

async function creditAdView(
  ctx: Ctx,
  profileId: number,
  nowMs: number,
): Promise<number> {
  const db = ctx.db<typeof schema>();
  const WINDOW_MS = 12 * 60 * 60 * 1000;
  const MAX_PER_WINDOW = 15;
  for (let attempt = 0; attempt < 3; attempt++) {
    const p = await loadProfile(ctx, profileId);
    // v4.9: intervalo mínimo reconferido DENTRO do laço CAS, com o
    // lastAdAt relido. Antes só o watchAd conferia (antes da corrida):
    // duas chamadas paralelas passavam juntas, uma vencia o CAS e a
    // outra, no retry, creditava a segunda view sem intervalo nenhum.
    if (isRateLimited(p.lastAdAt, nowMs, ANTIXIT_LIMITS.adMinIntervalMs)) {
      throw new Error(
        `${ANTIXIT.name}: assista ao anúncio até o fim antes de registrar outra visualização.`,
      );
    }
    const inWindow =
      p.adWindowStart > 0 && nowMs - p.adWindowStart < WINDOW_MS;
    const windowStart = inWindow ? p.adWindowStart : nowMs;
    const inWindowCount = inWindow ? p.adsInWindow : 0;
    if (inWindowCount >= MAX_PER_WINDOW) {
      throw new Error(
        "Você já assistiu aos 15 anúncios desta janela de 12h. Os anúncios de Assistir e Ganhar liberam de novo quando a janela vira.",
      );
    }
    const claimed = await db
      .update(schema.profiles)
      .set({
        adViews: p.adViews + 1,
        lastAdAt: nowMs,
        adWindowStart: windowStart,
        adsInWindow: inWindowCount + 1,
      })
      .where(
        and(
          eq(schema.profiles.id, p.id),
          eq(schema.profiles.adWindowStart, p.adWindowStart),
          eq(schema.profiles.adsInWindow, p.adsInWindow),
          eq(schema.profiles.lastAdAt, p.lastAdAt),
        ),
      )
      .returning({ id: schema.profiles.id });
    if (claimed[0]) return p.adViews + 1;
  }
  throw new Error("Não foi possível registrar a visualização agora. Tente de novo.");
}

// ------------------------------------------------------- admin access --
// Painel Admin em dois níveis (v2.77):
// - DONO: perfil cujo e-mail bate com ADMIN_EMAIL (sem a variável, o
//   primeiro perfil criado). Acesso total, com sessão + PIN.
// - ADMIN/STAFF (cargo, profiles.role = 'admin', dado só pelo dono):
//   painel LIMITADO de moderação — ver jogadores, banir/desbanir,
//   registro de ações/segurança e liberar/fechar torneios já criados.
//   Acesso pelo cargo + sessão dele, SEM o PIN do dono. Dinheiro,
//   preços, itens, economia, PIN, cargos e banco continuam só do dono
//   e o servidor nega mesmo chamando a API direto (requireAdmin).
// Toda ação de painel chama requireAdmin (só dono) ou
// requireStaffOrOwner (moderação) antes de qualquer efeito.
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL ?? "").trim().toLowerCase();

let cachedFirstProfileId: number | null = null;

async function isOwnerProfile(ctx: Ctx, profileId: number): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  if (!ADMIN_EMAIL && cachedFirstProfileId !== null) {
    return cachedFirstProfileId === profileId;
  }
  const rows = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.id, profileId))
    .limit(1);
  const p = rows[0];
  if (!p) return false;
  if (ADMIN_EMAIL) return (p.email ?? "").trim().toLowerCase() === ADMIN_EMAIL;
  const first = await db
    .select({ id: schema.profiles.id })
    .from(schema.profiles)
    .orderBy(schema.profiles.id)
    .limit(1);
  cachedFirstProfileId = first[0]?.id ?? null;
  return cachedFirstProfileId === profileId;
}

/**
 * Cargo público para o nome colorido (v2.77): dono = vermelho + ✓,
 * admin/staff = amarelo + ✓, jogador comum = nome normal. Vai junto
 * de toda resposta que traz nome de jogador — é público por design.
 */
async function badgeRoleOf(
  ctx: Ctx,
  row: { id: number; email?: string | null; role?: string | null },
): Promise<"owner" | "admin" | "player"> {
  if (ADMIN_EMAIL) {
    if ((row.email ?? "").trim().toLowerCase() === ADMIN_EMAIL) return "owner";
  } else if (await isOwnerProfile(ctx, row.id)) {
    return "owner";
  }
  return row.role === "admin" ? "admin" : "player";
}


/** Cargo gravado no perfil: 'admin' = staff com painel limitado. */
async function profileRole(ctx: Ctx, profileId: number): Promise<"player" | "admin"> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select({ role: schema.profiles.role })
    .from(schema.profiles)
    .where(eq(schema.profiles.id, profileId))
    .limit(1);
  return rows[0]?.role === "admin" ? "admin" : "player";
}

/** Staff = tem o cargo de admin OU é o dono. */
async function isStaffProfile(ctx: Ctx, profileId: number): Promise<boolean> {
  if (await isOwnerProfile(ctx, profileId)) return true;
  return (await profileRole(ctx, profileId)) === "admin";
}

type PanelRole = "owner" | "admin" | "player";

async function effectivePanelRole(ctx: Ctx, profileId: number): Promise<PanelRole> {
  if (await isOwnerProfile(ctx, profileId)) return "owner";
  return (await profileRole(ctx, profileId)) === "admin" ? "admin" : "player";
}

// ------------------------------------------------ salário de admin -----
// Versão 2.77: quem tem o cargo de admin recebe um salário mensal em
// diamantes (padrão 3.000, editável pelo dono na área de Cargos),
// creditado pelo servidor no dia 1º do mês (horário de Brasília) na
// primeira atividade/login a partir daí. Uma vez por mês por admin:
// a chave de idempotência do ledger (admin-salary:<id>:<AAAA-MM>)
// garante que login repetido não duplica. O dono NÃO recebe. Admin
// nomeado no meio do mês só recebe a partir do próximo dia 1º
// (roleGrantedAt precisa ser anterior ao início do mês). Cargo
// tirado = salário para; o que já caiu fica.
const ADMIN_SALARY_KEY = "adminSalaryGems";
const ADMIN_SALARY_DEFAULT = 3000;

async function adminSalaryAmount(ctx: Ctx): Promise<number> {
  const raw = await getTextSetting(ctx, ADMIN_SALARY_KEY);
  const n = raw != null ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 ? Math.floor(n) : ADMIN_SALARY_DEFAULT;
}

/** Ano/mês no horário de Brasília (America/Sao_Paulo). */
function brasiliaYearMonth(now: Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((x) => x.type === t)?.value ?? "0");
  return { year: get("year"), month: get("month") };
}

/** Epoch-ms do dia 1º 00:00 em Brasília (UTC-3, sem horário de verão). */
function brasiliaMonthStartMs(year: number, month: number): number {
  return Date.UTC(year, month - 1, 1, 3, 0, 0);
}

function salaryMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

/** Último salário pago a um perfil (ledger), ou null. */
async function lastAdminSalary(
  ctx: Ctx,
  profileId: number,
): Promise<{ amount: number; at: number } | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.ledger)
    .where(
      and(
        eq(schema.ledger.profileId, profileId),
        eq(schema.ledger.reason, "admin_salary"),
      ),
    )
    .orderBy(desc(schema.ledger.id))
    .limit(1);
  const r = rows[0];
  return r ? { amount: r.delta, at: r.createdAt.getTime() } : null;
}

/** Quando cai o próximo salário deste admin (epoch-ms do dia 1º). */
async function nextAdminSalaryAt(
  ctx: Ctx,
  profile: { id: number; roleGrantedAt?: number | null },
  now: Date,
): Promise<number> {
  const { year, month } = brasiliaYearMonth(now);
  const start = brasiliaMonthStartMs(year, month);
  const grantedAt = profile.roleGrantedAt ?? 0;
  const last = await lastAdminSalary(ctx, profile.id);
  const paidThisMonth = last !== null && last.at >= start;
  if (grantedAt > 0 && grantedAt < start && !paidThisMonth) return start;
  const nextMonth = month === 12 ? 1 : month + 1;
  const nextYear = month === 12 ? year + 1 : year;
  return brasiliaMonthStartMs(nextYear, nextMonth);
}

/**
 * Credita o salário do mês se este perfil tem direito agora.
 * Devolve o aviso para o cliente (valor + mês) só quando creditou
 * nesta chamada; nos outros casos, null.
 */
async function claimAdminSalary(
  ctx: Ctx,
  profileId: number,
): Promise<{ amount: number; month: string } | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.profiles)
    .where(eq(schema.profiles.id, profileId)).limit(1);
  const profile = rows[0];
  if (!profile || profile.deleted === 1) return null;
  if (profile.role !== "admin") return null;
  if (await isOwnerProfile(ctx, profileId)) return null;
  const now = new Date();
  const { year, month } = brasiliaYearMonth(now);
  const start = brasiliaMonthStartMs(year, month);
  // nomeado neste mês: primeiro salário só no próximo dia 1º
  if (!profile.roleGrantedAt || profile.roleGrantedAt >= start) return null;
  const monthKey = salaryMonthKey(year, month);
  const idempotencyKey = `admin-salary:${profileId}:${monthKey}`;
  const existing = await db
    .select({ id: schema.ledger.id })
    .from(schema.ledger)
    .where(eq(schema.ledger.idempotencyKey, idempotencyKey))
    .limit(1);
  if (existing[0]) return null;
  const amount = await adminSalaryAmount(ctx);
  if (amount <= 0) return null;
  // Reserva a chave no ledger ANTES de creditar: se duas atividades
  // simultâneas passarem juntas, o índice único deixa uma só linha —
  // e só quem gravou a linha credita (sem duplicar diamantes).
  let reserved = false;
  try {
    await db.insert(schema.ledger).values({
      profileId,
      delta: amount,
      reason: "admin_salary",
      balanceAfter: profile.gems + amount,
      currency: "gems",
      idempotencyKey,
    });
    reserved = true;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!/unique/i.test(msg)) throw e;
  }
  if (!reserved) return null;
  const balance = await creditGems(ctx, profileId, amount);
  if (balance !== null && balance !== profile.gems + amount) {
    // saldo mudou no meio do caminho: corrige o balanceAfter da linha
    await db.update(schema.ledger).set({ balanceAfter: balance })
      .where(eq(schema.ledger.idempotencyKey, idempotencyKey));
  }
  await logAdminAction(
    ctx, profileId, "adminSalary", profileId,
    JSON.stringify({ mes: monthKey, diamantes: amount }),
  );
  ctx.invalidateQueries();
  return { amount, month: monthKey };
}

// Fotos com requisito (Versão 2.60; cargo de verdade na v2.77): o
// servidor é a autoridade do desbloqueio — o cliente só mostra o
// requisito. A foto Moderador é de quem tem o cargo de admin (ou é o
// dono); a foto Dono continua exclusiva do dono.
//
// Vitórias ONLINE: conta só linhas do histórico com won=1 e
// origin='online' — vitória contra a IA ('ia') ou local NÃO conta.
async function countOnlineWins(ctx: Ctx, profileId: number): Promise<number> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.matchHistory)
    .where(
      and(
        eq(schema.matchHistory.profileId, profileId),
        eq(schema.matchHistory.won, 1),
        eq(schema.matchHistory.origin, "online"),
      ),
    );
  return Number(rows[0]?.n ?? 0);
}

async function photoUnlockStatus(
  ctx: Ctx,
  profileId: number,
  def: PriceDef,
): Promise<{ unlocked: boolean; requirement: string }> {
  if (def.ownerOnly) {
    const ok = await isOwnerProfile(ctx, profileId);
    return ok ? { unlocked: true, requirement: "" } : { unlocked: false, requirement: "Exclusiva do dono" };
  }
  if (def.staffOnly) {
    const ok = await isStaffProfile(ctx, profileId);
    return ok ? { unlocked: true, requirement: "" } : { unlocked: false, requirement: "Exclusiva para moderadores" };
  }
  if (def.unlockOnlineWins) {
    const wins = await countOnlineWins(ctx, profileId);
    return wins >= def.unlockOnlineWins
      ? { unlocked: true, requirement: "" }
      : { unlocked: false, requirement: `${wins} / ${def.unlockOnlineWins} vitórias online` };
  }
  return { unlocked: true, requirement: "" };
}

// Sessões de login (Versão 2.46, GG AntiXit V2): o id do perfil sozinho
// NÃO prova identidade — qualquer um pode adivinhar um id e fingir ser
// o dono. O login devolve um token aleatório que o cliente guarda no
// aparelho; no servidor só vive o hash SHA-256 dele, com validade de
// 30 dias. As ações de Admin exigem o token do dono.
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
// v2.78 (sessão do dono "expirando toda hora"): a validade desliza
// com o uso — faltando menos de 15 dias, o uso renova para 30 dias.
// Quem joga toda semana nunca é jogado para o login; só expira por
// inatividade longa (30 dias sem abrir), banimento ou sair manual.
// A sessão mora no banco (Postgres), então deploy/reinício do
// Render não derruba ninguém.
const SESSION_RENEW_THRESHOLD_MS = 15 * 24 * 60 * 60 * 1000;

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

// PIN de segurança do Painel Admin (Versão 2.47): segunda camada além de
// dono + sessão válida — o PIN é pedido toda vez que o Admin abre e em
// TODA ação de Admin. Só vive o hash SHA-256 dele no game_settings
// (chave admin_pin_hash); sem linha guardada, vale o PIN inicial de
// fábrica. O PIN em texto claro nunca é guardado, nunca viaja para
// outro lugar e nunca aparece em log.
const ADMIN_PIN_KEY = "admin_pin_hash";
const DEFAULT_ADMIN_PIN = "1234";
const ADMIN_PIN_RE = /^\d{4,8}$/;

function hashAdminPin(pin: string): string {
  return createHash("sha256").update(`admin-pin:${pin}`, "utf8").digest("hex");
}

async function getAdminPinHash(ctx: Ctx): Promise<string> {
  const stored = await getTextSetting(ctx, ADMIN_PIN_KEY);
  return stored ?? hashAdminPin(DEFAULT_ADMIN_PIN);
}

/** O PIN do dono ainda é o de fábrica? (nunca trocado, ou trocado
 * para o mesmo valor). Só o booleano sai daqui — o valor do PIN
 * nunca é registrado nem devolvido. */
async function adminPinIsDefault(ctx: Ctx): Promise<boolean> {
  const stored = await getTextSetting(ctx, ADMIN_PIN_KEY);
  return stored === null || stored === hashAdminPin(DEFAULT_ADMIN_PIN);
}

async function verifyAdminPin(ctx: Ctx, pin: string | undefined): Promise<boolean> {
  if (pin === undefined || !ADMIN_PIN_RE.test(pin)) return false;
  const stored = await getAdminPinHash(ctx);
  const a = Buffer.from(stored, "utf8");
  const b = Buffer.from(hashAdminPin(pin), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

// Um token por aparelho (v2.77, política confirmada): login novo NÃO
// invalida as sessões anteriores — o jogador fica logado no site e no
// app ao mesmo tempo. Quem derruba todas é banimento/reset/delete
// (applyPunishment e ações Admin apagam todas as sessões do perfil) e
// o logoutAll. Não há troca de senha no jogo hoje; se ela nascer,
// deve apagar todas as sessões como o banimento faz.
async function createSession(ctx: Ctx, profileId: number): Promise<string> {
  const db = ctx.db<typeof schema>();
  const token = randomUUID();
  const now = new Date();
  await db.insert(schema.sessions).values({
    profileId,
    tokenHash: hashSessionToken(token),
    createdAt: now,
    expiresAt: new Date(now.getTime() + SESSION_TTL_MS),
    lastUsedAt: now,
  });
  return token;
}

type SessionRow = typeof schema.sessions.$inferSelect;

async function verifySessionRow(
  ctx: Ctx,
  profileId: number,
  token: string | undefined,
): Promise<SessionRow | null> {
  if (!token) return null;
  const db = ctx.db<typeof schema>();
  // A validade é conferida em JS, não no SQL: o carimbo expires_at é
  // timestamp_ms no SQLite e bigint no Postgres, e a comparação por
  // número quebraria num dos dois dialetos.
  const rows = await db
    .select()
    .from(schema.sessions)
    .where(
      and(
        eq(schema.sessions.profileId, profileId),
        eq(schema.sessions.tokenHash, hashSessionToken(token)),
      ),
    )
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  if (row.expiresAt.getTime() <= Date.now()) return null;
  return row;
}

async function verifySession(
  ctx: Ctx,
  profileId: number,
  token: string | undefined,
): Promise<boolean> {
  return (await verifySessionRow(ctx, profileId, token)) !== null;
}

/**
 * Renovação deslizante (v2.78): sessão válida em uso com menos de
 * 15 dias restantes ganha 30 dias novos. Best-effort — falha aqui
 * nunca derruba a chamada que já foi autorizada. Só escreve quando
 * precisa renovar (sem escrita a cada poll).
 */
async function renewSessionIfNeeded(
  ctx: Ctx,
  profileId: number,
  token: string | undefined,
  knownRow?: SessionRow | null,
): Promise<void> {
  if (!token) return;
  try {
    const db = ctx.db<typeof schema>();
    // v2.79 (lag): quem já leu a sessão (requireSession) passa a linha
    // aqui — sem isto cada ação fazia a MESMA consulta duas vezes.
    const row = knownRow ?? (await verifySessionRow(ctx, profileId, token));
    if (!row) return;
    const now = Date.now();
    if (row.expiresAt.getTime() <= now) return; // morta não ressuscita
    if (row.expiresAt.getTime() - now >= SESSION_RENEW_THRESHOLD_MS) return;
    await db
      .update(schema.sessions)
      .set({ expiresAt: new Date(now + SESSION_TTL_MS), lastUsedAt: new Date(now) })
      .where(eq(schema.sessions.id, row.id));
  } catch {
    // renovação é best-effort
  }
}

// ------------------------------------------------- segurança (v2.53) -----
// Auditoria de segurança 2026-12-08 (C1, A5, M2, M3): sessão
// obrigatória nas ações mutantes, rate limiting e tentativas de PIN.
//
// Rate limiting: baldes em memória por chave (perfil/e-mail/ação), com
// janela deslizante simples. O processo é único no Render free, então
// o mapa em memória vale para o deploy atual; se o jogo ganhar mais
// de uma réplica, os baldes precisam ir para o banco. O erro 429 é
// marcado com statusCode para o standalone devolver HTTP 429 com
// mensagem genérica (nunca detalhe interno).
type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();

function rateLimitError(): Error {
  const e = new Error("Muitas tentativas. Aguarde um pouco e tente de novo.");
  (e as Error & { statusCode?: number }).statusCode = 429;
  return e;
}

function checkRateLimit(key: string, limit: number, windowMs: number): void {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }
  bucket.count += 1;
  if (bucket.count > limit) throw rateLimitError();
  // poda preguiçosa: sem varredura, o mapa só cresce com chaves novas
  if (rateBuckets.size > 10_000) {
    for (const [k, b] of rateBuckets) {
      if (b.resetAt <= now) rateBuckets.delete(k);
    }
  }
}

/** Limites por ação sensível (A5): login e criação de conta (força
 * bruta online), pedidos de recarga e verificação de pagamento
 * (spam contra a API da InfinitePay), PIN do Admin (ver M2) e o
 * callback SSV (sem autenticação de origem). */
const RATE_LIMITS = {
  loginPerEmail: { limit: 10, windowMs: 15 * 60_000 },
  createPerEmail: { limit: 5, windowMs: 60 * 60_000 },
  createGlobal: { limit: 20, windowMs: 60 * 60_000 },
  purchaseOrderPerProfile: { limit: 10, windowMs: 10 * 60_000 },
  checkPaymentPerOrder: { limit: 10, windowMs: 10 * 60_000 },
  webhookPerOrder: { limit: 30, windowMs: 60_000 },
  ssvPerProfile: { limit: 30, windowMs: 60_000 },
} as const;

// C1 — sessão obrigatória: toda ação mutante de jogador passa por
// aqui ANTES de qualquer efeito. Erros distintos para o cliente saber
// o que fazer:
// - sem token ou token inválido/expirado: entrar de novo;
// - perfil legado sem senha (pré-2.40): definir senha uma vez pelo
//   fluxo de migração (setProfilePassword) — é a saída que impede a
//   conta legítima de ficar travada sem sessão.
// Em caso de sucesso, a sessão "respira": validade desliza com o uso
// (v2.78 — faltando <15 dias, renova para 30; ver
// renewSessionIfNeeded). Quem joga sempre não cai para o login.
async function requireSession(
  ctx: Ctx,
  profileId: number,
  token: string | undefined,
): Promise<ProfileRow> {
  const row = await loadProfileRaw(ctx, profileId);
  if (!row.passwordHash) {
    throw new Error(
      "Esta conta ainda não tem senha. Defina uma senha no aplicativo para continuar jogando.",
    );
  }
  const session = await verifySessionRow(ctx, profileId, token);
  if (!session) {
    throw new Error("Sessão expirada. Entre de novo para continuar.");
  }
  await renewSessionIfNeeded(ctx, profileId, token, session);
  // v2.79: devolve o perfil já lido para o chamador não reler o
  // mesmo perfil de novo (o caminho quente da partida fazia isso).
  return row;
}

// M2 — tentativas de PIN do Admin: 5 erros = bloqueio de 15 minutos
// (sem lockout permanente). O bloqueio é por perfil do dono e vale
// para requireAdmin e adminVerifyPin. O PIN atual NÃO muda aqui —
// quem troca é o dono, no Admin.
const PIN_MAX_ATTEMPTS = 5;
const PIN_LOCK_MS = 15 * 60_000;
type PinBucket = { failures: number; blockedUntil: number };
// Baldes por banco (WeakMap pela instância do db): em produção é um
// banco só; nos testes cada arquivo tem o seu e o bloqueio de um não
// vaza para o outro.
const pinAttemptsByDb = new WeakMap<object, Map<number, PinBucket>>();
function pinAttempts(ctx: Ctx): Map<number, PinBucket> {
  const db = ctx.db() as object;
  let map = pinAttemptsByDb.get(db);
  if (!map) {
    map = new Map();
    pinAttemptsByDb.set(db, map);
  }
  return map;
}

async function checkPinAttempts(ctx: Ctx, profileId: number): Promise<void> {
  const bucket = pinAttempts(ctx).get(profileId);
  if (bucket && bucket.blockedUntil > Date.now()) {
    await logSecurityEvent(
      ctx,
      profileId,
      "admin_pin_bloqueado",
      "PIN do Admin bloqueado após muitas tentativas erradas.",
    );
    throw new Error("Muitas tentativas de PIN. Aguarde 15 minutos e tente de novo.");
  }
}

async function recordPinFailure(ctx: Ctx, profileId: number): Promise<void> {
  const bucket = pinAttempts(ctx).get(profileId) ?? { failures: 0, blockedUntil: 0 };
  bucket.failures += 1;
  if (bucket.failures >= PIN_MAX_ATTEMPTS) {
    bucket.blockedUntil = Date.now() + PIN_LOCK_MS;
    bucket.failures = 0;
    await logSecurityEvent(
      ctx,
      profileId,
      "admin_pin_bloqueado",
      `PIN do Admin bloqueado por 15 minutos após ${PIN_MAX_ATTEMPTS} tentativas erradas.`,
    );
  }
  pinAttempts(ctx).set(profileId, bucket);
}

function resetPinAttempts(ctx: Ctx, profileId: number): void {
  pinAttempts(ctx).delete(profileId);
}

/** verifyAdminPin com limite de tentativas (M2): conta o erro, cobra
 * o bloqueio e limpa o contador no acerto. */
async function verifyAdminPinLimited(
  ctx: Ctx,
  profileId: number,
  pin: string | undefined,
): Promise<boolean> {
  await checkPinAttempts(ctx, profileId);
  const ok = await verifyAdminPin(ctx, pin);
  if (ok) resetPinAttempts(ctx, profileId);
  else await recordPinFailure(ctx, profileId);
  return ok;
}

// M1 — auditoria do Painel Admin: quem (dono) fez o quê, em quem, com
// quais valores e quando. A tabela admin_audit_log nunca é apagada por
// reset/delete de perfil.
async function logAdminAction(
  ctx: Ctx,
  adminProfileId: number,
  action: string,
  targetProfileId: number | null,
  detail: string,
): Promise<void> {
  const db = ctx.db<typeof schema>();
  try {
    await db.insert(schema.adminAuditLog).values({
      adminProfileId,
      action,
      targetProfileId,
      detail: detail.slice(0, 1000),
    });
  } catch (e) {
    console.error("[gg-bilhar] falha ao gravar auditoria Admin:", e instanceof Error ? e.message : String(e));
  }
}

// v4.9: staff (painel limitado de moderação) NÃO vê carteira no
// audit log. Dinheiro/preço/salário é só do dono: para staff, ações
// financeiras têm o detalhe inteiro oculto e qualquer outro detalhe
// tem os campos financeiros mascarados (JSON recursivo + texto).
const FINANCIAL_AUDIT_ACTIONS = new Set([
  "adminSetWallet",
  "adminAdjustWallet",
  "adminSalary",
  "adminSetAdminSalary",
  "bau_drop",
]);
const FINANCIAL_KEY_RE =
  /^(coins|gems|moedas|diamantes|diamante|saldo|wallet|carteira|amount|valor|preco|price|salario\w*|coinsDelta|gemsDelta|antes|depois|deltas)$/i;
function maskFinancialValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(maskFinancialValue);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = FINANCIAL_KEY_RE.test(k) ? "***" : maskFinancialValue(v);
    }
    return out;
  }
  return value;
}
function maskAuditDetailForStaff(action: string, detail: string): string {
  if (FINANCIAL_AUDIT_ACTIONS.has(action)) {
    return "[detalhe financeiro oculto para staff]";
  }
  try {
    const parsed = JSON.parse(detail) as unknown;
    if (parsed && typeof parsed === "object") {
      return JSON.stringify(maskFinancialValue(parsed));
    }
  } catch {
    // texto livre: mascara números colados em moeda/diamante
  }
  return detail.replace(
    /(\d[\d.]*)\s*(moedas|diamantes|coins|gems)/gi,
    "*** $2",
  );
}

// C2 — movimentação atômica de saldo: o débito só acontece se o saldo
// atual cobrir o valor, numa única instrução (UPDATE ... WHERE saldo
// >= valor RETURNING). Sem ler-antes: duas compras concorrentes nunca
// deixam o saldo negativo nem debitam só uma. O crédito é incremento
// puro (nunca falha por saldo). Devolvem o saldo novo, ou null quando
// o débito foi recusado.
async function debitCoins(
  ctx: Ctx,
  profileId: number,
  amount: number,
): Promise<number | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .update(schema.profiles)
    .set({ coins: sql`${schema.profiles.coins} - ${amount}` })
    .where(
      and(
        eq(schema.profiles.id, profileId),
        sql`${schema.profiles.coins} >= ${amount}`,
      ),
    )
    .returning({ coins: schema.profiles.coins });
  return rows[0]?.coins ?? null;
}

async function debitGems(
  ctx: Ctx,
  profileId: number,
  amount: number,
): Promise<number | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .update(schema.profiles)
    .set({ gems: sql`${schema.profiles.gems} - ${amount}` })
    .where(
      and(
        eq(schema.profiles.id, profileId),
        sql`${schema.profiles.gems} >= ${amount}`,
      ),
    )
    .returning({ gems: schema.profiles.gems });
  return rows[0]?.gems ?? null;
}

async function creditCoins(
  ctx: Ctx,
  profileId: number,
  amount: number,
): Promise<number | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .update(schema.profiles)
    .set({ coins: sql`${schema.profiles.coins} + ${amount}` })
    .where(eq(schema.profiles.id, profileId))
    .returning({ coins: schema.profiles.coins });
  return rows[0]?.coins ?? null;
}

async function creditGems(
  ctx: Ctx,
  profileId: number,
  amount: number,
): Promise<number | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .update(schema.profiles)
    .set({ gems: sql`${schema.profiles.gems} + ${amount}` })
    .where(eq(schema.profiles.id, profileId))
    .returning({ gems: schema.profiles.gems });
  return rows[0]?.gems ?? null;
}

// C2 — troca de moedas em UMA instrução (exchangePack): debita a
// moeda paga e credita a recebida no mesmo UPDATE condicional — ou as
// duas pernas acontecem, ou nenhuma. Sem isso, o ciclo
// moedas→gemas→moedas podia lucrar para sempre (v2.52).
async function exchangeCurrencies(
  ctx: Ctx,
  profileId: number,
  pay: { currency: "coins" | "gems"; amount: number },
  get: { currency: "coins" | "gems"; amount: number },
): Promise<{ coins: number; gems: number } | null> {
  const db = ctx.db<typeof schema>();
  const payCol = pay.currency === "coins" ? schema.profiles.coins : schema.profiles.gems;
  const rows = await db
    .update(schema.profiles)
    .set({
      coins:
        pay.currency === "coins"
          ? sql`${schema.profiles.coins} - ${pay.amount}`
          : get.currency === "coins"
            ? sql`${schema.profiles.coins} + ${get.amount}`
            : sql`${schema.profiles.coins}`,
      gems:
        pay.currency === "gems"
          ? sql`${schema.profiles.gems} - ${pay.amount}`
          : get.currency === "gems"
            ? sql`${schema.profiles.gems} + ${get.amount}`
            : sql`${schema.profiles.gems}`,
    })
    .where(
      and(
        eq(schema.profiles.id, profileId),
        sql`${payCol} >= ${pay.amount}`,
      ),
    )
    .returning({ coins: schema.profiles.coins, gems: schema.profiles.gems });
  return rows[0] ?? null;
}

// C2 — strike atômico: o incremento acontece no banco (strikes =
// strikes + 1), não em JS — infrações concorrentes nunca perdem
// strikes. Devolve o total novo.
async function incrementStrikes(
  ctx: Ctx,
  profileId: number,
): Promise<number> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .update(schema.profiles)
    .set({ strikes: sql`${schema.profiles.strikes} + 1` })
    .where(eq(schema.profiles.id, profileId))
    .returning({ strikes: schema.profiles.strikes });
  return rows[0]?.strikes ?? 0;
}

async function requireOwnerSession(
  ctx: Ctx,
  callerProfileId: number,
  sessionToken?: string,
): Promise<void> {
  const sessionValid = await verifySession(ctx, callerProfileId, sessionToken);
  if (sessionValid && (await isOwnerProfile(ctx, callerProfileId))) {
    return;
  }
  // G1 (v3.0): punição SÓ para identidade AUTENTICADA. Sem sessão
  // válida, o callerProfileId é apenas um id ALEGADO — punir esse id
  // baniria a vítima indicada pelo atacante. Tentativa não
  // autenticada = negar + registrar evento SEM atribuir a ninguém
  // (profileId null; o id alegado vai só no detalhe, p/ forense).
  if (!sessionValid) {
    await logSecurityEvent(
      ctx,
      null,
      "admin_negado",
      `Tentativa de acesso ao Painel Admin sem sessão válida (perfil alegado: ${callerProfileId}). Nenhuma punição aplicada — a identidade não foi provada.`,
    );
    throw new Error("Acesso negado — esta função é somente do dono.");
  }
  await logSecurityEvent(
    ctx,
    callerProfileId,
    "admin_negado",
    "Tentativa de acesso ao Painel Admin por perfil autenticado que não é o dono.",
  );
  // Autenticado, não é o dono e não é staff: fingir ser o dono é
  // infração GRAVE (ban de 7 dias, ou permanente em reincidência).
  // Staff com cargo tentando função só do dono: negado e registrado,
  // mas SEM punição — ele tem painel legítimo, só passou do limite.
  try {
    const caller = await loadProfileRaw(ctx, callerProfileId);
    if ((await profileRole(ctx, callerProfileId)) !== "admin") {
      await recordInfraction(
        ctx,
        caller.id,
        "grave",
        "admin_falsificado",
        "Tentativa de ação de Admin sem ser o dono (sessão válida de jogador comum).",
      );
    }
  } catch {
    // perfil inexistente: nada a punir — a negação já protegeu
  }
  throw new Error("Acesso negado — esta função é somente do dono.");
}

/**
 * Painel limitado do staff (v2.77): dono entra com sessão + PIN (como
 * sempre); admin com cargo entra com a sessão dele, sem PIN. Jogador
 * comum é negado (e a tentativa falsa de Admin continua punida como
 * antes). Devolve o cargo de quem chamou.
 */
async function requireStaffOrOwner(
  ctx: Ctx,
  callerProfileId: number,
  sessionToken?: string,
  pin?: string,
): Promise<"owner" | "admin"> {
  if (await isOwnerProfile(ctx, callerProfileId)) {
    await requireAdmin(ctx, callerProfileId, sessionToken, pin);
    return "owner";
  }
  if (
    (await profileRole(ctx, callerProfileId)) === "admin" &&
    (await verifySession(ctx, callerProfileId, sessionToken))
  ) {
    return "admin";
  }
  // sem cargo ou sem sessão: mesmo caminho de negação do painel
  await requireOwnerSession(ctx, callerProfileId, sessionToken);
  throw new Error("Acesso negado — somente o dono ou um admin podem usar o Painel Admin.");
}

// Dono + sessão válida + PIN de segurança. O PIN errado NÃO pune: quem
// chegou até aqui já provou ser o dono com a sessão — errar o PIN é
// o dono digitando errado, e a negação + o registro no AntiXit são a
// proteção (o PIN sozinho não prova nada sem a sessão do dono).
async function requireAdmin(
  ctx: Ctx,
  callerProfileId: number,
  sessionToken?: string,
  pin?: string,
  opts?: { allowDefaultPin?: boolean },
): Promise<void> {
  await requireOwnerSession(ctx, callerProfileId, sessionToken);
  if (!(await verifyAdminPinLimited(ctx, callerProfileId, pin))) {
    await logSecurityEvent(
      ctx,
      callerProfileId,
      "admin_pin_errado",
      "PIN de segurança incorreto ao abrir o Painel Admin.",
    );
    throw new Error("PIN incorreto — tente de novo.");
  }
  // PIN ainda de fábrica: nenhuma ação de dono passa (nem leitura do
  // painel) até trocar — a única exceção é a própria troca
  // (adminChangePin, com sessão do dono + PIN atual), então o dono
  // nunca fica trancado fora: ele entra, vê o aviso e troca.
  // Staff não passa por aqui (painel limitado sem PIN do dono).
  if (!opts?.allowDefaultPin && (await adminPinIsDefault(ctx))) {
    throw new Error("Troque o PIN do Painel Admin para continuar — o PIN atual ainda é o de fábrica.");
  }
}

// M1 — reset/delete nunca podem ter o dono como alvo (nem o próprio
// dono, por engano ou sessão roubada). O adminBanProfile já bloqueava
// isso; aqui o bloqueio vale para reset e delete também.
async function assertNotOwnerTarget(
  ctx: Ctx,
  callerProfileId: number,
  targetProfileId: number,
): Promise<void> {
  if (targetProfileId === callerProfileId) {
    throw new Error("Você não pode aplicar esta ação na sua própria conta.");
  }
  if (await isOwnerProfile(ctx, targetProfileId)) {
    throw new Error("A conta do dono não pode ser alvo desta ação.");
  }
}

type PassRow = typeof schema.passProgress.$inferSelect;

async function loadPass(ctx: Ctx, profileId: number): Promise<PassRow> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.passProgress)
    .where(
      and(
        eq(schema.passProgress.profileId, profileId),
        eq(schema.passProgress.season, PASS_SEASON),
      ),
    )
    .limit(1);
  const existing = rows[0];
  if (existing) return existing;
  const inserted = await db
    .insert(schema.passProgress)
    .values({ profileId, season: PASS_SEASON })
    .returning();
  const row = inserted[0];
  if (!row) throw new Error("Não foi possível carregar o Passe de Elite.");
  return row;
}

function parseTierList(json: string): number[] {
  try {
    const v = JSON.parse(json) as unknown;
    return Array.isArray(v) ? v.filter((n): n is number => typeof n === "number") : [];
  } catch {
    return [];
  }
}

/** Violação de unicidade, incluindo o erro embrulhado pelo Drizzle
 * ("Failed query: ..." com a causa UNIQUE/constraint dentro) e o
 * duplicate key do Postgres. */
function isUniqueViolation(e: unknown): boolean {
  let cur: unknown = e;
  for (let depth = 0; depth < 5 && cur; depth++) {
    const msg = cur instanceof Error ? cur.message : String(cur);
    if (/unique|duplicate key|constraint/i.test(msg)) return true;
    const code = (cur as { code?: unknown }).code;
    if (code === "23505" || code === "SQLITE_CONSTRAINT_PRIMARYKEY" || code === "SQLITE_CONSTRAINT_UNIQUE") {
      return true;
    }
    cur = (cur as { cause?: unknown }).cause;
  }
  return false;
}

// v4.9 — etapa idempotente com reserva no ledger: a linha do ledger
// (chave única) é gravada ANTES do crédito de saldo. Se o processo
// morrer ou a chamada falhar depois do crédito, o retry encontra a
// reserva e NÃO credita de novo (antes: crédito primeiro, ledger
// depois — falha parcial + retry duplicava o saldo, porque o
// addLedger engolia o conflito de chave e o crédito já tinha caído).
// Devolve true se ESTA chamada reservou a etapa (e deve executá-la);
// false se a etapa já tinha sido reservada/executada antes. Erro que
// não é unicidade propaga — sem reserva, nada foi creditado.
async function reserveLedgerStep(
  ctx: Ctx,
  profileId: number,
  delta: number,
  reason: string,
  balanceAfter: number,
  currency: "coins" | "gems",
  idempotencyKey: string,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  try {
    await db.insert(schema.ledger).values({
      profileId,
      delta,
      reason,
      balanceAfter,
      currency,
      idempotencyKey,
    });
    return true;
  } catch (e) {
    if (isUniqueViolation(e)) return false;
    throw e;
  }
}

async function ledgerStepExists(ctx: Ctx, idempotencyKey: string): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select({ id: schema.ledger.id })
    .from(schema.ledger)
    .where(eq(schema.ledger.idempotencyKey, idempotencyKey))
    .limit(1);
  return rows.length > 0;
}

/** Remove uma reserva cuja etapa comprovadamente NÃO executou (ex.:
 * perfil sumiu e o crédito devolveu null) para o retry poder tentar. */
async function releaseLedgerStep(ctx: Ctx, idempotencyKey: string): Promise<void> {
  const db = ctx.db<typeof schema>();
  await db
    .delete(schema.ledger)
    .where(eq(schema.ledger.idempotencyKey, idempotencyKey))
    .catch(() => {});
}

/** Credita saldo uma única vez por chave: reserva no ledger, credita
 * por incremento e corrige o balanceAfter da reserva com o saldo
 * real. Retry com a mesma chave é no-op (devolve false). Se o perfil
 * não existir (crédito null, nada caiu), a reserva é liberada e o
 * erro propaga para a chamada poder ser repetida depois. */
async function creditWithLedgerReserve(
  ctx: Ctx,
  profileId: number,
  amount: number,
  reason: string,
  currency: "coins" | "gems",
  idempotencyKey: string,
  currentBalance: number,
): Promise<boolean> {
  if (amount <= 0) return false;
  const reserved = await reserveLedgerStep(
    ctx, profileId, amount, reason, currentBalance + amount, currency, idempotencyKey,
  );
  if (!reserved) return false;
  const after =
    currency === "coins"
      ? await creditCoins(ctx, profileId, amount)
      : await creditGems(ctx, profileId, amount);
  if (after === null) {
    await releaseLedgerStep(ctx, idempotencyKey);
    throw new Error("Perfil não encontrado para creditar. Entre novamente.");
  }
  const db = ctx.db<typeof schema>();
  await db
    .update(schema.ledger)
    .set({ balanceAfter: after })
    .where(eq(schema.ledger.idempotencyKey, idempotencyKey))
    .catch(() => {});
  return true;
}

// M4 — ledger com moeda e idempotência: TODA movimentação de moedas
// OU gemas passa por aqui, com a moeda explícita, o saldo APÓS naquela
// moeda e uma chave de idempotência única por operação. Uma segunda
// gravação com a mesma chave é ignorada (não duplica a linha) e uma
// falha de gravação vai para o log do servidor sem quebrar a ação.
async function addLedger(
  ctx: Ctx,
  profileId: number,
  delta: number,
  reason: string,
  balanceAfter: number,
  opts?: { currency?: "coins" | "gems"; idempotencyKey?: string },
) {
  const db = ctx.db<typeof schema>();
  try {
    await db.insert(schema.ledger).values({
      profileId,
      delta,
      reason,
      balanceAfter,
      currency: opts?.currency ?? "coins",
      idempotencyKey: opts?.idempotencyKey ?? randomUUID(),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // índice único da chave: replay idempotente — a linha já existe
    if (isUniqueViolation(e)) return;
    console.error("[gg-bilhar] falha ao gravar ledger:", msg);
  }
}

async function bumpMission(
  ctx: Ctx,
  profileId: number,
  missionId: string,
  by: number,
) {
  const db = ctx.db<typeof schema>();
  const def = MISSION_DEFS[missionId];
  if (!def) return;
  const period = periodFor(missionId);
  const rows = await db
    .select()
    .from(schema.missionProgress)
    .where(
      and(
        eq(schema.missionProgress.profileId, profileId),
        eq(schema.missionProgress.missionId, missionId),
        eq(schema.missionProgress.periodKey, period),
      ),
    )
    .limit(1);
  const existing = rows[0];
  if (existing) {
    await db
      .update(schema.missionProgress)
      .set({ progress: Math.min(def.target, existing.progress + by) })
      .where(eq(schema.missionProgress.id, existing.id));
  } else {
    await db.insert(schema.missionProgress).values({
      profileId,
      missionId,
      periodKey: period,
      progress: Math.min(def.target, by),
      claimed: 0,
    });
  }
}

async function unlockAchievement(
  ctx: Ctx,
  profileId: number,
  achievementId: string,
): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const def = ACHIEVEMENT_DEFS[achievementId];
  if (!def) return false;
  const rows = await db
    .select()
    .from(schema.achievements)
    .where(
      and(
        eq(schema.achievements.profileId, profileId),
        eq(schema.achievements.achievementId, achievementId),
      ),
    )
    .limit(1);
  if (rows[0]) return false;
  try {
    await db.insert(schema.achievements).values({ profileId, achievementId });
  } catch {
    return false; // unique index: another call unlocked it first
  }
  return true;
}

const stateResponse = z.object({
  profile: profileShape,
  ownedItems: z.array(z.string()),
  ledger: z.array(
    z.object({
      id: z.number(),
      delta: z.number(),
      reason: z.string(),
      balanceAfter: z.number(),
      // M4: moeda da linha ("coins" | "gems") — o balanceAfter é o
      // saldo daquela moeda.
      currency: z.string(),
      createdAt: z.string(),
    }),
  ),
  missions: z.array(
    z.object({
      missionId: z.string(),
      progress: z.number(),
      target: z.number(),
      reward: z.number(),
      rewardCurrency: z.enum(["coins", "gems"]),
      claimed: z.boolean(),
    }),
  ),
  achievements: z.array(z.string()),
  // Rank Global (Versão 2.31): temporary prize items still valid
  // (they are also merged into ownedItems above) and the season
  // medals this profile has earned, newest season first.
  tempItems: z.array(z.object({ itemId: z.string(), expiresAt: z.number() })),
  medals: z.array(
    z.object({
      season: z.string(),
      seasonLabel: z.string(),
      board: z.string(),
      place: z.number(),
    }),
  ),
  adClaimed: z.array(z.string()),
  canClaimDaily: z.boolean(),
  // Versão 2.64: Sequência de Login Diária — sequência atual, se pode
  // coletar hoje e a próxima recompensa do ciclo de 7 dias.
  dailyStreak: z.object({
    streak: z.number(),
    canClaim: z.boolean(),
    nextDay: z.number(),
    nextCoins: z.number(),
    nextGems: z.number(),
    track: z.array(z.object({ day: z.number(), coins: z.number(), gems: z.number() })),
  }),
  matchHistory: z.array(
    z.object({
      id: z.number(),
      mode: z.string(),
      won: z.boolean(),
      difficulty: z.string(),
      opponentName: z.string(),
      ballsPotted: z.number(),
      coinsEarned: z.number(),
      xpEarned: z.number(),
      /** Origem da partida (Versão 2.48): "ia" | "online" | "local". */
      origin: z.string(),
      /** Fase de torneio, quando a partida decidiu uma fase (Versão 2.48). */
      tournamentId: z.number().nullable(),
      tournamentStage: z.string().nullable(),
      /** Id do adversário online (Versão 2.55) — abre o card dele. */
      opponentProfileId: z.number().nullable(),
      opponentBadgeRole: badgeRoleSchema,
      createdAt: z.string(),
    }),
  ),
  /** Likes recebidos no perfil (Versão 2.55) — popularidade. */
  likeCount: z.number(),
  // Salário de admin (v2.77): aviso quando o salário mensal acabou de
  // cair nesta leitura (null nos outros casos) — o cliente mostra o
  // toast "Salário de admin: +X diamantes".
  adminSalaryNotice: z
    .object({ amount: z.number(), month: z.string() })
    .nullable(),
  /** Vitórias online e fotos desbloqueadas (Versão 2.60): o cliente
   * usa onlineWins para mostrar o progresso e unlockedPhotos para
   * saber quais fotos o perfil já pode equipar. */
  onlineWins: z.number(),
  unlockedPhotos: z.array(z.string()),
  /** Liga GG (Versão 2.66): pontos e divisão atuais, melhor divisão,
   * fim da temporada e pontos para a próxima divisão. */
  league: z.object({
    points: z.number(),
    division: z.number(),
    bestDivision: z.number(),
    seasonEndsAt: z.number(),
    nextPoints: z.number().nullable(),
  }),
  /** Evento de Natal GG (Versão 2.72): janela do evento, presente
   * de hoje e as 4 missões com progresso/recompensa/resgate. */
  christmas: z.object({
    id: z.string(),
    name: z.string(),
    nameEn: z.string(),
    theme: z.enum(["natal", "carnaval", "padrao"]),
    active: z.boolean(),
    startsAt: z.number(),
    endsAt: z.number(),
    serverNow: z.number(),
    giftCoins: z.number(),
    giftGems: z.number(),
    giftClaimed: z.boolean(),
    missions: z.array(
      z.object({
        missionId: z.string(),
        progress: z.number(),
        target: z.number(),
        rewardCoins: z.number(),
        rewardGems: z.number(),
        itemId: z.string().nullable(),
        rewardFragments: z.number(),
        fragmentCueId: z.string().nullable(),
        claimed: z.boolean(),
      }),
    ),
  }),
});

async function buildState(
  ctx: Ctx,
  profileId: number,
  opts?: { claimSalary?: boolean },
) {
  const db = ctx.db<typeof schema>();
  // a finished season pays its podiums the first time anyone reads
  // state after the month turns — no cron needed
  await settleRankingSeasons(ctx);
  // Salário de admin (v2.77): só quando o próprio admin está ativo no
  // jogo (login/leitura do próprio estado) — o dono lendo outro perfil
  // não dispara o pagamento nem consome o aviso.
  const adminSalaryNotice = opts?.claimSalary
    ? await claimAdminSalary(ctx, profileId)
    : null;
  const profile = await loadProfile(ctx, profileId);
  const inv = await db
    .select()
    .from(schema.inventory)
    .where(eq(schema.inventory.profileId, profileId));
  const temps = await activeTempItems(ctx, profileId);
  const medalRows = await db
    .select()
    .from(schema.seasonRewards)
    .where(eq(schema.seasonRewards.profileId, profileId))
    .orderBy(desc(schema.seasonRewards.id))
    .limit(24);
  const led = await db
    .select()
    .from(schema.ledger)
    .where(eq(schema.ledger.profileId, profileId))
    .orderBy(desc(schema.ledger.id))
    .limit(30);
  const ach = await db
    .select()
    .from(schema.achievements)
    .where(eq(schema.achievements.profileId, profileId));
  const adCl = await db
    .select()
    .from(schema.adClaims)
    .where(eq(schema.adClaims.profileId, profileId));
  const hist = await db
    .select()
    .from(schema.matchHistory)
    .where(eq(schema.matchHistory.profileId, profileId))
    .orderBy(desc(schema.matchHistory.id))
    // v3.1 (pedido do Tiago): histórico mostra só as últimas 5 partidas
    .limit(5);
  // Likes recebidos no perfil (Versão 2.55) — contagem do banco.
  // No Postgres o count(*) volta como string (bigint do pg); sem o
  // Number() o schema zod (z.number()) rejeita a resposta com 400.
  const likeRows = await db
    .select({ n: sql<number>`count(*)` })
    .from(schema.likes)
    .where(eq(schema.likes.likedProfileId, profileId));
  const likeCount = Number(likeRows[0]?.n ?? 0);
  // Fotos com requisito (Versão 2.60): vitórias online do histórico e
  // as fotos que este perfil já pode equipar — o cliente só exibe;
  // o desbloqueio de verdade é decidido em photoUnlockStatus.
  const onlineWins = await countOnlineWins(ctx, profileId);
  // v3.3: conquistas difíceis retroativas — quem já passou da meta
  // desbloqueia (e recebe) ao abrir o jogo; idempotente.
  const hardUnlocked = await checkHardAchievements(ctx, profileId, {
    onlineWins,
    ballsPotted: profile.ballsPotted,
  });
  if (hardUnlocked.length > 0) {
    for (const id of hardUnlocked) if (!ach.some((r) => r.achievementId === id)) ach.push({ id: 0, profileId, achievementId: id, unlockedAt: new Date() } as (typeof ach)[number]);
  }
  const unlockedPhotos: string[] = [];
  for (const [id, def] of Object.entries(ITEM_PRICES)) {
    if (!def.locked || def.slot !== "avatar") continue;
    const st = await photoUnlockStatus(ctx, profileId, def);
    if (st.unlocked) unlockedPhotos.push(id);
  }
  const missions = [];
  for (const [missionId, def] of Object.entries(MISSION_DEFS)) {
    const period = periodFor(missionId);
    const rows = await db
      .select()
      .from(schema.missionProgress)
      .where(
        and(
          eq(schema.missionProgress.profileId, profileId),
          eq(schema.missionProgress.missionId, missionId),
          eq(schema.missionProgress.periodKey, period),
        ),
      )
      .limit(1);
    const row = rows[0];
    missions.push({
      missionId,
      progress: row ? row.progress : 0,
      target: def.target,
      reward: def.reward,
      rewardCurrency: def.rewardCurrency ?? "coins",
      claimed: row ? row.claimed === 1 : false,
    });
  }
  return {
    profile: await toProfile(ctx, profile),
    ownedItems: [...new Set([...inv.map((r) => r.itemId), ...temps.map((r) => r.itemId)])],
    tempItems: temps.map((r) => ({ itemId: r.itemId, expiresAt: r.expiresAt })),
    medals: medalRows.map((r) => ({
      season: r.season,
      seasonLabel: seasonLabelPt(r.season),
      board: r.board,
      place: r.place,
    })),
    ledger: led.map((r) => ({
      id: r.id,
      delta: r.delta,
      reason: r.reason,
      balanceAfter: r.balanceAfter,
      currency: r.currency ?? "coins",
      createdAt: r.createdAt.toISOString(),
    })),
    missions,
    achievements: ach.map((r) => r.achievementId),
    adClaimed: adCl.map((r) => r.tier),
    canClaimDaily: profile.lastDaily !== todayKey() && profile.lastDaily !== tomorrowKey(),
    dailyStreak: dailyStreakView(profile.lastDaily, profile.loginStreak ?? 0, await getSetting(ctx, "dailyReward")),
    // Versão 2.66: Liga GG — pontos e divisão atuais, fim da temporada
    // e pontos para a próxima divisão (a leitura liquida a temporada
    // anterior e paga o prêmio, se ela já virou).
    league: await leagueView(ctx, profile),
    // Versão 2.72: Evento de Natal (banner + presente + missões).
    christmas: await christmasView(ctx, profileId),
    matchHistory: await Promise.all(hist.map(async (r) => ({
      id: r.id,
      mode: r.mode,
      won: r.won === 1,
      difficulty: r.difficulty,
      opponentName: r.opponentName,
      ballsPotted: r.ballsPotted,
      coinsEarned: r.coinsEarned,
      xpEarned: r.xpEarned,
      origin: r.origin ?? "ia",
      tournamentId: r.tournamentId,
      tournamentStage: r.tournamentStage,
      opponentProfileId: r.opponentProfileId ?? null,
      opponentBadgeRole: r.opponentProfileId
        ? await badgeRoleOf(ctx, await loadProfileRaw(ctx, r.opponentProfileId).catch(() => ({ id: r.opponentProfileId!, email: "", role: "player" })))
        : ("player" as const),
      createdAt: r.createdAt.toISOString(),
    }))),
    likeCount,
    adminSalaryNotice,
    onlineWins,
    unlockedPhotos,
  };
}

// ------------------------------------------------------- Rank Global -----
// Versão 2.31: the real global ranking the owner asked for — two boards
// (Nível and Vitórias), top 100, fed ONLY by matches recorded in the
// current calendar month ("season"), so the boards reset themselves
// every month with no cron and no fake rivals: every row is a real
// registered profile with real matches this season. When a season
// ends, the next state/leaderboard read settles it automatically: the
// top 3 of each board receive a season medal (season_rewards, shown in
// the profile), a coin prize in the ledger and a TEMPORARY premium cue
// for 30 days (temp_items). Settlement is idempotent — the unique
// (season, board, place) index pays each podium exactly once, and the
// "rankingSettledThrough" marker in game_settings records how far it
// has run. The marker starts at "the month before the system shipped":
// seasons that ended before the ranking existed pay nothing, because
// nobody was competing in them.

const RANKING_PRIZES: Array<{ place: number; coins: number; tempItemId: string }> = [
  { place: 1, coins: 5000, tempItemId: "cue-gold" },
  { place: 2, coins: 2500, tempItemId: "cue-neon" },
  { place: 3, coins: 1000, tempItemId: "cue-crystal" },
];
const RANKING_TEMP_DAYS = 30;
const RANKING_BOARDS = ["nivel", "vitorias"] as const;
type RankingBoard = (typeof RANKING_BOARDS)[number];

const MONTH_NAMES_PT = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

export function seasonKeyOf(d: Date): string {
  // M15 (v3.0): temporada mensal do Rank Global em America/Sao_Paulo
  // (UTC-3 fixo, igual ao dia do jogador) — antes era UTC e o ranking
  // virava às 21h de Brasília do último dia do mês.
  return new Date(d.getTime() - 3 * 60 * 60 * 1000).toISOString().slice(0, 7);
}

function currentSeasonKey(): string {
  return seasonKeyOf(new Date());
}

function shiftSeasonKey(key: string, deltaMonths: number): string {
  const [y = 1970, m = 1] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + deltaMonths, 1));
  return d.toISOString().slice(0, 7);
}

function seasonLabelPt(key: string): string {
  const [y = 1970, m = 1] = key.split("-").map(Number);
  return `${MONTH_NAMES_PT[m - 1] ?? ""} de ${y}`;
}

/** ISO instant when the given season ends (the 1st of the next month,
 * 00:00 em Brasília = 03:00 UTC — M15). */
function seasonResetIso(key: string): string {
  const [y = 1970, m = 1] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m, 1, 3, 0, 0)).toISOString();
}

type SeasonStatRow = typeof schema.seasonStats.$inferSelect;

/** One board's full ordering for a season: every profile that played
 * that season, best first. Nível ranks by season XP (level progress
 * this month; career level breaks ties), Vitórias by season wins. */
function orderBoard(rows: SeasonStatRow[], profilesById: Map<number, ProfileRow>, board: RankingBoard): SeasonStatRow[] {
  const lvl = (r: SeasonStatRow) => profilesById.get(r.profileId)?.level ?? 0;
  return [...rows].sort((a, b) =>
    board === "nivel"
      ? b.xp - a.xp || lvl(b) - lvl(a) || b.wins - a.wins || a.profileId - b.profileId
      : b.wins - a.wins || b.xp - a.xp || a.profileId - b.profileId,
  );
}

async function loadProfilesById(ctx: Ctx): Promise<Map<number, ProfileRow>> {
  const db = ctx.db<typeof schema>();
  const all = await db
    .select()
    .from(schema.profiles)
    .where(eq(schema.profiles.deleted, 0));
  return new Map(all.map((p) => [p.id, p]));
}

/** Pay one finished season's podiums. Safe to call repeatedly: the
 * marker advances month by month and each (season, board, place) row
 * can only ever be inserted once. */
async function settleRankingSeasons(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const lastSeason = shiftSeasonKey(currentSeasonKey(), -1);
  let marker = await getTextSetting(ctx, "rankingSettledThrough");
  if (marker == null) {
    // first run ever: nothing before the system existed is owed
    await setTextSetting(ctx, "rankingSettledThrough", lastSeason);
    return;
  }
  let guard = 0;
  while (marker < lastSeason && guard < 36) {
    guard += 1;
    const season = shiftSeasonKey(marker, 1);
    const rows = await db
      .select()
      .from(schema.seasonStats)
      .where(eq(schema.seasonStats.season, season));
    if (rows.length > 0) {
      const profilesById = await loadProfilesById(ctx);
      for (const board of RANKING_BOARDS) {
        const top = orderBoard(rows, profilesById, board).slice(0, 3);
        for (const [idx, row] of top.entries()) {
          const prize = RANKING_PRIZES[idx];
          if (!prize) continue;
          const profile = profilesById.get(row.profileId);
          if (!profile) continue;
          try {
            await db.insert(schema.seasonRewards).values({
              profileId: profile.id,
              season,
              board,
              place: prize.place,
              coins: prize.coins,
              tempItemId: prize.tempItemId,
              createdAt: Date.now(),
            });
          } catch {
            continue; // this podium was already paid — never pay twice
          }
          const coins = await creditCoins(ctx, profile.id, prize.coins);
          const newCoins = coins ?? profile.coins + prize.coins;
          await addLedger(
            ctx,
            profile.id,
            prize.coins,
            `Rank Global ${seasonLabelPt(season)} — ${prize.place}º lugar (${board === "nivel" ? "Nível" : "Vitórias"})`,
            newCoins,
            { currency: "coins", idempotencyKey: `ranking:${season}:${board}:${prize.place}` },
          );
          profilesById.set(profile.id, { ...profile, coins: newCoins });
          const expiresAt = Date.now() + RANKING_TEMP_DAYS * 24 * 60 * 60 * 1000;
          await db
            .insert(schema.tempItems)
            .values({
              profileId: profile.id,
              itemId: prize.tempItemId,
              expiresAt,
              source: `ranking-${season}-${board}-${prize.place}`,
              createdAt: Date.now(),
            })
            .onConflictDoUpdate({
              target: [schema.tempItems.profileId, schema.tempItems.itemId],
              set: { expiresAt, source: `ranking-${season}-${board}-${prize.place}` },
            });
        }
      }
    }
    marker = season;
    await setTextSetting(ctx, "rankingSettledThrough", marker);
  }
}

/** recordMatch feeds the current season's stats — the ONLY source the
 * global boards read, so a board place is always earned this month. */
async function bumpSeasonStats(ctx: Ctx, profileId: number, won: boolean, xpEarned: number) {
  const db = ctx.db<typeof schema>();
  const season = currentSeasonKey();
  await db
    .insert(schema.seasonStats)
    .values({ season, profileId, wins: won ? 1 : 0, xp: xpEarned })
    .onConflictDoUpdate({
      target: [schema.seasonStats.season, schema.seasonStats.profileId],
      set: {
        wins: sql`${schema.seasonStats.wins} + ${won ? 1 : 0}`,
        xp: sql`${schema.seasonStats.xp} + ${xpEarned}`,
      },
    });
}

/** Temporary items still inside their validity window — they count as
 * owned everywhere (shop, equip, match) until they expire. */
async function activeTempItems(ctx: Ctx, profileId: number) {
  const db = ctx.db<typeof schema>();
  const now = Date.now();
  const rows = await db
    .select()
    .from(schema.tempItems)
    .where(eq(schema.tempItems.profileId, profileId));
  return rows.filter((r) => r.expiresAt > now);
}

async function ownsItem(ctx: Ctx, profileId: number, itemId: string): Promise<boolean> {
  const db = ctx.db<typeof schema>();
  const perm = await db
    .select()
    .from(schema.inventory)
    .where(and(eq(schema.inventory.profileId, profileId), eq(schema.inventory.itemId, itemId)))
    .limit(1);
  if (perm[0]) return true;
  const temps = await activeTempItems(ctx, profileId);
  return temps.some((t) => t.itemId === itemId);
}


/** Aplica o resultado de UMA partida encerrada a UM perfil: moedas,
 * XP, nível, gemas de level-up, pontos do Passe, missões, conquistas,
 * histórico e Rank Global — exatamente as mesmas contas do
 * recordMatch, extraídas para cá (Versão 2.45) para a partida ao vivo
 * pagar os DOIS jogadores sem duplicar a economia.
 *
 * NÃO inclui os guardas do recordMatch (reserva atômica de 20 s,
 * validação AntiXit do placar, telemetria de tacadas): quem chama já
 * validou o resultado — o recordMatch antes dos guardas, e o
 * encerramento da sessão ao vivo ao resolver a tacada no servidor.
 * `nowMs` carimba lastMatchAt (o mesmo papel do stamp da reserva no
 * recordMatch). Devolve o mesmo resumo de recompensas do recordMatch. */
async function applyMatchResult(
  ctx: Ctx,
  profile: ProfileRow,
  input: {
    mode: "8ball" | "9ball";
    won: boolean;
    difficulty: "facil" | "medio" | "dificil" | "local";
    ballsPotted: number;
    opponentName?: string;
    tournamentId?: number;
    tournamentStage?: "quarters" | "semis" | "final";
    /** Id do adversário (Versão 2.55) — só em partida online. */
    opponentProfileId?: number;
    /** Origem da partida (Versão 2.48): "ia" (contra a IA), "online"
     * (ao vivo contra outro usuário) ou "local" (dois no mesmo
     * aparelho). Só "online" alimenta o Rank Global. */
    origin: "ia" | "online" | "local";
    /** G4 (v3.0): teto restante de recompensa contra IA/local na
     * janela de 24h (moedas e XP). Online não passa por aqui. */
    aiCoinsCapRemaining?: number;
    aiXpCapRemaining?: number;
  },
  nowMs: number,
): Promise<{
  coinsEarned: number;
  gemsEarned: number;
  xpEarned: number;
  newLevel: number;
  leveledUp: boolean;
  unlocked: string[];
}> {
  const db = ctx.db<typeof schema>();
  const diffBonus =
    input.difficulty === "dificil" ? 120 : input.difficulty === "medio" ? 60 : 0;
  const winBase = await getSetting(ctx, "winCoins");
  let coinsEarned = 0;
  let xpEarned = 20 + input.ballsPotted * 4;
  if (input.won) {
    coinsEarned = winBase + diffBonus;
    xpEarned += 60 + diffBonus / 2;
  }
  if (input.tournamentId && input.tournamentStage && input.won) {
    // GG AntiXit: the stage bonus is only paid when the
    // tournament is real, has this player in the bracket, is still
    // active, and this exact stage was never paid before — the old
    // code paid +150/+300 to ANY caller naming a stage. (Versão
    // 2.48: o torneio é um evento compartilhado, então a checagem é
    // por participação na chave, não por dono do torneio.)
    const tRows = await db
      .select()
      .from(schema.tournaments)
      .where(eq(schema.tournaments.id, input.tournamentId))
      .limit(1);
    const t = tRows[0];
    let isParticipant = false;
    try {
      const br = JSON.parse(t?.bracket ?? "[]") as Array<{
        a?: unknown; b?: unknown; aId?: unknown; bId?: unknown;
      }>;
      isParticipant = br.some(
        (m) =>
          m.aId === profile.id ||
          m.bId === profile.id ||
          (m.aId == null && m.a === profile.name) ||
          (m.bId == null && m.b === profile.name),
      );
    } catch {
      isParticipant = false;
    }
    let paidStages: string[] = [];
    try {
      const v = JSON.parse(t?.paidStages ?? "[]") as unknown;
      if (Array.isArray(v)) paidStages = v.filter((s): s is string => typeof s === "string");
    } catch {
      paidStages = [];
    }
    const bonus =
      input.tournamentStage === "final"
        ? 0 // final prize paid by updateTournament (champion)
        : input.tournamentStage === "semis"
          ? 300
          : 150;
    if (
      t &&
      isParticipant &&
      t.status === "active" &&
      bonus > 0
    ) {
      // C2: o bônus é por JOGADOR e fase (tournament_stage_bonuses):
      // a inserção acontece antes de pagar e o índice único recusa o
      // segundo pagamento da mesma fase para o mesmo jogador. O JSON
      // paidStages continua como espelho legado. Antes, o paidStages
      // era global por torneio: só o primeiro vencedor da fase
      // recebia, e dois vencedores em corrida se sobrescreviam.
      let paid = false;
      try {
        await db.insert(schema.tournamentStageBonuses).values({
          tournamentId: t.id,
          profileId: profile.id,
          stage: input.tournamentStage,
        });
        paid = true;
      } catch {
        paid = false;
      }
      if (paid) {
        coinsEarned += bonus;
        paidStages.push(input.tournamentStage);
        await db
          .update(schema.tournaments)
          .set({ paidStages: JSON.stringify(paidStages) })
          .where(eq(schema.tournaments.id, t.id));
      } else {
        await logSecurityEvent(
          ctx,
          profile.id,
          "bonus_torneio_invalido",
          `Bônus de ${input.tournamentStage} recusado: torneio ${input.tournamentId} com a fase já paga para você${riskNote(["repeated_reward"])}`,
        );
      }
    } else if (bonus > 0) {
      await logSecurityEvent(
        ctx,
        profile.id,
        "bonus_torneio_invalido",
        `Bônus de ${input.tournamentStage} recusado: torneio ${input.tournamentId} ${!t ? "inexistente" : !isParticipant ? "sem você na chave" : t.status !== "active" ? `com status ${t.status}` : "com a fase já paga"}${riskNote(["repeated_reward"])}`,
      );
    }
  }
  // Liga GG (Versão 2.66): só partida ONLINE alimenta a liga. O bônus
  // da divisão é pago sobre as moedas da vitória (base + dificuldade,
  // sem o bônus de torneio) e usa a divisão de ANTES desta partida.
  if (input.origin === "online") {
    const league = await applyLeagueMatch(ctx, profile, input.won);
    if (input.won && league.bonusPct > 0) {
      coinsEarned += Math.round(((winBase + diffBonus) * league.bonusPct) / 100);
    }
  }
  // VIP GG (v2.91): bônus de moedas nas vitórias enquanto o VIP vale.
  if (input.won && vipActiveAt(profile)) {
    const cfg = await getPremiumConfig(ctx);
    if (cfg.vip.winBonusPct > 0) {
      coinsEarned += Math.round(((winBase + diffBonus) * cfg.vip.winBonusPct) / 100);
    }
  }
  // G4: teto de recompensa IA/local por janela (recordMatch calcula
  // o restante a partir do histórico de 24h). A partida continua
  // registrada (vitória, missões, passe), só moedas/XP param de
  // pagar além do teto — farm fabricado tem retorno limitado/dia.
  if (input.origin !== "online") {
    if (input.aiCoinsCapRemaining !== undefined) {
      coinsEarned = Math.min(coinsEarned, Math.max(0, input.aiCoinsCapRemaining));
    }
    if (input.aiXpCapRemaining !== undefined) {
      xpEarned = Math.min(xpEarned, Math.max(0, input.aiXpCapRemaining));
    }
  }
  let level = profile.level;
  let xp = profile.xp + xpEarned;
  let leveledUp = false;
  while (xp >= xpForNextLevel(level)) {
    xp -= xpForNextLevel(level);
    level += 1;
    leveledUp = true;
  }
  // leveling up also pays gems (amount editable in the admin panel)
  const gemsEarned =
    (level - profile.level) * (await getSetting(ctx, "levelUpGems"));
  const wonCount = input.won ? 1 : 0;
  const lostCount = input.won ? 0 : 1;
  // C2: moedas/gemas/vitórias são incrementos no banco (nunca um
  // valor lido e regravado) — duas partidas aceitas em paralelo não
  // perdem recompensa. Nível/XP continuam calculados da leitura (a
  // reserva atômica de 20 s do recordMatch e a versão da sessão ao
  // vivo impedem duas aplicações para o mesmo perfil ao mesmo tempo).
  const updated = await db
    .update(schema.profiles)
    .set({
      coins: sql`${schema.profiles.coins} + ${coinsEarned}`,
      gems: sql`${schema.profiles.gems} + ${gemsEarned}`,
      level,
      xp,
      wins: sql`${schema.profiles.wins} + ${wonCount}`,
      losses: sql`${schema.profiles.losses} + ${lostCount}`,
      matches: sql`${schema.profiles.matches} + 1`,
      ballsPotted: sql`${schema.profiles.ballsPotted} + ${input.ballsPotted}`,
      // GG AntiXit V2: the atomic reservation at the top of this
      // handler already stamped lastMatchAt with this same nowMs;
      // the write is repeated here so the accepted match's stamp
      // stays explicit in the profile update
      lastMatchAt: nowMs,
    })
    .where(eq(schema.profiles.id, profile.id))
    .returning({ coins: schema.profiles.coins, gems: schema.profiles.gems });
  const coins = updated[0]?.coins ?? profile.coins + coinsEarned;
  const gems = updated[0]?.gems ?? profile.gems + gemsEarned;
  const wins = profile.wins + wonCount;
  const ballsPotted = profile.ballsPotted + input.ballsPotted;
  if (coinsEarned > 0) {
    await addLedger(
      ctx,
      profile.id,
      coinsEarned,
      input.won
        ? `Vitória (${input.mode === "8ball" ? "8 Ball" : "9 Ball"})`
        : "Recompensa de partida",
      coins,
      { currency: "coins" },
    );
  }
  // M4: as gemas de subida de nível também passam pelo ledger.
  if (gemsEarned > 0) {
    await addLedger(ctx, profile.id, gemsEarned, "Subiu de nível", gems, {
      currency: "gems",
    });
  }
  // Passe de Elite: every finished match feeds the season pass track.
  const pass = await loadPass(ctx, profile.id);
  const passGain = (input.won ? 100 : 40) + input.ballsPotted * 5;
  await db
    .update(schema.passProgress)
    .set({ points: sql`${schema.passProgress.points} + ${passGain}` })
    .where(eq(schema.passProgress.id, pass.id));
  await bumpMission(ctx, profile.id, "daily-play-1", 1);
  await bumpMission(ctx, profile.id, "daily-pot-5", input.ballsPotted);
  await bumpMission(ctx, profile.id, "weekly-pot-40", input.ballsPotted);
  // Evento de Natal (Versão 2.72): a mesma partida aceita alimenta
  // as missões do evento — só dentro da janela do evento.
  await applyChristmasMatch(ctx, profile.id, input);
  if (input.won) {
    await bumpMission(ctx, profile.id, "daily-win-1", 1);
    await bumpMission(ctx, profile.id, "daily-win-3", 1);
    await bumpMission(ctx, profile.id, "weekly-win-5", 1);
    if (input.difficulty === "dificil") {
      await bumpMission(ctx, profile.id, "daily-win-hard", 1);
    }
  }
  const unlocked: string[] = [];
  const checks: Array<[string, boolean]> = [
    ["first-win", wins >= 1],
    ["wins-10", wins >= 10],
    ["wins-50", wins >= 50],
    ["pot-100", ballsPotted >= 100],
    ["pot-500", ballsPotted >= 500],
    ["win-hard", input.won && input.difficulty === "dificil"],
    ["win-9ball", input.won && input.mode === "9ball"],
    ["rich-5000", coins >= 5000],
  ];
  for (const [id, ok] of checks) {
    if (ok && (await unlockAchievement(ctx, profile.id, id))) {
      unlocked.push(id);
    }
  }
  // Match history (Versão 2.22): the row is written with the
  // rewards THIS match actually paid, after every guard above has
  // passed — a rejected recordMatch never reaches the history.
  await db.insert(schema.matchHistory).values({
    profileId: profile.id,
    mode: input.mode,
    won: input.won ? 1 : 0,
    difficulty: input.difficulty,
    opponentName: input.opponentName ?? "",
    ballsPotted: input.ballsPotted,
    coinsEarned,
    xpEarned,
    // Prova de torneio (Versão 2.46): a fase e o torneio desta
    // partida, quando houver — updateTournament só coroa campeão
    // com uma final vencida registrada aqui.
    tournamentId: input.tournamentId ?? null,
    tournamentStage: input.tournamentStage ?? null,
    // Origem da partida (Versão 2.48): "ia" | "online" | "local".
    origin: input.origin,
    // Card de perfil (Versão 2.55): id do adversário online.
    opponentProfileId: input.opponentProfileId ?? null,
  });
  // Rank Global (Versão 2.31/2.48): a mesma partida aceita alimenta
  // as tábuas da temporada — MAS só quando é ONLINE, contra outro
  // usuário de verdade. Vitória contra a IA (ou local) paga XP,
  // moedas, missões e conquistas normalmente, mas NÃO entra no rank.
  if (input.origin === "online") {
    await bumpSeasonStats(ctx, profile.id, input.won, xpEarned);
  }
  // v3.3: conquistas difíceis — vitórias online contam do histórico
  // (já gravado acima); bolas do contador do perfil.
  const onlineWinsNow = input.origin === "online" && input.won ? await countOnlineWins(ctx, profile.id) : undefined;
  unlocked.push(...(await checkHardAchievements(ctx, profile.id, { onlineWins: onlineWinsNow, ballsPotted })));
  return { coinsEarned, gemsEarned, xpEarned, newLevel: level, leveledUp, unlocked };
}


// ------------------------------------------------------- partidas ao vivo --
// Versão 2.45: multiplayer de verdade. Quando o par se forma (fila ou
// convite), o servidor cria a sessão ao vivo (createLiveSessionForPair,
// chamada em tryPairQueue e acceptInvite) e a partida passa a ser
// autoritativa no servidor — as regras vivem em server/src/live.ts.
// Transporte: polling curto sobre POST /actions, estado versionado
// (a versão só muda quando o JOGO muda — o heartbeat do poll não a
// mexe, senão o baseVersion do submitLiveShot viveria desatualizado).

const liveBallSchema = z.object({
  n: z.number().int().min(0).max(15),
  x: z.number(),
  z: z.number(),
  active: z.boolean(),
});
const liveShotParamsSchema = z.object({
  angle: z.number(),
  power: z.number(),
  spinX: z.number(),
  spinY: z.number(),
  speedFactor: z.number(),
  // v3.2: Renascimento da Fênix armado nesta tacada (o servidor
  // valida taco equipado + uso único antes de salvar da derrota).
  fenixArmed: z.boolean().optional(),
});
const liveShotResultSchema = z.object({
  potted: z.array(z.number().int().min(1).max(15)).max(15),
  cuePotted: z.boolean(),
  firstHit: z.number().int().min(1).max(15).nullable(),
  anyHit: z.boolean(),
  railAfterHit: z.boolean(),
  balls: z.array(liveBallSchema).length(16),
});
const liveRewardsSchema = z.object({
  coinsEarned: z.number(),
  gemsEarned: z.number(),
  xpEarned: z.number(),
  newLevel: z.number(),
  leveledUp: z.boolean(),
  unlocked: z.array(z.string()),
  /** Aposta líquida da partida: +valor para o vencedor, -valor para
   * o perdedor, 0 sem aposta (Versão 2.48). */
  wager: z.number(),
  // v3.2: drop de fragmentos do vencedor online (null sem drop).
  fragment: fragmentAwardSchema.nullable().optional(),
});
const liveSessionViewSchema = z.object({
  sessionId: z.number(),
  status: z.enum(["waiting", "playing", "finished", "abandoned"]),
  mode: z.enum(["8ball", "9ball"]),
  version: z.number(),
  turnProfileId: z.number(),
  turnSecondsLeft: z.number(),
  /** Prazo do turno em epoch ms (mirando ou bola na mão; 0 só em sessão antiga) — o
   * cliente EXIBE o relógio a partir daqui (v2.65): ele só mostra o
   * tempo que o servidor manda, sem relógio próprio e sem drift. */
  turnDeadlineMs: z.number(),
  /** Horário do servidor ao montar esta visão (epoch ms). O cliente
   * estima o offset do relógio dele a partir daqui e ancora a
   * contagem num relógio monotônico — um celular com a hora errada
   * não congela nem pula o cronômetro (v2.68). */
  serverNowMs: z.number(),
  mySeat: z.number(),
  opponent: invitePerson.nullable(),
  balls: z.array(liveBallSchema),
  groups: z.tuple([
    z.enum(["solids", "stripes"]).nullable(),
    z.enum(["solids", "stripes"]).nullable(),
  ]),
  pottedBy: z.tuple([z.array(z.number()), z.array(z.number())]),
  turnSeat: z.number(),
  ballInHandSeat: z.number().nullable(),
  winnerSeat: z.number().nullable(),
  winReason: z.string(),
  foulMessage: z.string(),
  message: z.string(),
  lastShot: z
    .object({
      seat: z.number(),
      angle: z.number(),
      power: z.number(),
      spinX: z.number(),
      spinY: z.number(),
      speedFactor: z.number(),
      at: z.number(),
    })
    .nullable(),
  // Versão 2.48: mira ao vivo do jogador da vez e tacada em andamento
  // (o adversário vê o taco mirando e assiste à tacada em tempo real).
  aim: z
    .object({
      seat: z.number(),
      angle: z.number(),
      power: z.number(),
      cueX: z.number(),
      cueZ: z.number(),
      at: z.number(),
    })
    .nullable(),
  shotInFlight: z
    .object({
      seat: z.number(),
      angle: z.number(),
      power: z.number(),
      spinX: z.number(),
      spinY: z.number(),
      speedFactor: z.number(),
      at: z.number(),
    })
    .nullable(),
  // taco equipado do adversário (id do item — o cliente resolve as
  // cores/arte no catálogo dele) para o taco fantasma ter as cores dele
  // Frase rápida enviada na partida (v2.93): a última frase de
  // qualquer um dos dois, com o seat de quem mandou. O servidor só
  // aceita frase equipada (sendLivePhrase); o cliente mostra na
  // faixa de aviso quando o `at` muda.
  phrase: z
    .object({
      seat: z.number(),
      phraseId: z.string(),
      text: z.string(),
      at: z.number(),
    })
    .nullable(),
  opponentCueId: z.string().nullable(),
  // v2.69: conjunto de bolas DA PARTIDA (um só para os dois celulares).
  // Se qualquer jogador equipou as Bolas Neon, os dois veem o efeito
  // neon; senão vale o conjunto equipado do seat 0. O cliente resolve
  // cores/disco/brilho no catálogo dele a partir deste id.
  matchBallsId: z.string(),
  // Versão 2.48: aposta e revanche — o valor aparece para os dois
  // antes da partida começar, e o pedido de revanche com o prazo.
  wager: z
    .object({
      base: z.number(),
      amount: z.number(),
      game: z.number(),
      offerBySeat: z.number().nullable(),
      offerExpiresAt: z.number(),
    })
    .nullable(),
  // Versão 2.48: partida de torneio — o torneio e a fase que esta
  // sessão decide (null em partida online comum).
  tournament: z
    .object({
      id: z.number(),
      stage: z.enum(["quarters", "semis", "final"]),
    })
    .nullable(),
  shotCount: z.number(),
  opponentGone: z.boolean(),
  opponentLeft: z.boolean(),
  myRewards: liveRewardsSchema.nullable(),
});

type LiveSessionRow = typeof schema.liveSessions.$inferSelect;
type LiveSessionView = z.infer<typeof liveSessionViewSchema>;

function parseLiveState(row: LiveSessionRow): LiveState {
  const parsed = JSON.parse(row.state) as LiveState;
  if (!parsed || !Array.isArray(parsed.balls) || parsed.balls.length !== 16) {
    throw new Error("A sessão ao vivo está com o estado corrompido.");
  }
  // Versão 2.48: sessões gravadas antes da mira/voo ao vivo não têm
  // os campos novos — preenche com o padrão em vez de quebrar.
  if (parsed.aim === undefined) parsed.aim = null;
  if (parsed.shotInFlight === undefined) parsed.shotInFlight = null;
  if (parsed.lastAimAt === undefined) parsed.lastAimAt = 0;
  if (parsed.wager === undefined) parsed.wager = null;
  if (parsed.tournament === undefined) parsed.tournament = null;
  return parsed;
}

function liveSeatOf(row: LiveSessionRow, profileId: number): LiveSeat {
  return row.playerAId === profileId ? 0 : 1;
}

function liveProfileOf(row: LiveSessionRow, seat: LiveSeat): number {
  return seat === 0 ? row.playerAId : row.playerBId;
}

function assertLivePlayer(row: LiveSessionRow, profileId: number): LiveSeat {
  if (row.playerAId !== profileId && row.playerBId !== profileId) {
    throw new Error("Você não joga nesta partida.");
  }
  return liveSeatOf(row, profileId);
}

async function findActiveLiveSessionForPair(
  ctx: Ctx,
  aId: number,
  bId: number,
  mode: LiveMode,
): Promise<LiveSessionRow | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.liveSessions)
    .where(
      and(
        eq(schema.liveSessions.pairKey, livePairKey(aId, bId, mode)),
        inArray(schema.liveSessions.status, ["waiting", "playing"]),
      ),
    )
    .orderBy(desc(schema.liveSessions.id))
    .limit(1);
  return rows[0] ?? null;
}

async function findActiveLiveSession(ctx: Ctx, profileId: number): Promise<LiveSessionRow | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.liveSessions)
    .where(
      and(
        or(
          eq(schema.liveSessions.playerAId, profileId),
          eq(schema.liveSessions.playerBId, profileId),
        ),
        inArray(schema.liveSessions.status, ["waiting", "playing"]),
      ),
    )
    .orderBy(desc(schema.liveSessions.id))
    .limit(1);
  return rows[0] ?? null;
}

/** TODAS as sessões ativas do perfil (a mais antiga primeiro) — a
 * varredura anti-órfã precisa enxergar além da mais nova. */
async function findActiveLiveSessions(ctx: Ctx, profileId: number): Promise<LiveSessionRow[]> {
  const db = ctx.db<typeof schema>();
  return db
    .select()
    .from(schema.liveSessions)
    .where(
      and(
        or(
          eq(schema.liveSessions.playerAId, profileId),
          eq(schema.liveSessions.playerBId, profileId),
        ),
        inArray(schema.liveSessions.status, ["waiting", "playing"]),
      ),
    )
    .orderBy(schema.liveSessions.id);
}

/** A partida encerrada mais recente do perfil, dentro da janela em
 * que o resultado continua visível. Sem isso, o jogador que perdeu
 * (que só descobre o fim pelo poll) nunca veria o placar nem as
 * recompensas — o poll voltaria null. */
async function findRecentFinishedLiveSession(
  ctx: Ctx,
  profileId: number,
  now: number,
): Promise<LiveSessionRow | null> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.liveSessions)
    .where(
      and(
        or(
          eq(schema.liveSessions.playerAId, profileId),
          eq(schema.liveSessions.playerBId, profileId),
        ),
        eq(schema.liveSessions.status, "finished"),
        gt(schema.liveSessions.updatedAt, new Date(now - LIVE_RESULT_TTL_MS)),
      ),
    )
    .orderBy(desc(schema.liveSessions.updatedAt))
    .limit(1);
  return rows[0] ?? null;
}

async function loadLiveSession(ctx: Ctx, sessionId: number): Promise<LiveSessionRow> {
  const db = ctx.db<typeof schema>();
  const rows = await db
    .select()
    .from(schema.liveSessions)
    .where(eq(schema.liveSessions.id, sessionId))
    .limit(1);
  const row = rows[0];
  if (!row) throw new Error("Partida ao vivo não encontrada.");
  return row;
}

/** Grava o novo estado com concorrência otimista: só grava se a
 * versão no banco ainda for `expectedVersion`. Devolve a linha
 * atualizada, ou null quando outro escritor passou na frente. */
async function saveLiveSession(
  ctx: Ctx,
  row: LiveSessionRow,
  state: LiveState,
  patch: {
    status?: "waiting" | "playing" | "finished" | "abandoned";
    turnProfileId?: number;
    turnDeadlineMs?: number;
    winnerProfileId?: number | null;
  },
  expectedVersion: number,
): Promise<LiveSessionRow | null> {
  const db = ctx.db<typeof schema>();
  const updated = await db
    .update(schema.liveSessions)
    .set({
      state: JSON.stringify(state),
      status: patch.status ?? row.status,
      turnProfileId: patch.turnProfileId ?? row.turnProfileId,
      turnDeadlineMs: patch.turnDeadlineMs ?? row.turnDeadlineMs,
      winnerProfileId: patch.winnerProfileId ?? row.winnerProfileId,
      version: row.version + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(schema.liveSessions.id, row.id),
        eq(schema.liveSessions.version, expectedVersion),
      ),
    )
    .returning();
  if (updated[0]) notifyLiveSession(ctx, row.id);
  return updated[0] ?? null;
}

// ------------------------------------------------ lag online (v2.79) --
// Medição: a mira do adversário chegava ~4x/s e CADA envio escrevia o
// estado inteiro da sessão no Postgres e devolvia a sessão completa
// (que o cliente descartava); o long-poll do outro lado consultava o
// banco a cada 120 ms esperando mudança; e cada retorno do poll
// escrevia heartbeat + relia perfil/cargo/taco do adversário. Num
// Render free (Oregon) + Supabase, isso enfileirava e virava o lag
// que o dono sentia. Correções, sem mudar regra nenhuma:
// - a MIRA vive em memória do processo (presença efêmera: se o
//   servidor reiniciar, a próxima mira chega em ~200 ms) — sem
//   escrita no banco e com resposta mínima { ok: true };
// - o long-poll acorda por EVENTO em memória quando algo muda
//   (mira, tacada, versão), com conferência no banco só a cada 1 s
//   como rede de segurança (outro processo, evento perdido);
// - heartbeat só grava se estiver velho (>10 s) ou algo mudou;
// - a parte fixa da visão (adversário, taco, conjunto de bolas) é
//   cacheada por 20 s por sessão — não muda no meio da partida.
// O processo é único no Render free (mesma premissa do rate limit em
// memória); se um dia houver réplicas, mira/notify precisam ir para
// um canal compartilhado (ex.: WebSocket + Redis) — anotado aqui.
type LiveAimEntry = { aim: LiveAim | null; at: number };
const liveAimByDb = new WeakMap<object, Map<number, LiveAimEntry>>();
const liveWaitersByDb = new WeakMap<object, Map<number, Set<() => void>>>();
const liveViewCacheByDb = new WeakMap<
  object,
  Map<string, { at: number; opponent: Awaited<ReturnType<typeof publicPerson>> }>
>();

function liveAimMap(ctx: Ctx): Map<number, LiveAimEntry> {
  const db = ctx.db() as object;
  let m = liveAimByDb.get(db);
  if (!m) { m = new Map(); liveAimByDb.set(db, m); }
  return m;
}
type LivePhrase = { seat: LiveSeat; phraseId: string; text: string; at: number };
const livePhraseByDb = new WeakMap<object, Map<number, LivePhrase>>();
function livePhraseMap(ctx: Ctx): Map<number, LivePhrase> {
  const db = ctx.db() as object;
  let m = livePhraseByDb.get(db);
  if (!m) { m = new Map(); livePhraseByDb.set(db, m); }
  return m;
}
// v4.9: mira/frase em memória têm TTL e são limpas ao encerrar a
// sessão — antes os mapas só cresciam (uma entrada por sessão para
// sempre, vazamento lento de memória no processo único do Render).
const LIVE_EPHEMERAL_TTL_MS = 10 * 60_000;
export function pruneLiveEphemeralMemory(ctx: Ctx, now: number = Date.now()): void {
  for (const [id, entry] of liveAimMap(ctx)) {
    if (now - entry.at >= LIVE_EPHEMERAL_TTL_MS) liveAimMap(ctx).delete(id);
  }
  for (const [id, phrase] of livePhraseMap(ctx)) {
    if (now - phrase.at >= LIVE_EPHEMERAL_TTL_MS) livePhraseMap(ctx).delete(id);
  }
}
function clearLiveEphemeralMemory(ctx: Ctx, sessionId: number): void {
  liveAimMap(ctx).delete(sessionId);
  livePhraseMap(ctx).delete(sessionId);
}
/** Contagem para teste/diagnóstico (sem dado de jogador). */
export function liveEphemeralCounts(ctx: Ctx): { aim: number; phrase: number } {
  return { aim: liveAimMap(ctx).size, phrase: livePhraseMap(ctx).size };
}
function setLiveAimMemory(ctx: Ctx, sessionId: number, aim: LiveAim | null): void {
  pruneLiveEphemeralMemory(ctx);
  liveAimMap(ctx).set(sessionId, { aim, at: Date.now() });
  notifyLiveSession(ctx, sessionId, "aim");
}
/** Sobrepõe a mira em memória (mais nova) ao estado lido do banco. */
function overlayLiveAim(ctx: Ctx, sessionId: number, state: LiveState): LiveState {
  const entry = liveAimMap(ctx).get(sessionId);
  if (!entry) return state;
  if (entry.aim === null) {
    if (state.aim !== null && entry.at >= (state.aim.at ?? 0)) state.aim = null;
    return state;
  }
  // mira em memória só vale fresca (<2,5 s, o mesmo limite do
  // cliente): depois de falta/tacada ela nunca ressuscita na visão
  if (Date.now() - entry.aim.at < 2500 && (!state.aim || entry.aim.at >= state.aim.at)) {
    state.aim = entry.aim;
  } else if (state.aim && entry.aim.at >= state.aim.at) {
    state.aim = null;
  }
  return state;
}
// v2.81 (WebSocket): além de acordar o long-poll HTTP (fallback), cada
// mudança avisa os ouvintes registrados pelo servidor standalone, que
// empurra a mira/estado pelos sockets abertos daquela sessão. "aim" =
// só a mira mudou (mensagem pequena, sem ler o banco); "state" = o jogo
// mudou (tacada, turno, bola na mão, fim, revanche, presença).
export type LiveChangeKind = "aim" | "state";
const liveChangeListeners = new Set<(sessionId: number, kind: LiveChangeKind) => void>();
export function onLiveSessionChange(
  cb: (sessionId: number, kind: LiveChangeKind) => void,
): () => void {
  liveChangeListeners.add(cb);
  return () => liveChangeListeners.delete(cb);
}
/** Mira atual em memória da sessão (v2.81, para o push via WebSocket). */
export function getLiveAimMemory(ctx: Ctx, sessionId: number): LiveAim | null {
  return liveAimMap(ctx).get(sessionId)?.aim ?? null;
}
/**
 * Mira vinda de um socket JÁ autenticado (v2.81): identidade e seat
 * foram provados na abertura da conexão e o turno é conferido pelo
 * hub com o estado em memória — a mira é presença efêmera, não muda
 * estado do jogo, então não precisa reler perfil/sessão/banco a cada
 * envio (era o custo por mira do HTTP). Limites físicos e throttle
 * são os mesmos da ação liveAim; banimento/sessão revogada fecham o
 * socket na revalidação de 20 s do hub.
 */
export function setLiveAimFromSocket(
  ctx: Ctx,
  sessionId: number,
  seat: LiveSeat,
  aim: { angle: number; power: number; cueX: number; cueZ: number },
): boolean {
  if (![aim.angle, aim.power, aim.cueX, aim.cueZ].every(Number.isFinite)) return false;
  if (Math.abs(aim.cueX) > LIVE_PLAY_W / 2 + 0.12 || Math.abs(aim.cueZ) > LIVE_PLAY_H / 2 + 0.12) {
    return false;
  }
  const now = Date.now();
  const prev = liveAimMap(ctx).get(sessionId);
  if (prev?.aim && prev.aim.seat === seat && now - prev.aim.at < LIVE_AIM_MIN_MS) return false;
  setLiveAimMemory(ctx, sessionId, {
    seat,
    angle: ((aim.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
    power: Math.min(1, Math.max(0, aim.power)),
    cueX: aim.cueX,
    cueZ: aim.cueZ,
    at: now,
  });
  return true;
}
function notifyLiveSession(ctx: Ctx, sessionId: number, kind: LiveChangeKind = "state"): void {
  const waiters = liveWaitersByDb.get(ctx.db() as object)?.get(sessionId);
  if (waiters) for (const wake of [...waiters]) wake();
  for (const cb of [...liveChangeListeners]) {
    try {
      cb(sessionId, kind);
    } catch {
      // ouvinte quebrado nunca derruba a ação do jogo
    }
  }
}
/** Espera um aviso de mudança da sessão ou o prazo (o que vier antes). */
function waitLiveSessionChange(ctx: Ctx, sessionId: number, ms: number): Promise<void> {
  const db = ctx.db() as object;
  let bySession = liveWaitersByDb.get(db);
  if (!bySession) { bySession = new Map(); liveWaitersByDb.set(db, bySession); }
  let set = bySession.get(sessionId);
  if (!set) { set = new Set(); bySession.set(sessionId, set); }
  return new Promise<void>((resolve) => {
    const done = () => { clearTimeout(timer); set!.delete(done); resolve(); };
    const timer = setTimeout(done, ms);
    set!.add(done);
  });
}

/** Reaplica SÓ os campos efêmeros que o chamador mudou (diff entre o
 * estado lido e o estado pretendido) sobre o estado fresco do banco.
 * Campos de jogo (bolas, turno, vencedor, aposta...) nunca são
 * copiados de uma leitura velha. Devolve true se algo foi aplicado. */
function applyEphemeralDiff(
  base: LiveState,
  intended: LiveState,
  fresh: LiveState,
): boolean {
  let applied = false;
  for (const seat of [0, 1] as LiveSeat[]) {
    if (intended.lastSeen[seat] !== base.lastSeen[seat]) {
      fresh.lastSeen[seat] = intended.lastSeen[seat]!;
      applied = true;
    }
    if (intended.leftAt[seat] !== base.leftAt[seat]) {
      fresh.leftAt[seat] = intended.leftAt[seat]!;
      applied = true;
    }
  }
  if (JSON.stringify(intended.aim ?? null) !== JSON.stringify(base.aim ?? null)) {
    fresh.aim = intended.aim ?? null;
    applied = true;
  }
  if (
    JSON.stringify(intended.shotInFlight ?? null) !==
    JSON.stringify(base.shotInFlight ?? null)
  ) {
    if (intended.shotInFlight === null) {
      // limpar voo: só limpa o MESMO voo que o chamador viu
      if (
        fresh.shotInFlight &&
        base.shotInFlight &&
        fresh.shotInFlight.seat === base.shotInFlight.seat &&
        fresh.shotInFlight.at === base.shotInFlight.at
      ) {
        fresh.shotInFlight = null;
        applied = true;
      }
    } else if (
      !fresh.shotInFlight &&
      fresh.winnerSeat === null &&
      fresh.turnSeat === intended.shotInFlight.seat
    ) {
      // marcar voo: só se o turno fresco ainda for de quem tacou
      fresh.shotInFlight = intended.shotInFlight;
      fresh.aim = null;
      applied = true;
    }
  }
  const baseOffer = base.wager?.offer ?? null;
  const intendedOffer = intended.wager?.offer ?? null;
  if (JSON.stringify(intendedOffer) !== JSON.stringify(baseOffer) && fresh.wager) {
    if (intendedOffer && !fresh.wager.offer) {
      fresh.wager.offer = intendedOffer;
      applied = true;
    } else if (
      !intendedOffer &&
      JSON.stringify(fresh.wager.offer ?? null) === JSON.stringify(baseOffer)
    ) {
      fresh.wager.offer = null;
      applied = true;
    }
  }
  return applied;
}

/** Grava presença (heartbeat / saída / voo / oferta de revanche) SEM
 * mexer na versão: a versão só muda quando o JOGO muda.
 * v4.9: o UPDATE é condicional (id + version + status + state lido).
 * Antes era incondicional: um heartbeat com estado velho sobrescrevia
 * a tacada/turno/fim que outro escritor tinha acabado de gravar
 * (ressuscitava estado). Em conflito, relê e reaplica só o campo
 * efêmero que o chamador mudou sobre o estado fresco; se o status
 * mudou (ex.: partida encerrou), desiste sem ressuscitar nada.
 * Devolve a linha/estado vigentes e se a gravação foi aplicada. */
export async function touchLiveSession(
  ctx: Ctx,
  row: LiveSessionRow,
  state: LiveState,
): Promise<{ row: LiveSessionRow; state: LiveState; applied: boolean }> {
  const db = ctx.db<typeof schema>();
  let baseRow = row;
  let baseState: LiveState;
  try {
    baseState = parseLiveState(row);
  } catch {
    baseState = state;
  }
  let intended = state;
  for (let attempt = 0; attempt < 3; attempt++) {
    const json = JSON.stringify(intended);
    const updated = await db
      .update(schema.liveSessions)
      .set({ state: json, updatedAt: new Date() })
      .where(
        and(
          eq(schema.liveSessions.id, baseRow.id),
          eq(schema.liveSessions.version, baseRow.version),
          eq(schema.liveSessions.status, baseRow.status),
          eq(schema.liveSessions.state, baseRow.state),
        ),
      )
      .returning();
    if (updated[0]) {
      notifyLiveSession(ctx, baseRow.id);
      return { row: updated[0], state: intended, applied: true };
    }
    const fresh = await loadLiveSession(ctx, baseRow.id);
    const freshState = parseLiveState(fresh);
    if (fresh.status !== baseRow.status) {
      // o jogo mudou de fase (encerrou/abandonou): não ressuscita
      return { row: fresh, state: freshState, applied: false };
    }
    const merged = parseLiveState(fresh);
    if (!applyEphemeralDiff(baseState, intended, merged)) {
      return { row: fresh, state: freshState, applied: false };
    }
    baseRow = fresh;
    baseState = freshState;
    intended = merged;
  }
  const fresh = await loadLiveSession(ctx, row.id);
  return { row: fresh, state: parseLiveState(fresh), applied: false };
}

/** G7 (v3.0): devolve a reserva (escrow) da aposta aos dois — usado
 * quando a sessão nunca vira partida (duplicada na corrida, espera
 * abandonada, conta apagada). Quem chama garante a chamada única via
 * CAS de status. v4.9: a idempotência é reservada no ledger ANTES de
 * creditar cada jogador — falha parcial (um recebeu, o outro não) +
 * retry completa só quem falta, sem devolver duas vezes a quem já
 * recebeu (antes o crédito vinha antes do ledger e o retry duplicava). */
async function refundWagerEscrow(
  ctx: Ctx,
  playerIds: [number, number],
  amount: number,
  escrowId: string,
): Promise<void> {
  let firstError: unknown = null;
  for (const pid of playerIds) {
    try {
      const profile = await loadProfileRaw(ctx, pid).catch(() => null);
      await creditWithLedgerReserve(
        ctx,
        pid,
        amount,
        "Aposta devolvida (escrow da partida online)",
        "coins",
        `wager-escrow-refund:${escrowId}:${pid}`,
        profile?.coins ?? 0,
      );
    } catch (e) {
      // um jogador falhando não bloqueia o reembolso do outro; o
      // erro sobe no fim para quem chamou saber que falta alguém
      if (firstError === null) firstError = e;
    }
  }
  if (firstError !== null) throw firstError;
}

/** Cria a sessão do par (idempotente: devolve a ativa se já existir).
 * playerA é sempre o menor id — o seat é determinístico dos dois
 * lados. A saída é de quem quebrou (`breakerId`), com bola na mão e
 * com o prazo de 45 s já correndo (posicionar + mirar dentro dele —
 * sem isso o cronômetro ficava parado nos 45 na bola na mão, a
 * reclamação do amigo do dono). Versão 2.48: a sessão nasce com
 * a aposta do par (menor nível dos dois) e só é criada se os dois
 * tiverem saldo para ela. */
async function createLiveSessionForPair(
  ctx: Ctx,
  aId: number,
  bId: number,
  mode: LiveMode,
  breakerId: number,
  wagerOverride?: { base: number; amount: number; game: number },
  tournament?: { id: number; stage: "quarters" | "semis" | "final" } | null,
): Promise<LiveSessionRow | null> {
  const db = ctx.db<typeof schema>();
  if (aId === bId) throw new Error("Você não pode jogar uma partida online contra si mesmo.");
  const existing = await findActiveLiveSessionForPair(ctx, aId, bId, mode);
  const now = Date.now();
  if (existing) {
    // Versão 2.48 (fila devolvendo a partida velha): a sessão só é
    // reaproveitada se alguém ainda estiver nela. Se os dois saíram
    // (ou sumiram há mais de 75 s), ela está morta — abandona e cria
    // uma partida nova, em vez de jogar os dois de volta na mesa velha.
    const st = parseLiveState(existing);
    const gone = (seat: LiveSeat): boolean =>
      st.leftAt[seat] > 0 || (st.lastSeen[seat] > 0 && now - st.lastSeen[seat] > LIVE_STALE_MS);
    if (gone(0) && gone(1)) {
      // Os dois sumiram: liquida como abandono de quem sumiu PRIMEIRO
      // (antes a sessão virava "abandoned" sem vencedor, sem aposta,
      // sem histórico/liga — a fuga da aposta do achado A1).
      await settleGoneLiveSession(ctx, existing, st, now);
    } else {
      return existing;
    }
  }
  // Versão 2.48 (aposta): a sessão só nasce se os dois tiverem saldo
  // para a aposta — quem não tem é avisado antes de entrar na partida.
  // Partida de torneio não tem aposta: o prêmio é o do evento.
  const profileA = await loadProfile(ctx, aId);
  const profileB = await loadProfile(ctx, bId);
  const wager = tournament
    ? null
    : (wagerOverride ?? wagerForPair(profileA.level, profileB.level));
  for (const p of [profileA, profileB]) {
    if (wager && p.coins < wager.amount) {
      throw new Error(
        `Saldo insuficiente para a aposta desta partida (${wager.amount.toLocaleString("pt-BR")} moedas). Junte mais moedas antes de jogar online.`,
      );
    }
  }
  const playerAId = Math.min(aId, bId);
  const playerBId = Math.max(aId, bId);
  const breakerSeat: LiveSeat = breakerId === playerAId ? 0 : 1;
  // G7 (v3.0) ESCROW: a aposta é DEBITADA dos dois na criação da
  // sessão (débito condicional atômico) — ninguém gasta o valor da
  // aposta durante a partida e a liquidação paga o pote inteiro ao
  // vencedor. Se o segundo débito falhar ou a inserção quebrar, a
  // reserva é devolvida na hora. Janela residual honesta: crash do
  // processo entre o débito e a inserção deixaria a reserva sem
  // sessão (ledger "Aposta reservada" identifica o escrowId para
  // reparo manual no Admin); fechar isso pede transação de banco.
  let escrowId: string | null = null;
  if (wager && wager.amount > 0) {
    escrowId = randomUUID();
    const debitA = await debitCoins(ctx, aId, wager.amount);
    if (debitA === null) {
      throw new Error(
        `Saldo insuficiente para a aposta desta partida (${wager.amount.toLocaleString("pt-BR")} moedas). Junte mais moedas antes de jogar online.`,
      );
    }
    await addLedger(ctx, aId, -wager.amount, "Aposta reservada (escrow da partida online)", debitA, {
      currency: "coins",
      idempotencyKey: `wager-escrow:${escrowId}:${aId}`,
    });
    const debitB = await debitCoins(ctx, bId, wager.amount);
    if (debitB === null) {
      // só o primeiro foi debitado: devolve só ele (reserva idempotente)
      await creditWithLedgerReserve(
        ctx, aId, wager.amount, "Aposta devolvida (escrow da partida online)",
        "coins", `wager-escrow-refund:${escrowId}:${aId}`, debitA,
      ).catch(() => false);
      throw new Error(
        `Saldo insuficiente para a aposta desta partida (${wager.amount.toLocaleString("pt-BR")} moedas). Junte mais moedas antes de jogar online.`,
      );
    }
    await addLedger(ctx, bId, -wager.amount, "Aposta reservada (escrow da partida online)", debitB, {
      currency: "coins",
      idempotencyKey: `wager-escrow:${escrowId}:${bId}`,
    });
  }
  const state = initialLiveState(
    mode,
    breakerSeat,
    now,
    wager ? { ...wager, escrow: escrowId !== null, escrowId: escrowId ?? undefined } : undefined,
    tournament ?? undefined,
  );
  let inserted;
  try {
    inserted = await db
      .insert(schema.liveSessions)
      .values({
        pairKey: livePairKey(aId, bId, mode),
        mode,
        playerAId,
        playerBId,
        status: "playing",
        turnProfileId: breakerId,
        version: 1,
        turnDeadlineMs: nextTurnDeadline(now),
        winnerProfileId: null,
        state: JSON.stringify(state),
      })
      .returning();
  } catch (e) {
    if (wager && escrowId) {
      await refundWagerEscrow(ctx, [aId, bId], wager.amount, escrowId).catch(() => undefined);
    }
    throw e;
  }
  const row = inserted[0] ?? null;
  if (!row) {
    if (wager && escrowId) {
      await refundWagerEscrow(ctx, [aId, bId], wager.amount, escrowId).catch(() => undefined);
    }
    return null;
  }
  // Corrida: dois criadores ao mesmo tempo geram duas sessões — fica
  // a mais antiga e as outras são abandonadas (nenhuma tacada
  // aconteceu ainda, então nada se perde).
  const actives = await db
    .select()
    .from(schema.liveSessions)
    .where(
      and(
        eq(schema.liveSessions.pairKey, livePairKey(aId, bId, mode)),
        inArray(schema.liveSessions.status, ["waiting", "playing"]),
      ),
    )
    .orderBy(schema.liveSessions.id);
  if (actives.length > 1) {
    const keep = actives[0]!;
    for (const extra of actives.slice(1)) {
      // CAS: só quem vira o status devolve o escrow da sessão extra
      // (os dois criadores debitaram os dois jogadores; a sessão que
      // fica mantém a reserva dela, a extra é reembolsada uma vez).
      const flipped = await db
        .update(schema.liveSessions)
        .set({ status: "abandoned", updatedAt: new Date() })
        .where(
          and(
            eq(schema.liveSessions.id, extra.id),
            inArray(schema.liveSessions.status, ["waiting", "playing"]),
          ),
        )
        .returning({ id: schema.liveSessions.id });
      if (flipped[0]) {
        clearLiveEphemeralMemory(ctx, extra.id);
        try {
          const extraState = parseLiveState(extra);
          if (extraState.wager?.escrow && extraState.wager.escrowId && extraState.wager.amount > 0) {
            await refundWagerEscrow(
              ctx,
              [extra.playerAId, extra.playerBId],
              extraState.wager.amount,
              extraState.wager.escrowId,
            );
          }
        } catch {
          // estado ilegível: o ledger do escrow identifica a reserva
        }
      }
    }
    if (keep.id !== row.id) return keep;
  }
  return row;
}

/** Trava em memória por sessão para a liquidação: duas chamadas de
 * finishLiveSession da MESMA sessão serializam neste processo (a
 * premissa de processo único já vale para mira/rate-limit). Sem ela,
 * a retomada de uma liquidação interrompida poderia correr em
 * paralelo com o liquidante original e aplicar recompensa 2x. */
const liveSettleLocksByDb = new WeakMap<object, Map<number, Promise<void>>>();
async function withLiveSettleLock<T>(
  ctx: Ctx,
  sessionId: number,
  fn: () => Promise<T>,
): Promise<T> {
  const db = ctx.db() as object;
  let map = liveSettleLocksByDb.get(db);
  if (!map) { map = new Map(); liveSettleLocksByDb.set(db, map); }
  const prev = map.get(sessionId);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const chain = (prev ?? Promise.resolve()).then(() => gate);
  map.set(sessionId, chain);
  if (prev) await prev.catch(() => {});
  try {
    return await fn();
  } finally {
    release();
    if (map.get(sessionId) === chain) map.delete(sessionId);
  }
}

type MatchRewards = {
  coinsEarned: number;
  gemsEarned: number;
  xpEarned: number;
  newLevel: number;
  leveledUp: boolean;
  unlocked: string[];
};
/** Etapas da liquidação já aplicadas, gravadas no próprio estado da
 * sessão (sem migration): a retomada pula o que já caiu. */
type SettledSteps = {
  winnerRewards?: MatchRewards;
  loserRewards?: MatchRewards;
  wagerPaid?: number;
  fragmentDone?: boolean;
  fragment?: FragmentAward | null;
};
type LiveStateWithSteps = LiveState & { settledSteps?: SettledSteps };

/** Encerra a sessão e liquida os DOIS jogadores (vitória/derrota com
 * as mesmas contas do recordMatch).
 * v4.9 (liquidação retomável/idempotente): antes, se o processo
 * morresse ou uma etapa falhasse depois da reivindicação
 * (status=finished), a partida ficava encerrada SEM recompensas para
 * sempre — nova chamada só relia a linha. Agora:
 * - sessão já finished e não settled: a nova chamada RETOMA a
 *   liquidação de onde parou (etapas gravadas em settledSteps);
 * - cada etapa (recompensa do vencedor, do perdedor, aposta,
 *   fragmento) só aplica uma vez — aposta ainda tem reserva no
 *   ledger antes do crédito;
 * - jogador BANIDO liquida igual (loadProfileRaw só nesta
 *   liquidação): banir no meio/fim da partida não trava a aposta do
 *   adversário nem apaga o resultado. */
async function finishLiveSession(
  ctx: Ctx,
  row: LiveSessionRow,
  state: LiveState,
  winnerProfileId: number,
  reason: string,
): Promise<LiveSessionRow> {
  return withLiveSettleLock(ctx, row.id, () =>
    finishLiveSessionLocked(ctx, row, state, winnerProfileId, reason),
  );
}

async function finishLiveSessionLocked(
  ctx: Ctx,
  row: LiveSessionRow,
  state: LiveState,
  winnerProfileId: number,
  reason: string,
): Promise<LiveSessionRow> {
  const db = ctx.db<typeof schema>();
  let claimedRow: LiveSessionRow;
  let s = state as LiveStateWithSteps;
  let winnerId = winnerProfileId;

  if (row.status === "finished" || row.status === "abandoned") {
    // Retomada: relê a linha vigente (a do chamador pode estar velha).
    const fresh = await loadLiveSession(ctx, row.id);
    if (fresh.status !== "finished") return fresh;
    const freshState = parseLiveState(fresh) as LiveStateWithSteps;
    if (freshState.settled) return fresh;
    const freshWinner =
      fresh.winnerProfileId ??
      (freshState.winnerSeat !== null
        ? liveProfileOf(fresh, freshState.winnerSeat)
        : null);
    if (freshWinner === null) return fresh;
    winnerId = freshWinner;
    // Reivindica a retomada (CAS versão+status+state, sob a trava em
    // memória): só um liquidante por vez neste processo.
    const claimed = await db
      .update(schema.liveSessions)
      .set({ version: fresh.version + 1, updatedAt: new Date() })
      .where(
        and(
          eq(schema.liveSessions.id, fresh.id),
          eq(schema.liveSessions.version, fresh.version),
          eq(schema.liveSessions.status, "finished"),
          eq(schema.liveSessions.state, fresh.state),
        ),
      )
      .returning();
    if (!claimed[0]) return loadLiveSession(ctx, row.id);
    claimedRow = claimed[0];
    s = freshState;
  } else {
    const winnerSeat0: LiveSeat = winnerId === row.playerAId ? 0 : 1;
    s.winnerSeat = winnerSeat0;
    s.winReason = reason;
    s.message = reason;
    const claimed = await db
      .update(schema.liveSessions)
      .set({
        state: JSON.stringify(s),
        status: "finished",
        winnerProfileId: winnerId,
        version: row.version + 1,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(schema.liveSessions.id, row.id),
          eq(schema.liveSessions.version, row.version),
          inArray(schema.liveSessions.status, ["waiting", "playing"]),
        ),
      )
      .returning();
    if (!claimed[0]) {
      // Outro escritor encerrou primeiro: se a liquidação dele não
      // completou, esta chamada (serializada pela trava) retoma.
      const fresh = await loadLiveSession(ctx, row.id);
      if (fresh.status === "finished" && !parseLiveState(fresh).settled) {
        return finishLiveSessionLocked(ctx, fresh, parseLiveState(fresh), winnerId, reason);
      }
      return fresh;
    }
    claimedRow = claimed[0];
  }

  const winnerSeat: LiveSeat = winnerId === claimedRow.playerAId ? 0 : 1;
  const loserSeat: LiveSeat = winnerSeat === 0 ? 1 : 0;
  const loserId = liveProfileOf(claimedRow, loserSeat);
  s.winnerSeat = winnerSeat;
  if (!s.winReason) s.winReason = reason;
  if (!s.message) s.message = s.winReason;
  const steps: SettledSteps = s.settledSteps ?? {};
  s.settledSteps = steps;

  // Persiste o progresso da liquidação sem sobrescrever escrita
  // concorrente legítima (ex.: oferta de revanche gravada via
  // touchLiveSession): CAS pelo state anterior; em conflito, relê e
  // funde só os campos de liquidação sobre o estado fresco.
  let lastJson = claimedRow.state;
  const persist = async (): Promise<void> => {
    for (let attempt = 0; attempt < 3; attempt++) {
      const json = JSON.stringify(s);
      const updated = await db
        .update(schema.liveSessions)
        .set({ state: json, updatedAt: new Date() })
        .where(
          and(
            eq(schema.liveSessions.id, claimedRow.id),
            eq(schema.liveSessions.version, claimedRow.version),
            eq(schema.liveSessions.status, "finished"),
            eq(schema.liveSessions.state, lastJson),
          ),
        )
        .returning();
      if (updated[0]) {
        claimedRow = updated[0];
        lastJson = json;
        return;
      }
      const fresh = await loadLiveSession(ctx, claimedRow.id);
      const freshState = parseLiveState(fresh) as LiveStateWithSteps;
      freshState.settled = s.settled;
      freshState.settledRewards = s.settledRewards;
      freshState.settledSteps = steps;
      freshState.winnerSeat = s.winnerSeat;
      freshState.winReason = s.winReason;
      s = freshState;
      claimedRow = fresh;
      lastJson = fresh.state;
    }
  };

  if (!s.settled) {
    const nowMs = Date.now();
    // Banido liquida: raw só aqui, nunca nas ações do jogador.
    const winner = await loadProfileRaw(ctx, winnerId);
    const loser = await loadProfileRaw(ctx, loserId);
    if (!steps.winnerRewards) {
      steps.winnerRewards = await applyMatchResult(
        ctx,
        winner,
        {
          mode: claimedRow.mode,
          won: true,
          difficulty: difficultyForLevel(loser.level),
          ballsPotted: s.pottedBy[winnerSeat].length,
          opponentName: loser.name,
          origin: "online",
          opponentProfileId: loser.id,
          tournamentId: s.tournament?.id,
          tournamentStage: s.tournament?.stage,
        },
        nowMs,
      );
      await persist();
    }
    if (!steps.loserRewards) {
      steps.loserRewards = await applyMatchResult(
        ctx,
        loser,
        {
          mode: claimedRow.mode,
          won: false,
          difficulty: difficultyForLevel(winner.level),
          ballsPotted: s.pottedBy[loserSeat].length,
          opponentName: winner.name,
          origin: "online",
          opponentProfileId: winner.id,
          tournamentId: s.tournament?.id,
          tournamentStage: s.tournament?.stage,
        },
        nowMs,
      );
      await persist();
    }
    const wRewards = steps.winnerRewards;
    const lRewards = steps.loserRewards;

    // Aposta: valor decidido e gravado ANTES de mover moeda; cada
    // perna tem reserva no ledger antes do crédito/débito, então a
    // retomada nunca paga/debita duas vezes.
    if (steps.wagerPaid === undefined) {
      let wagerPaid = 0;
      if (s.wager && s.wager.amount > 0 && s.wager.escrow) {
        wagerPaid = s.wager.amount;
      } else if (s.wager && s.wager.amount > 0) {
        const loserFresh = await loadProfileRaw(ctx, loserId);
        wagerPaid = Math.min(Math.max(0, loserFresh.coins), s.wager.amount);
      }
      steps.wagerPaid = wagerPaid;
      await persist();
    }
    const wagerPaid = steps.wagerPaid;
    if (wagerPaid > 0 && s.wager?.escrow) {
      // os dois já pagaram a reserva na criação: vencedor recebe o pote
      const winnerFresh = await loadProfileRaw(ctx, winnerId);
      await creditWithLedgerReserve(
        ctx, winnerId, wagerPaid * 2, `Aposta ao vivo (sessão ${claimedRow.id})`,
        "coins", `wager-win:${claimedRow.id}:${winnerId}`, winnerFresh.coins,
      );
    } else if (wagerPaid > 0) {
      const loserFresh = await loadProfileRaw(ctx, loserId);
      const debitReserved = await reserveLedgerStep(
        ctx, loserId, -wagerPaid, `Aposta ao vivo (sessão ${claimedRow.id})`,
        Math.max(0, loserFresh.coins - wagerPaid), "coins",
        `wager-lose:${claimedRow.id}:${loserId}`,
      );
      if (debitReserved) {
        const loserAfter = await debitCoins(ctx, loserId, wagerPaid);
        if (loserAfter === null) {
          // saldo sumiu entre a decisão e o débito: nada debitado,
          // libera a reserva e não credita o vencedor nesta retomada
          await releaseLedgerStep(ctx, `wager-lose:${claimedRow.id}:${loserId}`);
          steps.wagerPaid = 0;
          await persist();
        } else {
          await db
            .update(schema.ledger)
            .set({ balanceAfter: loserAfter })
            .where(eq(schema.ledger.idempotencyKey, `wager-lose:${claimedRow.id}:${loserId}`))
            .catch(() => {});
        }
      }
      if ((steps.wagerPaid ?? 0) > 0) {
        const winnerFresh = await loadProfileRaw(ctx, winnerId);
        await creditWithLedgerReserve(
          ctx, winnerId, wagerPaid, `Aposta ao vivo (sessão ${claimedRow.id})`,
          "coins", `wager-win:${claimedRow.id}:${winnerId}`, winnerFresh.coins,
        );
      }
    }
    const finalWagerPaid = steps.wagerPaid ?? 0;

    // Drop de fragmentos: marca a etapa ANTES de conceder (retomada
    // nunca concede 2x; no pior caso de crash entre marca e concessão
    // o drop se perde, como já se perdia em erro antes).
    if (!steps.fragmentDone) {
      steps.fragmentDone = true;
      steps.fragment = null;
      await persist();
      try {
        const fragCfg = await getFragmentsConfig(ctx);
        const drop = fragCfg.onlineDrop;
        if (drop.enabled && s.shotCount >= 4 && drop.chancePct > 0) {
          const buf = new Uint32Array(2);
          crypto.getRandomValues(buf);
          if (((buf[0] ?? 0) / 4294967296) * 100 < drop.chancePct) {
            const lo = Math.min(drop.min, drop.max);
            const hi = Math.max(drop.min, drop.max);
            const qty = lo + Math.floor(((buf[1] ?? 0) / 4294967296) * (hi - lo + 1));
            steps.fragment = await grantRandomFragments(ctx, winnerId, qty, drop.cueIds, "vitória online");
            await persist();
          }
        }
      } catch (e) {
        console.error("[gg-bilhar] drop de fragmentos falhou:", e instanceof Error ? e.message : e);
      }
    }
    s.settled = true;
    s.settledRewards = {
      [winnerId]: { ...wRewards, wager: finalWagerPaid, fragment: steps.fragment ?? null },
      [loserId]: { ...lRewards, wager: -finalWagerPaid, fragment: null },
    };
    await persist();
  }
  // A fila DO PAR é liberada para procurarem outra partida — só as
  // linhas emparelhadas um com o outro.
  await db
    .delete(schema.matchmakingQueue)
    .where(
      or(
        and(
          eq(schema.matchmakingQueue.profileId, claimedRow.playerAId),
          eq(schema.matchmakingQueue.opponentProfileId, claimedRow.playerBId),
        ),
        and(
          eq(schema.matchmakingQueue.profileId, claimedRow.playerBId),
          eq(schema.matchmakingQueue.opponentProfileId, claimedRow.playerAId),
        ),
      ),
    )
    .catch(() => undefined);
  clearLiveEphemeralMemory(ctx, claimedRow.id);
  notifyLiveSession(ctx, claimedRow.id);
  return claimedRow;
}

/** Regras preguiçosas, aplicadas em todo poll: abandono/ausência
 * encerra a partida (vitória de quem ficou), e o prazo do turno
 * estourado vira falta (turno passa com bola na mão). */
async function enforceLiveSession(
  ctx: Ctx,
  row: LiveSessionRow,
  now: number,
  opts?: { skipTimeout?: boolean },
): Promise<{ row: LiveSessionRow; state: LiveState }> {
  let state = parseLiveState(row);
  let cur = row;
  if (cur.status === "finished" && !state.settled) {
    // v4.9: encerrada mas não liquidada (falha/crash no meio) — o
    // poll retoma a liquidação em vez de devolver o fim sem prêmio.
    const winnerId =
      cur.winnerProfileId ??
      (state.winnerSeat !== null ? liveProfileOf(cur, state.winnerSeat) : null);
    if (winnerId !== null) {
      const finished = await finishLiveSession(ctx, cur, state, winnerId, state.winReason);
      return { row: finished, state: parseLiveState(finished) };
    }
    return { row: cur, state };
  }
  if (cur.status === "finished" || cur.status === "abandoned") return { row: cur, state };
  const goneSeat = ((): LiveSeat | null => {
    for (const seat of [0, 1] as LiveSeat[]) {
      if (state.leftAt[seat] > 0 && now - state.leftAt[seat] > LIVE_ABANDON_MS) return seat;
      if (state.leftAt[seat] === 0 && state.lastSeen[seat] > 0 && now - state.lastSeen[seat] > LIVE_STALE_MS) {
        return seat;
      }
    }
    return null;
  })();
  if (goneSeat !== null) {
    const winnerSeat: LiveSeat = goneSeat === 0 ? 1 : 0;
    const finished = await finishLiveSession(
      ctx,
      cur,
      state,
      liveProfileOf(cur, winnerSeat),
      "O adversário abandonou a partida.",
    );
    return { row: finished, state: parseLiveState(finished) };
  }
  // Versão 2.48 (timer pulando a vez, 08/12/2026): o prazo de 45 s é
  // para MIRAR. A falta por tempo só vale quando o prazo estourou SEM
  // tacada válida — nunca no meio da física de uma tacada que já
  // começou. Por isso, antes de aplicar a falta, o servidor relê a
  // sessão (o aviso de "tacada em andamento" pode ter chegado entre
  // a leitura e a checagem) e desiste da falta em dois casos:
  //  - há uma tacada em voo dentro da janela de resolução; ou
  //  - o prazo lido de novo ainda não estourou.
  // O chamador também pode pular a falta (skipTimeout) quando prova
  // que a tacada começou antes do prazo (submitLiveShot).
  if (!opts?.skipTimeout && cur.turnDeadlineMs > 0 && now > cur.turnDeadlineMs && state.winnerSeat === null) {
    const fresh = await loadLiveSession(ctx, cur.id);
    const freshState = parseLiveState(fresh);
    const inFlight = freshState.shotInFlight;
    if (inFlight && now < inFlight.at + LIVE_SHOT_SETTLE_MS) {
      return { row: fresh, state: freshState };
    }
    if (fresh.turnDeadlineMs <= 0 || now <= fresh.turnDeadlineMs || freshState.winnerSeat !== null) {
      return { row: fresh, state: freshState };
    }
    const fouled = applyTimeoutFoul(freshState);
    const saved = await saveLiveSession(
      ctx,
      fresh,
      fouled,
      {
        turnProfileId: liveProfileOf(fresh, fouled.turnSeat),
        // bola na mão também tem prazo: posicionar + mirar em 45 s
        turnDeadlineMs: nextTurnDeadline(now),
      },
      fresh.version,
    );
    if (saved) return { row: saved, state: parseLiveState(saved) };
    const refetched = await loadLiveSession(ctx, cur.id);
    return { row: refetched, state: parseLiveState(refetched) };
  }
  return { row: cur, state };
}

/** Quando um seat "sumiu": saída explícita ou ausência longa. */
function liveSeatGoneAt(state: LiveState, seat: LiveSeat, now: number): number | null {
  if (state.leftAt[seat] > 0) return state.leftAt[seat];
  if (state.lastSeen[seat] > 0 && now - state.lastSeen[seat] > LIVE_STALE_MS) {
    return state.lastSeen[seat] + LIVE_STALE_MS;
  }
  return null;
}

/**
 * Encerra uma sessão ativa como abandono do seat perdedor, liquidando
 * UMA vez (finishLiveSession reivindica o encerramento de forma
 * atômica por versão+status e a aposta tem chave de idempotência no
 * ledger — chamar de novo não paga de novo). Sessão em espera
 * (waiting, partida nem começou) só é abandonada, sem vencedor nem
 * aposta. Torneio liquida igual (sem aposta; a chave avança para
 * quem ficou, via applyMatchResult).
 */
async function settleLiveSessionAsAbandonment(
  ctx: Ctx,
  row: LiveSessionRow,
  loserSeat: LiveSeat,
): Promise<void> {
  const fresh = await loadLiveSession(ctx, row.id);
  if (fresh.status === "finished") {
    // v4.9: encerrada sem liquidar retoma a liquidação (idempotente)
    const st = parseLiveState(fresh);
    if (!st.settled) {
      const winnerId =
        fresh.winnerProfileId ??
        (st.winnerSeat !== null ? liveProfileOf(fresh, st.winnerSeat) : null);
      if (winnerId !== null) {
        await finishLiveSession(ctx, fresh, st, winnerId, st.winReason);
      }
    }
    return;
  }
  if (fresh.status === "abandoned") return;
  if (fresh.status === "waiting") {
    const db = ctx.db<typeof schema>();
    const flipped = await db
      .update(schema.liveSessions)
      .set({ status: "abandoned", updatedAt: new Date() })
      .where(
        and(
          eq(schema.liveSessions.id, fresh.id),
          eq(schema.liveSessions.version, fresh.version),
          eq(schema.liveSessions.status, "waiting"),
        ),
      )
      .returning({ id: schema.liveSessions.id });
    // G7: sessão em espera que nunca jogou devolve o escrow aos dois
    if (flipped[0]) {
      try {
        const st = parseLiveState(fresh);
        if (st.wager?.escrow && st.wager.escrowId && st.wager.amount > 0) {
          await refundWagerEscrow(ctx, [fresh.playerAId, fresh.playerBId], st.wager.amount, st.wager.escrowId);
        }
      } catch { /* ledger do escrow identifica a reserva */ }
    }
    clearLiveEphemeralMemory(ctx, fresh.id);
    notifyLiveSession(ctx, fresh.id);
    return;
  }
  const state = parseLiveState(fresh);
  if (state.winnerSeat !== null) {
    // já tem vencedor no estado (só falta liquidar): respeita ele
    await finishLiveSession(ctx, fresh, state, liveProfileOf(fresh, state.winnerSeat), state.winReason);
    return;
  }
  const winnerSeat: LiveSeat = loserSeat === 0 ? 1 : 0;
  await finishLiveSession(
    ctx,
    fresh,
    state,
    liveProfileOf(fresh, winnerSeat),
    "O adversário abandonou a partida.",
  );
}

/** Sessão em que os DOIS sumiram: perde quem sumiu primeiro. */
async function settleGoneLiveSession(
  ctx: Ctx,
  row: LiveSessionRow,
  state: LiveState,
  now: number,
): Promise<void> {
  const gone0 = liveSeatGoneAt(state, 0, now);
  const gone1 = liveSeatGoneAt(state, 1, now);
  if (gone0 === null && gone1 === null) return;
  const loserSeat: LiveSeat =
    gone0 !== null && (gone1 === null || gone0 <= gone1) ? 0 : 1;
  await settleLiveSessionAsAbandonment(ctx, row, loserSeat);
}

/**
 * Anti-fuga da aposta (A1): quem entra em outra fila/convite/ensure/
 * revanche com uma sessão ativa em andamento abandona a antiga na
 * hora — quem ficou vence, a aposta liquida uma única vez e
 * histórico/liga são registrados (finishLiveSession). Sem isto a
 * sessão antiga ficava órfã para sempre (getLiveSession só devolvia
 * a mais nova) e dava para fugir de aposta perdendo sem pagar.
 * `exceptSessionId`/`exceptPairKey` protegem a sessão que está sendo
 * retomada/criada agora (mesmo par/modo).
 */
async function settleOtherLiveSessions(
  ctx: Ctx,
  profileId: number,
  opts?: { exceptSessionId?: number; exceptPairKey?: string },
): Promise<void> {
  const rows = await findActiveLiveSessions(ctx, profileId);
  for (const row of rows) {
    if (opts?.exceptSessionId === row.id) continue;
    if (opts?.exceptPairKey && row.pairKey === opts.exceptPairKey) continue;
    await settleLiveSessionAsAbandonment(ctx, row, liveSeatOf(row, profileId));
  }
}

/**
 * Varredura de sessões vencidas do perfil: aplica enforceLiveSession
 * em TODAS as ativas (não só a mais nova) — abandono/ausência vencido
 * liquida mesmo que exista uma sessão mais nova por cima. Devolve as
 * que continuam ativas depois da varredura.
 */
async function sweepExpiredLiveSessions(
  ctx: Ctx,
  profileId: number,
  now: number,
): Promise<Array<{ row: LiveSessionRow; state: LiveState }>> {
  const rows = await findActiveLiveSessions(ctx, profileId);
  const stillActive: Array<{ row: LiveSessionRow; state: LiveState }> = [];
  for (const row of rows) {
    const enforced = await enforceLiveSession(ctx, row, now);
    if (enforced.row.status === "playing" || enforced.row.status === "waiting") {
      stillActive.push(enforced);
    }
  }
  return stillActive;
}

/** Visão pública da sessão para um jogador: o estado canônico (por
 * seat) mais o seat dele, para o cliente mapear para o motor local
 * (onde o jogador é sempre o índice 0). */
async function liveSessionView(
  ctx: Ctx,
  row: LiveSessionRow,
  state: LiveState,
  callerId: number,
): Promise<LiveSessionView> {
  const mySeat = liveSeatOf(row, callerId);
  const oppSeat: LiveSeat = mySeat === 0 ? 1 : 0;
  const oppId = liveProfileOf(row, oppSeat);
  // v2.79 (lag): a mira mais nova vive em memória; a visão sempre a
  // sobrepõe ao estado do banco, venha ele de onde vier.
  overlayLiveAim(ctx, row.id, state);
  // Parte fixa da visão (pessoa do adversário) cacheada por 20 s: era
  // relida do banco a cada retorno do poll. Taco/bolas equipados são
  // lidos frescos (1 consulta) — trocar de item reflete na hora.
  const viewCacheKey = `${row.id}:${callerId}`;
  const viewCacheDb = ctx.db() as object;
  let viewCache = liveViewCacheByDb.get(viewCacheDb);
  if (!viewCache) { viewCache = new Map(); liveViewCacheByDb.set(viewCacheDb, viewCache); }
  const cachedView = viewCache.get(viewCacheKey);
  const opponent =
    cachedView && Date.now() - cachedView.at < 20_000
      ? cachedView.opponent
      : await publicPerson(ctx, oppId);
  // taco equipado do adversário (para o taco fantasma ter as cores dele)
  // + conjunto de bolas da partida (v2.69): um só para os dois — se
  // qualquer um equipou as Bolas Neon, os dois veem o efeito neon;
  // senão vale o conjunto do seat 0 (playerA). Antes cada celular
  // desenhava o próprio conjunto e o adversário nunca via o item do
  // outro na mesa.
  let opponentCueId: string | null = null;
  let matchBallsId = "balls-classic";
  try {
    const db = ctx.db<typeof schema>();
    const rows = await db
      .select({
        id: schema.profiles.id,
        equippedCue: schema.profiles.equippedCue,
        equippedBalls: schema.profiles.equippedBalls,
        trialCueUntil: schema.profiles.trialCueUntil,
      })
      .from(schema.profiles)
      .where(inArray(schema.profiles.id, [row.playerAId, row.playerBId]));
    const seat0 = rows.find((r) => r.id === row.playerAId);
    const opp = rows.find((r) => r.id === oppId);
    // o teste do Taco Dourado (Assistir e Ganhar) também aparece para
    // o adversário, igual ao que o dono do teste vê na própria mesa
    opponentCueId =
      opp && opp.equippedCue === "cue-classic" && (opp.trialCueUntil ?? 0) > Date.now()
        ? "cue-gold"
        : (opp?.equippedCue ?? null);
    matchBallsId =
      seat0?.equippedBalls === "balls-neon" || opp?.equippedBalls === "balls-neon" ||
      rows.some((r) => r.equippedBalls === "balls-neon")
        ? "balls-neon"
        : (seat0?.equippedBalls ?? "balls-classic");
  } catch {
    opponentCueId = null;
    matchBallsId = "balls-classic";
  }
  viewCache.set(viewCacheKey, { at: Date.now(), opponent });
  if (viewCache.size > 500) {
    for (const [k, v] of viewCache) if (Date.now() - v.at >= 20_000) viewCache.delete(k);
  }
  return buildLiveSessionView(row, state, callerId, mySeat, oppSeat, opponent, opponentCueId, matchBallsId, livePhraseMap(ctx).get(row.id) ?? null);
}

function buildLiveSessionView(
  row: LiveSessionRow,
  state: LiveState,
  callerId: number,
  mySeat: LiveSeat,
  oppSeat: LiveSeat,
  opponent: Awaited<ReturnType<typeof publicPerson>>,
  opponentCueId: string | null,
  matchBallsId: string,
  phrase: LivePhrase | null,
): LiveSessionView {
  const now = Date.now();
  return {
    sessionId: row.id,
    status: row.status,
    mode: row.mode,
    version: row.version,
    turnProfileId: row.turnProfileId,
    turnSecondsLeft:
      // v2.77 (cronômetro parado): bola na mão TAMBÉM tem prazo
      // correndo (45 s para posicionar + mirar) — antes o prazo era
      // 0 até confirmar a posição e o relógio ficava congelado nos
      // 45 dos dois lados. Prazo 0 só resta em sessão antiga.
      row.turnDeadlineMs > 0 ? Math.max(0, Math.ceil((row.turnDeadlineMs - now) / 1000)) : LIVE_TURN_MS / 1000,
    turnDeadlineMs: row.turnDeadlineMs,
    serverNowMs: now,
    mySeat,
    opponent,
    balls: state.balls,
    groups: state.groups,
    pottedBy: state.pottedBy,
    turnSeat: state.turnSeat,
    ballInHandSeat: state.ballInHandSeat,
    winnerSeat: state.winnerSeat,
    winReason: state.winReason,
    foulMessage: state.foulMessage,
    message: state.message,
    lastShot: state.lastShot,
    shotCount: state.shotCount,
    aim: state.aim ?? null,
    shotInFlight: state.shotInFlight ?? null,
    phrase,
    opponentCueId,
    matchBallsId,
    wager: state.wager
      ? {
          base: state.wager.base,
          amount: state.wager.amount,
          game: state.wager.game,
          offerBySeat: state.wager.offer?.bySeat ?? null,
          offerExpiresAt: state.wager.offer?.expiresAt ?? 0,
        }
      : null,
    tournament: state.tournament ?? null,
    opponentGone:
      state.leftAt[oppSeat] > 0 || (state.lastSeen[oppSeat] > 0 && now - state.lastSeen[oppSeat] > LIVE_STALE_MS),
    opponentLeft: state.leftAt[oppSeat] > 0,
    myRewards: state.settledRewards?.[callerId] ?? null,
  };
}

/** Limpa um pedido de revanche expirado (Versão 2.48). Devolve true
 * quando limpou algo — o chamador grava o estado. */
function clearExpiredRematchOffer(state: LiveState, now: number): boolean {
  const offer = state.wager?.offer;
  if (offer && now > offer.expiresAt) {
    state.wager!.offer = null;
    return true;
  }
  return false;
}

/** Aposta do par (Versão 2.48): usa o MENOR nível dos dois, para os
 * dois pagarem o mesmo e o nível mais baixo ficar protegido. */
function wagerForPair(levelA: number, levelB: number): { base: number; amount: number; game: number } {
  const base = wagerStakeForLevel(Math.min(levelA, levelB));
  return { base, amount: base, game: 1 };
}

/** O perfil tem saldo para a aposta? */
async function canAffordWager(ctx: Ctx, profileId: number, amount: number): Promise<boolean> {
  const p = await loadProfile(ctx, profileId);
  return p.coins >= amount;
}

/** Marca a saída de um jogador da sessão ativa dele (para o relógio
 * de abandono começar a contar). Usado pelo leaveMatchmaking. */
async function markLiveSessionLeft(ctx: Ctx, profileId: number): Promise<void> {
  const row = await findActiveLiveSession(ctx, profileId);
  if (!row) return;
  const state = parseLiveState(row);
  const seat = liveSeatOf(row, profileId);
  if (state.leftAt[seat] > 0) return;
  state.leftAt[seat] = Date.now();
  await touchLiveSession(ctx, row, state);
}

// ------------------------------------------------------- torneios (eventos) --
// Versão 2.48: o torneio virou EVENTO com jogadores de verdade — nada
// de bots. A chave tem 8 vagas (4 quartas, 2 semis, 1 final); vaga
// vazia é "A definir" até um jogador real entrar. O torneio nasce
// como "draft" (fechado), o Staff libera ("open", inscrições abertas),
// com as 8 vagas cheias vira "active", e termina "finished" (campeão
// coroado com a prova da final vencida) ou "cancelled".

type TournamentRow = typeof schema.tournaments.$inferSelect;

// G9 (v3.0): a identidade na chave é o profileId (aId/bId/winnerId);
// o nome é só snapshot de exibição. Chaves antigas sem ids continuam
// legíveis (fallback por nome só nas vagas legadas).
type BracketEntry = {
  stage: string;
  a: string;
  b: string;
  winner: string | null;
  aId?: number | null;
  bId?: number | null;
  winnerId?: number | null;
};

const tournamentBracketSchema = z.array(
  z.object({
    stage: z.string(),
    a: z.string(),
    b: z.string(),
    winner: z.string().nullable(),
    aId: z.number().int().positive().nullable().optional(),
    bId: z.number().int().positive().nullable().optional(),
    winnerId: z.number().int().positive().nullable().optional(),
  }),
);

const tournamentShape = z.object({
  id: z.number(),
  name: z.string(),
  prize: z.number(),
  prizeCoins: z.number(),
  prizeGems: z.number(),
  prizeItemId: z.string().nullable(),
  minLevel: z.number().nullable(),
  invitedIds: z.array(z.number()),
  eventDate: z.string().nullable(),
  status: z.string(),
  bracket: tournamentBracketSchema,
  createdAt: z.string(),
});

function toTournamentView(r: TournamentRow) {
  return {
    id: r.id,
    name: r.name,
    prize: r.prize,
    prizeCoins: r.prizeCoins,
    prizeGems: r.prizeGems,
    prizeItemId: r.prizeItemId,
    minLevel: r.minLevel,
    invitedIds: parseInvitedIds(r.invitedIds),
    eventDate: r.eventDate,
    status: r.status,
    bracket: parseTournamentBracket(r.bracket),
    createdAt: r.createdAt.toISOString(),
  };
}

function parseTournamentBracket(raw: string): BracketEntry[] {
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    const out: BracketEntry[] = [];
    for (const m of v) {
      if (
        typeof m !== "object" || m === null ||
        typeof (m as BracketEntry).stage !== "string" ||
        typeof (m as BracketEntry).a !== "string" ||
        typeof (m as BracketEntry).b !== "string" ||
        !((m as BracketEntry).winner === null || typeof (m as BracketEntry).winner === "string")
      ) continue;
      const e = m as BracketEntry;
      const idOrNull = (x: unknown): number | null =>
        typeof x === "number" && Number.isInteger(x) && x > 0 ? x : null;
      out.push({
        stage: e.stage, a: e.a, b: e.b, winner: e.winner,
        aId: idOrNull(e.aId), bId: idOrNull(e.bId), winnerId: idOrNull(e.winnerId),
      });
    }
    return out;
  } catch {
    return [];
  }
}

/** Chave zerada: 8 vagas vazias esperando jogadores de verdade. */
function emptyTournamentBracket(): BracketEntry[] {
  const empty = (stage: string): BracketEntry => ({
    stage, a: "A definir", b: "A definir", winner: null, aId: null, bId: null, winnerId: null,
  });
  return [
    empty("quarters"), empty("quarters"), empty("quarters"), empty("quarters"),
    empty("semis"), empty("semis"), empty("final"),
  ];
}

function tournamentSlotsFilled(bracket: BracketEntry[]): number {
  return bracket
    .filter((m) => m.stage === "quarters")
    .reduce((n, m) => n + (m.a !== "A definir" ? 1 : 0) + (m.b !== "A definir" ? 1 : 0), 0);
}

/** G9: o perfil está na chave? Por profileId quando a vaga tem id;
 * nome só como fallback da vaga legada (sem id). Nome duplicado de
 * outro jogador não conta como inscrição quando a vaga tem id. */
function tournamentHasProfile(
  bracket: BracketEntry[],
  profile: { id: number; name: string },
): boolean {
  return bracket.some(
    (m) =>
      m.aId === profile.id ||
      m.bId === profile.id ||
      (m.aId == null && m.a === profile.name) ||
      (m.bId == null && m.b === profile.name),
  );
}

function parseInvitedIds(raw: string): number[] {
  try {
    const v = JSON.parse(raw) as unknown;
    if (!Array.isArray(v)) return [];
    return v.filter(
      (n): n is number => typeof n === "number" && Number.isInteger(n) && n > 0,
    );
  } catch {
    return [];
  }
}

/** Elegibilidade de um perfil para entrar no torneio: devolve null
 * quando pode entrar, ou o motivo quando não pode. */
function tournamentEligibility(
  t: TournamentRow,
  profile: ProfileRow,
  bracket: BracketEntry[],
): string | null {
  if (t.status === "draft")
    return "Este torneio ainda não foi liberado — aguarde a abertura das inscrições.";
  if (t.status === "active") return "As inscrições já fecharam — o torneio começou.";
  if (t.status === "finished") return "Este torneio já terminou.";
  if (t.status === "cancelled") return "Este torneio foi encerrado.";
  if (t.status !== "open") return "Este torneio não está com inscrições abertas.";
  if (tournamentHasProfile(bracket, profile)) return "Você já está inscrito neste torneio.";
  const invited = parseInvitedIds(t.invitedIds);
  const invitedOk = invited.length === 0 || invited.includes(profile.id);
  const levelOk = t.minLevel === null || profile.level >= t.minLevel;
  if (invited.length > 0 && t.minLevel !== null) {
    // com os dois critérios, basta cumprir UM: convidado OU rank
    if (!invitedOk && !levelOk) {
      return `Este torneio é só para convidados ou para quem tem nível ${t.minLevel} ou mais — você está no nível ${profile.level}.`;
    }
  } else if (!invitedOk) {
    return "Este torneio é só para convidados — você não foi convidado.";
  } else if (!levelOk) {
    return `Este torneio exige nível ${t.minLevel} ou mais — você está no nível ${profile.level}.`;
  }
  if (tournamentSlotsFilled(bracket) >= 8) return "As 8 vagas já foram preenchidas.";
  return null;
}

/** Valida os campos editáveis da premiação/acesso de um torneio no
 * Admin (criar e editar usam as mesmas regras): o item do prêmio
 * precisa existir no catálogo (built-in ou criado pelo Admin), a
 * data precisa ser um dia real e os convidados precisam existir. */
async function validateTournamentPrizeInput(
  ctx: Ctx,
  input: {
    prizeCoins?: number;
    prizeGems?: number;
    prizeItemId?: string | null;
    minLevel?: number | null;
    invitedIds?: number[];
    eventDate?: string | null;
  },
): Promise<{
  prizeCoins?: number;
  prizeGems?: number;
  prizeItemId?: string | null;
  minLevel?: number | null;
  invitedIds?: number[];
  eventDate?: string | null;
}> {
  const out: {
    prizeCoins?: number;
    prizeGems?: number;
    prizeItemId?: string | null;
    minLevel?: number | null;
    invitedIds?: number[];
    eventDate?: string | null;
  } = {};
  if (input.prizeCoins !== undefined) out.prizeCoins = input.prizeCoins;
  if (input.prizeGems !== undefined) out.prizeGems = input.prizeGems;
  if (input.prizeItemId !== undefined) {
    if (input.prizeItemId === null) {
      out.prizeItemId = null;
    } else {
      const def = await resolveItemDef(ctx, input.prizeItemId);
      if (!def) throw new Error("Item de prêmio não existe no catálogo.");
      out.prizeItemId = input.prizeItemId;
    }
  }
  if (input.minLevel !== undefined) out.minLevel = input.minLevel;
  if (input.eventDate !== undefined) {
    if (input.eventDate === null) {
      out.eventDate = null;
    } else {
      const d = new Date(`${input.eventDate}T00:00:00Z`);
      if (Number.isNaN(d.getTime())) throw new Error("Data do evento inválida.");
      out.eventDate = input.eventDate;
    }
  }
  if (input.invitedIds !== undefined) {
    const unique = [...new Set(input.invitedIds)];
    if (unique.length > 0) {
      const db = ctx.db<typeof schema>();
      const found = await db
        .select({ id: schema.profiles.id })
        .from(schema.profiles)
        .where(inArray(schema.profiles.id, unique));
      if (found.length !== unique.length) {
        throw new Error("Um dos convidados não existe.");
      }
    }
    out.invitedIds = unique;
  }
  return out;
}


// ------------------------------------------------ limpeza de testes --
// v2.79: o dono mandou apagar as contas de teste criadas nas
// verificações, deixando só ele, o Roberto e a Mariele. Classificação
// CONSERVADORA no servidor: protegida (dono, cargo admin ou nome da
// família) nunca apaga; "teste" só com nome de teste E nível 1 E zero
// partidas/vitórias; qualquer outra conta é "duvidosa" e NÃO apaga —
// fica listada para o dono decidir. A execução reclassifica na hora,
// então prévia velha nunca apaga conta que virou jogador de verdade.
const PROTECTED_PROFILE_NAMES = new Set(["admin gg", "roberto", "maridill", "mariele"]);
const TEST_PROFILE_NAME_RE = /^(smoke|teste|verif|dbg|gserr|econcheck|alvo admin|dono simulado)/;
function normalizeProfileName(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
}
type CleanupClass = "manter" | "teste" | "duvidosa";
async function classifyProfileForCleanup(ctx: Ctx, row: ProfileRow): Promise<CleanupClass> {
  if (row.role === "admin") return "manter";
  if (PROTECTED_PROFILE_NAMES.has(normalizeProfileName(row.name))) return "manter";
  if (await isOwnerProfile(ctx, row.id)) return "manter";
  const looksTest = TEST_PROFILE_NAME_RE.test(normalizeProfileName(row.name));
  if (looksTest && row.level <= 1 && row.matches === 0 && row.wins === 0) return "teste";
  return "duvidosa";
}

/** Apaga os dados de jogo de um perfil e anonimiza a conta (exclusão
 * lógica). Ledger, punições, eventos de segurança, pedidos e histórico
 * de partidas ficam como trilha de auditoria — o perfil some de
 * lista/busca/rank/amigos/chat e nunca mais entra. */
async function deleteProfileData(ctx: Ctx, profile: ProfileRow): Promise<void> {
  const db = ctx.db<typeof schema>();
  const id = profile.id;
  await db.delete(schema.inventory).where(eq(schema.inventory.profileId, id));
  await db.delete(schema.cueFragments).where(eq(schema.cueFragments.profileId, id));
  await db.delete(schema.chestHistory).where(eq(schema.chestHistory.profileId, id));
  await db.delete(schema.missionProgress).where(eq(schema.missionProgress.profileId, id));
  await db.delete(schema.achievements).where(eq(schema.achievements.profileId, id));
  await db.delete(schema.adClaims).where(eq(schema.adClaims.profileId, id));
  await db.delete(schema.tournaments).where(eq(schema.tournaments.profileId, id));
  await db.delete(schema.seasonStats).where(eq(schema.seasonStats.profileId, id));
  await db.delete(schema.seasonRewards).where(eq(schema.seasonRewards.profileId, id));
  await db.delete(schema.tempItems).where(eq(schema.tempItems.profileId, id));
  await db.delete(schema.rouletteState).where(eq(schema.rouletteState.profileId, id));
  await db.delete(schema.passProgress).where(eq(schema.passProgress.profileId, id));
  await db.delete(schema.passClaims).where(eq(schema.passClaims.profileId, id));
  await db.delete(schema.sessions).where(eq(schema.sessions.profileId, id));
  await db.delete(schema.appRewards).where(eq(schema.appRewards.profileId, id));
  await db.delete(schema.friends).where(eq(schema.friends.profileId, id));
  await db.delete(schema.friends).where(eq(schema.friends.friendProfileId, id));
  // chat e curtidas dos dois lados (v2.79: antes ficavam para trás)
  await db.delete(schema.friendMessages).where(eq(schema.friendMessages.senderProfileId, id));
  await db.delete(schema.friendMessages).where(eq(schema.friendMessages.recipientProfileId, id));
  await db.delete(schema.likes).where(eq(schema.likes.likerProfileId, id));
  await db.delete(schema.likes).where(eq(schema.likes.likedProfileId, id));
  await db.delete(schema.tournamentStageBonuses).where(eq(schema.tournamentStageBonuses.profileId, id));
  await db.delete(schema.matchmakingQueue).where(eq(schema.matchmakingQueue.profileId, id));
  await db
    .update(schema.matchmakingQueue)
    .set({ opponentProfileId: null, status: "waiting" })
    .where(eq(schema.matchmakingQueue.opponentProfileId, id));
  await db.delete(schema.gameInvites).where(eq(schema.gameInvites.inviterProfileId, id));
  await db
    .update(schema.gameInvites)
    .set({ guestProfileId: null })
    .where(eq(schema.gameInvites.guestProfileId, id));
  // sessões ao vivo encerradas somem; uma ativa vira abandonada (o
  // adversário não fica preso numa partida com conta apagada).
  // G7: o escrow de sessão ativa é devolvido aos dois antes de
  // abandonar (CAS por sessão = devolução exatamente uma vez).
  const activeSessions = await db
    .select()
    .from(schema.liveSessions)
    .where(
      and(
        or(eq(schema.liveSessions.playerAId, id), eq(schema.liveSessions.playerBId, id)),
        inArray(schema.liveSessions.status, ["waiting", "playing"]),
      ),
    );
  for (const sess of activeSessions) {
    const flipped = await db
      .update(schema.liveSessions)
      .set({ status: "abandoned", updatedAt: new Date() })
      .where(
        and(
          eq(schema.liveSessions.id, sess.id),
          inArray(schema.liveSessions.status, ["waiting", "playing"]),
        ),
      )
      .returning({ id: schema.liveSessions.id });
    if (flipped[0]) {
      clearLiveEphemeralMemory(ctx, sess.id);
      try {
        const st = parseLiveState(sess);
        if (st.wager?.escrow && st.wager.escrowId && st.wager.amount > 0) {
          await refundWagerEscrow(ctx, [sess.playerAId, sess.playerBId], st.wager.amount, st.wager.escrowId);
        }
      } catch { /* ledger do escrow identifica a reserva */ }
    }
  }
  await db
    .delete(schema.liveSessions)
    .where(or(eq(schema.liveSessions.playerAId, id), eq(schema.liveSessions.playerBId, id)));
  await db
    .update(schema.profiles)
    .set({
      name: "Conta removida",
      email: "",
      passwordHash: "",
      photoBlobKey: "",
      deviceId: "",
      role: "player",
      roleGrantedAt: 0,
      leaguePoints: 0,
      leagueSeasonId: LEAGUE_UNTOUCHED_SEASON,
      leagueBestDivision: 0,
      lastSeenAt: 0,
      deleted: 1,
    })
    .where(eq(schema.profiles.id, id));
}

export const Actions = {
  listProfiles: defineAction({
    description: "Lists locally registered GG Bilhar player profiles.",
    request: z.object({}),
    response: z.object({
      profiles: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          avatar: z.string(),
          photoUrl: z.string(),
          level: z.number(),
          badgeRole: badgeRoleSchema,
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      // C1: diretório público sem saldo (coins não é dado público) e
      // sem contas apagadas — o id continua listável, mas não vaza
      // mais nada que sirva de oráculo de carteira.
      const rows = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.deleted, 0))
        .orderBy(desc(schema.profiles.id))
        .limit(20);
      const profiles = [];
      for (const r of rows) {
        profiles.push({
          id: r.id,
          name: r.name,
          avatar: r.avatar,
          photoUrl: await photoUrlFor(ctx, r),
          level: r.level,
          badgeRole: await badgeRoleOf(ctx, r),
        });
      }
      return { profiles };
    },
  }),

  createProfile: defineAction({
    description:
      "Creates a local player profile from name, e-mail and password, with a starting virtual coin balance and starter items.",
    request: z.object({
      name: z.string().trim().min(1).max(32),
      email: z
        .string()
        .trim()
        .toLowerCase()
        .min(5)
        .max(80)
        .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Digite um e-mail válido."),
      password: z.string().min(4).max(72),
      avatar: z.string().min(1).max(40).optional(),
      // Aparelho que criou a conta (quando o cliente informa). Serve
      // só para a detecção de evasão de ban — ver o handler.
      deviceId: z.string().min(1).max(64).optional(),
    }),
    response: z.object({ profileId: z.number(), sessionToken: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // Nome até 16 caracteres (cabe inteiro na placa da partida);
      // a checagem é no handler para a mensagem clara chegar ao
      // jogador (erro Zod vira genérico no standalone).
      if (args.name.length < 2) throw new Error("O nome precisa ter pelo menos 2 caracteres.");
      if (args.name.length > 16) throw new Error("O nome pode ter no máximo 16 caracteres.");
      // A5: criação de contas em massa é limitada por e-mail e no
      // global — sem isso, um script cria contas infinitas.
      checkRateLimit(`create:${args.email}`, RATE_LIMITS.createPerEmail.limit, RATE_LIMITS.createPerEmail.windowMs);
      checkRateLimit("create:global", RATE_LIMITS.createGlobal.limit, RATE_LIMITS.createGlobal.windowMs);
      const AVATAR_KEYS = ["astro", "fox", "shark", "robot", "queen", "skull", "cat", "lion"];
      const avatar = args.avatar && AVATAR_KEYS.includes(args.avatar) ? args.avatar : "astro";
      const existing = await db
        .select({ id: schema.profiles.id })
        .from(schema.profiles)
        .where(eq(schema.profiles.email, args.email))
        .limit(1);
      if (existing[0]) {
        throw new Error("Este e-mail já está cadastrado. Toque em Entrar e use a sua senha.");
      }
      const passwordHash = await hashPassword(args.password);
      const startingCoins = await getSetting(ctx, "startingCoins");
      const deviceId = (args.deviceId ?? "").trim().slice(0, 64);
      let inserted;
      try {
        inserted = await db
          .insert(schema.profiles)
          .values({ name: args.name, email: args.email, passwordHash, avatar, coins: startingCoins, deviceId, leagueSeasonId: LEAGUE_UNTOUCHED_SEASON })
          .returning({ id: schema.profiles.id });
      } catch (e) {
        // M6: a checagem acima não fecha a corrida entre dois
        // cadastros com o mesmo e-mail — o índice único fecha. Sem
        // ele, o segundo cadastro vira erro amigável, não conta dupla.
        const msg = e instanceof Error ? e.message : String(e);
        if (/unique/i.test(msg)) {
          throw new Error("Este e-mail já está cadastrado. Toque em Entrar e use a sua senha.");
        }
        throw e;
      }
      const row = inserted[0];
      if (!row) throw new Error("Não foi possível criar o perfil.");
      for (const itemId of STARTER_ITEMS) {
        await db.insert(schema.inventory).values({ profileId: row.id, itemId });
      }
      const chosenAvatarItem = `avatar-${avatar}`;
      if (ITEM_PRICES[chosenAvatarItem] && !STARTER_ITEMS.includes(chosenAvatarItem)) {
        await db
          .insert(schema.inventory)
          .values({ profileId: row.id, itemId: chosenAvatarItem });
      }
      await addLedger(
        ctx,
        row.id,
        startingCoins,
        "Bônus de boas-vindas",
        startingCoins,
        { currency: "coins", idempotencyKey: `welcome:${row.id}` },
      );
      // Versão 2.47 — evasão de ban: conta nova no mesmo aparelho de
      // uma conta banida. O e-mail não precisa ser checado aqui: ele já
      // é único, então a mesma pessoa não cria segunda conta com o
      // mesmo e-mail. Regras:
      // - aparelho de conta com ban PERMANENTE: a conta nova leva ban
      //   temporário de 7 dias na hora + registro de evasão (o dono
      //   pode tornar permanente no Admin se confirmar que é a mesma
      //   pessoa). O token devolvido é vazio: a conta nasce banida.
      // - aparelho de conta com ban temporário EM VIGOR: só registra
      //   como evasão suspeita para revisão — aparelho compartilhado
      //   (família, mesmo celular) não pode ser punido sem evidência.
      let evasionBanned = false;
      if (deviceId) {
        const sameDevice = await db
          .select()
          .from(schema.profiles)
          .where(and(eq(schema.profiles.deviceId, deviceId), ne(schema.profiles.id, row.id)));
        for (const other of sameDevice) {
          if (other.bannedPermanent === 1) {
            await applyPunishment(
              ctx, row.id, "ban_temporario",
              "Evasão de banimento: conta nova no aparelho de uma conta banida permanentemente",
              JSON.stringify({ aparelhoDe: other.id, tipoOrigem: "ban_permanente" }),
              "sistema", Date.now() + BAN_TEMP_MS,
            );
            await logSecurityEvent(
              ctx, row.id, "evasao_ban",
              `Conta nova (perfil ${row.id}) criada no aparelho da conta banida permanentemente (perfil ${other.id}). Ban temporário de 7 dias aplicado — revisar no Admin.`,
            );
            evasionBanned = true;
            break;
          }
          if (other.bannedUntil > Date.now()) {
            await logSecurityEvent(
              ctx, row.id, "evasao_suspeita",
              `Conta nova (perfil ${row.id}) criada no aparelho de uma conta com ban temporário em vigor (perfil ${other.id}). Só registrado para revisão — aparelho pode ser compartilhado.`,
            );
            break;
          }
        }
      }
      if (!evasionBanned) await touchPresence(ctx, row.id);
      ctx.invalidateQueries();
      return { profileId: row.id, sessionToken: evasionBanned ? "" : await createSession(ctx, row.id) };
    },
  }),

  loginProfile: defineAction({
    description:
      "Signs in to a local player profile with its registered e-mail and password.",
    request: z.object({
      email: z
        .string()
        .trim()
        .toLowerCase()
        .min(5)
        .max(80)
        .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Digite um e-mail válido."),
      password: z.string().min(1).max(72),
    }),
    response: z.object({ profileId: z.number(), sessionToken: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // A5: força bruta no login é limitada por e-mail — 10 tentativas
      // em 15 min. A mensagem de erro continua genérica (não revela se
      // o e-mail existe).
      checkRateLimit(`login:${args.email}`, RATE_LIMITS.loginPerEmail.limit, RATE_LIMITS.loginPerEmail.windowMs);
      const rows = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.email, args.email))
        .limit(1);
      const row = rows[0];
      if (!row || row.deleted === 1) {
        throw new Error("E-mail ou senha incorretos. Confira os dados e tente de novo.");
      }
      if (!row.passwordHash) {
        throw new Error(
          "Esta conta ainda não tem senha. Defina uma senha no aplicativo para entrar com e-mail e senha.",
        );
      }
      // A1: verifica em qualquer formato (argon2id, scrypt ou o
      // SHA-256 legado) e re-escreve o hash legado para argon2id no
      // primeiro login com a senha certa — sem invalidar nada.
      const checked = await verifyPassword(args.password, row.passwordHash);
      if (!checked.ok) {
        throw new Error("E-mail ou senha incorretos. Confira os dados e tente de novo.");
      }
      if (checked.needsRehash) {
        await db
          .update(schema.profiles)
          .set({ passwordHash: await hashPassword(args.password) })
          .where(eq(schema.profiles.id, row.id));
      }
      // Versão 2.47: conta banida não entra — nem com a senha certa.
      // O ban temporário vencido se limpa sozinho aqui (enforceBan).
      await enforceBan(ctx, row);
      await touchPresence(ctx, row.id);
      ctx.invalidateQueries();
      return { profileId: row.id, sessionToken: await createSession(ctx, row.id) };
    },
  }),

  // ------------------------------------------------- migração / sessão --
  // Versão 2.53 (C1/M6): perfis legados (pré-2.40, sem e-mail nem senha).
  // G6 (v3.0): a migração aberta foi FECHADA — conhecer o id (enumerável
  // nos diretórios) não basta mais para tomar a conta. Só define
  // e-mail+senha quem prova identidade: sessão válida DO PRÓPRIO perfil
  // legado (aparelho que ainda está logado) ou o dono autenticado
  // (callerProfileId + sessão do dono, recuperação assistida). Sem
  // prova, nada é gravado e a conta NÃO é apagada: o caminho seguro de
  // recuperação (ex.: código fora de banda) é decisão do dono — até lá,
  // a conta legada fica congelada, não tomável.
  setProfilePassword: defineAction({
    description:
      "One-time migration for legacy profiles created before e-mail/password sign-up: sets the profile's e-mail and password once and returns a login session. Only works on profiles that never had a password.",
    request: z.object({
      profileId: z.number().int().positive(),
      email: z
        .string()
        .trim()
        .toLowerCase()
        .min(5)
        .max(80)
        .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Digite um e-mail válido."),
      password: z.string().min(4).max(72),
      // G6 (v3.0): prova de identidade — sessão do próprio perfil
      // legado, ou sessão do dono (callerProfileId) assistindo.
      sessionToken: z.string().min(8).max(128).optional(),
      callerProfileId: z.number().int().positive().optional(),
    }),
    response: z.object({ profileId: z.number(), sessionToken: z.string() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      checkRateLimit(`set-password:${args.profileId}`, 5, 60 * 60_000);
      const ownSession = await verifySession(ctx, args.profileId, args.sessionToken);
      const ownerAssisted =
        !ownSession &&
        args.callerProfileId !== undefined &&
        args.callerProfileId !== args.profileId &&
        (await isOwnerProfile(ctx, args.callerProfileId)) &&
        (await verifySession(ctx, args.callerProfileId, args.sessionToken));
      if (!ownSession && !ownerAssisted) {
        await logSecurityEvent(
          ctx,
          null,
          "migracao_legado_negada",
          `setProfilePassword sem prova de identidade (perfil alegado: ${args.profileId}). Nada gravado.`,
        );
        throw new Error(
          "Esta conta antiga precisa de recuperação assistida pelo dono do jogo para definir e-mail e senha. Fale com o suporte do GG Bilhar.",
        );
      }
      const profile = await loadProfileRaw(ctx, args.profileId);
      if (profile.passwordHash) {
        throw new Error("Esta conta já tem senha. Use o login com e-mail e senha.");
      }
      const taken = await db
        .select({ id: schema.profiles.id })
        .from(schema.profiles)
        .where(eq(schema.profiles.email, args.email))
        .limit(1);
      if (taken[0]) {
        throw new Error("Este e-mail já está cadastrado em outra conta. Use outro e-mail.");
      }
      const passwordHash = await hashPassword(args.password);
      let claimed;
      try {
        claimed = await db
          .update(schema.profiles)
          .set({ email: args.email, passwordHash })
          .where(
            and(
              eq(schema.profiles.id, profile.id),
              eq(schema.profiles.passwordHash, ""),
            ),
          )
          .returning({ id: schema.profiles.id });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (/unique/i.test(msg)) {
          throw new Error("Este e-mail já está cadastrado em outra conta. Use outro e-mail.");
        }
        throw e;
      }
      // A condição passwordHash = "" fecha a corrida: só a primeira
      // chamada grava; a segunda não encontra linha e é recusada.
      if (!claimed[0]) {
        throw new Error("Esta conta já tem senha. Use o login com e-mail e senha.");
      }
      const fresh = await loadProfileRaw(ctx, profile.id);
      await enforceBan(ctx, fresh);
      ctx.invalidateQueries();
      return { profileId: profile.id, sessionToken: await createSession(ctx, profile.id) };
    },
  }),

  // M3 — logout: apaga a sessão do servidor (o token guardado no
  // aparelho morre). Idempotente: token desconhecido também devolve
  // ok, para não vazar se a sessão existe.
  logout: defineAction({
    description:
      "Logs out: deletes the caller's login session on the server so the stored token stops working.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      if (args.sessionToken) {
        await db
          .delete(schema.sessions)
          .where(
            and(
              eq(schema.sessions.profileId, args.profileId),
              eq(schema.sessions.tokenHash, hashSessionToken(args.sessionToken)),
            ),
          );
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // Alias de `logout` com o nome que o cliente v2.47 chama
  // (api.ts `logoutServerSession` → `rawApi.logoutProfile`).
  // Sem este alias a chamada do cliente caía em
  // `typeof fn !== "function"` e o "sair" só apagava o token local,
  // deixando a sessão válida no servidor por 30 dias. Corrigido na
  // auditoria de segurança de 2026-12-08 (teste 9).
  logoutProfile: defineAction({
    description:
      "Logs out: deletes the caller's login session on the server so the stored token stops working. Alias of logout, kept for the v2.47 client.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      if (args.sessionToken) {
        await db
          .delete(schema.sessions)
          .where(
            and(
              eq(schema.sessions.profileId, args.profileId),
              eq(schema.sessions.tokenHash, hashSessionToken(args.sessionToken)),
            ),
          );
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // M3 — logoutAll: encerra a sessão em TODOS os aparelhos (apaga
  // todas as sessões do perfil). Exige sessão válida — sem ela,
  // qualquer um com o id encerraria as sessões alheias.
  logoutAll: defineAction({
    description:
      "Logs out everywhere: deletes all of the profile's login sessions on the server.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      await db
        .delete(schema.sessions)
        .where(eq(schema.sessions.profileId, args.profileId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  setProfilePhoto: defineAction({
    description:
      "DESATIVADO na Versão 2.59: o envio de foto própria foi retirado do perfil — a foto de perfil agora é só uma foto do jogo (loja, parte de Fotos). A ação continua existindo para devolver um erro claro a clientes antigos, em vez de 'ação desconhecida'. Fotos já enviadas antes continuam aparecendo normalmente; nada é apagado.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      dataBase64: z.string().min(1).max(2_800_000),
      mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    }),
    response: z.object({ ok: z.literal(true), photoUrl: z.string() }),
    async handler(ctx, args): Promise<{ ok: true; photoUrl: string }> {
      await requireSession(ctx, args.profileId, args.sessionToken);
      await loadProfile(ctx, args.profileId);
      throw new Error("O envio de foto foi desativado — escolha uma foto do jogo na loja, na parte de Fotos.");
    },
  }),

  renameProfile: defineAction({
    description:
      "Renames a player profile (profile personalization): the new name shows in the lobby, the profile, the friends directory and the match plates.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      name: z.string().trim().min(1).max(32),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      if (args.name.length < 2) throw new Error("O nome precisa ter pelo menos 2 caracteres.");
      if (args.name.length > 16) throw new Error("O nome pode ter no máximo 16 caracteres.");
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      await db
        .update(schema.profiles)
        .set({ name: args.name })
        .where(eq(schema.profiles.id, profile.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  removeProfilePhoto: defineAction({
    description:
      "Removes the player's uploaded profile photo so the preset avatar is shown again.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      await db
        .update(schema.profiles)
        .set({ photoBlobKey: "" })
        .where(eq(schema.profiles.id, profile.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  getState: defineAction({
    description:
      "Returns the full game state for a profile: wallet, inventory, missions, achievements and ledger.",
    request: z.object({
      profileId: z.number().int().positive(),
      // Quem chama se identifica. G6 (v3.0): TODA conta — inclusive a
      // legada sem senha — exige sessão válida do próprio perfil para
      // ler o estado completo (carteira/ledger); ler OUTRO perfil só
      // com sessão válida do dono. Sem token, nada é exposto.
      callerProfileId: z.number().int().positive().optional(),
      sessionToken: z.string().min(8).max(128).optional(),
    }),
    response: stateResponse,
    async handler(ctx, args): Promise<z.infer<typeof stateResponse>> {
      const target = await loadProfileRaw(ctx, args.profileId);
      const selfAuthorized = await verifySession(ctx, args.profileId, args.sessionToken);
      const ownerReadingOther =
        !selfAuthorized &&
        args.callerProfileId !== undefined &&
        args.callerProfileId !== args.profileId &&
        (await isOwnerProfile(ctx, args.callerProfileId)) &&
        (await verifySession(ctx, args.callerProfileId, args.sessionToken));
      if (!selfAuthorized && !ownerReadingOther) {
        await logSecurityEvent(
          ctx,
          null,
          "sessao_invalida_leitura",
          `getState sem sessão válida (perfil alegado: ${args.profileId}). Estado não exposto.`,
        );
        throw new Error(
          (target.passwordHash ?? "").length > 0
            ? "Sessão expirada. Entre de novo para continuar."
            : "Esta conta antiga precisa de recuperação assistida pelo dono do jogo. Fale com o suporte do GG Bilhar.",
        );
      }
      const state = await buildState(ctx, args.profileId, {
        claimSalary: selfAuthorized,
      });
      // Presença (v2.76): ler o PRÓPRIO estado conta como atividade;
      // o dono lendo outro perfil não marca o outro como online.
      if (selfAuthorized) {
        await touchPresence(ctx, args.profileId);
        // v2.78: abrir o jogo renova a validade da sessão (deslizante)
        await renewSessionIfNeeded(ctx, args.profileId, args.sessionToken);
      }
      return state;
    },
  }),

  // ------------------------------------------------------------ friends --
  // Versão 2.22: a real friends system over the profiles that exist on
  // this server. listPlayers is the public directory (name, avatar,
  // photo, level and career stats — never wallet balances and, desde
  // a v2.76, nunca presença: online/visto por último é só para amigos,
  // via getFriends); addFriend / removeFriend manage the caller's own
  // list. Challenging a friend reuses the invite-code flow
  // (createInvite), agora disparado direto do botão Desafiar.
  listPlayers: defineAction({
    description:
      "Lists every registered player profile with public info (name, avatar, photo, level, wins, matches) for the friends directory.",
    request: z.object({}),
    response: z.object({
      players: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          avatar: z.string(),
          photoUrl: z.string(),
          level: z.number(),
          wins: z.number(),
          matches: z.number(),
          badgeRole: badgeRoleSchema,
          leagueDivision: z.number(),
        }),
      ),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.deleted, 0))
        .orderBy(desc(schema.profiles.level), desc(schema.profiles.wins));
      const players = [];
      for (const r of rows) {
        players.push({
          id: r.id,
          name: r.name,
          avatar: r.avatar,
          photoUrl: await photoUrlFor(ctx, r),
          level: r.level,
          wins: r.wins,
          matches: r.matches,
          badgeRole: await badgeRoleOf(ctx, r),
          leagueDivision: leagueDivisionOf(r.leaguePoints ?? 0, await getLeagueConfig(ctx)),
        });
      }
      return { players };
    },
  }),

  getFriends: defineAction({
    description:
      "Returns the caller's friends with public info and presence (online = authenticated activity in the last 2 minutes, plus lastSeenAt), sorted online first. Presence is only ever returned for the caller's own friends — never for strangers.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({
      friendIds: z.array(z.number()),
      friends: z.array(
        z.object({
          id: z.number(),
          name: z.string(),
          avatar: z.string(),
          photoUrl: z.string(),
          level: z.number(),
          wins: z.number(),
          matches: z.number(),
          online: z.boolean(),
          lastSeenAt: z.number(),
          badgeRole: badgeRoleSchema,
        }),
      ),
      onlineCount: z.number(),
      serverNow: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const now = Date.now();
      await touchPresence(ctx, profile.id, now);
      // relação antiga unilateral vira recíproca: quem adicionou o
      // perfil passa a aparecer na lista dele (e vice-versa)
      await ensureReciprocalFriendships(ctx, profile.id);
      const rows = await db
        .select()
        .from(schema.friends)
        .where(eq(schema.friends.profileId, profile.id));
      const ids = rows.map((r) => r.friendProfileId);
      if (ids.length === 0) {
        return { friendIds: [], friends: [], onlineCount: 0, serverNow: now };
      }
      const friendRows = await db
        .select()
        .from(schema.profiles)
        .where(and(inArray(schema.profiles.id, ids), eq(schema.profiles.deleted, 0)));
      const friends = await Promise.all(
        friendRows.map(async (r) => ({
          id: r.id,
          name: r.name,
          avatar: r.avatar,
          photoUrl: await photoUrlFor(ctx, r),
          level: r.level,
          wins: r.wins,
          matches: r.matches,
          online: isOnlineAt(r.lastSeenAt ?? 0, now),
          lastSeenAt: r.lastSeenAt ?? 0,
          badgeRole: await badgeRoleOf(ctx, r),
        })),
      );
      // Online primeiro; depois quem foi visto mais recentemente.
      friends.sort(
        (a, b) =>
          Number(b.online) - Number(a.online) ||
          b.lastSeenAt - a.lastSeenAt ||
          b.level - a.level ||
          a.name.localeCompare(b.name, "pt-BR"),
      );
      return {
        friendIds: friends.map((f) => f.id),
        friends,
        onlineCount: friends.filter((f) => f.online).length,
        serverNow: now,
      };
    },
  }),
  addFriend: defineAction({
    description: "Adds another registered player to the caller's friends list.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      friendProfileId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      if (args.friendProfileId === profile.id) {
        throw new Error("Você não pode adicionar a si mesmo.");
      }
      await loadProfile(ctx, args.friendProfileId);
      // amizade recíproca: adicionar cria a relação nos dois
      // sentidos — o outro passa a ver quem adicionou na lista dele
      // e o chat vale para os dois. Repetir é no-op (índice único).
      await ensureMutualFriendship(ctx, profile.id, args.friendProfileId);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  removeFriend: defineAction({
    description: "Removes a player from the caller's friends list.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      friendProfileId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      // remover desfaz os dois sentidos: ninguém continua "amigo"
      // de quem removeu (nem o chat continua aberto)
      await db
        .delete(schema.friends)
        .where(
          or(
            and(
              eq(schema.friends.profileId, profile.id),
              eq(schema.friends.friendProfileId, args.friendProfileId),
            ),
            and(
              eq(schema.friends.profileId, args.friendProfileId),
              eq(schema.friends.friendProfileId, profile.id),
            ),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ------------------------------------------------- chat de amigos --
  // Versão 2.77: conversa 1 a 1 com amigos fora da partida. O servidor
  // guarda as mensagens; só os dois participantes leem. Sem push: o
  // cliente atualiza por poll leve com o jogo aberto.
  getChatOverview: defineAction({
    description:
      "Lists the caller's friend conversations (last message, unread count, partner public info) and the total unread count for the home badge. Only friends can chat.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
    }),
    response: z.object({
      conversations: z.array(
        z.object({
          friendId: z.number(),
          name: z.string(),
          avatar: z.string(),
          photoUrl: z.string(),
          online: z.boolean(),
          lastBody: z.string(),
          lastAt: z.number(),
          lastFromMe: z.boolean(),
          unread: z.number(),
          badgeRole: badgeRoleSchema,
        }),
      ),
      totalUnread: z.number(),
      serverNow: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const now = Date.now();
      await touchPresence(ctx, profile.id, now);
      await ensureReciprocalFriendships(ctx, profile.id);
      const msgs = await db
        .select()
        .from(schema.friendMessages)
        .where(
          or(
            eq(schema.friendMessages.senderProfileId, profile.id),
            eq(schema.friendMessages.recipientProfileId, profile.id),
          ),
        )
        .orderBy(desc(schema.friendMessages.id))
        .limit(500);
      const byPartner = new Map<number, { last: (typeof msgs)[number]; unread: number }>();
      for (const m of msgs) {
        const partnerId =
          m.senderProfileId === profile.id ? m.recipientProfileId : m.senderProfileId;
        const cur = byPartner.get(partnerId);
        if (!cur) byPartner.set(partnerId, { last: m, unread: 0 });
        if (m.recipientProfileId === profile.id && m.readAt === 0) {
          byPartner.get(partnerId)!.unread++;
        }
      }
      // só amigos atuais: conversa antiga com quem foi removido (ou
      // nunca foi amigo mútuo) não aparece nem conta no selo
      const friendRows = await db
        .select({ friendProfileId: schema.friends.friendProfileId })
        .from(schema.friends)
        .where(eq(schema.friends.profileId, profile.id));
      const friendIdSet = new Set(friendRows.map((r) => r.friendProfileId));
      for (const partnerId of [...byPartner.keys()]) {
        if (!friendIdSet.has(partnerId)) byPartner.delete(partnerId);
      }
      if (byPartner.size === 0) {
        return { conversations: [], totalUnread: 0, serverNow: now };
      }
      const partnerRows = await db
        .select()
        .from(schema.profiles)
        .where(
          and(
            inArray(schema.profiles.id, [...byPartner.keys()]),
            eq(schema.profiles.deleted, 0),
          ),
        );
      const conversations = await Promise.all(
        partnerRows.map(async (r) => {
          const c = byPartner.get(r.id)!;
          return {
            friendId: r.id,
            name: r.name,
            avatar: r.avatar,
            photoUrl: await photoUrlFor(ctx, r),
            online: isOnlineAt(r.lastSeenAt ?? 0, now),
            lastBody: c.last.body,
            lastAt: c.last.createdAt,
            lastFromMe: c.last.senderProfileId === profile.id,
            unread: c.unread,
            badgeRole: await badgeRoleOf(ctx, r),
          };
        }),
      );
      conversations.sort((a, b) => b.lastAt - a.lastAt);
      return {
        conversations,
        totalUnread: conversations.reduce((sum, c) => sum + c.unread, 0),
        serverNow: now,
      };
    },
  }),

  getChatMessages: defineAction({
    description:
      "Returns the last 100 messages of the 1-to-1 conversation with a friend (oldest first) and marks the friend's messages as read. Strangers cannot read.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      friendProfileId: z.number().int().positive(),
    }),
    response: z.object({
      messages: z.array(
        z.object({
          id: z.number(),
          fromMe: z.boolean(),
          body: z.string(),
          createdAt: z.number(),
        }),
      ),
      serverNow: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      await requireChatFriend(ctx, profile.id, args.friendProfileId);
      const now = Date.now();
      await touchPresence(ctx, profile.id, now);
      const rows = await db
        .select()
        .from(schema.friendMessages)
        .where(
          or(
            and(
              eq(schema.friendMessages.senderProfileId, profile.id),
              eq(schema.friendMessages.recipientProfileId, args.friendProfileId),
            ),
            and(
              eq(schema.friendMessages.senderProfileId, args.friendProfileId),
              eq(schema.friendMessages.recipientProfileId, profile.id),
            ),
          ),
        )
        .orderBy(desc(schema.friendMessages.id))
        .limit(100);
      // abrir a conversa marca as mensagens do amigo como lidas
      await db
        .update(schema.friendMessages)
        .set({ readAt: now })
        .where(
          and(
            eq(schema.friendMessages.senderProfileId, args.friendProfileId),
            eq(schema.friendMessages.recipientProfileId, profile.id),
            eq(schema.friendMessages.readAt, 0),
          ),
        );
      return {
        messages: rows
          .slice()
          .reverse()
          .map((m) => ({
            id: m.id,
            fromMe: m.senderProfileId === profile.id,
            body: m.body,
            createdAt: m.createdAt,
          })),
        serverNow: now,
      };
    },
  }),

  sendChatMessage: defineAction({
    description:
      "Sends a chat message to a friend (max 500 chars, max 20 messages per minute). Strangers cannot send.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      friendProfileId: z.number().int().positive(),
      body: z.string().min(1).max(CHAT_MAX_BODY),
    }),
    response: z.object({
      message: z.object({
        id: z.number(),
        fromMe: z.boolean(),
        body: z.string(),
        createdAt: z.number(),
      }),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      await requireChatFriend(ctx, profile.id, args.friendProfileId);
      const body = args.body.trim();
      if (!body) throw new Error("Escreva uma mensagem primeiro.");
      const now = Date.now();
      const recent = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.friendMessages)
        .where(
          and(
            eq(schema.friendMessages.senderProfileId, profile.id),
            gt(schema.friendMessages.createdAt, now - CHAT_RATE_WINDOW_MS),
          ),
        );
      if (Number(recent[0]?.n ?? 0) >= CHAT_RATE_LIMIT) {
        throw new Error("Calma aí: muitas mensagens seguidas. Espere um pouquinho.");
      }
      const inserted = await db
        .insert(schema.friendMessages)
        .values({
          senderProfileId: profile.id,
          recipientProfileId: args.friendProfileId,
          body,
          createdAt: now,
          readAt: 0,
        })
        .returning({ id: schema.friendMessages.id });
      await touchPresence(ctx, profile.id, now);
      ctx.invalidateQueries();
      return {
        message: { id: inserted[0]!.id, fromMe: true, body, createdAt: now },
      };
    },
  }),

  claimDaily: defineAction({
    description: "Claims the once-per-day virtual coin reward for a profile.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({ coins: z.number(), reward: z.number(), gems: z.number(), streak: z.number(), day: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      if (profile.lastDaily === todayKey() || profile.lastDaily === tomorrowKey()) {
        // GG AntiXit V1: a repeat claim on the same day is logged —
        // honest players never see this error twice in a row, scripts
        // hammering the daily reward do
        await logSecurityEvent(ctx, profile.id, "diario_repetido", `claimDaily chamado de novo no mesmo dia${riskNote(["repeated_reward"])}`);
        throw new Error("Recompensa diária já coletada hoje.");
      }
      // Versão 2.64: a recompensa escala com a sequência (ciclo de 7
      // dias) calculada no servidor a partir de last_daily — ontem = +1
      // dia, qualquer outro dia = recomeça em 1. Dia 7 paga bônus em
      // diamantes. A base é a configuração "dailyReward" do Admin.
      const base = await getSetting(ctx, "dailyReward");
      const newStreak = streakAfter(profile.lastDaily, profile.loginStreak ?? 0);
      const { day, coins: reward, gems: gemReward } = streakReward(base, newStreak);
      // atomic flip (GG AntiXit V1): the UPDATE only lands while
      // last_daily is still not today, so two concurrent claims can
      // never both pay — the loser gets no row back and is rejected.
      // M22 (v3.0): o crédito é INCREMENTO no mesmo UPDATE
      // (coins = coins + X) — gravar saldo absoluto lido antes
      // sobrescrevia gasto/crédito concorrente (lost-update).
      const flipped = await db
        .update(schema.profiles)
        .set({
          coins: sql`${schema.profiles.coins} + ${reward}`,
          gems: sql`${schema.profiles.gems} + ${gemReward}`,
          lastDaily: todayKey(),
          loginStreak: newStreak,
        })
        .where(and(eq(schema.profiles.id, profile.id), ne(schema.profiles.lastDaily, todayKey()), ne(schema.profiles.lastDaily, tomorrowKey())))
        .returning({ id: schema.profiles.id, coins: schema.profiles.coins, gems: schema.profiles.gems });
      const coins = flipped[0]?.coins ?? profile.coins + reward;
      const gems = flipped[0]?.gems ?? profile.gems + gemReward;
      if (flipped.length === 0) {
        await logSecurityEvent(ctx, profile.id, "diario_repetido", "claimDaily concorrente recusado pela trava atômica");
        throw new Error("Recompensa diária já coletada hoje.");
      }
      await addLedger(ctx, profile.id, reward, `Recompensa diária — dia ${day} da sequência`, coins);
      if (gemReward > 0) {
        await addLedger(ctx, profile.id, gemReward, "Recompensa diária — dia 7 da sequência", gems, { currency: "gems" });
      }
      ctx.invalidateQueries();
      return { coins, reward, gems: gemReward, streak: newStreak, day };
    },
  }),

  getLeaderboard: defineAction({
    description:
      "Returns the real global ranking: this season's top 100 by level progress (Nível) and by wins (Vitórias), the caller's own places, the podium prizes and the caller's season medals. Reading it also settles any finished season (medals, coins and 30-day temporary items for the top 3 of each board).",
    request: z.object({ profileId: z.number().int().positive() }),
    response: z.object({
      season: z.string(),
      seasonLabel: z.string(),
      nextResetAt: z.string(),
      prizes: z.array(
        z.object({
          place: z.number(),
          coins: z.number(),
          tempItemId: z.string(),
          tempDays: z.number(),
        }),
      ),
      nivel: z.array(
        z.object({
          place: z.number(),
          profileId: z.number(),
          name: z.string(),
          avatar: z.string(),
          photoUrl: z.string(),
          level: z.number(),
          seasonWins: z.number(),
          seasonXp: z.number(),
          me: z.boolean(),
          badgeRole: badgeRoleSchema,
        }),
      ),
      vitorias: z.array(
        z.object({
          place: z.number(),
          profileId: z.number(),
          name: z.string(),
          avatar: z.string(),
          photoUrl: z.string(),
          level: z.number(),
          seasonWins: z.number(),
          seasonXp: z.number(),
          me: z.boolean(),
          badgeRole: badgeRoleSchema,
        }),
      ),
      myNivel: z.number(),
      myVitorias: z.number(),
      medals: z.array(
        z.object({
          season: z.string(),
          seasonLabel: z.string(),
          board: z.string(),
          place: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await settleRankingSeasons(ctx);
      const me = await loadProfile(ctx, args.profileId);
      const season = currentSeasonKey();
      const rows = await db
        .select()
        .from(schema.seasonStats)
        .where(eq(schema.seasonStats.season, season));
      const profilesById = await loadProfilesById(ctx);
      const shape = async (board: RankingBoard) => {
        const ordered = orderBoard(rows, profilesById, board);
        const myIdx = ordered.findIndex((r) => r.profileId === me.id);
        const top = ordered.slice(0, 100);
        const shaped = [];
        for (const [i, r] of top.entries()) {
          const p = profilesById.get(r.profileId);
          if (!p) continue;
          const pub = await toProfile(ctx, p);
          shaped.push({
            place: i + 1,
            profileId: p.id,
            name: pub.name,
            avatar: pub.avatar,
            photoUrl: pub.photoUrl,
            level: pub.level,
            seasonWins: r.wins,
            seasonXp: r.xp,
            me: p.id === me.id,
            badgeRole: await badgeRoleOf(ctx, p),
          });
        }
        return { shaped, myPlace: myIdx >= 0 ? myIdx + 1 : 0 };
      };
      const nivel = await shape("nivel");
      const vitorias = await shape("vitorias");
      const medalRows = await db
        .select()
        .from(schema.seasonRewards)
        .where(eq(schema.seasonRewards.profileId, me.id))
        .orderBy(desc(schema.seasonRewards.id))
        .limit(24);
      return {
        season,
        seasonLabel: seasonLabelPt(season),
        nextResetAt: seasonResetIso(season),
        prizes: RANKING_PRIZES.map((p) => ({ ...p, tempDays: RANKING_TEMP_DAYS })),
        nivel: nivel.shaped,
        vitorias: vitorias.shaped,
        myNivel: nivel.myPlace,
        myVitorias: vitorias.myPlace,
        medals: medalRows.map((r) => ({
          season: r.season,
          seasonLabel: seasonLabelPt(r.season),
          board: r.board,
          place: r.place,
        })),
      };
    },
  }),

  // ------------------------------------------- perfil público + likes --
  // Versão 2.55: card de perfil de outro jogador (Rank Global e
  // histórico de partidas). Devolve SÓ dados públicos — nome, avatar,
  // foto, nível, XP, itens equipados, medalhas, conquistas e tacos
  // possuídos. NUNCA e-mail, senha, saldo de moedas/gemas, sessão,
  // deviceId ou dado de Admin. Ler outro perfil exige estar logado
  // (sessão válida do chamador), mas não exige ser dono nem Admin.
  getPublicProfile: defineAction({
    description:
      "Returns another player's PUBLIC profile card data (name, avatar, photo, level, XP, equipped items, season medals, achievements, owned cues and like count) — never email, password, wallet balances, session or admin data. Caller must be logged in.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      targetProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
    }),
    response: z.object({
      id: z.number(),
      name: z.string(),
      avatar: z.string(),
      photoUrl: z.string(),
      level: z.number(),
      xp: z.number(),
      xpNext: z.number(),
      wins: z.number(),
      losses: z.number(),
      matches: z.number(),
      ballsPotted: z.number(),
      equippedCue: z.string(),
      equippedTable: z.string(),
      equippedBalls: z.string(),
      equippedEffect: z.string(),
      equippedFrame: z.string(),
      medals: z.array(
        z.object({
          season: z.string(),
          seasonLabel: z.string(),
          board: z.string(),
          place: z.number(),
        }),
      ),
      achievements: z.array(z.string()),
      ownedCueIds: z.array(z.string()),
      likeCount: z.number(),
      likedByMe: z.boolean(),
      badgeRole: badgeRoleSchema,
      vipActive: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.callerProfileId, args.sessionToken);
      const target = await loadProfileRaw(ctx, args.targetProfileId);
      if ((target.deleted ?? 0) === 1) throw new Error("Jogador não encontrado.");
      const pub = await toProfile(ctx, target);
      const medalRows = await db
        .select()
        .from(schema.seasonRewards)
        .where(eq(schema.seasonRewards.profileId, target.id))
        .orderBy(desc(schema.seasonRewards.id))
        .limit(24);
      const achRows = await db
        .select()
        .from(schema.achievements)
        .where(eq(schema.achievements.profileId, target.id));
      const invRows = await db
        .select()
        .from(schema.inventory)
        .where(eq(schema.inventory.profileId, target.id));
      const likeRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.likes)
        .where(eq(schema.likes.likedProfileId, target.id));
      const likedRows = await db
        .select({ id: schema.likes.id })
        .from(schema.likes)
        .where(
          and(
            eq(schema.likes.likerProfileId, args.callerProfileId),
            eq(schema.likes.likedProfileId, target.id),
          ),
        )
        .limit(1);
      return {
        id: pub.id,
        name: pub.name,
        avatar: pub.avatar,
        photoUrl: pub.photoUrl,
        level: pub.level,
        xp: pub.xp,
        xpNext: pub.xpNext,
        wins: pub.wins,
        losses: pub.losses,
        matches: pub.matches,
        ballsPotted: pub.ballsPotted,
        equippedCue: pub.equippedCue,
        equippedTable: pub.equippedTable,
        equippedBalls: pub.equippedBalls,
        equippedEffect: pub.equippedEffect,
        equippedFrame: pub.equippedFrame,
        medals: medalRows.map((r) => ({
          season: r.season,
          seasonLabel: seasonLabelPt(r.season),
          board: r.board,
          place: r.place,
        })),
        achievements: achRows.map((r) => r.achievementId),
        // O servidor só sabe o slot (cue/table/…) — a raridade vive no
        // catálogo do cliente, que filtra os raros na vitrine.
        ownedCueIds: invRows
          .map((r) => r.itemId)
          .filter((id) => ITEM_PRICES[id]?.slot === "cue"),
        likeCount: Number(likeRows[0]?.n ?? 0),
        likedByMe: likedRows.length > 0,
        badgeRole: await badgeRoleOf(ctx, target),
        vipActive: vipActiveAt(target),
      };
    },
  }),

  // Like de perfil (Versão 2.55): popularidade. Uma conta só curte
  // outra uma vez — o índice único (liker, liked) garante no banco,
  // mesmo com dois cliques concorrentes. A ação recebe a intenção
  // explícita (liked: true = curtir, false = descurtir), então curtir
  // duas vezes — sequencial ou concorrente — é idempotente: continua
  // 1 like, sem aumentar a contagem. Curtir o próprio perfil é
  // negado. A contagem sempre vem do banco, nunca do que o cliente diz.
  setLike: defineAction({
    description:
      "Sets a profile like: liked=true likes another player's profile once (unique per liker/liked pair, race-safe and idempotent — liking twice still counts 1); liked=false removes the like. Liking your own profile is rejected. Returns the new state and the server-side count.",
    request: z.object({
      profileId: z.number().int().positive(),
      targetProfileId: z.number().int().positive(),
      liked: z.boolean(),
      sessionToken: z.string().min(8).max(128).optional(),
    }),
    response: z.object({ liked: z.boolean(), likeCount: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      if (args.profileId === args.targetProfileId) {
        throw new Error("Você não pode curtir o seu próprio perfil.");
      }
      const target = await loadProfileRaw(ctx, args.targetProfileId);
      if ((target.deleted ?? 0) === 1) throw new Error("Jogador não encontrado.");
      if (args.liked) {
        // onConflictDoNothing: dois cliques concorrentes não duplicam —
        // o segundo insert esbarra no índice único e vira no-op.
        await db
          .insert(schema.likes)
          .values({ likerProfileId: args.profileId, likedProfileId: args.targetProfileId })
          .onConflictDoNothing();
      } else {
        await db
          .delete(schema.likes)
          .where(
            and(
              eq(schema.likes.likerProfileId, args.profileId),
              eq(schema.likes.likedProfileId, args.targetProfileId),
            ),
          );
      }
      const countRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.likes)
        .where(eq(schema.likes.likedProfileId, args.targetProfileId));
      const likedRows = await db
        .select({ id: schema.likes.id })
        .from(schema.likes)
        .where(
          and(
            eq(schema.likes.likerProfileId, args.profileId),
            eq(schema.likes.likedProfileId, args.targetProfileId),
          ),
        )
        .limit(1);
      return { liked: likedRows.length > 0, likeCount: Number(countRows[0]?.n ?? 0) };
    },
  }),

  buyItem: defineAction({
    description: "Buys a shop item with virtual coins or gems and adds it to the inventory.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      itemId: z.string().min(1).max(60),
    }),
    response: z.object({ coins: z.number(), gems: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const item = await resolveItemDef(ctx, args.itemId);
      if (!item) throw new Error("Item desconhecido ou removido da loja.");
      if (item.eventOnly) {
        throw new Error("Esta pele é exclusiva de eventos especiais e não está à venda.");
      }
      if (item.rewardOnly) {
        // Cada pele de recompensa cita a sua origem: a Rena do Noel
        // vem das missões do evento (Natal); as demais, de Assistir
        // e Ganhar. A mensagem genérica antiga citava Assistir e
        // Ganhar também para a Rena (achado B-E2).
        throw new Error(
          args.itemId === "skin-rena-noel"
            ? "Esta pele é a recompensa das missões do evento e não está à venda."
            : "Esta pele é a recompensa final de Assistir e Ganhar e não está à venda.",
        );
      }
      if (item.passOnly) {
        throw new Error("Este item é exclusivo do Passe de Elite e não está à venda.");
      }
      if (item.fragmentOnly) {
        throw new Error("Este taco é exclusivo de fragmentos e não está à venda — junte fragmentos e forje na tela de Fragmentos.");
      }
      if (item.locked) {
        throw new Error("Esta foto não está à venda — é uma foto de perfil do jogo. Escolha-a de graça no perfil ou na loja, na parte de Fotos.");
      }
      // Evento de Natal (Versão 2.72): os itens temáticos só são
      // compráveis dentro da janela do evento — depois ele fecha e
      // quem comprou continua equipando normalmente.
      if (CHRISTMAS_ITEM_IDS.has(args.itemId)) {
        const event = await getActiveEvent(ctx);
        if (!(event.theme === "natal" && eventActiveAt(event, Date.now()))) {
          throw new Error("Este item é do Evento de Natal e só está à venda durante o evento.");
        }
      }
      if (CARNIVAL_ITEM_IDS.has(args.itemId)) {
        const event = await getActiveEvent(ctx);
        if (!(event.theme === "carnaval" && eventActiveAt(event, Date.now()))) {
          throw new Error("Este item é do Evento de Carnaval GG e só está à venda durante o evento.");
        }
      }
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const owned = await db
        .select()
        .from(schema.inventory)
        .where(
          and(
            eq(schema.inventory.profileId, profile.id),
            eq(schema.inventory.itemId, args.itemId),
          ),
        )
        .limit(1);
      if (owned[0]) throw new Error("Você já possui este item.");
      const currency = item.currency ?? "coins";
      let coins = profile.coins;
      let gems = profile.gems;
      // C2: o débito é condicional e vem ANTES da entrega — o UPDATE
      // só acontece se o saldo cobrir o preço, numa única instrução.
      // Duas compras concorrentes nunca debitam só uma nem negativam
      // o saldo (o débito perdido da versão antiga).
      if (item.price > 0) {
        if (currency === "gems") {
          const after = await debitGems(ctx, profile.id, item.price);
          if (after === null) throw new Error("Diamantes insuficientes para esta compra.");
          gems = after;
        } else {
          const after = await debitCoins(ctx, profile.id, item.price);
          if (after === null) throw new Error("Moedas insuficientes para esta compra.");
          coins = after;
        }
      }
      try {
        await db
          .insert(schema.inventory)
          .values({ profileId: profile.id, itemId: args.itemId });
      } catch {
        // a entrega falhou (o item foi comprado em paralelo): estorna
        // o débito para não cobrar sem entregar.
        if (item.price > 0) {
          if (currency === "gems") await creditGems(ctx, profile.id, item.price);
          else await creditCoins(ctx, profile.id, item.price);
        }
        throw new Error("Você já possui este item.");
      }
      // buying an item the player only had as a temporary prize turns
      // it permanent — the temp grant is consumed by the purchase
      await db
        .delete(schema.tempItems)
        .where(
          and(
            eq(schema.tempItems.profileId, profile.id),
            eq(schema.tempItems.itemId, args.itemId),
          ),
        );
      if (item.price > 0) {
        await addLedger(ctx, profile.id, -item.price, `Compra na loja: ${args.itemId}`, currency === "gems" ? gems : coins, {
          currency,
          idempotencyKey: `buy:${profile.id}:${args.itemId}`,
        });
      }
      const invCount = await db
        .select()
        .from(schema.inventory)
        .where(eq(schema.inventory.profileId, profile.id));
      if (invCount.length >= 10) {
        await unlockAchievement(ctx, profile.id, "collector-5");
      }
      ctx.invalidateQueries();
      return { coins, gems };
    },
  }),

  equipItem: defineAction({
    description: "Equips an owned item (cue, table, effect or frame) or selects an owned avatar.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      itemId: z.string().min(1).max(60),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      // Equipping keeps working for owned items even if the admin later
      // removed them from the shop; fall back to the built-in definition.
      const item =
        (await resolveItemDef(ctx, args.itemId)) ?? ITEM_PRICES[args.itemId];
      if (!item) throw new Error("Item desconhecido.");
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      // permanent inventory OR a still-valid temporary prize item
      // (Rank Global podium) — both equip exactly the same way.
      // Fotos do jogo (Versão 2.59): travadas, mas escolher é grátis —
      // equipar uma foto do jogo não exige possuir o item.
      if (!(await ownsItem(ctx, profile.id, args.itemId)) && !item.locked) {
        throw new Error("Você ainda não possui este item.");
      }
      // Fotos com requisito (Versão 2.60): pódio não tem requisito e
      // passa direto; vitória/moderador/dono só equipam se o servidor
      // confirmar o desbloqueio (vitórias online, staff ou dono).
      if (item.locked && item.slot === "avatar") {
        const st = await photoUnlockStatus(ctx, profile.id, item);
        if (!st.unlocked) throw new Error(`Foto travada — ${st.requirement}.`);
      }
      const patch: Partial<ProfileRow> = {};
      if (item.slot === "cue") patch.equippedCue = args.itemId;
      if (item.slot === "table") patch.equippedTable = args.itemId;
      if (item.slot === "effect") patch.equippedEffect = args.itemId;
      if (item.slot === "frame") patch.equippedFrame = args.itemId;
      if (item.slot === "balls") patch.equippedBalls = args.itemId;
      if (item.slot === "avatar") {
        patch.avatar = args.itemId.replace("avatar-", "");
      }
      await db
        .update(schema.profiles)
        .set(patch)
        .where(eq(schema.profiles.id, profile.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  recordMatch: defineAction({
    description:
      "Records a finished match: updates stats, XP, level, missions and achievements, and pays virtual coin rewards.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      mode: z.enum(["8ball", "9ball"]),
      won: z.boolean(),
      difficulty: z.enum(["facil", "medio", "dificil", "local"]),
      ballsPotted: z.number().int().min(0).max(15),
      tournamentId: z.number().int().positive().optional(),
      tournamentStage: z.enum(["quarters", "semis", "final"]).optional(),
      // Versão 2.22: who the match was against (shown in the match
      // history) and the player's own shot telemetry — every shot the
      // engine fired, with the FINAL parameters after cue stats and
      // abilities were applied. AntiXit judges the parameters; the
      // telemetry never changes the result by itself.
      opponentName: z.string().max(60).optional(),
      // Card de perfil (Versão 2.55): o id do adversário de uma
      // partida online, para abrir o card dele no histórico. Só faz
      // sentido contra outro jogador de verdade (a liquidação ao vivo
      // preenche; contra a IA/local fica vazio).
      opponentProfileId: z.number().int().positive().optional(),
      // A3 (v2.53): shots é OBRIGATÓRIO — omitir o campo escapava do
      // strike de telemetria incoerente (o bypass era simplesmente não
      // enviar as tacadas). T8 (v2.54): enviar shots: [] com bolas
      // encaçapadas também pagava a vitória (+210 moedas) com só 1
      // strike — agora a checagem de coerência abaixo NEGA a partida
      // por completo nesse caso. A vitória plausível inventada contra
      // a IA segue sendo um buraco arquitetural conhecido (sem replay
      // no servidor) — aqui fecha-se o bypass, não o buraco.
      shots: z
        .array(
          z.object({
            angle: z.number(),
            power: z.number(),
            spinX: z.number(),
            spinY: z.number(),
          }),
        )
        .max(200),
    }),
    response: z.object({
      coinsEarned: z.number(),
      gemsEarned: z.number(),
      xpEarned: z.number(),
      newLevel: z.number(),
      leveledUp: z.boolean(),
      unlocked: z.array(z.string()),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      // Versão 2.48: torneio sem bots — partida de torneio só existe
      // ao vivo, contra outro jogador de verdade. Não dá mais para
      // registrar fase de torneio contra a IA (era assim que o
      // chaveamento antigo era farmado).
      if (args.tournamentId || args.tournamentStage) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "torneio_contra_ia",
          `recordMatch com torneio ${args.tournamentId ?? "?"} / fase ${args.tournamentStage ?? "?"} recusado: partidas de torneio são ao vivo.${riskNote(["invalid_payload"])}`,
        );
        throw new Error("Partidas de torneio são ao vivo, contra outro jogador — não valem contra a IA.");
      }
      // ---- GG AntiXit V2: behavioural guards on match results ----
      // 1) Atomic rate-limit reservation (the V2 patch): the interval
      // slot is claimed by a conditional UPDATE ... RETURNING, so two
      // recordMatch calls racing each other can never both pass — the
      // loser's UPDATE matches no row. V1 only COMPARED lastMatchAt,
      // which two concurrent calls could both read as "old enough"
      // before either one wrote the new stamp.
      const nowMs = Date.now();
      // G4 (v3.0): duração mínima plausível pela telemetria — cada
      // tacada relatada exige ~4s de partida real desde o registro
      // anterior (mirar + física + vez da IA), com piso de 20s e
      // teto de 120s. Vitória fabricada com muitas tacadas não cabe
      // mais no intervalo fixo de 20s; partida legítima (tacadas a
      // cada 5-15s) passa folgada.
      const plausibleMs = Math.min(
        120_000,
        Math.max(ANTIXIT.matchMinIntervalMs, args.shots.length * 4_000),
      );
      const reservation = await db
        .update(schema.profiles)
        .set({ lastMatchAt: nowMs })
        .where(
          and(
            eq(schema.profiles.id, profile.id),
            lt(schema.profiles.lastMatchAt, nowMs - plausibleMs),
          ),
        )
        .returning({ id: schema.profiles.id });
      if (reservation.length === 0) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "partida_rapida_ou_concorrente",
          `recordMatch recusado: intervalo mínimo plausível de ${plausibleMs / 1000}s (${args.shots.length} tacadas relatadas) não cumprido ou solicitação concorrente.${riskNote(["rapid_match"])}`,
        );
        throw new Error(
          `${ANTIXIT.name}: aguarde o intervalo mínimo entre registros. Jogue a partida até o fim antes de registrar outra.`,
        );
      }
      // 2) Pure plausibility rules (AntiXit V2 rules module): ball
      // counts per mode and payload sanity, judged server-side.
      const verdict = validateMatchRequest({
        mode: args.mode,
        ballsPotted: args.ballsPotted,
        difficulty: args.difficulty,
        won: args.won,
      });
      if (!verdict.ok) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "bolas_impossiveis",
          `recordMatch ${args.mode === "9ball" ? "9 Ball" : "8 Ball"} recusado pelas regras AntiXit V2: ${verdict.reasons.join(", ")} (bolas informadas: ${args.ballsPotted}).${riskNote(["impossible_ball_count", "invalid_payload"])}`,
        );
        // Versão 2.47: placar impossível é infração leve (1 strike).
        await recordInfraction(
          ctx, profile.id, "leve", "placar_impossivel",
          JSON.stringify({ acao: "recordMatch", mode: args.mode, won: args.won, ballsPotted: args.ballsPotted, motivos: verdict.reasons }),
        );
        throw new Error(
          `${ANTIXIT.name}: resultado impossível para o modo ${args.mode === "9ball" ? "9 Ball" : "8 Ball"}.`,
        );
      }
      // 3) Shot-parameter validation (Versão 2.22 — the AntiXit V2
      // evaluateShot rule, finally wired in): every shot the client
      // reports is judged. The engine's own ceilings define what is
      // IMPOSSIBLE rather than merely unusual: power is clamped to
      // [0, 1], and spin can legitimately reach ±1.8 ONLY through the
      // Chama Tripla ability (the pad itself is ±1, scaled by the
      // Efeito stat to at most ~1.3). Versão 2.48: o ângulo NÃO é
      // julgado pelo intervalo — ele é uma direção e o motor acumula
      // a mira sem normalizar, então -0,5 rad ou 7,3 rad são tacadas
      // honestas; evaluateShot normaliza o ângulo antes de julgar
      // (só valor não-finito continua impossível). So: non-finite
      // values, power outside [0, 1] or |spin| beyond 1.85 can never
      // come from the real engine. Versão 2.47 (A4c): a partida é
      // NEGADA e vira strike leve — antes ela era registrada e paga,
      // só marcada para revisão.
      if (args.shots.length > 0) {
        const bad: string[] = [];
        for (const s of args.shots) {
          const v = evaluateShot(s);
          const hard = v.reasons.filter(
            (r) =>
              r === "parametro_nao_finito" ||
              r === "forca_fora_do_intervalo" ||
              r === "angulo_fora_do_intervalo" ||
              ((r === "efeito_x_fora_do_intervalo" || r === "efeito_y_fora_do_intervalo") &&
                Math.max(Math.abs(s.spinX), Math.abs(s.spinY)) > 1.85),
          );
          if (hard.length > 0) bad.push(hard.join(","));
        }
        if (bad.length > 0) {
          await logSecurityEvent(
            ctx,
            profile.id,
            "tacada_invalida",
            `recordMatch trouxe ${bad.length} tacada(s) com parâmetros impossíveis pro motor do jogo (${bad.slice(0, 3).join(" · ")}). Partida recusada.${riskNote(["invalid_shot"])}`,
          );
          // Versão 2.47 (A4c): tacada impossível no registro agora é
          // NEGADA + strike leve — antes a partida era registrada e
          // paga, só marcada para revisão. Os parâmetros julgados aqui
          // nunca saem do motor de verdade (força fora de [0,1], ângulo
          // fora de [0,2π), efeito além de 1.85).
          await recordInfraction(
            ctx, profile.id, "leve", "tacada_impossivel",
            JSON.stringify({ acao: "recordMatch", tacadasInvalidas: bad.slice(0, 3) }),
          );
          throw new Error(
            `${ANTIXIT.name}: a partida trouxe tacada(s) com parâmetros impossíveis para o motor do jogo.`,
          );
        }
      }
      // 4) Sinais suspeitos (Versão 2.47, C2): em geral a partida é
      // ACEITA, mas vira strike leve + registro para revisão no Admin.
      // Uma vitória isolada e plausível não dá para provar como falsa
      // — o que dá para medir é a coerência da telemetria e a
      // velocidade das vitórias. 3 strikes = ban de 7 dias, então
      // farmar vitórias inventadas em sequência cobra o preço sozinho.
      // - coerência tacadas × bolas: uma tacada encaçapa no máximo 5
      //   bolas (o break real raramente passa de 4); bolas demais para
      //   o nº de tacadas relatadas não fecha — partida aceita, com
      //   strike leve para revisão.
      // - T8 (v2.54): bolas encaçapadas SEM NENHUMA tacada relatada
      //   (shots vazio ou ausente) é outro caso: o motor sempre
      //   registra as tacadas, então não há telemetria para revisar —
      //   o resultado é fabricado. A partida é NEGADA por completo
      //   (sem moedas, sem XP, sem passe/missões, sem registro de
      //   vitória) + strike leve, antes de qualquer crédito.
      // - velocidade: 6ª partida em 10 minutos (partida de verdade
      //   contra a IA leva minutos; a cada 20 s, que é o intervalo
      //   mínimo do servidor, só um script sustenta esse ritmo).
      if (args.ballsPotted > 0) {
        const shotCount = (args.shots ?? []).length;
        if (shotCount === 0) {
          await logSecurityEvent(
            ctx,
            profile.id,
            "partida_suspeita",
            `recordMatch com ${args.ballsPotted} bola(s) encaçapada(s) e nenhuma tacada relatada — resultado fabricado. Partida recusada, sem crédito.${riskNote(["integrity_warning"])}`,
          );
          await recordInfraction(
            ctx, profile.id, "leve", "telemetria_incoerente",
            JSON.stringify({ acao: "recordMatch", mode: args.mode, won: args.won, ballsPotted: args.ballsPotted, tacadas: 0 }),
          );
          throw new Error(
            `${ANTIXIT.name}: resultado com bolas encaçapadas mas nenhuma tacada registrada.`,
          );
        }
        if (args.ballsPotted > shotCount * 5) {
          await logSecurityEvent(
            ctx,
            profile.id,
            "partida_suspeita",
            `recordMatch com ${args.ballsPotted} bola(s) para ${shotCount} tacada(s) relatada(s) — coerência não fecha. Partida aceita e marcada para revisão.${riskNote(["integrity_warning"])}`,
          );
          await recordInfraction(
            ctx, profile.id, "leve", "telemetria_incoerente",
            JSON.stringify({ acao: "recordMatch", mode: args.mode, won: args.won, ballsPotted: args.ballsPotted, tacadas: shotCount }),
          );
        }
      }
      const recentMatches = await db
        .select({ id: schema.matchHistory.id })
        .from(schema.matchHistory)
        .where(
          and(
            eq(schema.matchHistory.profileId, profile.id),
            gt(schema.matchHistory.createdAt, new Date(nowMs - 10 * 60 * 1000)),
          ),
        );
      if (recentMatches.length >= 5) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "partida_suspeita",
          `recordMatch é a ${recentMatches.length + 1}ª partida em 10 minutos — ritmo de script. Partida aceita e marcada para revisão.${riskNote(["rapid_match"])}`,
        );
        await recordInfraction(
          ctx, profile.id, "leve", "vitorias_em_sequencia",
          JSON.stringify({ acao: "recordMatch", partidasUltimos10min: recentMatches.length + 1 }),
        );
      }
      // G4 (v3.0): teto de recompensa contra IA/local em 24h —
      // 6.000 moedas e 4.000 XP por janela móvel (bem acima de um
      // dia forte legítimo: ~28 vitórias no médio). Além do teto a
      // partida registra normalmente, mas moedas/XP param de pagar.
      // Limite honesto: sem replay/física no servidor, vitória
      // plausível isolada continua indistinguível — o teto limita o
      // DANO diário do farm, não prova a partida.
      const AI_COINS_CAP_24H = 6_000;
      const AI_XP_CAP_24H = 4_000;
      const aiHistory = await db
        .select({
          coinsEarned: schema.matchHistory.coinsEarned,
          xpEarned: schema.matchHistory.xpEarned,
        })
        .from(schema.matchHistory)
        .where(
          and(
            eq(schema.matchHistory.profileId, profile.id),
            inArray(schema.matchHistory.origin, ["ia", "local"]),
            gt(schema.matchHistory.createdAt, new Date(nowMs - 24 * 60 * 60 * 1000)),
          ),
        );
      const aiCoins24h = aiHistory.reduce((sum, r) => sum + Math.max(0, r.coinsEarned), 0);
      const aiXp24h = aiHistory.reduce((sum, r) => sum + Math.max(0, r.xpEarned), 0);
      if (aiCoins24h >= AI_COINS_CAP_24H || aiXp24h >= AI_XP_CAP_24H) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "teto_recompensa_ia",
          `recordMatch no teto de recompensa IA/24h (moedas ${aiCoins24h}/${AI_COINS_CAP_24H}, XP ${aiXp24h}/${AI_XP_CAP_24H}) — partida registrada sem pagar além do teto.`,
        );
      }
      const result = await applyMatchResult(
        ctx,
        profile,
        {
          mode: args.mode,
          won: args.won,
          difficulty: args.difficulty,
          ballsPotted: args.ballsPotted,
          opponentName: args.opponentName,
          // Card de perfil (Versão 2.55): id do adversário online.
          opponentProfileId: args.opponentProfileId,
          // Versão 2.48: partida contra a IA (ou local, no mesmo
          // aparelho) não alimenta o Rank Global — só online conta.
          origin: args.difficulty === "local" ? "local" : "ia",
          aiCoinsCapRemaining: AI_COINS_CAP_24H - aiCoins24h,
          aiXpCapRemaining: AI_XP_CAP_24H - aiXp24h,
        },
        nowMs,
      );
      ctx.invalidateQueries();
      return result;
    },
  }),

  claimMission: defineAction({
    description: "Claims the reward of a completed daily or weekly mission (coins, or gems for gem missions).",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      missionId: z.string().min(1).max(60),
    }),
    response: z.object({ coins: z.number(), gems: z.number(), reward: z.number(), rewardCurrency: z.enum(["coins", "gems"]), fragment: fragmentAwardSchema.nullable() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const def = MISSION_DEFS[args.missionId];
      if (!def) throw new Error("Missão desconhecida.");
      const rewardCurrency = def.rewardCurrency ?? "coins";
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const period = periodFor(args.missionId);
      const rows = await db
        .select()
        .from(schema.missionProgress)
        .where(
          and(
            eq(schema.missionProgress.profileId, profile.id),
            eq(schema.missionProgress.missionId, args.missionId),
            eq(schema.missionProgress.periodKey, period),
          ),
        )
        .limit(1);
      const row = rows[0];
      if (!row || row.progress < def.target) {
        throw new Error("Missão ainda não concluída.");
      }
      if (row.claimed === 1) throw new Error("Recompensa já coletada.");
      // atomic: flip claimed 0 → 1 first; only the winner pays the reward
      const won = await db
        .update(schema.missionProgress)
        .set({ claimed: 1 })
        .where(and(eq(schema.missionProgress.id, row.id), eq(schema.missionProgress.claimed, 0)))
        .returning({ id: schema.missionProgress.id });
      if (won.length === 0) throw new Error("Recompensa já coletada.");
      // v3.2: fragmento de taco ao coletar missão (config do Admin)
      let fragment: FragmentAward | null = null;
      try {
        const fragCfg = await getFragmentsConfig(ctx);
        if (fragCfg.mission.enabled) {
          fragment = await grantRandomFragments(ctx, profile.id, fragCfg.mission.amount, fragCfg.mission.cueIds, "missão");
        }
      } catch { /* fragmento nunca bloqueia a recompensa da missão */ }
      if (rewardCurrency === "gems") {
        // C2/M4: crédito por incremento + linha de gemas no ledger
        // (antes, o ramo de gemas retornava antes do addLedger).
        const gems = await creditGems(ctx, profile.id, def.reward);
        const newGems = gems ?? profile.gems + def.reward;
        await addLedger(ctx, profile.id, def.reward, `Missão: ${args.missionId}`, newGems, {
          currency: "gems",
          idempotencyKey: `mission:${profile.id}:${args.missionId}:${period}`,
        });
        ctx.invalidateQueries();
        return { coins: profile.coins, gems: newGems, reward: def.reward, rewardCurrency, fragment };
      }
      const coins = await creditCoins(ctx, profile.id, def.reward);
      const newCoins = coins ?? profile.coins + def.reward;
      await addLedger(ctx, profile.id, def.reward, `Missão: ${args.missionId}`, newCoins, {
        currency: "coins",
        idempotencyKey: `mission:${profile.id}:${args.missionId}:${period}`,
      });
      ctx.invalidateQueries();
      return { coins: newCoins, gems: profile.gems, reward: def.reward, rewardCurrency, fragment };
    },
  }),

  // ------------------------------------------------- Evento de Natal ----
  // Versão 2.72: presente diário e missões do evento. O resgate é
  // insert-first num marcador único (ad_claims) — só o primeiro paga;
  // fora da janela do evento nada paga (nem presente, nem missão).

  claimChristmasGift: defineAction({
    description:
      "Evento de Natal GG: resgata o presente de hoje (moedas e, nos dias 24/25/26, diamantes). Um por dia em horário de Brasília, só durante o evento; o servidor decide o dia e o valor.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
    }),
    response: z.object({ coins: z.number(), gems: z.number(), rewardCoins: z.number(), rewardGems: z.number() }),
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const event = await getActiveEvent(ctx);
      const config = event;
      const now = Date.now();
      if (!eventActiveAt(event, now)) {
        throw new Error("O evento não está ativo agora.");
      }
      const { key: todayLocal } = christmasLocalDay(now);
      const reward = christmasGiftReward(config, now);
      if (!(await christmasClaimMarker(ctx, profile.id, eventGiftMarker(event, todayLocal)))) {
        throw new Error("Você já resgatou o presente de hoje. Volte amanhã!");
      }
      const coins = (await creditCoins(ctx, profile.id, reward.coins)) ?? profile.coins + reward.coins;
      if (reward.coins > 0) {
        await addLedger(ctx, profile.id, reward.coins, `Presente do evento (${event.name})`, coins, {
          currency: "coins",
          idempotencyKey: `${eventGiftMarker(event, todayLocal)}:${profile.id}`,
        });
      }
      let gems = profile.gems;
      if (reward.gems > 0) {
        gems = (await creditGems(ctx, profile.id, reward.gems)) ?? profile.gems + reward.gems;
        await addLedger(ctx, profile.id, reward.gems, `Presente do evento (${event.name})`, gems, {
          currency: "gems",
          idempotencyKey: `${eventGiftMarker(event, todayLocal)}-gemas:${profile.id}`,
        });
      }
      ctx.invalidateQueries();
      return { coins, gems, rewardCoins: reward.coins, rewardGems: reward.gems };
    },
  }),

  claimChristmasMission: defineAction({
    description:
      "Evento de Natal GG: resgata a recompensa de uma missão do evento concluída (moedas, diamantes e/ou o item exclusivo). Uma vez por missão, só durante o evento.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      missionId: z.string().min(1).max(60),
    }),
    response: z.object({
      coins: z.number(),
      gems: z.number(),
      rewardCoins: z.number(),
      rewardGems: z.number(),
      itemId: z.string().nullable(),
      fragment: fragmentAwardSchema.nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const event = await getActiveEvent(ctx);
      const config = event;
      if (!eventActiveAt(event, Date.now())) {
        throw new Error("O evento não está ativo agora.");
      }
      const idx = eventMissionIds(event).indexOf(args.missionId);
      if (idx < 0) throw new Error("Missão do evento desconhecida.");
      const def = config.missions[idx]!;
      const rows = await db
        .select()
        .from(schema.missionProgress)
        .where(
          and(
            eq(schema.missionProgress.profileId, profile.id),
            eq(schema.missionProgress.missionId, args.missionId),
            eq(schema.missionProgress.periodKey, event.id),
          ),
        )
        .limit(1);
      if (!rows[0] || rows[0].progress < def.target) {
        throw new Error("Missão do evento ainda não concluída.");
      }
      if (!(await christmasClaimMarker(ctx, profile.id, eventMissionMarker(event, args.missionId)))) {
        throw new Error("Recompensa do evento já coletada.");
      }
      let coins = profile.coins;
      let gems = profile.gems;
      if (def.rewardCoins > 0) {
        coins = (await creditCoins(ctx, profile.id, def.rewardCoins)) ?? profile.coins + def.rewardCoins;
        await addLedger(ctx, profile.id, def.rewardCoins, `Missão do evento (${event.name}): ${args.missionId}`, coins, {
          currency: "coins",
          idempotencyKey: `${eventMissionMarker(event, args.missionId)}:${profile.id}`,
        });
      }
      if (def.rewardGems > 0) {
        gems = (await creditGems(ctx, profile.id, def.rewardGems)) ?? profile.gems + def.rewardGems;
        await addLedger(ctx, profile.id, def.rewardGems, `Missão do evento (${event.name}): ${args.missionId}`, gems, {
          currency: "gems",
          idempotencyKey: `${eventMissionMarker(event, args.missionId)}-gemas:${profile.id}`,
        });
      }
      if (def.itemId) {
        try {
          await db.insert(schema.inventory).values({ profileId: profile.id, itemId: def.itemId });
        } catch {
          // já possuía o item (ex.: concedido pelo Admin) — segue o jogo
        }
      }
      // v3.2: fragmentos configurados na missão do evento
      let fragment: FragmentAward | null = null;
      if ((def.rewardFragments ?? 0) > 0) {
        fragment = def.fragmentCueId
          ? await grantFragments(ctx, profile.id, def.fragmentCueId, def.rewardFragments!, "missão do evento")
          : await grantRandomFragments(ctx, profile.id, def.rewardFragments!, undefined, "missão do evento");
        if (fragment && fragment.convertedCoins > 0) coins += fragment.convertedCoins;
      }
      ctx.invalidateQueries();
      return {
        coins,
        gems,
        rewardCoins: def.rewardCoins,
        rewardGems: def.rewardGems,
        itemId: def.itemId ?? null,
        fragment,
      };
    },
  }),

  enterTournament: defineAction({
    description:
      "Torneio (Versão 2.48): o jogador entra num torneio de evento — só com o torneio liberado (open), convidado ou com o rank mínimo, e com vaga livre. Ocupa a primeira vaga vazia das quartas; com a 8ª vaga o torneio começa (active). Nada de bots: as vagas vazias ficam 'A definir' até um jogador de verdade entrar.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      tournamentId: z.number().int().positive(),
    }),
    response: z.object({
      tournamentId: z.number(),
      slot: z.number(),
      status: z.string(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      // G9 (v3.0): inscrição com CAS na chave — entradas concorrentes
      // não se sobrescrevem mais (antes: ler, preencher e gravar sem
      // trava perdia a inscrição de quem gravou primeiro). A vaga
      // grava nome (exibição) E profileId (identidade).
      for (let attempt = 0; attempt < 12; attempt++) {
        const rows = await db
          .select()
          .from(schema.tournaments)
          .where(eq(schema.tournaments.id, args.tournamentId))
          .limit(1);
        const t = rows[0];
        if (!t) throw new Error("Torneio não encontrado.");
        const bracket = parseTournamentBracket(t.bracket);
        const reason = tournamentEligibility(t, profile, bracket);
        if (reason) {
          await logSecurityEvent(
            ctx,
            profile.id,
            "torneio_entrada_negada",
            `Entrada no torneio ${t.id} negada: ${reason}`,
          );
          throw new Error(reason);
        }
        // um jogador só pode estar num torneio aberto/em andamento por vez
        const others = await db
          .select()
          .from(schema.tournaments)
          .where(inArray(schema.tournaments.status, ["open", "active"]));
        for (const o of others) {
          if (o.id === t.id) continue;
          if (tournamentHasProfile(parseTournamentBracket(o.bracket), profile)) {
            throw new Error(
              "Você já está inscrito em outro torneio em andamento — termine ele antes de entrar neste.",
            );
          }
        }
        // primeira vaga vazia das quartas (vagas 1–8, na ordem)
        let slot = 0;
        let n = 0;
        for (const m of bracket) {
          if (m.stage !== "quarters") continue;
          n += 1;
          if (m.a === "A definir") {
            m.a = profile.name;
            m.aId = profile.id;
            slot = n;
            break;
          }
          n += 1;
          if (m.b === "A definir") {
            m.b = profile.name;
            m.bId = profile.id;
            slot = n;
            break;
          }
        }
        if (slot === 0) throw new Error("As 8 vagas já foram preenchidas.");
        const filled = tournamentSlotsFilled(bracket);
        const status = filled >= 8 ? "active" : "open";
        const saved = await db
          .update(schema.tournaments)
          .set({ bracket: JSON.stringify(bracket), status })
          .where(
            and(
              eq(schema.tournaments.id, t.id),
              eq(schema.tournaments.bracket, t.bracket),
              eq(schema.tournaments.status, t.status),
            ),
          )
          .returning({ id: schema.tournaments.id });
        if (saved[0]) {
          ctx.invalidateQueries();
          return { tournamentId: t.id, slot, status };
        }
        // outra entrada gravou primeiro: relê e tenta a próxima vaga
        await new Promise((r) => setTimeout(r, 10 + Math.random() * 30));
      }
      throw new Error("Muita gente entrando ao mesmo tempo — tente de novo em instantes.");
    },
  }),

  listTournaments: defineAction({
    description:
      "Torneios (Versão 2.48): lista os torneios de evento visíveis ao jogador — abertos, em andamento e encerrados (rascunhos fechados não aparecem) — com a elegibilidade dele em cada um, se já está inscrito e quantas vagas estão cheias.",
    request: z.object({ profileId: z.number().int().positive() }),
    response: z.object({
      tournaments: z.array(
        tournamentShape.extend({
          canEnter: z.boolean(),
          enterReason: z.string().nullable(),
          joined: z.boolean(),
          slotsFilled: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx, args.profileId);
      const rows = await db
        .select()
        .from(schema.tournaments)
        .where(inArray(schema.tournaments.status, ["open", "active", "finished"]))
        .orderBy(desc(schema.tournaments.id))
        .limit(10);
      return {
        tournaments: rows.map((r) => {
          const bracket = parseTournamentBracket(r.bracket);
          const reason = tournamentEligibility(r, profile, bracket);
          return {
            ...toTournamentView(r),
            canEnter: reason === null,
            enterReason: reason,
            joined: tournamentHasProfile(bracket, profile),
            slotsFilled: tournamentSlotsFilled(bracket),
          };
        }),
      };
    },
  }),

  updateTournament: defineAction({
    description:
      "Torneio (Versão 2.48): salva o avanço da chave de um torneio de evento. Só um participante pode salvar, a chave precisa manter o formato 4/2/1, cada vencedor precisa ter a vitória daquela fase registrada no histórico (prova de partida ao vivo real — o chaveamento enviado pelo cliente não basta) e o avanço precisa fechar com os vencedores da fase anterior. Coroar campeão paga a premiação configurada (moedas + diamantes + item) e encerra o torneio.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      tournamentId: z.number().int().positive(),
      bracket: tournamentBracketSchema,
    }),
    response: z.object({
      prizePaid: z.object({
        coins: z.number(),
        gems: z.number(),
        itemId: z.string().nullable(),
      }),
      champion: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const rows = await db
        .select()
        .from(schema.tournaments)
        .where(eq(schema.tournaments.id, args.tournamentId))
        .limit(1);
      const t = rows[0];
      if (!t) throw new Error("Torneio não encontrado.");
      if (t.status === "finished" || t.status === "cancelled") {
        throw new Error("Este torneio já terminou.");
      }
      if (t.status !== "active") {
        throw new Error("O torneio ainda não começou — a chave só avança depois das inscrições fecharem.");
      }
      // só quem está inscrito salva a chave
      if (!tournamentHasProfile(parseTournamentBracket(t.bracket), profile)) {
        throw new Error("Só quem está inscrito neste torneio pode atualizar a chave.");
      }
      // G9 (v3.0): a chave é DERIVADA no servidor. O cliente só
      // informa os vencedores; os confrontos das quartas vêm da chave
      // gravada (trocar jogador é recusado), semis/final são montadas
      // dos vencedores da fase anterior, winnerId sai dos ids da vaga
      // (nunca do que o cliente alega) e vencedor já gravado não volta
      // atrás. A gravação é CAS sobre a chave lida.
      const clientQ = args.bracket.filter((b) => b.stage === "quarters");
      const clientS = args.bracket.filter((b) => b.stage === "semis");
      const clientF = args.bracket.filter((b) => b.stage === "final");
      if (clientQ.length !== 4 || clientS.length !== 2 || clientF.length !== 1) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "chave_torneio_invalida",
          `updateTournament com chave fora do formato 4/2/1${riskNote(["invalid_payload"])}`,
        );
        throw new Error("A chave do torneio precisa ter 4 quartas, 2 semifinais e 1 final.");
      }
      const stored = parseTournamentBracket(t.bracket);
      const storedQ = stored.filter((b) => b.stage === "quarters");
      const storedS = stored.filter((b) => b.stage === "semis");
      const storedF = stored.filter((b) => b.stage === "final");
      if (storedQ.length !== 4 || storedS.length !== 2 || storedF.length !== 1) {
        throw new Error("A chave gravada deste torneio está incompleta — fale com o dono do jogo.");
      }
      const invalidBracket = async (detail: string, msg: string): Promise<never> => {
        await logSecurityEvent(ctx, profile.id, "chave_torneio_invalida", `${detail}${riskNote(["invalid_payload"])}`);
        throw new Error(msg);
      };
      // Resolve o vencedor de um confronto a partir do cliente,
      // validando contra os dois jogadores DA VAGA GRAVADA.
      const resolveWinner = async (
        entry: BracketEntry,
        client: { winner: string | null; winnerId?: number | null },
      ): Promise<{ winner: string | null; winnerId: number | null }> => {
        if (entry.winner) {
          // vencedor gravado é definitivo
          if (client.winner && client.winner !== entry.winner) {
            await invalidBracket(
              `updateTournament tentou trocar vencedor gravado ${entry.winner} por ${client.winner} (${entry.stage}) no torneio ${t.id}`,
              "Um vencedor já registrado na chave não pode ser trocado.",
            );
          }
          return { winner: entry.winner, winnerId: entry.winnerId ?? null };
        }
        if (!client.winner && client.winnerId == null) return { winner: null, winnerId: null };
        if (client.winnerId != null) {
          if (client.winnerId === entry.aId) return { winner: entry.a, winnerId: entry.aId };
          if (client.winnerId === entry.bId) return { winner: entry.b, winnerId: entry.bId };
          await invalidBracket(
            `updateTournament: winnerId ${client.winnerId} não jogou o confronto ${entry.a} x ${entry.b} (${entry.stage}) no torneio ${t.id}`,
            "O vencedor precisa ser um dos dois jogadores do confronto.",
          );
        }
        const name = client.winner!;
        if (name !== entry.a && name !== entry.b) {
          await invalidBracket(
            `updateTournament: vencedor ${name} não jogou o confronto ${entry.a} x ${entry.b} (${entry.stage}) no torneio ${t.id}`,
            "O vencedor precisa ser um dos dois jogadores do confronto.",
          );
        }
        if (entry.a === entry.b && entry.aId != null && entry.bId != null && entry.aId !== entry.bId) {
          await invalidBracket(
            `updateTournament: vencedor ambíguo por nome duplicado (${name}) no torneio ${t.id}`,
            "Há dois jogadores com o mesmo nome neste confronto — atualize o aplicativo para registrar o vencedor.",
          );
        }
        return {
          winner: name,
          winnerId: name === entry.a ? (entry.aId ?? null) : (entry.bId ?? null),
        };
      };
      const quarters: BracketEntry[] = [];
      for (let i = 0; i < 4; i++) {
        const st = storedQ[i]!;
        const cl = clientQ[i]!;
        if (cl.a !== st.a || cl.b !== st.b) {
          await invalidBracket(
            `updateTournament tentou trocar jogadores das quartas (${st.a} x ${st.b} -> ${cl.a} x ${cl.b}) no torneio ${t.id}`,
            "Os confrontos das quartas são fixos — só o vencedor avança.",
          );
        }
        const w = await resolveWinner(st, cl);
        quarters.push({ ...st, winner: w.winner, winnerId: w.winnerId });
      }
      const advance = (
        stage: string,
        left: BracketEntry,
        right: BracketEntry,
        client: { a: string; b: string; winner: string | null; winnerId?: number | null },
        storedEntry: BracketEntry,
      ): Promise<BracketEntry> => (async () => {
        const a = left.winner ?? "A definir";
        const b = right.winner ?? "A definir";
        const aId = left.winner ? (left.winnerId ?? null) : null;
        const bId = right.winner ? (right.winnerId ?? null) : null;
        const expectSlot = (slot: string, expected: string): boolean =>
          slot === "A definir" || slot === expected;
        if (!expectSlot(client.a, a) || !expectSlot(client.b, b)) {
          await invalidBracket(
            `updateTournament com avanço fora da ordem no torneio ${t.id} (${stage}: ${client.a} x ${client.b}, esperado ${a} x ${b})`,
            "A chave não fecha: quem venceu a fase anterior precisa avançar para a próxima.",
          );
        }
        const entry: BracketEntry = {
          stage, a, b, aId, bId,
          winner: storedEntry.winner, winnerId: storedEntry.winnerId ?? null,
        };
        const w = await resolveWinner(entry, client);
        return { ...entry, winner: w.winner, winnerId: w.winnerId };
      })();
      const semis: BracketEntry[] = [
        await advance("semis", quarters[0]!, quarters[1]!, clientS[0]!, storedS[0]!),
        await advance("semis", quarters[2]!, quarters[3]!, clientS[1]!, storedS[1]!),
      ];
      const finals: BracketEntry[] = [
        await advance("final", semis[0]!, semis[1]!, clientF[0]!, storedF[0]!),
      ];
      const bracket: BracketEntry[] = [...quarters, ...semis, ...finals];
      // cada vencedor precisa ter a vitória daquela fase registrada
      // no histórico — por profileId quando a vaga tem id (nome
      // duplicado não prova nada), nome só no legado sem id.
      for (const m of bracket) {
        if (!m.winner) continue;
        let proof = false;
        const candidateIds: number[] = [];
        if (m.winnerId != null) {
          candidateIds.push(m.winnerId);
        } else {
          const winnerProfiles = await db
            .select({ id: schema.profiles.id })
            .from(schema.profiles)
            .where(eq(schema.profiles.name, m.winner));
          candidateIds.push(...winnerProfiles.map((wp) => wp.id));
        }
        for (const pid of candidateIds) {
          const win = await db
            .select({ id: schema.matchHistory.id })
            .from(schema.matchHistory)
            .where(
              and(
                eq(schema.matchHistory.profileId, pid),
                eq(schema.matchHistory.tournamentId, t.id),
                eq(schema.matchHistory.tournamentStage, m.stage),
                eq(schema.matchHistory.won, 1),
              ),
            )
            .limit(1);
          if (win[0]) {
            proof = true;
            break;
          }
        }
        if (!proof) {
          await logSecurityEvent(
            ctx,
            profile.id,
            "vencedor_torneio_sem_prova",
            `updateTournament: vencedor ${m.winner} na fase ${m.stage} do torneio ${t.id} sem vitória registrada no histórico${riskNote(["invalid_payload"])}`,
          );
          throw new Error(
            `Sem prova da vitória de ${m.winner} na fase ${m.stage} — jogue a partida ao vivo até o fim.`,
          );
        }
      }
      // coroação: a final tem vencedor e ele é quem chama (por id).
      const finalEntry = finals[0]!;
      const isChampionCaller =
        finalEntry.winnerId != null
          ? finalEntry.winnerId === profile.id
          : finalEntry.winner === profile.name;
      let champion = false;
      const prizePaid: { coins: number; gems: number; itemId: string | null } = {
        coins: 0,
        gems: 0,
        itemId: null,
      };
      if (isChampionCaller) {
        const finalWin = await db
          .select({ id: schema.matchHistory.id })
          .from(schema.matchHistory)
          .where(
            and(
              eq(schema.matchHistory.profileId, profile.id),
              eq(schema.matchHistory.tournamentId, t.id),
              eq(schema.matchHistory.tournamentStage, "final"),
              eq(schema.matchHistory.won, 1),
            ),
          )
          .limit(1);
        if (!finalWin[0]) {
          await logSecurityEvent(
            ctx,
            profile.id,
            "campeao_sem_final",
            `updateTournament tentou coroar campeão sem final vencida no histórico (torneio ${t.id})${riskNote(["invalid_payload"])}`,
          );
          await recordInfraction(
            ctx, profile.id, "grave", "coroacao_fabricada",
            JSON.stringify({ acao: "updateTournament", torneio: t.id }),
          );
          throw new Error(
            `${ANTIXIT.name}: o título de campeão exige vencer a final — jogue a final até o fim antes de coroar.`,
          );
        }
      }
      // G9 CAS: grava a chave derivada só se ninguém gravou outra
      // desde a leitura; na coroação, o mesmo UPDATE reivindica o
      // encerramento (active -> finished) ANTES de pagar o prêmio.
      const saved = await db
        .update(schema.tournaments)
        .set({
          bracket: JSON.stringify(bracket),
          status: isChampionCaller ? "finished" : "active",
        })
        .where(
          and(
            eq(schema.tournaments.id, t.id),
            eq(schema.tournaments.bracket, t.bracket),
            eq(schema.tournaments.status, "active"),
          ),
        )
        .returning({ id: schema.tournaments.id });
      if (!saved[0]) {
        throw new Error("A chave do torneio mudou agora mesmo — atualize a tela e tente de novo.");
      }
      if (isChampionCaller) {
        if (t.prizeCoins > 0) {
          const after = await creditCoins(ctx, profile.id, t.prizeCoins);
          await addLedger(ctx, profile.id, t.prizeCoins, `Campeão: ${t.name}`, after ?? profile.coins + t.prizeCoins, {
            currency: "coins",
            idempotencyKey: `tournament-champion:${t.id}:${profile.id}:coins`,
          });
        }
        if (t.prizeGems > 0) {
          const after = await creditGems(ctx, profile.id, t.prizeGems);
          await addLedger(ctx, profile.id, t.prizeGems, `Campeão: ${t.name}`, after ?? profile.gems + t.prizeGems, {
            currency: "gems",
            idempotencyKey: `tournament-champion:${t.id}:${profile.id}:gems`,
          });
        }
        prizePaid.coins = t.prizeCoins;
        prizePaid.gems = t.prizeGems;
        if (t.prizeItemId) {
          const def = await resolveItemDef(ctx, t.prizeItemId);
          if (!def) {
            await logSecurityEvent(
              ctx,
              profile.id,
              "premio_item_invalido",
              `Prêmio do torneio ${t.id}: item ${t.prizeItemId} não existe mais no catálogo — moedas/diamantes pagos, item pulado.`,
            );
          } else {
            const invRows = await db
              .select({ itemId: schema.inventory.itemId })
              .from(schema.inventory)
              .where(
                and(
                  eq(schema.inventory.profileId, profile.id),
                  eq(schema.inventory.itemId, t.prizeItemId),
                ),
              )
              .limit(1);
            if (!invRows[0]) {
              await db
                .insert(schema.inventory)
                .values({ profileId: profile.id, itemId: t.prizeItemId });
            }
            prizePaid.itemId = t.prizeItemId;
          }
        }
        await unlockAchievement(ctx, profile.id, "champion");
        champion = true;
      }
      ctx.invalidateQueries();
      return { prizePaid, champion };
    },
  }),

  // ------------------------------------------------- Admin: torneios ------
  // Versão 2.48: o dono/Staff gerencia os torneios de evento — criar
  // (rascunho), editar tudo (nome, premiação, rank, convidados, data,
  // status) e liberar (draft → open). Tudo com dono + sessionToken +
  // PIN, como as outras ações de Admin. O prêmio nunca é pago por
  // aqui: só a coroação (updateTournament, com a prova da final
  // vencida) paga o que estiver configurado.

  adminListTournaments: defineAction({
    description:
      "Admin: lista todos os torneios de evento (rascunhos, abertos, em andamento e encerrados) com premiação, rank mínimo, convidados, data e vagas preenchidas.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
    }),
    response: z.object({
      tournaments: z.array(tournamentShape.extend({ slotsFilled: z.number() })),
    }),
    async handler(ctx, args) {
      await requireStaffOrOwner(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tournaments)
        .orderBy(desc(schema.tournaments.id))
        .limit(50);
      return {
        tournaments: rows.map((r) => ({
          ...toTournamentView(r),
          slotsFilled: tournamentSlotsFilled(parseTournamentBracket(r.bracket)),
        })),
      };
    },
  }),

  adminCreateTournament: defineAction({
    description:
      "Admin: cria um torneio de evento como rascunho (fechado) — nome, premiação (moedas + diamantes + item do catálogo), rank mínimo, convidados e data do evento. A liberação é separada (adminReleaseTournament).",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
      name: z.string().min(1).max(60),
      prizeCoins: z.number().int().min(0).max(1000000).default(5000),
      prizeGems: z.number().int().min(0).max(1000000).default(0),
      prizeItemId: z.string().min(1).max(60).nullable().optional(),
      minLevel: z.number().int().min(1).max(1000).nullable().optional(),
      invitedIds: z.array(z.number().int().positive()).max(200).optional(),
      eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
    }),
    response: z.object({ tournamentId: z.number() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const validated = await validateTournamentPrizeInput(ctx, {
        prizeCoins: args.prizeCoins,
        prizeGems: args.prizeGems,
        prizeItemId: args.prizeItemId ?? null,
        minLevel: args.minLevel ?? null,
        invitedIds: args.invitedIds,
        eventDate: args.eventDate ?? null,
      });
      const db = ctx.db<typeof schema>();
      const inserted = await db
        .insert(schema.tournaments)
        .values({
          profileId: args.callerProfileId,
          name: args.name,
          prize: validated.prizeCoins ?? 5000,
          prizeCoins: validated.prizeCoins ?? 5000,
          prizeGems: validated.prizeGems ?? 0,
          prizeItemId: validated.prizeItemId ?? null,
          minLevel: validated.minLevel ?? null,
          invitedIds: JSON.stringify(validated.invitedIds ?? []),
          eventDate: validated.eventDate ?? null,
          status: "draft",
          bracket: JSON.stringify(emptyTournamentBracket()),
          paidStages: "[]",
        })
        .returning({ id: schema.tournaments.id });
      const row = inserted[0];
      if (!row) throw new Error("Não foi possível criar o torneio.");
      ctx.invalidateQueries();
      return { tournamentId: row.id };
    },
  }),

  adminUpdateTournament: defineAction({
    description:
      "Admin: edita um torneio de evento — nome, premiação (moedas/diamantes/item), rank mínimo, convidados, data e status (voltar a rascunho ou encerrar). Torneio terminado não muda; a liberação (draft → open) é a ação adminReleaseTournament.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
      tournamentId: z.number().int().positive(),
      name: z.string().min(1).max(60).optional(),
      prizeCoins: z.number().int().min(0).max(1000000).optional(),
      prizeGems: z.number().int().min(0).max(1000000).optional(),
      prizeItemId: z.string().min(1).max(60).nullable().optional(),
      minLevel: z.number().int().min(1).max(1000).nullable().optional(),
      invitedIds: z.array(z.number().int().positive()).max(200).optional(),
      eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
      status: z.enum(["draft", "cancelled"]).optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const panelRole = await requireStaffOrOwner(ctx, args.callerProfileId, args.sessionToken, args.pin);
      // Staff (v2.77) só libera/fecha torneio já criado: mudar nome,
      // premiação, rank, convidados ou data é só do dono.
      if (
        panelRole === "admin" &&
        (args.name !== undefined || args.prizeCoins !== undefined ||
          args.prizeGems !== undefined || args.prizeItemId !== undefined ||
          args.minLevel !== undefined || args.invitedIds !== undefined ||
          args.eventDate !== undefined)
      ) {
        throw new Error("Admin só pode liberar ou fechar torneios já criados — editar premiação e dados do torneio é só do dono.");
      }
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tournaments)
        .where(eq(schema.tournaments.id, args.tournamentId))
        .limit(1);
      const t = rows[0];
      if (!t) throw new Error("Torneio não encontrado.");
      if (t.status === "finished" || t.status === "cancelled") {
        throw new Error("Torneio terminado não pode ser editado.");
      }
      if (args.status === "draft" && t.status === "active") {
        throw new Error("Torneio em andamento não volta a rascunho — encerre ele se precisar parar.");
      }
      const validated = await validateTournamentPrizeInput(ctx, {
        prizeCoins: args.prizeCoins,
        prizeGems: args.prizeGems,
        prizeItemId: args.prizeItemId,
        minLevel: args.minLevel,
        invitedIds: args.invitedIds,
        eventDate: args.eventDate,
      });
      const patch: Partial<typeof t> = {};
      if (args.name !== undefined) patch.name = args.name;
      if (validated.prizeCoins !== undefined) {
        patch.prizeCoins = validated.prizeCoins;
        patch.prize = validated.prizeCoins;
      }
      if (validated.prizeGems !== undefined) patch.prizeGems = validated.prizeGems;
      if (validated.prizeItemId !== undefined) patch.prizeItemId = validated.prizeItemId;
      if (validated.minLevel !== undefined) patch.minLevel = validated.minLevel;
      if (validated.invitedIds !== undefined) patch.invitedIds = JSON.stringify(validated.invitedIds);
      if (validated.eventDate !== undefined) patch.eventDate = validated.eventDate;
      if (args.status !== undefined) patch.status = args.status;
      await db
        .update(schema.tournaments)
        .set(patch)
        .where(eq(schema.tournaments.id, t.id));
      await logAdminAction(
        ctx, args.callerProfileId, "adminUpdateTournament", null,
        JSON.stringify({ torneio: t.id, nome: t.name, status: args.status ?? t.status, cargo: panelRole }),
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminReleaseTournament: defineAction({
    description:
      "Admin: LIBERA o torneio — o rascunho vira 'open' e as inscrições abrem para os convidados/elegíveis. Só o dono/Staff (sessionToken + PIN). Antes de liberar, ninguém entra nem vê a sala como aberta.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
      tournamentId: z.number().int().positive(),
    }),
    response: z.object({ tournamentId: z.number(), status: z.literal("open") }),
    async handler(ctx, args) {
      await requireStaffOrOwner(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.tournaments)
        .where(eq(schema.tournaments.id, args.tournamentId))
        .limit(1);
      const t = rows[0];
      if (!t) throw new Error("Torneio não encontrado.");
      if (t.status !== "draft") {
        throw new Error("Só um torneio em rascunho pode ser liberado.");
      }
      await db
        .update(schema.tournaments)
        .set({ status: "open" })
        .where(eq(schema.tournaments.id, t.id));
      await logSecurityEvent(
        ctx,
        args.callerProfileId,
        "torneio_liberado",
        `Torneio ${t.id} (${t.name}) liberado — inscrições abertas.`,
      );
      await logAdminAction(
        ctx, args.callerProfileId, "adminReleaseTournament", null,
        JSON.stringify({ torneio: t.id, nome: t.name }),
      );
      ctx.invalidateQueries();
      return { tournamentId: t.id, status: "open" as const };
    },
  }),

  startAdView: defineAction({
    description:
      "Anúncio premiado (v3.0/G5): o servidor emite um nonce vinculado à sessão e ao placement (assistir = Assistir e Ganhar, roleta = Roleta Premiada) ANTES de o anúncio rodar. O cliente devolve o nonce ao resgatar (watchAd/watchRouletteAd) e o servidor exige o tempo mínimo medido nele e uso único. Não prova sozinho que o anúncio rodou — a prova continua sendo o SSV nativo (pendente das chaves do dono).",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      placement: z.enum(["assistir", "roleta"]),
    }),
    response: z.object({
      nonce: z.string(),
      minWatchMs: z.number(),
      expiresAt: z.number(),
    }),
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const { nonce, expiresAt } = issueAdNonce(ctx, profile.id, args.placement);
      return { nonce, minWatchMs: ANTIXIT_LIMITS.adMinIntervalMs, expiresAt };
    },
  }),

  watchAd: defineAction({
    description:
      "Registers one fully watched AdMob rewarded ad view (Assistir e Ganhar block, unit ca-app-pub-6698872499975353/6614266260 — separate from the roulette block) for the Assistir e Ganhar rewards track: each view counts 1 toward the coin/gem tiers and the final Fire Dragon skin.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      // Versão 2.49: confirmação de anúncio real no app. Sem
      // nativeAd, a view NÃO é creditada no site ao vivo — a prévia
      // simulada não dá mais recompensa fora do teste local
      // (GG_ALLOW_SIMULATED_ADS=1 no servidor local de testes).
      nativeAd: z.boolean().optional(),
      // Versão 2.47 (C5): quanto tempo o anúncio ficou na tela, em ms,
      // medido pelo cliente. O anúncio premiado (simulado ou real) dura
      // no mínimo 5 s. Com o campo e abaixo de 5000 ms, a view é negada +
      // strike leve: ninguém assiste um anúncio premiado em menos de 5 s.
      // Versão 2.49: sem o campo, a view também é negada — o cliente
      // atual sempre o envia.
      watchedMs: z.number().int().min(0).max(300_000).optional(),
      // G5 (v3.0): nonce do startAdView (tempo mínimo no servidor, uso único)
      adNonce: z.string().min(8).max(128).optional(),
    }),
    response: z.object({ adViews: z.number() }),
    async handler(ctx, args) {
      // GG AntiXit V2: one view per real ad watched — the rewarded
      // ad runs to the end on screen, so views stamped faster than
      // that are a script minting views to farm the Assistir e
      // Ganhar tiers. The
      // check itself is the pure isRateLimited rule from the V2
      // module.
      const nowMs = Date.now();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      // Versão 2.49: sem confirmação de anúncio nativo real, não
      // credita. A única exceção é o servidor local de testes com
      // GG_ALLOW_SIMULATED_ADS=1 (a prévia simulada) — no Render
      // essa variável nunca está ligada, então no site ao vivo a
      // porta da simulação está fechada.
      const simulatedAllowed = process.env.GG_ALLOW_SIMULATED_ADS === "1";
      if (args.nativeAd !== true && !simulatedAllowed) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "anuncio_sem_confirmacao",
          `watchAd sem nativeAd (prévia simulada ou chamada direta)${riskNote(["repeated_reward"])}`,
        );
        throw new Error("Assista ao anúncio no aplicativo do GG Bilhar para contar a visualização.");
      }
      if (args.watchedMs === undefined) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "anuncio_sem_tempo",
          `watchAd sem watchedMs${riskNote(["rapid_match"])}`,
        );
        throw new Error("Não foi possível confirmar o tempo do anúncio. Tente de novo.");
      }
      if (args.watchedMs !== undefined && args.watchedMs < ANTIXIT.adMinIntervalMs) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "anuncio_curto_demais",
          `watchAd com watchedMs=${args.watchedMs} (mínimo ${ANTIXIT.adMinIntervalMs} ms de anúncio na tela)${riskNote(["rapid_match"])}`,
        );
        await recordInfraction(
          ctx, profile.id, "leve", "anuncio_sem_assistir",
          JSON.stringify({ acao: "watchAd", watchedMs: args.watchedMs }),
        );
        throw new Error(`${ANTIXIT.name}: o anúncio precisa ficar na tela até o fim antes de contar a visualização.`);
      }
      await assertAdNonce(ctx, profile.id, "assistir", args.adNonce);
      if (isRateLimited(profile.lastAdAt, nowMs, ANTIXIT.adMinIntervalMs)) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "anuncio_rapido_demais",
          `watchAd ${Math.round((nowMs - profile.lastAdAt) / 1000)}s após a visualização anterior (mínimo ${ANTIXIT.adMinIntervalMs / 1000}s)${riskNote(["rapid_match"])}`,
        );
        throw new Error(`${ANTIXIT.name}: assista ao anúncio até o fim antes de registrar outra visualização.`);
      }
      // GG AntiXit V2 (Versão 2.46): teto de 15 anúncios por janela de
      // 12h, igual ao teto da roleta. Sem teto, o intervalo de 5s
      // sozinho permite farmar o track inteiro sem parar — 6 "anúncios"
      // em 30s. A gravação é condicional (só avança se a janela e a
      // contagem ainda forem as lidas) e tenta de novo até 3 vezes em
      // caso de corrida, como a reserva atômica do recordMatch.
      const adViews = await creditAdView(ctx, profile.id, nowMs);
      ctx.invalidateQueries();
      return { adViews };
    },
  }),

  // SSV de anúncios (Versão 2.47, C5): o servidor do AdMob/Unity
  // confirma a visualização de servidor para servidor, com assinatura.
  // É o ÚNICO caminho que prova que um anúncio foi assistido de verdade
  // — o watchAd do cliente nunca vai provar isso sozinho. Como funciona:
  // - o relay (ou o próprio AdMob/Unity, quando configurado) chama esta
  //   ação com provider, placement, reward, timestamp (epoch em segundos)
  //   e signature = HMAC-SHA256 hex da chave do servidor sobre
  //   `provider|profileId|placementId|reward|timestamp`;
  // - sem a chave no servidor (ADMOB_SSV_KEY / UNITY_SSV_SECRET no
  //   Render), a ação devolve configured:false e NÃO credita nada;
  // - com a chave, a assinatura é conferida, o timestamp tem que estar
  //   a no máximo 10 min do agora, e o hash da assinatura é guardado em
  //   ad_ssv_receipts (único): replay do mesmo callback é recusado.
  // O que FALTA para ligar de verdade (documentado no README-BANIMENTO):
  // criar a chave no painel do AdMob (SSV) / Unity (segredo do callback),
  // pôr no Render e apontar o callback do provedor para um relay que
  // chame esta ação com a assinatura no formato acima. O esquema nativo
  // do AdMob (chaves públicas do Google) e o da Unity (formato próprio
  // de callback) NÃO estão implementados — o formato aqui é o do relay
  // GG, não o nativo dos provedores.
  verifyAdReward: defineAction({
    description:
      "Verifies a server-to-server rewarded-ad callback (AdMob/Unity SSV) by HMAC signature and credits one Assistir e Ganhar view. Returns configured:false and credits nothing while the provider key is not set on the server.",
    request: z.object({
      profileId: z.number().int().positive(),
      provider: z.enum(["admob", "unity"]),
      placementId: z.string().min(1).max(80),
      reward: z.string().min(1).max(40),
      timestamp: z.number().int().positive(),
      signature: z.string().min(16).max(128),
      // G5 (v3.0): nonce do startAdView repassado pelo relay — vincula
      // o SSV ao mesmo evento do cliente (um nonce, um crédito).
      adNonce: z.string().min(8).max(128).optional(),
    }),
    response: z.object({
      configured: z.boolean(),
      credited: z.boolean(),
      adViews: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // A5: o callback não tem autenticação de origem — limita por
      // perfil para não virar canhão de chamadas.
      checkRateLimit(`ssv:${args.profileId}`, RATE_LIMITS.ssvPerProfile.limit, RATE_LIMITS.ssvPerProfile.windowMs);
      const profile = await loadProfile(ctx, args.profileId);
      const key =
        args.provider === "admob"
          ? (process.env.ADMOB_SSV_KEY ?? "").trim()
          : (process.env.UNITY_SSV_SECRET ?? "").trim();
      if (!key) {
        return { configured: false, credited: false, adViews: profile.adViews };
      }
      const nowSec = Math.floor(Date.now() / 1000);
      if (Math.abs(nowSec - args.timestamp) > 600) {
        throw new Error("Callback de anúncio expirado (timestamp fora da janela de 10 minutos).");
      }
      const payload = `${args.provider}|${args.profileId}|${args.placementId}|${args.reward}|${args.timestamp}`;
      const expected = createHmac("sha256", key).update(payload, "utf8").digest("hex");
      const sigBuf = Buffer.from(args.signature, "utf8");
      const expBuf = Buffer.from(expected, "utf8");
      const valid =
        sigBuf.length === expBuf.length && timingSafeEqual(sigBuf, expBuf);
      if (!valid) {
        // M7: assinatura inválida NÃO pune o profileId informado — o
        // endpoint não autentica o chamador, então qualquer um podia
        // emoldurar a vítima (3 callbacks falsos = ban de 7 dias). Só
        // registra o evento, sem atribuir a punição a ninguém (o id
        // alegado vai no detalhe, para forense do Admin).
        await logSecurityEvent(
          ctx,
          null,
          "ssv_assinatura_invalida",
          `verifyAdReward (${args.provider}) com assinatura inválida para placement ${args.placementId} (perfil alegado: ${args.profileId}). Nenhuma punição aplicada — a origem do callback não é autenticada.`,
        );
        throw new Error("Assinatura do callback de anúncio inválida.");
      }
      if (args.adNonce) {
        const verdict = consumeAdNonce(ctx, profile.id, "assistir", args.adNonce);
        if (!verdict.ok) {
          throw new Error("Este anúncio já foi creditado ou o nonce expirou.");
        }
      }
      const signatureHash = createHash("sha256").update(args.signature, "utf8").digest("hex");
      try {
        await db.insert(schema.adSsvReceipts).values({
          profileId: profile.id,
          provider: args.provider,
          signatureHash,
        });
      } catch {
        throw new Error("Este callback de anúncio já foi usado.");
      }
      const adViews = await creditAdView(ctx, profile.id, Date.now());
      ctx.invalidateQueries();
      return { configured: true, credited: true, adViews };
    },
  }),

  claimAdReward: defineAction({
    description:
      "Claims one Assistir e Ganhar tier reward (coins, gems, a golden-cue trial hour, or the Fire Dragon skin) once the profile's total ad views reach the tier.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      tier: z.number().int().positive(),
    }),
    response: z.object({ coins: z.number(), gems: z.number(), adViews: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const def = AD_TIERS[args.tier];
      if (!def) throw new Error("Recompensa desconhecida.");
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      if (profile.adViews < args.tier) {
        throw new Error("Você ainda não atingiu visualizações suficientes para esta recompensa.");
      }
      const tierKey = String(args.tier);
      const claimed = await db
        .select()
        .from(schema.adClaims)
        .where(
          and(
            eq(schema.adClaims.profileId, profile.id),
            eq(schema.adClaims.tier, tierKey),
          ),
        )
        .limit(1);
      if (claimed[0]) throw new Error("Recompensa já resgatada.");
      // record the claim first (unique index ad_claims_profile_tier_uq turns a
      // concurrent second claim into an error instead of a second payout)
      try {
        await db.insert(schema.adClaims).values({ profileId: profile.id, tier: tierKey });
      } catch {
        throw new Error("Recompensa já resgatada.");
      }
      let coins = profile.coins;
      let gems = profile.gems;
      // C2/M4: créditos por incremento + ledger nas duas moedas
      // (antes, a recompensa em gemas não ia ao ledger).
      if (def.coins) {
        const after = await creditCoins(ctx, profile.id, def.coins);
        coins = after ?? profile.coins + def.coins;
        await addLedger(ctx, profile.id, def.coins, "Recompensa de anúncios", coins, {
          currency: "coins",
          idempotencyKey: `ad-reward:${profile.id}:${args.tier}:coins`,
        });
      }
      if (def.gems) {
        const after = await creditGems(ctx, profile.id, def.gems);
        gems = after ?? profile.gems + def.gems;
        await addLedger(ctx, profile.id, def.gems, "Recompensa de anúncios", gems, {
          currency: "gems",
          idempotencyKey: `ad-reward:${profile.id}:${args.tier}:gems`,
        });
      }
      if (def.trialHours) {
        const base = Math.max(Date.now(), profile.trialCueUntil);
        await db
          .update(schema.profiles)
          .set({ trialCueUntil: base + def.trialHours * 3600_000 })
          .where(eq(schema.profiles.id, profile.id));
      }
      if (def.itemId) {
        const owned = await db
          .select()
          .from(schema.inventory)
          .where(
            and(
              eq(schema.inventory.profileId, profile.id),
              eq(schema.inventory.itemId, def.itemId),
            ),
          )
          .limit(1);
        if (!owned[0]) {
          await db
            .insert(schema.inventory)
            .values({ profileId: profile.id, itemId: def.itemId });
        }
      }
      ctx.invalidateQueries();
      return { coins, gems, adViews: profile.adViews };
    },
  }),

  // Bônus do app (Versão 2.44): 30 diamantes para quem baixa o APK e
  // joga pelo aplicativo — uma única vez por perfil e uma única vez
  // por aparelho. O cliente só chama quando roda na plataforma nativa
  // (Capacitor isNativePlatform); o servidor não consegue provar a
  // origem sozinho — um cliente web poderia chamar a ação direto —,
  // mas a trava é por perfil + aparelho, então o pior caso é um
  // resgate de 30 diamantes, nunca uma fazenda: a segunda tentativa
  // (mesmo perfil, outra conta no mesmo aparelho, ou duas chamadas ao
  // mesmo tempo) devolve alreadyClaimed sem pagar de novo.
  claimAppReward: defineAction({
    description:
      "Credits the 30-diamond bonus for playing in the native app (APK) — once per profile and once per device. Returns alreadyClaimed instead of paying again.",
    request: z.object({
      profileId: z.number().int().positive(),
      deviceId: z.string().min(8).max(64),
      // Versão 2.47 (A10c): o deviceId vem do cliente e pode ser
      // inventado — a sessão válida é o mínimo que dá para exigir sem
      // quebrar perfis legados (o login devolve o token; perfis antigos
      // ganham um ao entrar). Sem token, a chamada continua liberada
      // como legado; com token inválido, é recusada. Isso NÃO fecha o
      // furo do deviceId inventado (uma conta real com token válido
      // ainda inventa outro id) — fechar de verdade exige atestado do
      // aparelho (Play Integrity), fora do escopo. O que muda: o
      // aparelho passa a ficar registrado no perfil (para a detecção de
      // evasão de ban) e a tentativa de reutilizar um aparelho que já
      // pagou o bônus vira strike leve + registro de aparelho suspeito.
      sessionToken: z.string().min(8).max(128).optional(),
    }),
    response: z.object({
      credited: z.boolean(),
      gems: z.number(),
      alreadyClaimed: z.boolean(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // C1 (v2.53): sessão obrigatória — o token opcional de antes
      // deixava qualquer um resgatar o bônus com o id alheio.
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const byProfile = await db
        .select()
        .from(schema.appRewards)
        .where(eq(schema.appRewards.profileId, profile.id))
        .limit(1);
      if (byProfile[0]) {
        return { credited: false, gems: profile.gems, alreadyClaimed: true };
      }
      const byDevice = await db
        .select()
        .from(schema.appRewards)
        .where(eq(schema.appRewards.deviceId, args.deviceId))
        .limit(1);
      if (byDevice[0]) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "bonus_app_aparelho_repetido",
          `claimAppReward com aparelho ${args.deviceId} que já pagou o bônus para o perfil ${byDevice[0].profileId}.`,
        );
        await recordInfraction(
          ctx, profile.id, "leve", "bonus_app_aparelho_repetido",
          JSON.stringify({ acao: "claimAppReward", aparelhoJaUsadoPor: byDevice[0].profileId }),
        );
        return { credited: false, gems: profile.gems, alreadyClaimed: true };
      }
      // record the claim FIRST: the unique indexes on profile_id and
      // device_id turn a concurrent second claim into an error instead
      // of a second payout (same pattern as claimAdReward).
      try {
        await db
          .insert(schema.appRewards)
          .values({ profileId: profile.id, deviceId: args.deviceId });
      } catch {
        return { credited: false, gems: profile.gems, alreadyClaimed: true };
      }
      // M22 (v3.0): incremento atômico (gems = gems + X) em vez de
      // saldo absoluto lido antes — sem lost-update concorrente. O
      // aparelho só é gravado se o perfil ainda não tiver um (CASE),
      // na mesma instrução.
      const creditedRows = await db
        .update(schema.profiles)
        .set({
          gems: sql`${schema.profiles.gems} + ${APP_REWARD_GEMS}`,
          deviceId: sql`CASE WHEN ${schema.profiles.deviceId} = '' THEN ${args.deviceId} ELSE ${schema.profiles.deviceId} END`,
        })
        .where(eq(schema.profiles.id, profile.id))
        .returning({ gems: schema.profiles.gems });
      const gems = creditedRows[0]?.gems ?? profile.gems + APP_REWARD_GEMS;
      // M4: linha de ledger em DIAMANTES (currency "gems", balanceAfter
      // = saldo novo de gemas) com chave de idempotência por perfil.
      await addLedger(
        ctx,
        profile.id,
        APP_REWARD_GEMS,
        "Bônus do app: +30 diamantes por jogar no aplicativo",
        gems,
        { currency: "gems", idempotencyKey: `app-reward:${profile.id}` },
      );
      ctx.invalidateQueries();
      return { credited: true, gems, alreadyClaimed: false };
    },
  }),

  resetAdTrack: defineAction({
    description:
      "Restarts the Assistir e Ganhar track after the final reward was claimed, so the player can earn the coin and gem tiers again; the Fire Dragon skin stays owned forever.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({ adViews: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const finalClaim = await db
        .select()
        .from(schema.adClaims)
        .where(
          and(
            eq(schema.adClaims.profileId, profile.id),
            eq(schema.adClaims.tier, "30"),
          ),
        )
        .limit(1);
      if (!finalClaim[0]) {
        throw new Error("Resgate a recompensa final antes de reiniciar a trilha.");
      }
      await db
        .delete(schema.adClaims)
        .where(eq(schema.adClaims.profileId, profile.id));
      await db
        .update(schema.profiles)
        .set({ adViews: 0 })
        .where(eq(schema.profiles.id, profile.id));
      ctx.invalidateQueries();
      return { adViews: 0 };
    },
  }),

  getRoulette: defineAction({
    description:
      "Roleta de Prêmios: returns the wheel's current prize table in alternating moedas/diamantes order (admin-edited amounts and colors — the chance percentages are admin-only and are NOT returned), the advertiser link, the AdMob configuration for the rewarded ad (App ID, the 'Roleta Premiada' rewarded unit ID and the 2-spins-per-ad reward), the Unity Ads configuration (Game ID and the 'BP_Rewarded_Android' rewarded placement ID — the second rewarded network, used when AdMob is unavailable in the APK), and the profile's spin state — spin balance, whether today's free spin is still unclaimed, play seconds banked toward the next hourly spin, and the 12-hour ad window usage.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({
      prizes: z.array(roulettePublicPrizeSchema),
      adLink: z.string(),
      admobAppId: z.string(),
      admobRewardedUnitId: z.string(),
      admobRewardedName: z.string(),
      unityGameId: z.string(),
      unityPlacementId: z.string(),
      spinsPerAd: z.number(),
      spins: z.number(),
      canClaimDaily: z.boolean(),
      playSecondsIntoHour: z.number(),
      adsUsed: z.number(),
      adsLimit: z.number(),
      adsResetAt: z.number(),
    }),
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      await loadProfile(ctx, args.profileId);
      const config = await getRouletteConfig(ctx);
      const row = await loadRouletteState(ctx, args.profileId);
      // the roulette ad link wins; the Assistir e Ganhar advertiser
      // link is the fallback so one configured link serves both
      const adLink = config.adLink || (await getLinkSetting(ctx, "adLink"));
      return roulettePublicState(config, row, adLink, await getUnityAds(ctx));
    },
  }),

  claimRouletteDaily: defineAction({
    description:
      "Roleta de Prêmios: claims the 1 free spin of the day. The claim flips the stored day atomically, so two concurrent claims can never both pay.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({ spins: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      await loadRouletteState(ctx, profile.id);
      // VIP GG (v2.91): giro(s) extra(s) junto da rodada grátis do dia.
      const vipExtra = vipActiveAt(profile) ? (await getPremiumConfig(ctx)).vip.extraSpins : 0;
      const flipped = await db
        .update(schema.rouletteState)
        .set({
          spins: sql`${schema.rouletteState.spins} + ${1 + vipExtra}`,
          dailyDay: todayKey(),
        })
        .where(
          and(
            eq(schema.rouletteState.profileId, profile.id),
            ne(schema.rouletteState.dailyDay, todayKey()),
          ),
        )
        .returning({ spins: schema.rouletteState.spins });
      const row = flipped[0];
      if (!row) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "roleta_diaria_repetida",
          `claimRouletteDaily chamado de novo no mesmo dia${riskNote(["repeated_reward"])}`,
        );
        throw new Error("A rodada grátis de hoje já foi coletada. Volte amanhã!");
      }
      ctx.invalidateQueries();
      return { spins: row.spins };
    },
  }),

  rouletteTick: defineAction({
    description:
      "Roleta de Prêmios: play-time heartbeat. Credits the real elapsed time since the previous tick (capped at 90 seconds per tick, so an idle or scripted client can never bank more than honest play) into the profile's play seconds; every full hour banked converts into 1 spin.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({
      spins: z.number(),
      playSecondsIntoHour: z.number(),
      granted: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      // GG AntiXit V2 (Versão 2.46): a gravação é condicional — o UPDATE
      // só avança se lastTickAt ainda for o valor lido no início. Antes,
      // o caminho era ler → calcular → gravar sem trava: 10 ticks em
      // paralelo na virada da hora podiam ler o mesmo lastTickAt e
      // creditar a mesma hora várias vezes. Com a trava, só o primeiro
      // vence; os outros releem o estado já atualizado e devolvem
      // granted 0. Até 3 tentativas, como no watchAd.
      for (let attempt = 0; attempt < 3; attempt++) {
        const profile = await loadProfile(ctx, args.profileId);
        // Presença (v2.76): este tick de 30s é o heartbeat do jogo
        // aberto — renova o last_seen_at sem tráfego extra.
        if (attempt === 0) await touchPresence(ctx, profile.id);
        const row = await loadRouletteState(ctx, profile.id);
        const now = Date.now();
        let creditedMs = 0;
        if (row.lastTickAt > 0) {
          const elapsed = now - row.lastTickAt;
          if (elapsed >= 5_000) creditedMs = Math.min(elapsed, ROULETTE_TICK_CAP_MS);
        }
        const totalSeconds = row.playSeconds + Math.floor(creditedMs / 1000);
        const granted = Math.floor(totalSeconds / ROULETTE_HOUR_SECONDS);
        const playSeconds = totalSeconds - granted * ROULETTE_HOUR_SECONDS;
        const claimed = await db
          .update(schema.rouletteState)
          .set({
            lastTickAt: now,
            playSeconds,
            ...(granted > 0
              ? { spins: sql`${schema.rouletteState.spins} + ${granted}` }
              : {}),
          })
          .where(
            and(
              eq(schema.rouletteState.profileId, profile.id),
              eq(schema.rouletteState.lastTickAt, row.lastTickAt),
            ),
          )
          .returning({ spins: schema.rouletteState.spins });
        if (claimed[0]) {
          if (granted > 0) ctx.invalidateQueries();
          return {
            spins: claimed[0].spins,
            playSecondsIntoHour: playSeconds,
            granted,
          };
        }
      }
      // A corrida foi perdida 3 vezes: devolve o estado atual sem
      // creditar nada — o próximo tick do cliente acerta o relógio.
      const row = await loadRouletteState(ctx, args.profileId);
      return { spins: row.spins, playSecondsIntoHour: row.playSeconds, granted: 0 };
    },
  }),

  watchRouletteAd: defineAction({
    description:
      "Roleta de Prêmios: registers one fully watched AdMob rewarded ad (block 'Roleta Premiada', unit ca-app-pub-6698872499975353/5942193320) for the wheel — +2 spins per ad watched to the end, at most 15 ads per account inside a 12-hour window that resets when it lapses. Enforces the AntiXit minimum interval between ads.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      // Versão 2.49: confirmação de anúncio real no app — sem
      // nativeAd, as rodadas NÃO são creditadas no site ao vivo
      // (mesma regra do watchAd; exceção só no servidor local de
      // testes com GG_ALLOW_SIMULATED_ADS=1).
      nativeAd: z.boolean().optional(),
      // Versão 2.49: tempo do anúncio na tela, em ms, medido pelo
      // cliente. Sem o campo, não credita; abaixo de 5000 ms, nega
      // + strike leve, igual ao watchAd.
      watchedMs: z.number().int().min(0).max(300_000).optional(),
      // G5 (v3.0): nonce do startAdView (tempo mínimo no servidor, uso único)
      adNonce: z.string().min(8).max(128).optional(),
    }),
    response: z.object({
      spins: z.number(),
      adsUsed: z.number(),
      adsLimit: z.number(),
      adsResetAt: z.number(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const row = await loadRouletteState(ctx, profile.id);
      const now = Date.now();
      // Versão 2.49: sem confirmação de anúncio nativo real, não
      // credita (exceção: servidor local de testes com
      // GG_ALLOW_SIMULATED_ADS=1).
      const simulatedAllowed = process.env.GG_ALLOW_SIMULATED_ADS === "1";
      if (args.nativeAd !== true && !simulatedAllowed) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "roleta_anuncio_sem_confirmacao",
          `watchRouletteAd sem nativeAd (prévia simulada ou chamada direta)${riskNote(["repeated_reward"])}`,
        );
        throw new Error("Assista ao anúncio no aplicativo do GG Bilhar para ganhar as rodadas.");
      }
      if (args.watchedMs === undefined) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "roleta_anuncio_sem_tempo",
          `watchRouletteAd sem watchedMs${riskNote(["rapid_match"])}`,
        );
        throw new Error("Não foi possível confirmar o tempo do anúncio. Tente de novo.");
      }
      if (args.watchedMs < ANTIXIT_LIMITS.adMinIntervalMs) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "roleta_anuncio_curto_demais",
          `watchRouletteAd com watchedMs=${args.watchedMs} (mínimo ${ANTIXIT_LIMITS.adMinIntervalMs} ms de anúncio na tela)${riskNote(["rapid_match"])}`,
        );
        await recordInfraction(
          ctx, profile.id, "leve", "anuncio_sem_assistir",
          JSON.stringify({ acao: "watchRouletteAd", watchedMs: args.watchedMs }),
        );
        throw new Error(`${ANTIXIT.name}: o anúncio precisa ficar na tela até o fim antes de contar as rodadas.`);
      }
      await assertAdNonce(ctx, profile.id, "roleta", args.adNonce);
      if (isRateLimited(row.lastAdAt, now, ANTIXIT_LIMITS.adMinIntervalMs)) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "roleta_anuncio_rapido",
          `watchRouletteAd ${Math.round((now - row.lastAdAt) / 1000)}s após o anúncio anterior (mínimo ${ANTIXIT_LIMITS.adMinIntervalMs / 1000}s)${riskNote(["rapid_match"])}`,
        );
        throw new Error(`${ANTIXIT.name}: assista ao anúncio até o fim antes de registrar outro.`);
      }
      if (row.adsInWindow >= ROULETTE_ADS_LIMIT) {
        throw new Error(
          "Você já assistiu aos 15 anúncios desta janela. Os anúncios da roleta liberam de novo quando a janela de 12h virar.",
        );
      }
      const windowStart = row.adsWindowStart > 0 ? row.adsWindowStart : now;
      // optimistic concurrency on the window counter: a second call
      // racing this one sees a different count and is rejected instead
      // of double-granting spins past the cap
      const updated = await db
        .update(schema.rouletteState)
        .set({
          adsWindowStart: windowStart,
          adsInWindow: row.adsInWindow + 1,
          lastAdAt: now,
          spins: sql`${schema.rouletteState.spins} + ${ROULETTE_SPINS_PER_AD}`,
        })
        .where(
          and(
            eq(schema.rouletteState.profileId, profile.id),
            eq(schema.rouletteState.adsInWindow, row.adsInWindow),
          ),
        )
        .returning({ spins: schema.rouletteState.spins });
      const done = updated[0];
      if (!done) throw new Error("Não foi possível registrar o anúncio. Tente de novo.");
      ctx.invalidateQueries();
      return {
        spins: done.spins,
        adsUsed: row.adsInWindow + 1,
        adsLimit: ROULETTE_ADS_LIMIT,
        adsResetAt: windowStart + ROULETTE_ADS_WINDOW_MS,
      };
    },
  }),

  spinRoulette: defineAction({
    description:
      "Roleta de Prêmios: spends 1 spin and draws the prize ON THE SERVER with the admin-configured chance percentages, crediting the coins or gems immediately (coins go through the ledger). The client only animates the wheel to the returned segment — it never picks the prize.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({
      prizeIndex: z.number(),
      prize: roulettePublicPrizeSchema,
      spins: z.number(),
      coins: z.number(),
      gems: z.number(),
      fragment: fragmentAwardSchema.nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const config = await getRouletteConfig(ctx);
      const row = await loadRouletteState(ctx, profile.id);
      const now = Date.now();
      if (isRateLimited(row.lastSpinAt, now, ROULETTE_SPIN_MIN_MS)) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "roleta_giro_rapido",
          `spinRoulette ${Math.round((now - row.lastSpinAt) / 1000)}s após o giro anterior (mínimo ${ROULETTE_SPIN_MIN_MS / 1000}s)${riskNote(["rapid_match"])}`,
        );
        throw new Error("A roleta ainda está girando. Espere ela parar para girar de novo.");
      }
      // atomic spend: the UPDATE only lands while spins > 0, so two
      // concurrent spins can never spend the same rodada
      const spent = await db
        .update(schema.rouletteState)
        .set({
          spins: sql`${schema.rouletteState.spins} - 1`,
          lastSpinAt: now,
        })
        .where(
          and(
            eq(schema.rouletteState.profileId, profile.id),
            sql`${schema.rouletteState.spins} > 0`,
          ),
        )
        .returning({ spins: schema.rouletteState.spins });
      const spentRow = spent[0];
      if (!spentRow) {
        throw new Error(
          "Você não tem rodadas disponíveis. Colete a grátis do dia, jogue por 1h ou assista a um anúncio.",
        );
      }
      // weighted draw over the admin's percentages (normalized by the
      // total, so the proportions hold even if they don't sum to 100)
      const total = config.prizes.reduce((s, p) => s + Math.max(0, p.chance), 0);
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      let r = ((buf[0] ?? 0) / 4294967296) * total;
      let prizeIndex = config.prizes.length - 1;
      for (let i = 0; i < config.prizes.length; i++) {
        const p = config.prizes[i];
        if (!p) continue;
        r -= Math.max(0, p.chance);
        if (r < 0) {
          prizeIndex = i;
          break;
        }
      }
      const prize = config.prizes[prizeIndex] ?? config.prizes[0];
      if (!prize) throw new Error("A roleta está sem prêmios configurados.");
      // C2/M4: crédito por incremento (nunca perde corrida) + ledger
      // nas duas moedas (antes, o prêmio em gemas não ia ao ledger).
      let coins = profile.coins;
      let gems = profile.gems;
      let fragment: FragmentAward | null = null;
      if (prize.kind === "coins" && prize.amount > 0) {
        const after = await creditCoins(ctx, profile.id, prize.amount);
        coins = after ?? profile.coins + prize.amount;
        await addLedger(ctx, profile.id, prize.amount, "Roleta de Prêmios", coins, { currency: "coins" });
      } else if (prize.kind === "gems" && prize.amount > 0) {
        const after = await creditGems(ctx, profile.id, prize.amount);
        gems = after ?? profile.gems + prize.amount;
        await addLedger(ctx, profile.id, prize.amount, "Roleta de Prêmios", gems, { currency: "gems" });
      } else {
        // v3.2 fragmento (taco sorteado no servidor) + v4.9 fallback:
        // sem taco elegível ou amount=0, converte em moedas em vez
        // de consumir o giro sem entregar nada.
        const granted = await grantFragmentOrFallback(
          ctx, profile.id, prize.kind === "fragment" ? prize.amount : 0, prize.cueIds, "Roleta de Prêmios",
        );
        fragment = granted.fragment;
        if (fragment && fragment.convertedCoins > 0) coins += fragment.convertedCoins;
        if (granted.fallbackCoins > 0) {
          coins = granted.coinsAfter ?? coins + granted.fallbackCoins;
        }
      }
      ctx.invalidateQueries();
      return { prizeIndex, prize: publicPrize(prize), spins: spentRow.spins, coins, gems, fragment };
    },
  }),

  exchangePack: defineAction({
    description:
      "Área de Recarga: exchanges one virtual currency for the other using a fixed pack (gems buy coin packs, coins buy gem packs).",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      packId: z.enum([
        "pack-moedas-s",
        "pack-moedas-m",
        "pack-moedas-l",
        "pack-gemas-s",
        "pack-gemas-m",
        "pack-gemas-l",
      ]),
    }),
    response: z.object({ coins: z.number(), gems: z.number() }),
    async handler(ctx, args) {
      const pack = EXCHANGE_PACKS[args.packId];
      if (!pack) throw new Error("Pacote desconhecido.");
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      // C2: as duas pernas numa ÚNICA instrução condicional
      // (exchangeCurrencies) — ou as duas acontecem, ou nenhuma. O
      // ler-checar-gravar de antes deixava o ciclo moedas→gemas→moedas
      // lucrar para sempre (v2.52).
      const after = await exchangeCurrencies(
        ctx,
        profile.id,
        { currency: pack.payCurrency, amount: pack.pay },
        { currency: pack.getCurrency, amount: pack.get },
      );
      if (!after) {
        throw new Error(
          pack.payCurrency === "gems"
            ? "Diamantes insuficientes para este pacote."
            : "Moedas insuficientes para este pacote.",
        );
      }
      const coins = after.coins;
      const gems = after.gems;
      // M4: as duas pernas no ledger, cada uma na sua moeda.
      await addLedger(ctx, profile.id, -pack.pay, `Recarga: ${pack.label}`, pack.payCurrency === "coins" ? coins : gems, {
        currency: pack.payCurrency,
      });
      await addLedger(ctx, profile.id, pack.get, `Recarga: ${pack.label}`, pack.getCurrency === "coins" ? coins : gems, {
        currency: pack.getCurrency,
      });
      ctx.invalidateQueries();
      return { coins, gems };
    },
  }),

  getPass: defineAction({
    description:
      "Returns the Passe de Elite state for a profile: season points, Elite ownership, the Elite price, which tier rewards were claimed on each track, and the pass configuration itself (name, season label, banner and tier rewards — the owner edits all of it in the Painel Admin).",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({
      season: z.string(),
      points: z.number(),
      eliteOwned: z.boolean(),
      elitePrice: z.number(),
      elitePriceBrl: z.number(),
      claimedFree: z.array(z.number()),
      claimedElite: z.array(z.number()),
      name: z.string(),
      seasonLabel: z.string(),
      banner: z.enum(["dragon", "classico"]),
      tiers: z.array(passTierSchema),
    }),
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      await loadProfile(ctx, args.profileId);
      const pass = await loadPass(ctx, args.profileId);
      const config = await getPassConfig(ctx);
      return {
        season: PASS_SEASON,
        points: pass.points,
        eliteOwned: pass.eliteOwned === 1,
        elitePrice: await getSetting(ctx, "elitePassGems"),
        elitePriceBrl: await getSetting(ctx, "elitePassBrl"),
        claimedFree: parseTierList(pass.claimedFree),
        claimedElite: parseTierList(pass.claimedElite),
        name: config.name,
        seasonLabel: config.seasonLabel,
        banner: config.banner,
        tiers: config.tiers,
      };
    },
  }),

  getLeague: defineAction({
    description:
      "Returns the Liga GG state for a profile: current season id and end, league points, current and best division, the 8 divisions (points needed, win bonus % and season-end prize — the owner edits all of it in the Painel Admin) and, when the previous season just settled on this read, the prize that was paid.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({
      seasonId: z.number(),
      seasonEndsAt: z.number(),
      points: z.number(),
      division: z.number(),
      bestDivision: z.number(),
      divisions: z.array(leagueDivisionSchema),
      seasonPrize: z.object({ coins: z.number(), gems: z.number(), division: z.number() }).nullable(),
    }),
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const config = await getLeagueConfig(ctx);
      const settled = await settleLeagueSeason(ctx, profile);
      return {
        seasonId: settled.seasonId,
        seasonEndsAt: leagueSeasonEndsAt(settled.seasonId),
        points: settled.points,
        division: settled.division,
        bestDivision: Math.max(profile.leagueBestDivision ?? 0, settled.division),
        divisions: config.divisions,
        seasonPrize: settled.settled
          ? { coins: settled.prizeCoins, gems: settled.prizeGems, division: settled.prizeDivision }
          : null,
      };
    },
  }),

  buyElitePass: defineAction({
    description:
      "Buys the Passe de Elite for the current season with virtual gems, unlocking the elite reward track.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({ gems: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const pass = await loadPass(ctx, profile.id);
      if (pass.eliteOwned === 1) throw new Error("Você já tem o Passe de Elite desta temporada.");
      const price = await getSetting(ctx, "elitePassGems");
      // C2: débito condicional de gemas; depois, a virada eliteOwned
      // 0→1 também é condicional — se outra chamada venceu a corrida,
      // o débito é estornado e nada é entregue duas vezes.
      const gems = await debitGems(ctx, profile.id, price);
      if (gems === null) {
        throw new Error("Diamantes insuficientes para o Passe de Elite.");
      }
      const flipped = await db
        .update(schema.passProgress)
        .set({ eliteOwned: 1 })
        .where(
          and(
            eq(schema.passProgress.id, pass.id),
            eq(schema.passProgress.eliteOwned, 0),
          ),
        )
        .returning({ id: schema.passProgress.id });
      if (!flipped[0]) {
        await creditGems(ctx, profile.id, price);
        throw new Error("Você já tem o Passe de Elite desta temporada.");
      }
      // M4: o débito de gemas passa pelo ledger.
      await addLedger(ctx, profile.id, -price, "Passe de Elite", gems, {
        currency: "gems",
        idempotencyKey: `elite-pass:${profile.id}:${PASS_SEASON}`,
      });
      ctx.invalidateQueries();
      return { gems };
    },
  }),

  claimPassReward: defineAction({
    description:
      "Claims one Passe de Elite tier reward (free or elite track): pays virtual coins/gems and grants item rewards to the inventory.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      tier: z.number().int().min(1).max(10),
      track: z.enum(["free", "elite"]),
    }),
    response: z.object({ coins: z.number(), gems: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const config = await getPassConfig(ctx);
      const def = config.tiers.find((t) => t.tier === args.tier);
      if (!def) throw new Error("Nível do passe desconhecido.");
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const pass = await loadPass(ctx, profile.id);
      if (pass.points < def.points) {
        throw new Error("Pontos insuficientes: jogue mais partidas para desbloquear este nível.");
      }
      if (args.track === "elite" && pass.eliteOwned !== 1) {
        throw new Error("A trilha Elite exige o Passe de Elite.");
      }
      const claimed = parseTierList(args.track === "elite" ? pass.claimedElite : pass.claimedFree);
      if (claimed.includes(args.tier)) throw new Error("Recompensa já resgatada.");
      const reward = args.track === "elite" ? def.elite : def.free;
      // C2: a trava é a tabela pass_claims — a inserção acontece ANTES
      // de creditar, e o índice único recusa o segundo claim do mesmo
      // nível. A lista JSON claimedFree/claimedElite continua como
      // espelho de leitura (o getPass a devolve).
      try {
        await db.insert(schema.passClaims).values({
          profileId: profile.id,
          season: PASS_SEASON,
          tier: args.tier,
          track: args.track,
        });
      } catch {
        throw new Error("Recompensa já resgatada.");
      }
      let coins = profile.coins;
      let gems = profile.gems;
      const rewardLabel = `Passe de Elite: nível ${args.tier} (${args.track === "elite" ? "Elite" : "Grátis"})`;
      if (reward.coins) {
        const after = await creditCoins(ctx, profile.id, reward.coins);
        coins = after ?? profile.coins + reward.coins;
        await addLedger(ctx, profile.id, reward.coins, rewardLabel, coins, {
          currency: "coins",
          idempotencyKey: `pass:${profile.id}:${PASS_SEASON}:${args.track}:${args.tier}:coins`,
        });
      }
      if (reward.gems) {
        const after = await creditGems(ctx, profile.id, reward.gems);
        gems = after ?? profile.gems + reward.gems;
        // M4: a recompensa em gemas também passa pelo ledger.
        await addLedger(ctx, profile.id, reward.gems, rewardLabel, gems, {
          currency: "gems",
          idempotencyKey: `pass:${profile.id}:${PASS_SEASON}:${args.track}:${args.tier}:gems`,
        });
      }
      if (reward.itemId && ITEM_PRICES[reward.itemId]) {
        const owned = await db
          .select()
          .from(schema.inventory)
          .where(
            and(
              eq(schema.inventory.profileId, profile.id),
              eq(schema.inventory.itemId, reward.itemId),
            ),
          )
          .limit(1);
        if (!owned[0]) {
          await db
            .insert(schema.inventory)
            .values({ profileId: profile.id, itemId: reward.itemId });
        }
      }
      claimed.push(args.tier);
      await db
        .update(schema.passProgress)
        .set(
          args.track === "elite"
            ? { claimedElite: JSON.stringify(claimed) }
            : { claimedFree: JSON.stringify(claimed) },
        )
        .where(eq(schema.passProgress.id, pass.id));
      ctx.invalidateQueries();
      return { coins, gems };
    },
  }),

  // ------------------------------------------------- Loja Premium --
  // Versão 2.91: VIP GG, Pacote Iniciante e Baú GG. Dinheiro real
  // entra pelo createPurchaseOrder (packId vip-gg / pacote-iniciante)
  // com o mesmo fluxo InfinitePay/manual; diamantes compram VIP e
  // baú direto aqui. Tudo server-authoritative.

  getPremiumShop: defineAction({
    description:
      "Loja Premium (v2.91): VIP GG, Pacote Iniciante e Baú GG — config editável no Admin (preços, benefícios e chances do baú mostradas ao jogador) e o estado do perfil (VIP ativo/até quando, diário disponível, pacote disponível, baús guardados e histórico de aberturas).",
    request: z.object({ profileId: z.number().int().positive(), sessionToken: z.string().min(8).max(128).optional() }),
    response: premiumStateSchema,
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      return premiumState(ctx, profile);
    },
  }),

  buyVipWithGems: defineAction({
    description:
      "VIP GG (v2.91): buys/renews the VIP period with virtual diamonds. Renewing extends from the current end (no days lost); grants the exclusive Moldura VIP GG. No automatic recurring charge exists.",
    request: z.object({ profileId: z.number().int().positive(), sessionToken: z.string().min(8).max(128).optional() }),
    response: z.object({ gems: z.number(), vipUntil: z.number() }),
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const config = await getPremiumConfig(ctx);
      const gems = await debitGems(ctx, profile.id, config.vip.gemsPrice);
      if (gems === null) throw new Error("Diamantes insuficientes para o VIP GG.");
      let vipUntil: number;
      try {
        vipUntil = await grantVip(ctx, profile.id, config);
      } catch (e) {
        // M9 (v3.0): débito sem entrega é estornado — nunca cobrar
        // sem entregar o período.
        await creditGems(ctx, profile.id, config.vip.gemsPrice).catch(() => null);
        throw e;
      }
      await addLedger(ctx, profile.id, -config.vip.gemsPrice, "VIP GG", gems, { currency: "gems" });
      ctx.invalidateQueries();
      return { gems, vipUntil };
    },
  }),

  claimVipDaily: defineAction({
    description:
      "VIP GG (v2.91): claims today's VIP daily diamonds (Brasília day, atomic flip — once per day while VIP is active).",
    request: z.object({ profileId: z.number().int().positive(), sessionToken: z.string().min(8).max(128).optional() }),
    response: z.object({ gems: z.number(), amount: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      if (!vipActiveAt(profile)) throw new Error("Seu VIP GG não está ativo.");
      const config = await getPremiumConfig(ctx);
      const flipped = await db
        .update(schema.profiles)
        .set({ vipDailyDay: todayKey() })
        .where(and(eq(schema.profiles.id, profile.id), ne(schema.profiles.vipDailyDay, todayKey())))
        .returning({ id: schema.profiles.id });
      if (!flipped[0]) throw new Error("Os diamantes VIP de hoje já foram coletados. Volte amanhã!");
      const after = await creditGems(ctx, profile.id, config.vip.dailyGems);
      const gems = after ?? profile.gems + config.vip.dailyGems;
      await addLedger(ctx, profile.id, config.vip.dailyGems, "VIP GG — diamantes do dia", gems, {
        currency: "gems",
        idempotencyKey: `vip-daily:${profile.id}:${todayKey()}`,
      });
      ctx.invalidateQueries();
      return { gems, amount: config.vip.dailyGems };
    },
  }),

  buyChest: defineAction({
    description:
      "Baú GG (v2.91): buys one chest with virtual diamonds into the profile's stored chests (open later with openChest).",
    request: z.object({ profileId: z.number().int().positive(), sessionToken: z.string().min(8).max(128).optional() }),
    response: z.object({ gems: z.number(), chestCount: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const config = await getPremiumConfig(ctx);
      const gems = await debitGems(ctx, profile.id, config.chest.gemsPrice);
      if (gems === null) throw new Error("Diamantes insuficientes para o Baú GG.");
      let rows;
      try {
        rows = await db
          .update(schema.profiles)
          .set({ chestCount: sql`${schema.profiles.chestCount} + 1` })
          .where(eq(schema.profiles.id, profile.id))
          .returning({ chestCount: schema.profiles.chestCount });
        if (!rows[0]) throw new Error("incremento do baú não aplicado");
      } catch (e) {
        // v4.9: debitou mas o baú não entrou — estorna os diamantes
        const back = await creditGems(ctx, profile.id, config.chest.gemsPrice).catch(() => null);
        await addLedger(ctx, profile.id, config.chest.gemsPrice, "Baú GG — estorno", back ?? gems + config.chest.gemsPrice, { currency: "gems" });
        throw new Error("Não foi possível entregar o Baú GG — seus diamantes foram devolvidos. Tente de novo.");
      }
      await addLedger(ctx, profile.id, -config.chest.gemsPrice, "Baú GG", gems, { currency: "gems" });
      ctx.invalidateQueries();
      return { gems, chestCount: rows[0].chestCount };
    },
  }),

  openChest: defineAction({
    description:
      "Baú GG (v2.91): opens one stored chest — the draw happens ON THE SERVER with the admin-configured chances (shown to the player before opening). Duplicate items convert to coins/diamonds; every opening is recorded in chest_history.",
    request: z.object({ profileId: z.number().int().positive(), sessionToken: z.string().min(8).max(128).optional() }),
    response: z.object({
      prizeKind: z.string(), prizeLabel: z.string(), amount: z.number(),
      itemId: z.string(), converted: z.boolean(),
      coins: z.number(), gems: z.number(), chestCount: z.number(),
      fragment: fragmentAwardSchema.nullable(),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const config = await getPremiumConfig(ctx);
      // v4.9: config sem prêmio sorteável não consome o baú
      if (!config.chest.prizes.some((p) => p.chance > 0)) {
        throw new Error("O Baú GG está sem prêmios configurados no momento.");
      }
      // gasto atômico do baú guardado
      const spent = await db
        .update(schema.profiles)
        .set({ chestCount: sql`${schema.profiles.chestCount} - 1` })
        .where(and(eq(schema.profiles.id, profile.id), sql`${schema.profiles.chestCount} > 0`))
        .returning({ chestCount: schema.profiles.chestCount });
      if (!spent[0]) throw new Error("Você não tem Baú GG guardado. Compre um com diamantes.");
      // sorteio ponderado pelas chances do Admin (normalizado)
      const prizes = config.chest.prizes.filter((p) => p.chance > 0);
      const total = prizes.reduce((s, p) => s + p.chance, 0);
      const buf = new Uint32Array(2);
      crypto.getRandomValues(buf);
      let r = ((buf[0] ?? 0) / 4294967296) * total;
      let prize = prizes[prizes.length - 1]!;
      for (const p of prizes) {
        r -= p.chance;
        if (r < 0) { prize = p; break; }
      }
      let prizeLabel = "";
      let amount = prize.amount;
      let itemId = "";
      let converted = false;
      let coins = profile.coins;
      let gems = profile.gems;
      let fragment: FragmentAward | null = null;
      if (prize.kind === "coins" && prize.amount > 0) {
        prizeLabel = `${prize.amount.toLocaleString("pt-BR")} moedas`;
        const after = await creditCoins(ctx, profile.id, prize.amount);
        coins = after ?? profile.coins + prize.amount;
        await addLedger(ctx, profile.id, prize.amount, "Baú GG", coins, { currency: "coins" });
      } else if (prize.kind === "gems" && prize.amount > 0) {
        prizeLabel = `${prize.amount.toLocaleString("pt-BR")} diamantes`;
        const after = await creditGems(ctx, profile.id, prize.amount);
        gems = after ?? profile.gems + prize.amount;
        await addLedger(ctx, profile.id, prize.amount, "Baú GG", gems, { currency: "gems" });
      } else if (prize.kind === "fragment" || prize.kind === "coins" || prize.kind === "gems") {
        // (item-raro/epico/lendario tem amount=0 legítimo e vai ao pool abaixo)
        // v3.2 fragmentos (pool = tacos ativos) + v4.9 fallback em
        // moedas sem taco elegível / amount=0: nunca abre sem entregar
        const granted = await grantFragmentOrFallback(
          ctx, profile.id, prize.kind === "fragment" ? prize.amount : 0, undefined, "Baú GG",
        );
        fragment = granted.fragment;
        itemId = fragment?.cueId ?? "";
        if (fragment) {
          prizeLabel = `${prize.amount} fragmento${prize.amount > 1 ? "s" : ""} — ${fragmentCueName(fragment.cueId)}`;
          converted = fragment.convertedCoins > 0;
          if (fragment.convertedCoins > 0) coins += fragment.convertedCoins;
        } else {
          amount = granted.fallbackCoins;
          prizeLabel = `${granted.fallbackCoins.toLocaleString("pt-BR")} moedas`;
          converted = true;
          coins = granted.coinsAfter ?? coins + granted.fallbackCoins;
        }
      } else {
        const pool = CHEST_ITEM_POOLS[prize.kind] ?? [];
        itemId = pool[Math.floor(((buf[1] ?? 0) / 4294967296) * pool.length)] ?? pool[0] ?? "";
        prizeLabel = PREMIUM_ITEM_NAMES[itemId] ?? itemId;
        if (itemId && (await ownsItem(ctx, profile.id, itemId))) {
          // duplicado vira moeda — nunca item repetido inútil
          converted = true;
          if (prize.kind === "item-lendario") {
            amount = Math.max(1, config.chest.dupGemsLendario);
            const after = await creditGems(ctx, profile.id, amount);
            gems = after ?? profile.gems + amount;
            await addLedger(ctx, profile.id, amount, `Baú GG — duplicado (${prizeLabel})`, gems, { currency: "gems" });
          } else {
            amount = Math.max(FRAGMENT_FALLBACK_COINS, prize.kind === "item-epico" ? config.chest.dupCoinsEpico : config.chest.dupCoinsRaro);
            const after = await creditCoins(ctx, profile.id, amount);
            coins = after ?? profile.coins + amount;
            await addLedger(ctx, profile.id, amount, `Baú GG — duplicado (${prizeLabel})`, coins, { currency: "coins" });
          }
        } else if (itemId) {
          await db.insert(schema.inventory).values({ profileId: profile.id, itemId }).catch(() => {});
          amount = 0;
        } else {
          // pool vazio (não deveria acontecer): fallback em moedas
          const granted = await grantFragmentOrFallback(ctx, profile.id, 0, undefined, "Baú GG");
          amount = granted.fallbackCoins;
          prizeLabel = `${granted.fallbackCoins.toLocaleString("pt-BR")} moedas`;
          converted = true;
          coins = granted.coinsAfter ?? coins + granted.fallbackCoins;
        }
      }
      await db.insert(schema.chestHistory).values({
        profileId: profile.id, prizeKind: prize.kind, prizeLabel,
        amount, itemId, converted: converted ? 1 : 0, createdAt: Date.now(),
      });
      ctx.invalidateQueries();
      return {
        prizeKind: prize.kind, prizeLabel, amount, itemId, converted,
        coins, gems, chestCount: spent[0].chestCount, fragment,
      };
    },
  }),

  adminUpdatePremiumShop: defineAction({
    description:
      "Admin (dono): salva a config da Loja Premium — preços/benefícios do VIP, Pacote Iniciante e preço/chances/conversões do Baú GG. Vale na hora.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
      config: premiumConfigSchema,
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      assertHttpLink(args.config.vip.payLink, "link de pagamento do VIP");
      assertHttpLink(args.config.starter.payLink, "link de pagamento do Pacote Iniciante");
      if (!ITEM_PRICES[args.config.starter.itemId]) {
        throw new Error("Item do Pacote Iniciante desconhecido no catálogo.");
      }
      const totalChance = args.config.chest.prizes.reduce((s, p) => s + p.chance, 0);
      if (totalChance <= 0) throw new Error("O Baú GG precisa de pelo menos um prêmio com chance maior que zero.");
      await setTextSetting(ctx, "premiumShopConfig", JSON.stringify(args.config));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminGrantChest: defineAction({
    description:
      "Admin (dono): entrega baús GG guardados a um jogador (evento, missão ou presente do dono).",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
      profileId: z.number().int().positive(),
      quantity: z.number().int().min(1).max(100),
    }),
    response: z.object({ chestCount: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      await loadProfile(ctx, args.profileId);
      const rows = await db
        .update(schema.profiles)
        .set({ chestCount: sql`${schema.profiles.chestCount} + ${args.quantity}` })
        .where(eq(schema.profiles.id, args.profileId))
        .returning({ chestCount: schema.profiles.chestCount });
      ctx.invalidateQueries();
      return { chestCount: rows[0]?.chestCount ?? args.quantity };
    },
  }),

  // ------------------------------------------------- Frases rápidas --
  // Versão 2.93: frases do chat rápido vendáveis na loja, no máximo
  // 5 equipadas por jogador, tudo editável pelo dono no Admin.

  getQuickPhrases: defineAction({
    description:
      "Frases rápidas (v2.93): catálogo ativo de frases (grátis e compráveis em moedas/diamantes), as compradas pelo perfil e as até 5 equipadas para usar na partida.",
    request: z.object({ profileId: z.number().int().positive(), sessionToken: z.string().min(8).max(128).optional() }),
    response: quickPhrasesStateSchema,
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      return quickPhrasesState(ctx, profile);
    },
  }),

  buyQuickPhrase: defineAction({
    description:
      "Frases rápidas (v2.93): buys one quick-chat phrase with virtual coins or diamonds (price/currency from the admin-edited catalog). Atomic debit before delivery; buying twice is refused and never double-charged.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      phraseId: z.string().min(2).max(40),
    }),
    response: z.object({ coins: z.number(), gems: z.number(), ownedIds: z.array(z.string()) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const config = await getQuickPhrasesConfig(ctx);
      const phrase = config.phrases.find((ph) => ph.id === args.phraseId);
      if (!phrase || !phrase.active) throw new Error("Essa frase não está à venda.");
      if (phrase.free) throw new Error("Essa frase já é grátis para todo mundo.");
      if (await ownsItem(ctx, profile.id, phraseItemId(phrase.id))) {
        throw new Error("Você já possui esta frase.");
      }
      let coins = profile.coins;
      let gems = profile.gems;
      if (phrase.price > 0) {
        if (phrase.currency === "gems") {
          const after = await debitGems(ctx, profile.id, phrase.price);
          if (after === null) throw new Error("Diamantes insuficientes para esta frase.");
          gems = after;
        } else {
          const after = await debitCoins(ctx, profile.id, phrase.price);
          if (after === null) throw new Error("Moedas insuficientes para esta frase.");
          coins = after;
        }
      }
      try {
        await db.insert(schema.inventory).values({ profileId: profile.id, itemId: phraseItemId(phrase.id) });
      } catch {
        // compra em paralelo entregou primeiro: estorna o débito
        if (phrase.price > 0) {
          if (phrase.currency === "gems") gems = (await creditGems(ctx, profile.id, phrase.price)) ?? gems + phrase.price;
          else coins = (await creditCoins(ctx, profile.id, phrase.price)) ?? coins + phrase.price;
        }
        throw new Error("Você já possui esta frase.");
      }
      if (phrase.price > 0) {
        await addLedger(ctx, profile.id, -phrase.price, `Frase rápida: ${phrase.text}`, phrase.currency === "gems" ? gems : coins, {
          currency: phrase.currency,
        });
      }
      ctx.invalidateQueries();
      return { coins, gems, ownedIds: await ownedPhraseIds(ctx, profile.id) };
    },
  }),

  setEquippedPhrases: defineAction({
    description:
      "Frases rápidas (v2.93): sets the player's equipped quick-chat phrases — at most 5, each one free or owned and active. The server is the authority; a 6th phrase or an unowned one is refused.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      phraseIds: z.array(z.string().min(2).max(40)).min(1).max(QUICK_PHRASE_MAX_EQUIPPED),
    }),
    response: z.object({ equippedIds: z.array(z.string()) }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const ids = [...new Set(args.phraseIds)];
      if (ids.length !== args.phraseIds.length) throw new Error("Frase repetida na seleção.");
      const config = await getQuickPhrasesConfig(ctx);
      const ownedIds = await ownedPhraseIds(ctx, profile.id);
      for (const id of ids) {
        const phrase = config.phrases.find((ph) => ph.id === id);
        if (!phrase || !phrase.active) throw new Error("Essa frase não está disponível.");
        if (!phrase.free && !ownedIds.includes(id)) {
          throw new Error("Você ainda não comprou esta frase.");
        }
      }
      await db
        .update(schema.profiles)
        .set({ quickPhrases: JSON.stringify(ids) })
        .where(eq(schema.profiles.id, profile.id));
      ctx.invalidateQueries();
      return { equippedIds: ids };
    },
  }),

  sendLivePhrase: defineAction({
    description:
      "Frases rápidas (v2.93): sends one equipped quick-chat phrase to the opponent in the live match. The server validates the phrase is equipped (free or bought) — sending a phrase you do not own is refused. Ephemeral in memory like the live aim; rate-limited per player.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      sessionId: z.number().int().positive(),
      phraseId: z.string().min(2).max(40),
    }),
    response: z.object({
      ok: z.literal(true),
      phrase: z.object({ seat: z.number(), phraseId: z.string(), text: z.string(), at: z.number() }),
    }),
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      await enforceBan(ctx, profile);
      const row = await loadLiveSession(ctx, args.sessionId);
      const seat = assertLivePlayer(row, profile.id);
      if (row.status !== "playing" && row.status !== "waiting") {
        throw new Error("A partida já terminou.");
      }
      const config = await getQuickPhrasesConfig(ctx);
      const ownedIds = await ownedPhraseIds(ctx, profile.id);
      const equipped = equippedPhraseIds(profile, config, ownedIds);
      const phrase = config.phrases.find((ph) => ph.id === args.phraseId);
      if (!phrase || !equipped.includes(args.phraseId)) {
        throw new Error("Essa frase não está equipada na sua conta.");
      }
      const now = Date.now();
      const prev = livePhraseMap(ctx).get(row.id);
      if (prev && prev.seat === seat && now - prev.at < 1500) {
        throw new Error("Espere um pouco para mandar outra frase.");
      }
      const sent: LivePhrase = { seat, phraseId: phrase.id, text: phrase.text, at: now };
      pruneLiveEphemeralMemory(ctx, now);
      livePhraseMap(ctx).set(row.id, sent);
      notifyLiveSession(ctx, row.id, "state");
      return { ok: true as const, phrase: sent };
    },
  }),

  adminUpdateQuickPhrases: defineAction({
    description:
      "Admin (dono): salva o catálogo de frases rápidas — texto, preço, moeda/diamante, raridade, grátis ou paga, ativa ou desativada, frases novas e removidas. Vale na hora na loja e na partida.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
      config: quickPhrasesConfigSchema,
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const ids = args.config.phrases.map((ph) => ph.id);
      if (new Set(ids).size !== ids.length) throw new Error("Duas frases com o mesmo id — cada frase precisa de um id único.");
      if (!args.config.phrases.some((ph) => ph.free && ph.active)) {
        throw new Error("Deixe pelo menos uma frase grátis ativa, para quem nunca comprou ter o que mandar.");
      }
      await setTextSetting(ctx, "quickPhrasesConfig", JSON.stringify(args.config));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  checkAdminAccess: defineAction({
    description:
      "Returns whether the calling profile is the game owner (allowed to open the Painel Admin). Used by the lobby to show the Admin button and by the Admin screen to refuse non-owners before loading any admin data.",
    request: z.object({
      profileId: z.number().int().positive(),
      // B1: sem sessão válida, a resposta é sempre false — o id do
      // dono não pode mais ser descoberto por enumeração.
      sessionToken: z.string().min(8).max(128).optional(),
    }),
    response: z.object({
      isAdmin: z.boolean(),
      isOwner: z.boolean(),
      role: z.enum(["owner", "admin", "player"]),
      pinIsDefault: z.boolean(),
      mustChangePin: z.boolean(),
    }),
    async handler(ctx, args) {
      if (!(await verifySession(ctx, args.profileId, args.sessionToken))) {
        return { isAdmin: false, isOwner: false, role: "player" as const, pinIsDefault: false, mustChangePin: false };
      }
      const role = await effectivePanelRole(ctx, args.profileId);
      // só o dono (sessão válida) sabe se o PIN ainda é o de fábrica
      const pinIsDefault = role === "owner" ? await adminPinIsDefault(ctx) : false;
      return { isAdmin: role !== "player", isOwner: role === "owner", role, pinIsDefault, mustChangePin: pinIsDefault };
    },
  }),

  adminUpdateLeagueConfig: defineAction({
    description:
      "Admin: saves the Liga GG configuration — the 8 divisions' required points, win bonus % and season-end prizes (coins and gems). The league screen and match rewards use it right away.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(), config: leagueConfigSchema }),
    response: z.object({ config: leagueConfigSchema }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const points = args.config.divisions.map((d) => d.points);
      if (points[0] !== 0) {
        throw new Error("A primeira divisão da liga começa em 0 pontos.");
      }
      for (let i = 1; i < points.length; i++) {
        if ((points[i] ?? 0) <= (points[i - 1] ?? 0)) {
          throw new Error("Os pontos das divisões da liga precisam ser crescentes.");
        }
      }
      await setTextSetting(ctx, "leagueConfig", JSON.stringify(args.config));
      ctx.invalidateQueries();
      return { config: await getLeagueConfig(ctx) };
    },
  }),

  adminUpdateChristmasConfig: defineAction({
    description:
      "Admin: saves the GG Christmas Event configuration — on/off, start/end instants, the daily gift (coins, gems and which days pay gems) and the 4 missions' targets and rewards. Applies immediately.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(), config: christmasConfigSchema }),
    response: z.object({ config: christmasConfigSchema }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      if (args.config.endsAt <= args.config.startsAt) {
        throw new Error("O fim do Evento de Natal precisa ser depois do início.");
      }
      for (const m of args.config.missions) {
        if (m.itemId && !ITEM_PRICES[m.itemId]) {
          throw new Error(`Item desconhecido nas missões de Natal: ${m.itemId}.`);
        }
      }
      const doc = await getEventsDoc(ctx);
      const natalIdx = doc.events.findIndex((e) => e.id === NATAL_EVENT_ID);
      const natalEvent = natalEventFrom(args.config);
      if (natalIdx >= 0) doc.events[natalIdx] = natalEvent;
      else doc.events.push(natalEvent);
      await saveEventsDoc(ctx, doc);
      await logAdminAction(
        ctx,
        args.callerProfileId,
        "adminUpdateChristmasConfig",
        null,
        `Evento de Natal ${args.config.enabled ? "ligado" : "desligado"}: ${new Date(args.config.startsAt).toISOString()} até ${new Date(args.config.endsAt).toISOString()}`,
      );
      ctx.invalidateQueries();
      return { config: await getChristmasConfig(ctx) };
    },
  }),

  adminGetEvents: defineAction({
    description:
      "Owner only: lists every game event in the Event center (Christmas, New Year, Carnival...) and which one is active. The player-facing event screen, daily gift and missions follow the active event.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({ activeEventId: z.string(), events: z.array(gameEventSchema) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const doc = await getEventsDoc(ctx);
      return { activeEventId: doc.activeEventId, events: doc.events };
    },
  }),

  adminSaveEvent: defineAction({
    description:
      "Owner only: creates or updates a game event (name PT/EN, theme, on/off, dates, daily gift, 4 missions with rewards). Applies immediately; saving the Christmas event keeps its progress and claim markers.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      event: gameEventSchema }),
    response: z.object({ activeEventId: z.string(), events: z.array(gameEventSchema) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      if (args.event.endsAt <= args.event.startsAt) {
        throw new Error("O fim do evento precisa ser depois do início.");
      }
      for (const m of args.event.missions) {
        if (m.itemId && !ITEM_PRICES[m.itemId]) {
          throw new Error(`Item desconhecido nas missões do evento: ${m.itemId}.`);
        }
      }
      const doc = await getEventsDoc(ctx);
      const idx = doc.events.findIndex((e) => e.id === args.event.id);
      if (idx >= 0) doc.events[idx] = args.event;
      else {
        if (doc.events.length >= 24) throw new Error("Limite de eventos atingido (24).");
        doc.events.push(args.event);
      }
      await saveEventsDoc(ctx, doc);
      await logAdminAction(
        ctx, args.callerProfileId, "adminSaveEvent", null,
        JSON.stringify({ evento: args.event.id, nome: args.event.name, ligado: args.event.enabled }),
      );
      ctx.invalidateQueries();
      return { activeEventId: doc.activeEventId, events: doc.events };
    },
  }),

  adminSetActiveEvent: defineAction({
    description:
      "Owner only: switches the active game event (and turns it on). The home banner, event screen, daily gift and missions immediately follow the chosen event; other events keep their saved configuration and progress.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      eventId: z.string().min(1).max(60) }),
    response: z.object({ activeEventId: z.string(), events: z.array(gameEventSchema) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const doc = await getEventsDoc(ctx);
      const target = doc.events.find((e) => e.id === args.eventId);
      if (!target) throw new Error("Evento não encontrado.");
      doc.activeEventId = target.id;
      target.enabled = true;
      await saveEventsDoc(ctx, doc);
      await logAdminAction(
        ctx, args.callerProfileId, "adminSetActiveEvent", null,
        JSON.stringify({ eventoAtivo: target.id, nome: target.name }),
      );
      ctx.invalidateQueries();
      return { activeEventId: doc.activeEventId, events: doc.events };
    },
  }),

  adminUpdatePassConfig: defineAction({
    description:
      "Admin: saves the Elite Pass configuration — name, season label, banner and every tier's free/elite rewards (coins, gems, item). The pass screen and reward claims use it right away.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(), config: passConfigSchema }),
    response: z.object({ config: passConfigSchema }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      for (const tier of args.config.tiers) {
        for (const reward of [tier.free, tier.elite]) {
          if (reward.itemId && !ITEM_PRICES[reward.itemId]) {
            throw new Error(`Item desconhecido nas recompensas do passe: ${reward.itemId}.`);
          }
        }
      }
      const points = args.config.tiers.map((t) => t.points);
      for (let i = 1; i < points.length; i++) {
        if ((points[i] ?? 0) <= (points[i - 1] ?? 0)) {
          throw new Error("Os pontos dos níveis do passe precisam ser crescentes.");
        }
      }
      await setTextSetting(ctx, "passConfig", JSON.stringify(args.config));
      ctx.invalidateQueries();
      return { config: await getPassConfig(ctx) };
    },
  }),

  // ------------------------------------------------ recarga (dinheiro real) --
  getStoreOffers: defineAction({
    description:
      "Returns the real-money recharge offers: the BRL-priced gemas/moedas packs (admin-editable, each with the owner's optional payment link), the Elite Pass price in BRL centavos and its payment link, the advertiser link for Assistir e Ganhar, the AdMob configuration of the Assistir e Ganhar rewarded block (shared App ID plus its own unit ID ca-app-pub-6698872499975353/6614266260 — separate from the roulette block), and the Unity Ads configuration (Game ID and the 'BP_Rewarded_Android' rewarded placement ID — the second rewarded network, used when AdMob is unavailable in the APK).",
    request: z.object({}),
    response: z.object({
      packs: z.array(rechargePackSchema),
      elitePassBrl: z.number(),
      elitePassPayLink: z.string(),
      adLink: z.string(),
      admobAppId: z.string(),
      admobWatchUnitId: z.string(),
      admobWatchName: z.string(),
      unityGameId: z.string(),
      unityPlacementId: z.string(),
    }),
    async handler(ctx) {
      return {
        packs: await getRechargePacks(ctx),
        elitePassBrl: await getSetting(ctx, "elitePassBrl"),
        elitePassPayLink: await getLinkSetting(ctx, "elitePassPayLink"),
        adLink: await getLinkSetting(ctx, "adLink"),
        ...(await getWatchAdmob(ctx)),
        ...(await getUnityAds(ctx)),
      };
    },
  }),

  createPurchaseOrder: defineAction({
    description:
      "Creates a real-money recharge order (a BRL pack or the Elite Pass) in 'aguardando_pagamento'. When the InfinitePay Checkout API is connected, it also creates a per-order checkout link at InfinitePay (with the order's own order_nsu) and returns it as the pay destination; otherwise it returns the owner's manual payment link. Nothing is credited until the payment is confirmed — automatically via payment_check once paid, or manually in the Painel Admin.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      packId: z.string().min(1).max(60),
    }),
    response: z.object({
      orderId: z.number(),
      title: z.string(),
      amountCents: z.number(),
      status: z.string(),
      // the payment link for this order ("" when none exists): the API
      // checkout link when one was created for this order, otherwise the
      // owner's manual link — the client offers it as "pay now"
      payLink: z.string(),
      // true when payLink is a per-order InfinitePay checkout link whose
      // payment can be confirmed automatically (payment_check)
      autoCheckout: z.boolean(),
    }),
    privileged: [Privileged.infinitePayCreateLink],
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // A5: cada pedido tenta criar link na InfinitePay — sem teto, um
      // script gera chamadas à API de pagamento sem parar.
      checkRateLimit(`order:${args.profileId}`, RATE_LIMITS.purchaseOrderPerProfile.limit, RATE_LIMITS.purchaseOrderPerProfile.windowMs);
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      let kind: "gemas" | "moedas" | "passe-elite" | "vip" | "pacote-iniciante";
      let title: string;
      let amountCents: number;
      let gems = 0;
      let coins = 0;
      if (args.packId === "vip-gg") {
        const cfg = await getPremiumConfig(ctx);
        kind = "vip";
        title = `VIP GG — ${cfg.vip.days} dias`;
        amountCents = cfg.vip.priceCents;
      } else if (args.packId === "pacote-iniciante") {
        if (!(await starterAvailable(ctx, profile))) {
          throw new Error("O Pacote Iniciante é uma oferta única e já não está disponível nesta conta.");
        }
        const cfg = await getPremiumConfig(ctx);
        kind = "pacote-iniciante";
        title = "Pacote Iniciante GG";
        amountCents = cfg.starter.priceCents;
      } else if (args.packId === "passe-elite") {
        const pass = await loadPass(ctx, profile.id);
        if (pass.eliteOwned === 1) {
          throw new Error("Você já tem o Passe de Elite desta temporada.");
        }
        kind = "passe-elite";
        title = "Passe de Elite — Temporada 1";
        amountCents = await getSetting(ctx, "elitePassBrl");
      } else {
        const packs = await getRechargePacks(ctx);
        const pack = packs.find((p) => p.id === args.packId);
        if (!pack) throw new Error("Pacote de recarga desconhecido.");
        kind = pack.kind;
        amountCents = pack.priceCents;
        const total = pack.amount + pack.bonus;
        if (pack.kind === "gemas") {
          gems = total;
          title = `Pacote de ${total.toLocaleString("pt-BR")} diamantes`;
        } else {
          coins = total;
          title = `Pacote de ${total.toLocaleString("pt-BR")} moedas`;
        }
      }
      const inserted = await db
        .insert(schema.purchaseOrders)
        .values({
          profileId: profile.id,
          kind,
          packId: args.packId,
          title,
          amountCents,
          gems,
          coins,
          status: "aguardando_pagamento",
        })
        .returning();
      const order = inserted[0];
      if (!order) throw new Error("Não foi possível criar o pedido.");
      // Entrega automática (Versão 2.42): try to create this order's own
      // checkout link at InfinitePay. Any failure — no API key in the
      // environment, API error, timeout — silently falls back to the
      // owner's manual link for the pack; the order itself never fails
      // because of the payment API.
      let payLink = await payLinkForPackId(ctx, args.packId);
      let autoCheckout = false;
      try {
        const config = await getInfinitePayConfig(ctx);
        const orderNsu = `gg-bilhar-pedido-${order.id}`;
        const created = await ctx.executePrivileged(Privileged.infinitePayCreateLink, {
          handle: config.handle,
          orderNsu,
          description: order.title,
          amountCents: order.amountCents,
          webhookUrl: config.webhookUrl,
          redirectUrl: config.redirectUrl,
        });
        if (created.ok && created.url) {
          await db
            .update(schema.purchaseOrders)
            .set({ checkoutUrl: created.url, orderNsu })
            .where(eq(schema.purchaseOrders.id, order.id));
          payLink = created.url;
          autoCheckout = true;
        }
      } catch {
        // the manual link above stays as this order's pay destination
      }
      ctx.invalidateQueries();
      return {
        orderId: order.id,
        title: order.title,
        amountCents: order.amountCents,
        status: order.status,
        payLink,
        autoCheckout,
      };
    },
  }),

  listMyOrders: defineAction({
    description:
      "Lists a profile's real-money recharge orders (newest first) so the player can follow each payment's status.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({
      orders: z.array(
        z.object({
          id: z.number(),
          title: z.string(),
          amountCents: z.number(),
          status: z.string(),
          createdAt: z.number(),
          payLink: z.string(),
          // true when this order has its own InfinitePay checkout link
          // and its payment can be confirmed automatically
          autoCheckout: z.boolean(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      await loadProfile(ctx, args.profileId);
      const rows = await db
        .select()
        .from(schema.purchaseOrders)
        .where(eq(schema.purchaseOrders.profileId, args.profileId))
        .orderBy(desc(schema.purchaseOrders.id))
        .limit(20);
      const packs = await getRechargePacks(ctx);
      const eliteLink = await getLinkSetting(ctx, "elitePassPayLink");
      return {
        orders: await Promise.all(rows.map(async (o) => ({
          id: o.id,
          title: o.title,
          amountCents: o.amountCents,
          status: o.status,
          createdAt: o.createdAt.getTime(),
          payLink:
            o.checkoutUrl ||
            (o.packId === "passe-elite"
              ? eliteLink
              : o.packId === "vip-gg" || o.packId === "pacote-iniciante"
                ? await payLinkForPackId(ctx, o.packId)
                : (packs.find((p) => p.id === o.packId)?.payLink ?? "")),
          autoCheckout: o.orderNsu.length > 0,
        }))),
      };
    },
  }),

  checkOrderPayment: defineAction({
    description:
      "Automatic delivery: asks InfinitePay (payment_check) whether one of the profile's orders was paid and, only on a confirmed payment with the exact amount, credits the pack or the Elite Pass immediately — no manual Admin confirmation needed. Manual-link orders and unpaid orders are reported, never credited.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      orderId: z.number().int().positive(),
    }),
    response: z.object({
      status: z.string(),
      credited: z.boolean(),
      message: z.string(),
    }),
    privileged: [Privileged.infinitePayCheckPayment],
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      // A5: cada verificação dispara payment_check na InfinitePay.
      checkRateLimit(`checkpay:${args.profileId}:${args.orderId}`, RATE_LIMITS.checkPaymentPerOrder.limit, RATE_LIMITS.checkPaymentPerOrder.windowMs);
      await requireSession(ctx, args.profileId, args.sessionToken);
      await loadProfile(ctx, args.profileId);
      const rows = await db
        .select()
        .from(schema.purchaseOrders)
        .where(eq(schema.purchaseOrders.id, args.orderId))
        .limit(1);
      const order = rows[0];
      if (!order || order.profileId !== args.profileId) {
        throw new Error("Pedido não encontrado.");
      }
      return verifyAndCreditOrder(ctx, order);
    },
  }),

  infinitePayWebhook: defineAction({
    description:
      "InfinitePay webhook receiver: accepts the payment webhook payload for an order, but NEVER trusts it — the webhook has no signature, so the payment is re-confirmed with payment_check and only then credited (with the amount checked against the order). Ready to be pointed at the configured webhook_url once the game has a public hosting URL; until then the player's 'Verificar pagamento' (checkOrderPayment) runs the exact same verification.",
    request: z.object({
      orderNsu: z.string().max(120).optional(),
      order_nsu: z.string().max(120).optional(),
      transactionNsu: z.string().max(120).optional(),
      transaction_nsu: z.string().max(120).optional(),
      slug: z.string().max(200).optional(),
      invoice_slug: z.string().max(200).optional(),
    }),
    response: z.object({
      ok: z.literal(true),
      matched: z.boolean(),
      credited: z.boolean(),
      status: z.string(),
    }),
    privileged: [Privileged.infinitePayCheckPayment],
    async handler(ctx, args): Promise<{ ok: true; matched: boolean; credited: boolean; status: string }> {
      const orderNsu = (args.orderNsu ?? args.order_nsu ?? "").trim();
      if (!orderNsu) return { ok: true, matched: false, credited: false, status: "sem order_nsu" };
      // A5: o webhook não tem assinatura — limita por pedido para não
      // virar canhão de payment_check.
      checkRateLimit(`webhook:${orderNsu}`, RATE_LIMITS.webhookPerOrder.limit, RATE_LIMITS.webhookPerOrder.windowMs);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.purchaseOrders)
        .where(eq(schema.purchaseOrders.orderNsu, orderNsu))
        .limit(1);
      const order = rows[0];
      if (!order) return { ok: true, matched: false, credited: false, status: "pedido não encontrado" };
      // G8 (v3.0): o webhook NÃO tem assinatura — o payload é só um
      // GATILHO. Nada dele é persistido: gravar o transactionNsu
      // informado envenenava o pedido (order_nsu é previsível e o
      // primeiro valor falso bloqueava o payment_check legítimo).
      // O transactionNsu gravado vem só da resposta autenticada do
      // payment_check (verifyAndCreditOrder).
      const result = await verifyAndCreditOrder(ctx, order);
      return { ok: true, matched: true, credited: result.credited, status: result.status };
    },
  }),

  getInfinitePayStatus: defineAction({
    description:
      "Admin: InfinitePay automatic-delivery status — whether the hosting environment carries the Checkout API key (the key itself is never returned), the configured handle and the optional webhook/redirect URLs, and whether orders run in automatic or manual mode.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({
      apiKeyConfigured: z.boolean(),
      handle: z.string(),
      webhookUrl: z.string(),
      redirectUrl: z.string(),
      mode: z.enum(["automatico", "manual"]),
    }),
    privileged: [Privileged.infinitePayStatus],
    async handler(ctx, args): Promise<{
      apiKeyConfigured: boolean;
      handle: string;
      webhookUrl: string;
      redirectUrl: string;
      mode: "automatico" | "manual";
    }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const env = await ctx.executePrivileged(Privileged.infinitePayStatus, {});
      const config = await getInfinitePayConfig(ctx);
      return {
        apiKeyConfigured: env.apiKeyConfigured,
        handle: config.handle,
        webhookUrl: config.webhookUrl,
        redirectUrl: config.redirectUrl,
        mode: env.apiKeyConfigured ? "automatico" : "manual",
      };
    },
  }),

  // ------------------------------------------------- matchmaking online --
  joinMatchmaking: defineAction({
    description:
      "Online matchmaking: puts the profile in the matchmaking queue for a mode and immediately tries to pair it with a waiting player of the same mode whose level differs by at most 10. Returns 'matched' with the opponent's public identity when a pair forms, otherwise 'waiting' with the level band being searched.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      mode: z.enum(["8ball", "9ball"]),
    }),
    response: matchmakingResponse,
    async handler(ctx, args): Promise<z.infer<typeof matchmakingResponse>> {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      // A1: entrar na fila com partida ativa em andamento abandona a
      // antiga na hora (quem ficou vence e leva a aposta) — não dá
      // para fugir da aposta trocando de partida.
      await settleOtherLiveSessions(ctx, args.profileId);
      const profile = await loadProfile(ctx, args.profileId);
      // Versão 2.48 (aposta): sem o mínimo de 100 moedas nem entra na
      // fila — a aposta mínima de qualquer partida online é 100. O
      // valor exato da aposta (pelo menor nível do par) é conferido no
      // pareamento; quem não tiver saldo para ele não é emparelhado.
      if (profile.coins < 100) {
        throw new Error(
          "Você precisa de pelo menos 100 moedas para apostar numa partida online. Junte mais moedas antes de buscar partida.",
        );
      }
      // rejoining always starts clean: free whoever was paired with the
      // old entry, then take a fresh waiting slot at the current level
      await freeQueuePartner(ctx, profile.id);
      await db
        .delete(schema.matchmakingQueue)
        .where(eq(schema.matchmakingQueue.profileId, profile.id));
      const inserted = await db
        .insert(schema.matchmakingQueue)
        .values({
          profileId: profile.id,
          mode: args.mode,
          level: profile.level,
          status: "waiting",
          opponentProfileId: null,
        })
        .returning();
      const mine = inserted[0];
      if (!mine) throw new Error("Não foi possível entrar na fila de partidas.");
      const paired = await tryPairQueue(ctx, mine);
      ctx.invalidateQueries();
      return matchmakingState(ctx, paired ?? mine);
    },
  }),

  pollMatchmaking: defineAction({
    description:
      "Online matchmaking: heartbeats the profile's queue entry, reports 'matched' (with the opponent) once a pair forms, frees the entry back to 'waiting' if the partner left, and tries to pair again. Returns 'idle' when the profile is not in the queue.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: matchmakingResponse,
    async handler(ctx, args): Promise<z.infer<typeof matchmakingResponse>> {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const rows = await db
        .select()
        .from(schema.matchmakingQueue)
        .where(eq(schema.matchmakingQueue.profileId, profile.id))
        .limit(1);
      const mine = rows[0];
      if (!mine) {
        return {
          status: "idle",
          sessionId: null,
          level: profile.level,
          minLevel: Math.max(1, profile.level - MATCH_LEVEL_WINDOW),
          maxLevel: profile.level + MATCH_LEVEL_WINDOW,
          opponent: null,
        };
      }
      if (mine.status === "matched" && mine.opponentProfileId != null) {
        // the pair only stands while the partner's row still points back
        const partner = await db
          .select()
          .from(schema.matchmakingQueue)
          .where(eq(schema.matchmakingQueue.profileId, mine.opponentProfileId))
          .limit(1);
        const p = partner[0];
        if (p && p.status === "matched" && p.opponentProfileId === profile.id) {
          return matchmakingState(ctx, mine);
        }
        // partner left: fall back to waiting and search again below
        await db
          .update(schema.matchmakingQueue)
          .set({ status: "waiting", opponentProfileId: null, updatedAt: new Date() })
          .where(eq(schema.matchmakingQueue.id, mine.id));
        mine.status = "waiting";
        mine.opponentProfileId = null;
      }
      // heartbeat — and keep the row's level honest: the band is computed
      // from the profile's CURRENT level, so a level gained or edited
      // while waiting takes effect on the very next poll
      if (mine.level !== profile.level) {
        await db
          .update(schema.matchmakingQueue)
          .set({ level: profile.level, updatedAt: new Date() })
          .where(eq(schema.matchmakingQueue.id, mine.id));
        mine.level = profile.level;
      } else {
        await db
          .update(schema.matchmakingQueue)
          .set({ updatedAt: new Date() })
          .where(eq(schema.matchmakingQueue.id, mine.id));
      }
      const paired = await tryPairQueue(ctx, mine);
      return matchmakingState(ctx, paired ?? mine);
    },
  }),

  leaveMatchmaking: defineAction({
    description:
      "Online matchmaking: removes the profile from the queue; if it was paired, the partner is freed back to 'waiting' so their search continues.",
    request: z.object({ profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(), }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      // marca a saída na sessão ao vivo (se houver) para o relógio de
      // abandono começar a contar
      await markLiveSessionLeft(ctx, args.profileId);
      await freeQueuePartner(ctx, args.profileId);
      await db
        .delete(schema.matchmakingQueue)
        .where(eq(schema.matchmakingQueue.profileId, args.profileId));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ---------------------------------------------------- convites de amigo --
  createInvite: defineAction({
    description:
      "Friend invite: creates a short-code invite (30-minute expiry) for the profile and mode, cancelling the profile's previous waiting invites. The code is what the player shares with a friend so the friend can join the match directly.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      mode: z.enum(["8ball", "9ball"]),
    }),
    response: inviteResponse,
    async handler(ctx, args): Promise<z.infer<typeof inviteResponse>> {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      // Criar o código não abandona a partida atual (quem abandona é
      // aceitar/entrar na nova); mas sessões já vencidas liquidam.
      await sweepExpiredLiveSessions(ctx, args.profileId, Date.now());
      const profile = await loadProfile(ctx, args.profileId);
      // Versão 2.48 (aposta): sem o mínimo de 100 moedas nem cria o
      // convite — a aposta mínima de qualquer partida online é 100.
      if (profile.coins < 100) {
        throw new Error(
          "Você precisa de pelo menos 100 moedas para apostar numa partida online. Junte mais moedas antes de convidar.",
        );
      }
      // one live invite per player: a new code retires the old ones
      await db
        .update(schema.gameInvites)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(schema.gameInvites.inviterProfileId, profile.id),
            eq(schema.gameInvites.status, "waiting"),
          ),
        );
      // short human code; the alphabet drops look-alikes (0/O, 1/I/L)
      let row: InviteRow | null = null;
      for (let attempt = 0; attempt < 8 && !row; attempt++) {
        let code = "";
        for (let i = 0; i < 6; i++) {
          code += INVITE_ALPHABET[Math.floor(Math.random() * INVITE_ALPHABET.length)] ?? "A";
        }
        const clash = await loadInviteByCode(ctx, code);
        if (clash) continue;
        const inserted = await db
          .insert(schema.gameInvites)
          .values({
            code,
            inviterProfileId: profile.id,
            mode: args.mode,
            status: "waiting",
            guestProfileId: null,
            expiresAt: Date.now() + INVITE_TTL_MS,
          })
          .returning();
        row = inserted[0] ?? null;
      }
      if (!row) throw new Error("Não foi possível criar o convite agora. Tente de novo.");
      ctx.invalidateQueries();
      return inviteState(ctx, row);
    },
  }),

  getInvite: defineAction({
    description:
      "Friend invite: looks up an invite by its code and returns its status plus the inviter's (and, once accepted, the guest's) public identity. The inviter's screen polls this to learn the moment a friend accepts; expired waiting invites flip to 'expired'.",
    request: z.object({ code: z.string().trim().min(4).max(12) }),
    response: inviteResponse,
    async handler(ctx, args): Promise<z.infer<typeof inviteResponse>> {
      const code = args.code.toUpperCase();
      const row = await loadInviteByCode(ctx, code);
      if (!row) {
        return {
          status: "not_found",
          code,
          mode: null,
          expiresAt: 0,
          inviter: null,
          guest: null,
        };
      }
      return inviteState(ctx, row);
    },
  }),

  acceptInvite: defineAction({
    description:
      "Friend invite: the guest accepts a waiting, unexpired invite from another player. Pairs both profiles directly in the matchmaking queue as matched with each other (a friend invite bypasses the ±10 level window) and returns the matchmaking state with the inviter as the opponent.",
    request: z.object({
      code: z.string().trim().min(4).max(12),
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
    }),
    response: matchmakingResponse,
    async handler(ctx, args): Promise<z.infer<typeof matchmakingResponse>> {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const guest = await loadProfile(ctx, args.profileId);
      const code = args.code.toUpperCase();
      const invite = await loadInviteByCode(ctx, code);
      if (!invite) throw new Error("Convite não encontrado. Confira o código e tente de novo.");
      if (invite.inviterProfileId === guest.id) {
        throw new Error("Esse convite é seu — mande o código para um amigo entrar.");
      }
      if (invite.status === "cancelled") throw new Error("Esse convite foi cancelado por quem convidou.");
      if (invite.status === "accepted") throw new Error("Esse convite já foi aceito por outro jogador.");
      if (invite.status === "expired" || invite.expiresAt <= Date.now()) {
        if (invite.status === "waiting") {
          await db
            .update(schema.gameInvites)
            .set({ status: "expired" })
            .where(eq(schema.gameInvites.id, invite.id));
        }
        throw new Error("Esse convite expirou. Peça um código novo para o seu amigo.");
      }
      // A1: aceitar o convite entra numa partida nova — qualquer
      // sessão ativa anterior dos dois é abandonada e liquidada
      // (quem ficou vence e leva a aposta), sem órfã. Depois disso o
      // saldo é relido para conferir a aposta do par.
      const invitePairKey = livePairKey(invite.inviterProfileId, guest.id, invite.mode);
      await settleOtherLiveSessions(ctx, guest.id, { exceptPairKey: invitePairKey });
      await settleOtherLiveSessions(ctx, invite.inviterProfileId, { exceptPairKey: invitePairKey });
      const guestFresh = await loadProfile(ctx, guest.id);
      // Versão 2.48 (aposta): os dois precisam ter saldo para a aposta
      // do par (menor nível) ANTES de aceitar — senão o convite fica
      // esperando e ninguém entra numa partida sem poder pagar.
      const inviterEarly = await loadProfile(ctx, invite.inviterProfileId);
      const stake = wagerStakeForLevel(Math.min(inviterEarly.level, guestFresh.level));
      if (guestFresh.coins < stake || inviterEarly.coins < stake) {
        throw new Error(
          `Saldo insuficiente para a aposta desta partida (${stake.toLocaleString("pt-BR")} moedas). Junte mais moedas antes de aceitar o convite.`,
        );
      }
      // claim the invite atomically: only one guest can take it
      const claimed = await db
        .update(schema.gameInvites)
        .set({ status: "accepted", guestProfileId: guest.id })
        .where(
          and(
            eq(schema.gameInvites.id, invite.id),
            eq(schema.gameInvites.status, "waiting"),
          ),
        )
        .returning();
      if (claimed.length === 0) throw new Error("Esse convite já foi aceito por outro jogador.");
      const inviter = await loadProfile(ctx, invite.inviterProfileId);
      // pair both in the queue as matched with each other — the friend
      // invite ignores the ±10 level window on purpose
      await freeQueuePartner(ctx, guest.id);
      await freeQueuePartner(ctx, inviter.id);
      await db
        .delete(schema.matchmakingQueue)
        .where(eq(schema.matchmakingQueue.profileId, guest.id));
      await db
        .delete(schema.matchmakingQueue)
        .where(eq(schema.matchmakingQueue.profileId, inviter.id));
      const stamp = new Date();
      await db.insert(schema.matchmakingQueue).values([
        {
          profileId: inviter.id,
          mode: invite.mode,
          level: inviter.level,
          status: "matched",
          opponentProfileId: guest.id,
          createdAt: stamp,
          updatedAt: stamp,
        },
        {
          profileId: guest.id,
          mode: invite.mode,
          level: guest.level,
          status: "matched",
          opponentProfileId: inviter.id,
          createdAt: stamp,
          updatedAt: stamp,
        },
      ]);
      const mine = await db
        .select()
        .from(schema.matchmakingQueue)
        .where(eq(schema.matchmakingQueue.profileId, guest.id))
        .limit(1);
      const myRow = mine[0];
      if (!myRow) throw new Error("Não foi possível entrar na partida do convite.");
      // Versão 2.45 (ao vivo): o convite aceito ganha a sessão — o
      // convidador (inviter) sai com a bola.
      await createLiveSessionForPair(ctx, inviter.id, guest.id, invite.mode, inviter.id).catch((e) => {
        console.error(
          "[gg-bilhar] não consegui criar a sessão ao vivo do convite:",
          e instanceof Error ? e.message : String(e),
        );
      });
      ctx.invalidateQueries();
      return matchmakingState(ctx, myRow);
    },
  }),

  cancelInvite: defineAction({
    description:
      "Friend invite: cancels the profile's own waiting invite for the given code. If the invite was already accepted, the paired queue entries are left for leaveMatchmaking to clean up.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      code: z.string().trim().min(4).max(12),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      await db
        .update(schema.gameInvites)
        .set({ status: "cancelled" })
        .where(
          and(
            eq(schema.gameInvites.code, args.code.toUpperCase()),
            eq(schema.gameInvites.inviterProfileId, args.profileId),
            eq(schema.gameInvites.status, "waiting"),
          ),
        );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ---------------------------------------------------------- admin panel --
  getCatalogSync: defineAction({
    description:
      "Returns the admin panel's live catalog changes: edited built-in items, brand-new custom items and the ids removed from the shop.",
    request: z.object({}),
    response: z.object({
      overrides: z.array(shopItemSchema),
      customItems: z.array(shopItemSchema),
      removedIds: z.array(z.string()),
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.itemOverrides);
      const overrides: ShopItemData[] = [];
      const customItems: ShopItemData[] = [];
      const removedIds: string[] = [];
      for (const row of rows) {
        if (row.removed === 1 || !row.data) {
          removedIds.push(row.itemId);
          continue;
        }
        const item = JSON.parse(row.data) as ShopItemData;
        if (ITEM_PRICES[row.itemId]) overrides.push(item);
        else customItems.push(item);
      }
      return { overrides, customItems, removedIds };
    },
  }),


  getLiveSession: defineAction({
    description:
      "Partida ao vivo: devolve o estado atual da sessão ativa do perfil (ou null se não houver). Aplica as regras preguiçosas (abandono/ausência e prazo do turno) e marca a presença do jogador. Long-poll opcional: com sinceVersion + waitMs, segura a resposta até algo mudar (versão, mira, tacada em voo ou prazo) — v2.79 acorda por evento em memória, sem consultar o banco a cada 120 ms.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      sinceVersion: z.number().int().nonnegative().optional(),
      waitMs: z.number().int().min(0).max(5000).optional(),
    }),
    response: z.object({ session: liveSessionViewSchema.nullable() }),
    async handler(ctx, args): Promise<{ session: LiveSessionView | null }> {
      const profile = await requireSession(ctx, args.profileId, args.sessionToken);
      await enforceBan(ctx, profile);
      const now = Date.now();
      // A1: varredura em TODAS as sessões ativas do perfil — uma
      // sessão antiga vencida (abandono/ausência) liquida mesmo que
      // exista uma mais nova por cima; antes só a mais nova era
      // enforced e a antiga ficava órfã para sempre.
      const stillActive = await sweepExpiredLiveSessions(ctx, profile.id, now);
      const enforced = stillActive[stillActive.length - 1];
      if (!enforced) {
        const finished = await findRecentFinishedLiveSession(ctx, profile.id, Date.now());
        if (!finished) return { session: null };
        // v4.9: fim sem liquidação retoma aqui (poll do jogador)
        const resumed = await enforceLiveSession(ctx, finished, Date.now());
        return { session: await liveSessionView(ctx, resumed.row, resumed.state, profile.id) };
      }
      let cur = enforced.row;
      let state = overlayLiveAim(ctx, cur.id, enforced.state);
      // heartbeat econômico (v2.79): só grava se a presença estiver
      // velha (>10 s — o limite de ausência é 75 s), se voltou de uma
      // saída ou se um pedido de revanche expirou. Antes gravava o
      // estado inteiro a cada retorno do poll (~4x/s na mira).
      const mySeat = liveSeatOf(cur, profile.id);
      const wasLeft = state.leftAt[mySeat] > 0;
      const rematchExpired = clearExpiredRematchOffer(state, now);
      if (wasLeft) state.leftAt[mySeat] = 0;
      if (wasLeft || rematchExpired || now - (state.lastSeen[mySeat] ?? 0) > 10_000) {
        state.lastSeen[mySeat] = now;
        const touched = await touchLiveSession(ctx, cur, state);
        cur = touched.row;
        state = overlayLiveAim(ctx, cur.id, touched.state);
      }
      const waitMs = args.waitMs ?? 0;
      if (
        waitMs > 0 &&
        args.sinceVersion !== undefined &&
        args.sinceVersion === cur.version &&
        (cur.status === "playing" || cur.status === "waiting")
      ) {
        const started = Date.now();
        const aimSnapshot = JSON.stringify(state.aim ?? null);
        const shotSnapshot = JSON.stringify(state.shotInFlight ?? null);
        const phraseSnapshot = JSON.stringify(livePhraseMap(ctx).get(cur.id) ?? null);
        while (Date.now() - started < waitMs) {
          // acorda na hora quando mira/tacada/versão mudam (evento em
          // memória); a conferência no banco a cada 1 s é só a rede
          // de segurança — antes eram ~33 consultas por espera de 4 s.
          const remaining = waitMs - (Date.now() - started);
          const untilDeadline =
            cur.turnDeadlineMs > 0 ? cur.turnDeadlineMs - Date.now() + 30 : remaining;
          await waitLiveSessionChange(
            ctx,
            cur.id,
            Math.max(30, Math.min(1000, remaining, untilDeadline > 0 ? untilDeadline : remaining)),
          );
          if (Date.now() - started >= waitMs) break;
          const fresh = await loadLiveSession(ctx, cur.id);
          const freshState = overlayLiveAim(ctx, cur.id, parseLiveState(fresh));
          if (
            fresh.version !== cur.version ||
            fresh.status !== cur.status ||
            JSON.stringify(freshState.aim ?? null) !== aimSnapshot ||
            JSON.stringify(freshState.shotInFlight ?? null) !== shotSnapshot ||
            JSON.stringify(livePhraseMap(ctx).get(cur.id) ?? null) !== phraseSnapshot
          ) {
            cur = fresh;
            state = freshState;
            break;
          }
          if (
            fresh.turnDeadlineMs > 0 &&
            Date.now() > fresh.turnDeadlineMs &&
            freshState.winnerSeat === null
          ) {
            const again = await enforceLiveSession(ctx, fresh, Date.now());
            cur = again.row;
            state = overlayLiveAim(ctx, cur.id, again.state);
            break;
          }
          cur = fresh;
          state = freshState;
        }
      }
      return { session: await liveSessionView(ctx, cur, state, profile.id) };
    },
  }),

  liveAim: defineAction({
    description:
      "Partida ao vivo: o jogador da vez envia a mira atual (ângulo, força e posição da branca) para o adversário ver o taco mirando. Presença efêmera em memória (v2.79): não escreve no banco, não mexe na versão e responde só { ok: true }. Limitada a 1 envio a cada 150 ms.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      sessionId: z.number().int().positive(),
      angle: z.number(),
      power: z.number(),
      cueX: z.number(),
      cueZ: z.number(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const profile = await requireSession(ctx, args.profileId, args.sessionToken);
      await enforceBan(ctx, profile);
      const row = await loadLiveSession(ctx, args.sessionId);
      const seat = assertLivePlayer(row, profile.id);
      const now = Date.now();
      // throttle primeiro: envio em excesso nem lê o estado
      const prev = liveAimMap(ctx).get(row.id);
      if (prev?.aim && prev.aim.seat === seat && now - prev.aim.at < LIVE_AIM_MIN_MS) {
        return { ok: true };
      }
      const enforced = await enforceLiveSession(ctx, row, now);
      const cur = enforced.row;
      const state = enforced.state;
      if (cur.status !== "playing") throw new Error("A partida já terminou.");
      if (state.turnSeat !== seat && state.ballInHandSeat !== seat) {
        throw new Error("Só o jogador da vez envia a mira.");
      }
      if (state.shotInFlight) throw new Error("A tacada já começou — a mira está travada.");
      if (![args.angle, args.power, args.cueX, args.cueZ].every(Number.isFinite)) {
        throw new Error("Mira inválida.");
      }
      if (Math.abs(args.cueX) > LIVE_PLAY_W / 2 + 0.12 || Math.abs(args.cueZ) > LIVE_PLAY_H / 2 + 0.12) {
        throw new Error("Posição da branca fora da mesa.");
      }
      setLiveAimMemory(ctx, row.id, {
        seat,
        angle: ((args.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
        power: Math.min(1, Math.max(0, args.power)),
        cueX: args.cueX,
        cueZ: args.cueZ,
        at: now,
      });
      return { ok: true };
    },
  }),

  liveShotStarted: defineAction({
    description:
      "Partida ao vivo (Versão 2.48): o jogador da vez avisa que soltou o taco — a física está rolando no aparelho dele. O servidor trava a falta por tempo até a tacada se resolver e o adversário já pode assistir à tacada em tempo real, em vez de esperar o envio do resultado.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      sessionId: z.number().int().positive(),
      startedAt: z.number().int(),
      shot: liveShotParamsSchema,
    }),
    response: z.object({ session: liveSessionViewSchema }),
    async handler(ctx, args): Promise<{ session: LiveSessionView }> {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const row = await loadLiveSession(ctx, args.sessionId);
      const seat = assertLivePlayer(row, profile.id);
      const now = Date.now();
      // v4.9 (race do timer): mesma regra do submitLiveShot — tacada
      // que começou até o prazo (+2 s de tolerância) não sofre falta
      // por tempo só porque o aviso chegou depois do prazo.
      const startedBeforeDeadline =
        Number.isFinite(args.startedAt) &&
        row.turnDeadlineMs > 0 &&
        args.startedAt <= row.turnDeadlineMs + 2000 &&
        args.startedAt >= row.turnDeadlineMs - LIVE_TURN_MS - 5000;
      const enforced = await enforceLiveSession(ctx, row, now, {
        skipTimeout: startedBeforeDeadline,
      });
      const cur = enforced.row;
      const state = enforced.state;
      if (cur.status !== "playing") throw new Error("A partida já terminou.");
      if (state.turnSeat !== seat) throw new Error("Não é a sua vez de jogar.");
      if (state.ballInHandSeat !== null) throw new Error("Posicione a bola branca antes de tacar.");
      if (args.startedAt < now - 5000 || args.startedAt > now + 2000) {
        throw new Error("Horário da tacada inválido.");
      }
      // v4.9: parâmetros gravados no voo são validados (finitude e
      // faixa do motor: efeito até 1,85, speedFactor em (0, 2]) —
      // antes spin/speedFactor absurdos iam para o estado e para a
      // tela do adversário sem conferência nenhuma.
      if (
        ![args.shot.angle, args.shot.power, args.shot.spinX, args.shot.spinY, args.shot.speedFactor]
          .every(Number.isFinite) ||
        Math.abs(args.shot.spinX) > 1.85 ||
        Math.abs(args.shot.spinY) > 1.85 ||
        args.shot.speedFactor <= 0 ||
        args.shot.speedFactor > 2
      ) {
        throw new Error("Parâmetros da tacada inválidos.");
      }
      const existing = state.shotInFlight;
      if (existing && existing.seat === seat && Math.abs(existing.at - args.startedAt) < 5000) {
        return { session: await liveSessionView(ctx, cur, state, profile.id) };
      }
      state.shotInFlight = {
        seat,
        angle: ((args.shot.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
        power: Math.min(1, Math.max(0, args.shot.power)),
        spinX: args.shot.spinX,
        spinY: args.shot.spinY,
        speedFactor: args.shot.speedFactor,
        at: args.startedAt,
      };
      state.aim = null;
      setLiveAimMemory(ctx, cur.id, null);
      const touched = await touchLiveSession(ctx, cur, state);
      return { session: await liveSessionView(ctx, touched.row, touched.state, profile.id) };
    },
  }),

  submitLiveShot: defineAction({
    description:
      "Partida ao vivo: o jogador da vez envia a tacada (parâmetros + resultado calculado no cliente). O servidor valida o turno, a versão do estado e o resultado (AntiXit), aplica as regras da mesa e devolve o estado novo. Tacada fora do turno, resultado inventado ou estado desatualizado são recusados.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      sessionId: z.number().int().positive(),
      baseVersion: z.number().int().positive(),
      shot: liveShotParamsSchema,
      result: liveShotResultSchema,
      // Versão 2.48: quando o taco foi solto (epoch ms no relógio do
      // aparelho). Se a tacada começou antes do prazo do turno, o envio
      // pode chegar depois dele — a física não conta no relógio.
      shotStartedAt: z.number().int().optional(),
    }),
    response: z.object({ session: liveSessionViewSchema }),
    async handler(ctx, args): Promise<{ session: LiveSessionView }> {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const row = await loadLiveSession(ctx, args.sessionId);
      const seat = assertLivePlayer(row, profile.id);
      const now = Date.now();
      // Versão 2.48 (timer pulando a vez): a tacada começou antes do
      // prazo, então a falta por tempo não vale para ESTE envio — mesmo
      // que o prazo tenha estourado enquanto as bolas rolavam. A janela
      // aceita 2 s de tolerância (relógio/rede) e exige que o início
      // esteja dentro do turno que está correndo.
      const startedBeforeDeadline =
        args.shotStartedAt !== undefined &&
        Number.isFinite(args.shotStartedAt) &&
        row.turnDeadlineMs > 0 &&
        args.shotStartedAt <= row.turnDeadlineMs + 2000 &&
        args.shotStartedAt >= row.turnDeadlineMs - LIVE_TURN_MS - 5000;
      const enforced = await enforceLiveSession(ctx, row, now, {
        skipTimeout: startedBeforeDeadline,
      });
      const cur = enforced.row;
      const state = enforced.state;
      if (cur.status !== "playing") throw new Error("A partida já terminou.");
      if (state.turnSeat !== seat) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "tacada_ao_vivo_fora_do_turno",
          JSON.stringify({ sessionId: cur.id, turnSeat: state.turnSeat }),
        );
        throw new Error("Não é a sua vez de jogar.");
      }
      if (args.baseVersion !== cur.version) {
        throw new Error("O estado da partida mudou — recarregue e jogue de novo.");
      }
      if (state.ballInHandSeat !== null) {
        throw new Error("Posicione a bola branca antes de tacar.");
      }
      const params = {
        angle: args.shot.angle,
        power: args.shot.power,
        spinX: args.shot.spinX,
        spinY: args.shot.spinY,
        speedFactor: args.shot.speedFactor,
      };
      const check = validateLiveShot(
        state,
        seat,
        params,
        {
          potted: args.result.potted,
          cuePotted: args.result.cuePotted,
          firstHit: args.result.firstHit,
          anyHit: args.result.anyHit,
          railAfterHit: args.result.railAfterHit,
          balls: args.result.balls,
        },
        cur.mode,
      );
      if (!check.ok) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "tacada_ao_vivo_recusada",
          JSON.stringify({ sessionId: cur.id, code: check.code, reason: check.reason }),
        );
        // Versão 2.47 (C3): teleporte é infração GRAVE (ban de 7 dias,
        // ou permanente em caso de reincidência). Os outros códigos
        // (turno, parâmetro, caídas) continuam só com negação + registro
        // — um erro de sincronização do cliente não pode banir ninguém.
        if (check.code === "tacada_sem_movimento" || check.code === "bola_teleportada") {
          await recordInfraction(
            ctx, profile.id, "grave", "teleporte_ao_vivo",
            JSON.stringify({ acao: "submitLiveShot", sessao: cur.id, codigo: check.code, motivo: check.reason }),
          );
        }
        // Versão 2.48: a tacada recusada não fica "em voo" — limpa a
        // marca para o jogador poder mirar e tacar de novo no mesmo turno.
        if (state.shotInFlight?.seat === seat) {
          state.shotInFlight = null;
          await touchLiveSession(ctx, cur, state);
        }
        throw new Error(check.reason);
      }
      // Resultado fisicamente suspeito (tacada com bolas demais):
      // aceita, mas registra para revisão — a regra já validou o resto.
      if (args.result.potted.length >= LIVE_SUSPICIOUS_POTTED) {
        await logSecurityEvent(
          ctx,
          profile.id,
          "tacadas_suspeitas",
          JSON.stringify({
            sessionId: cur.id,
            potted: args.result.potted.length,
            shotCount: state.shotCount + 1,
          }),
        );
      }
      const beforeWinner = state.winnerSeat;
      // v3.2 Fênix: só vale com o Taco Fênix equipado de verdade
      const fenixEligible =
        args.shot.fenixArmed === true && profile.equippedCue === "cue-frag-fenix";
      const next = resolveLiveShot(
        state,
        seat,
        {
          potted: args.result.potted,
          cuePotted: args.result.cuePotted,
          firstHit: args.result.firstHit,
          anyHit: args.result.anyHit,
          railAfterHit: args.result.railAfterHit,
          balls: args.result.balls,
        },
        cur.mode,
        { fenixArmed: fenixEligible },
      );
      const shotAt = now;
      next.lastShot = { seat, ...params, at: shotAt };
      next.shotCount = state.shotCount + 1;
      if (next.winnerSeat !== null && beforeWinner === null) {
        const winnerId = liveProfileOf(cur, next.winnerSeat);
        const finished = await finishLiveSession(ctx, cur, next, winnerId, next.winReason);
        return { session: await liveSessionView(ctx, finished, parseLiveState(finished), profile.id) };
      }
      const saved = await saveLiveSession(
        ctx,
        cur,
        next,
        {
          turnProfileId: liveProfileOf(cur, next.turnSeat),
          // próximo turno (mirando ou bola na mão) nasce com 45 s
          turnDeadlineMs: nextTurnDeadline(shotAt),
        },
        cur.version,
      );
      if (!saved) throw new Error("O estado da partida mudou — recarregue e jogue de novo.");
      return { session: await liveSessionView(ctx, saved, next, profile.id) };
    },
  }),

  confirmLivePlacement: defineAction({
    description:
      "Partida ao vivo: o jogador com bola na mão confirma onde quer colocar a branca. O servidor valida a posição (dentro da mesa e sem tocar outra bola); o prazo de 45 s do turno continua correndo (posicionar + mirar dentro dele).",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      sessionId: z.number().int().positive(),
      x: z.number(),
      z: z.number(),
    }),
    response: z.object({ session: liveSessionViewSchema }),
    async handler(ctx, args): Promise<{ session: LiveSessionView }> {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const row = await loadLiveSession(ctx, args.sessionId);
      const seat = assertLivePlayer(row, profile.id);
      const now = Date.now();
      const enforced = await enforceLiveSession(ctx, row, now);
      const cur = enforced.row;
      const state = enforced.state;
      if (cur.status !== "playing") throw new Error("A partida já terminou.");
      if (state.ballInHandSeat !== seat) throw new Error("Você não tem bola na mão agora.");
      if (!isPlacementFree(state, args.x, args.z)) {
        // v3.0 cozinha: na saída a recusa diz o motivo certo
        if (state.shotCount === 0 && args.x > -0.6) {
          throw new Error("Na saída, a bola branca fica atrás da linha dourada (cozinha).");
        }
        throw new Error("Não dá para colocar a branca aí — a posição está fora da mesa ou encostada em outra bola.");
      }
      const cue = state.balls.find((b) => b.n === 0);
      if (cue) {
        cue.x = args.x;
        cue.z = args.z;
        cue.active = true;
      }
      state.ballInHandSeat = null;
      state.message = "";
      // a branca mudou de lugar: a mira antiga não vale mais
      state.aim = null;
      setLiveAimMemory(ctx, cur.id, null);
      const saved = await saveLiveSession(
        ctx,
        cur,
        state,
        {
          turnProfileId: profile.id,
          // confirmar a posição NÃO renova o prazo: os 45 s são do
          // turno inteiro (posicionar + mirar). Sessão antiga sem
          // prazo ganha um agora.
          turnDeadlineMs: cur.turnDeadlineMs > now ? cur.turnDeadlineMs : nextTurnDeadline(now),
        },
        cur.version,
      );
      if (!saved) throw new Error("O estado da partida mudou — recarregue e jogue de novo.");
      return { session: await liveSessionView(ctx, saved, state, profile.id) };
    },
  }),

  liveTimeout: defineAction({
    description:
      "Partida ao vivo: o jogador avisa que o prazo do turno do oponente estourou. O servidor aplica a falta (turno passa com bola na mão) e devolve o estado novo.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      sessionId: z.number().int().positive(),
    }),
    response: z.object({ session: liveSessionViewSchema }),
    async handler(ctx, args): Promise<{ session: LiveSessionView }> {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const row = await loadLiveSession(ctx, args.sessionId);
      assertLivePlayer(row, profile.id);
      const enforced = await enforceLiveSession(ctx, row, Date.now());
      return { session: await liveSessionView(ctx, enforced.row, enforced.state, profile.id) };
    },
  }),

  leaveLiveSession: defineAction({
    description:
      "Partida ao vivo: o jogador sai da sessão (o relógio de abandono começa a contar; voltar dentro do tempo retoma a partida).",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      sessionId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.boolean() }),
    async handler(ctx, args): Promise<{ ok: boolean }> {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const row = await loadLiveSession(ctx, args.sessionId);
      const seat = assertLivePlayer(row, profile.id);
      const state = parseLiveState(row);
      if (row.status === "playing" || row.status === "waiting") {
        if (state.leftAt[seat] === 0) {
          state.leftAt[seat] = Date.now();
          await touchLiveSession(ctx, row, state);
        }
      }
      return { ok: true };
    },
  }),

  requestRematch: defineAction({
    description:
      "Partida ao vivo (Versão 2.48): ao fim da partida, um dos dois pede revanche — a aposta DOBRA. O adversário tem 30 s para aceitar. Só vale logo após o fim, só 2 revanches por série (3 jogos no total).",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      sessionId: z.number().int().positive(),
    }),
    response: z.object({ session: liveSessionViewSchema }),
    async handler(ctx, args): Promise<{ session: LiveSessionView }> {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const row = await loadLiveSession(ctx, args.sessionId);
      const seat = assertLivePlayer(row, profile.id);
      const now = Date.now();
      const state = parseLiveState(row);
      const deny = (reason: string): Error => {
        void logSecurityEvent(
          ctx,
          profile.id,
          "revanche_negada",
          JSON.stringify({ sessionId: row.id, motivo: reason }),
        );
        return new Error(reason);
      };
      if (row.status !== "finished") throw deny("A partida ainda não terminou.");
      if (!state.wager) throw deny("Esta partida não tem aposta nem revanche.");
      // pedir revanche não abandona outra partida (aceitar, sim);
      // sessões vencidas do perfil liquidam na varredura
      await sweepExpiredLiveSessions(ctx, profile.id, now);
      const wager = state.wager;
      if (wager.game >= 1 + LIVE_REMATCH_MAX)
        throw deny("A série já teve as 2 revanches — não há mais revanche.");
      clearExpiredRematchOffer(state, now);
      if (wager.offer) throw deny("Já há um pedido de revanche aguardando resposta.");
      wager.offer = { bySeat: seat, expiresAt: now + LIVE_REMATCH_OFFER_MS };
      const touched = await touchLiveSession(ctx, row, state);
      if (!touched.applied) throw deny("Já há um pedido de revanche aguardando resposta.");
      return { session: await liveSessionView(ctx, touched.row, touched.state, profile.id) };
    },
  }),

  respondRematch: defineAction({
    description:
      "Partida ao vivo (Versão 2.48): o adversário aceita ou recusa a revanche. Aceitar cria a próxima partida da série com a aposta dobrada (o perdedor da anterior sai com a bola); recusar ou deixar expirar encerra a série. Só os dois da partida podem responder, e só dentro dos 30 s do pedido.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      sessionId: z.number().int().positive(),
      accept: z.boolean(),
    }),
    response: z.object({ session: liveSessionViewSchema }),
    async handler(ctx, args): Promise<{ session: LiveSessionView }> {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      const row = await loadLiveSession(ctx, args.sessionId);
      const seat = assertLivePlayer(row, profile.id);
      const now = Date.now();
      const state = parseLiveState(row);
      const deny = (reason: string): Error => {
        void logSecurityEvent(
          ctx,
          profile.id,
          "revanche_negada",
          JSON.stringify({ sessionId: row.id, motivo: reason }),
        );
        return new Error(reason);
      };
      if (row.status !== "finished") throw deny("A partida ainda não terminou.");
      if (!state.wager) throw deny("Esta partida não tem aposta nem revanche.");
      const wager = state.wager;
      if (clearExpiredRematchOffer(state, now)) {
        await touchLiveSession(ctx, row, state);
        throw deny("O pedido de revanche expirou.");
      }
      const offer = wager.offer;
      if (!offer) throw deny("Não há pedido de revanche aguardando resposta.");
      if (offer.bySeat === seat) throw deny("Quem pediu a revanche não pode aceitar o próprio pedido.");
      if (!args.accept) {
        wager.offer = null;
        const touched = await touchLiveSession(ctx, row, state);
        return { session: await liveSessionView(ctx, touched.row, touched.state, profile.id) };
      }
      // aceitar: nova partida, aposta dobrada, perdedor da anterior sai com a bola
      // A1: entrar na revanche abandona qualquer outra sessão ativa
      // dos dois (liquidada para quem ficou) — sem fuga nem órfã.
      const rematchPairKey = livePairKey(row.playerAId, row.playerBId, row.mode);
      await settleOtherLiveSessions(ctx, row.playerAId, { exceptPairKey: rematchPairKey });
      await settleOtherLiveSessions(ctx, row.playerBId, { exceptPairKey: rematchPairKey });
      const newAmount = wager.amount * 2;
      const newGame = wager.game + 1;
      const loserId =
        row.winnerProfileId === row.playerAId ? row.playerBId : row.playerAId;
      const newRow = await createLiveSessionForPair(ctx, row.playerAId, row.playerBId, row.mode, loserId, {
        base: wager.base,
        amount: newAmount,
        game: newGame,
      });
      if (!newRow) throw deny("Não foi possível criar a revanche.");
      wager.offer = null;
      await touchLiveSession(ctx, row, state);
      const newState = parseLiveState(newRow);
      return { session: await liveSessionView(ctx, newRow, newState, profile.id) };
    },
  }),

  ensureLiveSession: defineAction({
    description:
      "Partida ao vivo: garante que o par (perfil + oponente, mesmo modo) tenha uma sessão ativa — devolve a existente ou cria uma nova, com quem chama saindo com a bola. Plano B para o caso de o emparelhamento não ter criado a sessão. Com tournamentId + tournamentStage (Versão 2.48), a sessão é a partida daquela fase do torneio — os dois precisam ser o confronto da chave, o torneio precisa estar ativo, e a sessão não tem aposta.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      opponentProfileId: z.number().int().positive(),
      mode: z.enum(["8ball", "9ball"]),
      tournamentId: z.number().int().positive().optional(),
      tournamentStage: z.enum(["quarters", "semis", "final"]).optional(),
    }),
    response: z.object({ session: liveSessionViewSchema }),
    async handler(ctx, args): Promise<{ session: LiveSessionView }> {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      // G2 (v3.0): partida contra si mesmo nunca existe.
      if (args.opponentProfileId === profile.id) {
        throw new Error("Você não pode jogar uma partida online contra si mesmo.");
      }
      const opponent = await loadProfile(ctx, args.opponentProfileId);
      let tournament: { id: number; stage: "quarters" | "semis" | "final" } | null = null;
      if (args.tournamentId || args.tournamentStage) {
        // Versão 2.48: partida de torneio — valida o confronto na
        // chave antes de criar/devolver qualquer sessão: o torneio
        // precisa estar ativo (8 vagas cheias), os dois precisam ser
        // os dois nomes daquele confronto, e a fase ainda não pode
        // ter vencedor.
        if (!args.tournamentId || !args.tournamentStage) {
          throw new Error("Para a partida de torneio, informe o torneio e a fase.");
        }
        const tRows = await ctx
          .db<typeof schema>()
          .select()
          .from(schema.tournaments)
          .where(eq(schema.tournaments.id, args.tournamentId))
          .limit(1);
        const t = tRows[0];
        if (!t) throw new Error("Torneio não encontrado.");
        if (t.status !== "active") {
          throw new Error("O torneio ainda não começou — aguarde as inscrições fecharem.");
        }
        const bracket = parseTournamentBracket(t.bracket);
        // G9: confronto por profileId quando a vaga tem ids; nome só
        // no legado sem id — e, no legado, nome duplicado no cadastro
        // torna o confronto ambíguo e é recusado.
        const match = bracket.find((m) => {
          if (m.stage !== args.tournamentStage) return false;
          if (m.aId != null || m.bId != null) {
            return (
              (m.aId === profile.id && m.bId === opponent.id) ||
              (m.aId === opponent.id && m.bId === profile.id)
            );
          }
          return (
            (m.a === profile.name && m.b === opponent.name) ||
            (m.a === opponent.name && m.b === profile.name)
          );
        });
        if (!match) {
          throw new Error("Vocês não são o confronto desta fase do torneio.");
        }
        if (match.aId == null && match.bId == null) {
          const db2 = ctx.db<typeof schema>();
          for (const nm of [profile.name, opponent.name]) {
            const sameName = await db2
              .select({ id: schema.profiles.id })
              .from(schema.profiles)
              .where(and(eq(schema.profiles.name, nm), eq(schema.profiles.deleted, 0)));
            if (sameName.length > 1) {
              throw new Error(
                "Há mais de um jogador com o mesmo nome neste torneio antigo — fale com o dono do jogo para liberar a partida.",
              );
            }
          }
        }
        if (match.winner) {
          throw new Error("Esta fase do torneio já foi decidida.");
        }
        tournament = { id: t.id, stage: args.tournamentStage };
      }
      // G2 (v3.0) CONSENTIMENTO: criar sessão NOVA exige pareamento
      // válido e vigente — fila pública com os dois "matched" um com
      // o outro no mesmo modo, convite aceito dos dois, ou confronto
      // de torneio validado acima. Sem isso, informar o id de
      // qualquer um forçava partida (com aposta!) contra vítima
      // ausente. Sessão ativa já existente do par só é devolvida
      // (ela nasceu de um pareamento válido).
      const existingPair = await findActiveLiveSessionForPair(ctx, profile.id, opponent.id, args.mode);
      if (!existingPair && !tournament) {
        const db = ctx.db<typeof schema>();
        const queueRows = await db
          .select()
          .from(schema.matchmakingQueue)
          .where(inArray(schema.matchmakingQueue.profileId, [profile.id, opponent.id]));
        const mineQ = queueRows.find((r) => r.profileId === profile.id);
        const oppQ = queueRows.find((r) => r.profileId === opponent.id);
        const queueFreshAfter = Date.now() - 5 * 60_000;
        const queuePaired =
          mineQ?.status === "matched" &&
          oppQ?.status === "matched" &&
          mineQ.opponentProfileId === opponent.id &&
          oppQ.opponentProfileId === profile.id &&
          mineQ.mode === args.mode &&
          oppQ.mode === args.mode &&
          mineQ.updatedAt.getTime() > queueFreshAfter &&
          oppQ.updatedAt.getTime() > queueFreshAfter;
        let invitePaired = false;
        if (!queuePaired) {
          const invites = await db
            .select()
            .from(schema.gameInvites)
            .where(
              and(
                eq(schema.gameInvites.status, "accepted"),
                eq(schema.gameInvites.mode, args.mode),
                or(
                  and(
                    eq(schema.gameInvites.inviterProfileId, profile.id),
                    eq(schema.gameInvites.guestProfileId, opponent.id),
                  ),
                  and(
                    eq(schema.gameInvites.inviterProfileId, opponent.id),
                    eq(schema.gameInvites.guestProfileId, profile.id),
                  ),
                ),
              ),
            )
            .orderBy(desc(schema.gameInvites.id))
            .limit(1);
          invitePaired = !!invites[0] && invites[0].expiresAt > Date.now();
        }
        if (!queuePaired && !invitePaired) {
          await logSecurityEvent(
            ctx,
            profile.id,
            "partida_sem_consentimento",
            `ensureLiveSession contra o perfil ${opponent.id} sem fila/convite aceito válido — criação recusada.`,
          );
          throw new Error(
            "Esta partida não foi combinada: entre na fila online ou aceite um convite para jogar contra outro jogador.",
          );
        }
      }
      // A1: garantir esta sessão abandona outra sessão ativa de quem
      // chama (liquidada para quem ficou). O adversário não é
      // arrastado: se ele está em outra partida ativa e presente,
      // a criação é recusada em vez de fazê-lo abandonar sem querer;
      // se ele já saiu/sumiu daquela, ela liquida como abandono dele.
      const ensurePairKey = livePairKey(profile.id, opponent.id, args.mode);
      await settleOtherLiveSessions(ctx, profile.id, { exceptPairKey: ensurePairKey });
      for (const other of await findActiveLiveSessions(ctx, opponent.id)) {
        if (other.pairKey === ensurePairKey) continue;
        const otherState = parseLiveState(other);
        const oppSeat = liveSeatOf(other, opponent.id);
        if (other.status === "waiting" || liveSeatGoneAt(otherState, oppSeat, Date.now()) !== null) {
          await settleLiveSessionAsAbandonment(ctx, other, oppSeat);
        } else {
          throw new Error("O adversário já está em outra partida — aguarde ela terminar.");
        }
      }
      let row = await findActiveLiveSessionForPair(ctx, profile.id, opponent.id, args.mode);
      if (row && tournament) {
        // o par já tem uma sessão — só vale se for ESTA partida de
        // torneio; uma partida comum em andamento não vira torneio
        const st = parseLiveState(row);
        if (st.tournament?.id !== tournament.id || st.tournament?.stage !== tournament.stage) {
          throw new Error("Vocês já têm uma partida em andamento — termine ela antes da partida do torneio.");
        }
      }
      if (!row) {
        row = await createLiveSessionForPair(
          ctx,
          profile.id,
          opponent.id,
          args.mode,
          profile.id,
          undefined,
          tournament,
        );
      }
      if (!row) throw new Error("Não foi possível criar a partida ao vivo.");
      const enforced = await enforceLiveSession(ctx, row, Date.now());
      const state = enforced.state;
      const mySeat = liveSeatOf(enforced.row, profile.id);
      state.lastSeen[mySeat] = Date.now();
      if (state.leftAt[mySeat] > 0) state.leftAt[mySeat] = 0;
      const touched = await touchLiveSession(ctx, enforced.row, state);
      return { session: await liveSessionView(ctx, touched.row, touched.state, profile.id) };
    },
  }),

  adminUpsertItem: defineAction({
    description:
      "Admin: creates a new shop item or saves edits to an existing one (name, price, rarity, stats, ability, colors). Takes effect in the shop and in matches immediately.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(), item: shopItemSchema }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const data = JSON.stringify(args.item);
      const existing = await db
        .select()
        .from(schema.itemOverrides)
        .where(eq(schema.itemOverrides.itemId, args.item.id))
        .limit(1);
      if (existing[0]) {
        await db
          .update(schema.itemOverrides)
          .set({ data, removed: 0, updatedAt: new Date() })
          .where(eq(schema.itemOverrides.itemId, args.item.id));
      } else {
        await db
          .insert(schema.itemOverrides)
          .values({ itemId: args.item.id, data, removed: 0 });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminRemoveItem: defineAction({
    description:
      "Admin: removes an item from the shop (players who already own it keep it in their inventory).",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(), itemId: z.string().min(1).max(60) }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const existing = await db
        .select()
        .from(schema.itemOverrides)
        .where(eq(schema.itemOverrides.itemId, args.itemId))
        .limit(1);
      if (existing[0]) {
        await db
          .update(schema.itemOverrides)
          .set({ data: null, removed: 1, updatedAt: new Date() })
          .where(eq(schema.itemOverrides.itemId, args.itemId));
      } else {
        await db
          .insert(schema.itemOverrides)
          .values({ itemId: args.itemId, data: null, removed: 1 });
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminListProfiles: defineAction({
    description:
      "Admin: lists player profiles (newest first) with wallet, level and career stats for the admin panel. Optional query filters by name (case-insensitive substring, server-side); offset/limit paginate (default limit 100, max 500). Returns total (profiles matching the query, for pagination) and totals (real COUNT/SUM over ALL profiles, not just the page; coin/gem totals are zeroed for staff).",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      query: z.string().trim().max(60).optional(),
      offset: z.number().int().min(0).max(1000000).optional(),
      limit: z.number().int().min(1).max(500).optional() }),
    response: z.object({
      profiles: z.array(profileShape),
      total: z.number(),
      offset: z.number(),
      limit: z.number(),
      totals: z.object({
        profiles: z.number(),
        coins: z.number(),
        gems: z.number(),
        matches: z.number(),
        wins: z.number(),
      }),
    }),
    async handler(ctx, args) {
      const panelRole = await requireStaffOrOwner(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const limit = args.limit ?? 100;
      const offset = args.offset ?? 0;
      const q = (args.query ?? "").trim();
      // busca por nome no servidor (substring, sem diferenciar
      // maiúsculas; % e _ do texto são escapados, não viram curinga)
      const nameFilter = q
        ? sql`lower(${schema.profiles.name}) like ${"%" + q.toLowerCase().replace(/[%_\\]/g, "\\$&") + "%"} escape '\\'`
        : undefined;
      const countRows = await db
        .select({ n: sql<number>`count(*)` })
        .from(schema.profiles)
        .where(nameFilter);
      const total = Number(countRows[0]?.n ?? 0);
      // totais reais de TODOS os perfis (COUNT/SUM), não só da página
      const totalsRows = await db
        .select({
          profiles: sql<number>`count(*)`,
          coins: sql<number>`coalesce(sum(${schema.profiles.coins}), 0)`,
          gems: sql<number>`coalesce(sum(${schema.profiles.gems}), 0)`,
          matches: sql<number>`coalesce(sum(${schema.profiles.matches}), 0)`,
          wins: sql<number>`coalesce(sum(${schema.profiles.wins}), 0)`,
        })
        .from(schema.profiles);
      const t = totalsRows[0];
      const rows = await db
        .select()
        .from(schema.profiles)
        .where(nameFilter)
        .orderBy(desc(schema.profiles.id))
        .limit(limit)
        .offset(offset);
      const profiles = [];
      for (const r of rows) {
        const view = await toProfile(ctx, r);
        // Staff modera, não mexe em dinheiro: saldo não vai para ele.
        if (panelRole === "admin") {
          view.coins = 0;
          view.gems = 0;
        }
        profiles.push(view);
      }
      return {
        profiles,
        total,
        offset,
        limit,
        totals: {
          profiles: Number(t?.profiles ?? 0),
          // staff não vê dinheiro: totais de saldo zerados para ele
          coins: panelRole === "admin" ? 0 : Number(t?.coins ?? 0),
          gems: panelRole === "admin" ? 0 : Number(t?.gems ?? 0),
          matches: Number(t?.matches ?? 0),
          wins: Number(t?.wins ?? 0),
        },
      };
    },
  }),

  adminSetWallet: defineAction({
    description: "Admin: sets a profile's virtual coin and/or gem balance to exact values.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      profileId: z.number().int().positive(),
      coins: z.number().int().min(0).max(999999999).optional(),
      gems: z.number().int().min(0).max(999999999).optional(),
    }),
    response: z.object({ coins: z.number(), gems: z.number() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx, args.profileId, { allowBanned: true });
      const coins = args.coins ?? profile.coins;
      const gems = args.gems ?? profile.gems;
      await db
        .update(schema.profiles)
        .set({ coins, gems })
        .where(eq(schema.profiles.id, profile.id));
      if (coins !== profile.coins) {
        await addLedger(
          ctx,
          profile.id,
          coins - profile.coins,
          "Ajuste do Painel Admin (moedas)",
          coins,
          { currency: "coins" },
        );
      }
      // M4: a mudança só de gemas também passa pelo ledger.
      if (gems !== profile.gems) {
        await addLedger(
          ctx,
          profile.id,
          gems - profile.gems,
          "Ajuste do Painel Admin (diamantes)",
          gems,
          { currency: "gems" },
        );
      }
      // M1: auditoria — quem fez, em quem, valores antes/depois.
      await logAdminAction(
        ctx,
        args.callerProfileId,
        "adminSetWallet",
        profile.id,
        JSON.stringify({ antes: { coins: profile.coins, gems: profile.gems }, depois: { coins, gems } }),
      );
      ctx.invalidateQueries();
      return { coins, gems };
    },
  }),

  adminAdjustWallet: defineAction({
    description: "Admin: adds or removes virtual coins and/or gems on a profile (balance never goes below zero).",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      profileId: z.number().int().positive(),
      coinsDelta: z.number().int().min(-999999999).max(999999999),
      gemsDelta: z.number().int().min(-999999999).max(999999999),
    }),
    response: z.object({ coins: z.number(), gems: z.number() }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx, args.profileId, { allowBanned: true });
      const coins = Math.max(0, profile.coins + args.coinsDelta);
      const gems = Math.max(0, profile.gems + args.gemsDelta);
      await db
        .update(schema.profiles)
        .set({ coins, gems })
        .where(eq(schema.profiles.id, profile.id));
      if (coins !== profile.coins) {
        await addLedger(
          ctx,
          profile.id,
          coins - profile.coins,
          "Ajuste do Painel Admin (moedas)",
          coins,
          { currency: "coins" },
        );
      }
      // M4: o ajuste de gemas também passa pelo ledger.
      if (gems !== profile.gems) {
        await addLedger(
          ctx,
          profile.id,
          gems - profile.gems,
          "Ajuste do Painel Admin (diamantes)",
          gems,
          { currency: "gems" },
        );
      }
      // M1: auditoria — quem fez, em quem, deltas e valores antes/depois.
      await logAdminAction(
        ctx,
        args.callerProfileId,
        "adminAdjustWallet",
        profile.id,
        JSON.stringify({ deltas: { coins: args.coinsDelta, gems: args.gemsDelta }, antes: { coins: profile.coins, gems: profile.gems }, depois: { coins, gems } }),
      );
      ctx.invalidateQueries();
      return { coins, gems };
    },
  }),

  adminUpdateProfile: defineAction({
    description: "Admin: edits a profile's name, level, XP and career stats (wins, losses, matches, balls potted).",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      profileId: z.number().int().positive(),
      name: z.string().trim().min(2).max(18).optional(),
      level: z.number().int().min(1).max(999).optional(),
      xp: z.number().int().min(0).max(999999999).optional(),
      wins: z.number().int().min(0).max(999999999).optional(),
      losses: z.number().int().min(0).max(999999999).optional(),
      matches: z.number().int().min(0).max(999999999).optional(),
      ballsPotted: z.number().int().min(0).max(999999999).optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx, args.profileId, { allowBanned: true });
      const patch: Partial<ProfileRow> = {};
      if (args.name !== undefined) patch.name = args.name;
      if (args.level !== undefined) patch.level = args.level;
      if (args.xp !== undefined) patch.xp = args.xp;
      if (args.wins !== undefined) patch.wins = args.wins;
      if (args.losses !== undefined) patch.losses = args.losses;
      if (args.matches !== undefined) patch.matches = args.matches;
      if (args.ballsPotted !== undefined) patch.ballsPotted = args.ballsPotted;
      if (Object.keys(patch).length > 0) {
        await db
          .update(schema.profiles)
          .set(patch)
          .where(eq(schema.profiles.id, profile.id));
      }
      // M1: auditoria — quem fez, em quem, campos alterados.
      await logAdminAction(
        ctx,
        args.callerProfileId,
        "adminUpdateProfile",
        profile.id,
        JSON.stringify({ alterado: patch }),
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminGrantItem: defineAction({
    description: "Admin: gives a shop item to a profile's inventory for free.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      profileId: z.number().int().positive(),
      itemId: z.string().min(1).max(60),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx, args.profileId, { allowBanned: true });
      const def = await resolveItemDef(ctx, args.itemId);
      if (!def) throw new Error("Item desconhecido ou removido da loja.");
      const owned = await db
        .select()
        .from(schema.inventory)
        .where(
          and(
            eq(schema.inventory.profileId, profile.id),
            eq(schema.inventory.itemId, args.itemId),
          ),
        )
        .limit(1);
      if (!owned[0]) {
        await db
          .insert(schema.inventory)
          .values({ profileId: profile.id, itemId: args.itemId });
      }
      // M1: auditoria — quem concedeu qual item a quem.
      await logAdminAction(
        ctx,
        args.callerProfileId,
        "adminGrantItem",
        profile.id,
        JSON.stringify({ itemId: args.itemId, jaPossuia: owned.length > 0 }),
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminRevokeItem: defineAction({
    description: "Admin: takes an item out of a profile's inventory; if it was equipped, the starter item of that slot is equipped instead.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      profileId: z.number().int().positive(),
      itemId: z.string().min(1).max(60),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx, args.profileId, { allowBanned: true });
      await db
        .delete(schema.inventory)
        .where(
          and(
            eq(schema.inventory.profileId, profile.id),
            eq(schema.inventory.itemId, args.itemId),
          ),
        );
      const patch: Partial<ProfileRow> = {};
      if (profile.equippedCue === args.itemId) patch.equippedCue = "cue-classic";
      if (profile.equippedTable === args.itemId) patch.equippedTable = "table-blue";
      if (profile.equippedEffect === args.itemId) patch.equippedEffect = "fx-none";
      if (profile.equippedFrame === args.itemId) patch.equippedFrame = "frame-none";
      if (profile.equippedBalls === args.itemId) patch.equippedBalls = "balls-classic";
      if (profile.avatar === args.itemId.replace("avatar-", "") && args.itemId.startsWith("avatar-")) {
        patch.avatar = "astro";
      }
      if (Object.keys(patch).length > 0) {
        await db
          .update(schema.profiles)
          .set(patch)
          .where(eq(schema.profiles.id, profile.id));
      }
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminResetProfile: defineAction({
    description: "Admin: resets a profile to a fresh start — level 1, zeroed stats, starting coins, starter items only, missions and achievements cleared.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(), profileId: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      // M1: o dono não pode resetar a própria conta (nem a do dono).
      await assertNotOwnerTarget(ctx, args.callerProfileId, args.profileId);
      const db = ctx.db<typeof schema>();
      const profile = await loadProfile(ctx, args.profileId, { allowBanned: true });
      const startingCoins = await getSetting(ctx, "startingCoins");
      await db
        .update(schema.profiles)
        .set({
          level: 1,
          xp: 0,
          coins: startingCoins,
          gems: 0,
          adViews: 0,
          trialCueUntil: 0,
          wins: 0,
          losses: 0,
          matches: 0,
          ballsPotted: 0,
          lastDaily: "",
          equippedCue: "cue-classic",
          equippedTable: "table-blue",
          equippedEffect: "fx-none",
          equippedFrame: "frame-none",
          equippedBalls: "balls-classic",
          // M1: o reset zera também strikes/ban, aparelho, relógios de
          // taxa e janela de anúncios — senão o "recomeço" carrega a
          // punição e os limites da conta antiga.
          strikes: 0,
          bannedUntil: 0,
          bannedPermanent: 0,
          deviceId: "",
          lastMatchAt: 0,
          lastAdAt: 0,
          adWindowStart: 0,
          adsInWindow: 0,
        })
        .where(eq(schema.profiles.id, profile.id));
      await db
        .delete(schema.inventory)
        .where(eq(schema.inventory.profileId, profile.id));
      for (const itemId of STARTER_ITEMS) {
        await db.insert(schema.inventory).values({ profileId: profile.id, itemId });
      }
      await db
        .delete(schema.missionProgress)
        .where(eq(schema.missionProgress.profileId, profile.id));
      await db
        .delete(schema.achievements)
        .where(eq(schema.achievements.profileId, profile.id));
      await db
        .delete(schema.adClaims)
        .where(eq(schema.adClaims.profileId, profile.id));
      // Rank Global: a fresh start also leaves the season boards,
      // the medal case and any temporary prize items behind
      await db
        .delete(schema.seasonStats)
        .where(eq(schema.seasonStats.profileId, profile.id));
      await db
        .delete(schema.seasonRewards)
        .where(eq(schema.seasonRewards.profileId, profile.id));
      await db
        .delete(schema.tempItems)
        .where(eq(schema.tempItems.profileId, profile.id));
      await db
        .delete(schema.rouletteState)
        .where(eq(schema.rouletteState.profileId, profile.id));
      await db
        .delete(schema.cueFragments)
        .where(eq(schema.cueFragments.profileId, profile.id));
      await db
        .delete(schema.chestHistory)
        .where(eq(schema.chestHistory.profileId, profile.id));
      // M1: o reset zera também o passe, o histórico de partidas e
      // as sessões do alvo (o token guardado no aparelho morre).
      await db
        .delete(schema.passProgress)
        .where(eq(schema.passProgress.profileId, profile.id));
      await db
        .delete(schema.passClaims)
        .where(eq(schema.passClaims.profileId, profile.id));
      await db
        .delete(schema.matchHistory)
        .where(eq(schema.matchHistory.profileId, profile.id));
      await db
        .delete(schema.sessions)
        .where(eq(schema.sessions.profileId, profile.id));
      await db
        .delete(schema.appRewards)
        .where(eq(schema.appRewards.profileId, profile.id));
      await addLedger(ctx, profile.id, 0, "Perfil reiniciado pelo Painel Admin", startingCoins, {
        currency: "coins",
      });
      // M1: auditoria — quem resetou quem.
      await logAdminAction(
        ctx,
        args.callerProfileId,
        "adminResetProfile",
        profile.id,
        JSON.stringify({ nome: profile.name, nivelAntes: profile.level }),
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminDeleteProfile: defineAction({
    description: "Admin: permanently deletes a player profile and all of its game data.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(), profileId: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      await assertNotOwnerTarget(ctx, args.callerProfileId, args.profileId);
      const profile = await loadProfile(ctx, args.profileId, { allowBanned: true });
      await deleteProfileData(ctx, profile);
      await logAdminAction(
        ctx,
        args.callerProfileId,
        "adminDeleteProfile",
        profile.id,
        JSON.stringify({ nome: profile.name, nivel: profile.level }),
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminPreviewTestCleanup: defineAction({
    description:
      "Owner only: preview of the test-account cleanup — every account classified as keep (owner/Roberto/Mariele/admin role), clear test account (test name, level 1, zero matches) or doubtful (never auto-deleted). Nothing is deleted here.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({
      keep: z.array(z.object({ id: z.number(), name: z.string(), level: z.number(), wins: z.number(), matches: z.number() })),
      test: z.array(z.object({ id: z.number(), name: z.string(), level: z.number(), wins: z.number(), matches: z.number() })),
      doubtful: z.array(z.object({ id: z.number(), name: z.string(), level: z.number(), wins: z.number(), matches: z.number() })),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.profiles)
        .where(eq(schema.profiles.deleted, 0))
        .orderBy(schema.profiles.id)
        .limit(500);
      const out = { keep: [] as never[], test: [] as never[], doubtful: [] as never[] } as {
        keep: Array<{ id: number; name: string; level: number; wins: number; matches: number }>;
        test: Array<{ id: number; name: string; level: number; wins: number; matches: number }>;
        doubtful: Array<{ id: number; name: string; level: number; wins: number; matches: number }>;
      };
      for (const r of rows) {
        const cls = await classifyProfileForCleanup(ctx, r);
        const item = { id: r.id, name: r.name, level: r.level, wins: r.wins, matches: r.matches };
        if (cls === "manter") out.keep.push(item);
        else if (cls === "teste") out.test.push(item);
        else out.doubtful.push(item);
      }
      return out;
    },
  }),

  adminRunTestCleanup: defineAction({
    description:
      "Owner only: deletes ONLY the accounts the server classifies right now as clear test accounts (test name, level 1, zero matches/wins). Owner, Roberto, Mariele and admin-role accounts are never deleted; doubtful accounts stay. Returns what was deleted and what remains.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({
      deletedCount: z.number(),
      deletedNames: z.array(z.string()),
      keepNames: z.array(z.string()),
      doubtfulNames: z.array(z.string()),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.profiles)
        .where(eq(schema.profiles.deleted, 0))
        .orderBy(schema.profiles.id)
        .limit(500);
      const deletedNames: string[] = [];
      const keepNames: string[] = [];
      const doubtfulNames: string[] = [];
      for (const r of rows) {
        const cls = await classifyProfileForCleanup(ctx, r);
        if (cls === "teste") {
          await deleteProfileData(ctx, r);
          deletedNames.push(r.name);
        } else if (cls === "manter") keepNames.push(r.name);
        else doubtfulNames.push(r.name);
      }
      await logAdminAction(
        ctx, args.callerProfileId, "adminRunTestCleanup", null,
        JSON.stringify({ apagadas: deletedNames.length, nomes: deletedNames.slice(0, 100), mantidas: keepNames, duvidosas: doubtfulNames }),
      );
      ctx.invalidateQueries();
      return { deletedCount: deletedNames.length, deletedNames, keepNames, doubtfulNames };
    },
  }),

  adminGetSettings: defineAction({
    description: "Admin: returns the editable game economy settings (starting coins, daily reward, win reward, gems per level, Elite Pass price in gems and in BRL centavos) plus the owner's links (the Elite Pass payment link and the Assistir e Ganhar advertiser link), the AdMob IDs of the Assistir e Ganhar rewarded block (its own unit ID, separate from the roulette block; the App ID is the app's shared one), the Unity Ads IDs (Game ID and the 'BP_Rewarded_Android' rewarded placement ID — the second rewarded network) and the InfinitePay automatic-delivery configuration (handle, optional webhook and redirect URLs — never the API key).",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({
      startingCoins: z.number(),
      dailyReward: z.number(),
      winCoins: z.number(),
      levelUpGems: z.number(),
      elitePassGems: z.number(),
      elitePassBrl: z.number(),
      elitePassPayLink: z.string(),
      adLink: z.string(),
      admobAppId: z.string(),
      admobWatchUnitId: z.string(),
      admobWatchName: z.string(),
      unityGameId: z.string(),
      unityPlacementId: z.string(),
      infinitePayHandle: z.string(),
      infinitePayWebhookUrl: z.string(),
      infinitePayRedirectUrl: z.string(),
      passConfig: passConfigSchema,
      // Liga GG (Versão 2.66): as 8 divisões com pontos, bônus % e
      // prêmio de fim de temporada — o dono edita tudo no Admin.
      leagueConfig: leagueConfigSchema,
      // Loja Premium (Versão 2.91): VIP, Pacote Iniciante e Baú GG.
      premiumConfig: premiumConfigSchema,
      // Frases rápidas (Versão 2.93): catálogo editável da loja.
      quickPhrasesConfig: quickPhrasesConfigSchema,
      // Evento de Natal GG (Versão 2.72): janela, presente e missões.
      christmasConfig: christmasConfigSchema,
      // A4: avisa no Admin quando o ADMIN_EMAIL não está configurado
      // no ambiente (o dono vira o primeiro perfil criado — o Tiago
      // precisa setar a variável no Render).
      ownerEmailConfigured: z.boolean(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const ip = await getInfinitePayConfig(ctx);
      return {
        ...(await getAllSettings(ctx)),
        elitePassPayLink: await getLinkSetting(ctx, "elitePassPayLink"),
        adLink: await getLinkSetting(ctx, "adLink"),
        ...(await getWatchAdmob(ctx)),
        ...(await getUnityAds(ctx)),
        infinitePayHandle: ip.handle,
        infinitePayWebhookUrl: ip.webhookUrl,
        infinitePayRedirectUrl: ip.redirectUrl,
        passConfig: await getPassConfig(ctx),
        leagueConfig: await getLeagueConfig(ctx),
        premiumConfig: await getPremiumConfig(ctx),
        quickPhrasesConfig: await getQuickPhrasesConfig(ctx),
        christmasConfig: await getChristmasConfig(ctx),
        ownerEmailConfigured: ADMIN_EMAIL.length > 0,
      };
    },
  }),

  adminUpdateSettings: defineAction({
    description: "Admin: saves game economy settings, the owner's links (Elite Pass payment link, Assistir e Ganhar advertiser link), the AdMob unit ID/name of the Assistir e Ganhar rewarded block, the Unity Ads Game ID and rewarded placement ID, and the InfinitePay automatic-delivery configuration (handle, optional webhook and redirect URLs — the API key itself lives only in the hosting environment and is never saved here); they apply to new profiles, the daily reward and match rewards right away.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      startingCoins: z.number().int().min(0).max(1000000).optional(),
      dailyReward: z.number().int().min(0).max(1000000).optional(),
      winCoins: z.number().int().min(0).max(1000000).optional(),
      levelUpGems: z.number().int().min(0).max(10000).optional(),
      elitePassGems: z.number().int().min(0).max(100000).optional(),
      elitePassBrl: z.number().int().min(0).max(100000000).optional(),
      elitePassPayLink: z.string().max(500).optional(),
      adLink: z.string().max(500).optional(),
      admobWatchUnitId: admobUnitIdSchema.max(64).optional(),
      admobWatchName: z.string().min(1).max(80).optional(),
      unityGameId: unityGameIdSchema.optional(),
      unityPlacementId: unityPlacementIdSchema.max(80).optional(),
      infinitePayHandle: z
        .string()
        .max(80)
        .regex(/^[a-z0-9-]*$/, "A InfiniteTag usa só letras minúsculas, números e hífens.")
        .optional(),
      infinitePayWebhookUrl: z.string().max(500).optional(),
      infinitePayRedirectUrl: z.string().max(500).optional(),
    }),
    response: z.object({
      startingCoins: z.number(),
      dailyReward: z.number(),
      winCoins: z.number(),
      levelUpGems: z.number(),
      elitePassGems: z.number(),
      elitePassBrl: z.number(),
      elitePassPayLink: z.string(),
      adLink: z.string(),
      admobAppId: z.string(),
      admobWatchUnitId: z.string(),
      admobWatchName: z.string(),
      unityGameId: z.string(),
      unityPlacementId: z.string(),
      infinitePayHandle: z.string(),
      infinitePayWebhookUrl: z.string(),
      infinitePayRedirectUrl: z.string(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const entries: Array<[string, number | undefined]> = [
        ["startingCoins", args.startingCoins],
        ["dailyReward", args.dailyReward],
        ["winCoins", args.winCoins],
        ["levelUpGems", args.levelUpGems],
        ["elitePassGems", args.elitePassGems],
        ["elitePassBrl", args.elitePassBrl],
      ];
      for (const [key, value] of entries) {
        if (value === undefined) continue;
        const existing = await db
          .select()
          .from(schema.gameSettings)
          .where(eq(schema.gameSettings.key, key))
          .limit(1);
        if (existing[0]) {
          await db
            .update(schema.gameSettings)
            .set({ value: String(value) })
            .where(eq(schema.gameSettings.key, key));
        } else {
          await db.insert(schema.gameSettings).values({ key, value: String(value) });
        }
      }
      if (args.elitePassPayLink !== undefined) {
        assertHttpLink(args.elitePassPayLink, "link de pagamento do Passe de Elite");
        await setTextSetting(ctx, "elitePassPayLink", args.elitePassPayLink.trim());
      }
      if (args.adLink !== undefined) {
        assertHttpLink(args.adLink, "link dos anúncios");
        await setTextSetting(ctx, "adLink", args.adLink.trim());
      }
      if (args.admobWatchUnitId !== undefined) {
        await setTextSetting(ctx, "admobWatchUnitId", args.admobWatchUnitId.trim());
      }
      if (args.admobWatchName !== undefined) {
        await setTextSetting(ctx, "admobWatchName", args.admobWatchName.trim());
      }
      if (args.unityGameId !== undefined) {
        await setTextSetting(ctx, "unityGameId", args.unityGameId.trim());
      }
      if (args.unityPlacementId !== undefined) {
        await setTextSetting(ctx, "unityPlacementId", args.unityPlacementId.trim());
      }
      if (args.infinitePayHandle !== undefined) {
        await setTextSetting(ctx, "infinitePayHandle", args.infinitePayHandle.trim());
      }
      if (args.infinitePayWebhookUrl !== undefined) {
        assertHttpLink(args.infinitePayWebhookUrl, "URL do webhook da InfinitePay");
        await setTextSetting(ctx, "infinitePayWebhookUrl", args.infinitePayWebhookUrl.trim());
      }
      if (args.infinitePayRedirectUrl !== undefined) {
        assertHttpLink(args.infinitePayRedirectUrl, "URL de retorno da InfinitePay");
        await setTextSetting(ctx, "infinitePayRedirectUrl", args.infinitePayRedirectUrl.trim());
      }
      ctx.invalidateQueries();
      const ip = await getInfinitePayConfig(ctx);
      return {
        ...(await getAllSettings(ctx)),
        elitePassPayLink: await getLinkSetting(ctx, "elitePassPayLink"),
        adLink: await getLinkSetting(ctx, "adLink"),
        ...(await getWatchAdmob(ctx)),
        ...(await getUnityAds(ctx)),
        infinitePayHandle: ip.handle,
        infinitePayWebhookUrl: ip.webhookUrl,
        infinitePayRedirectUrl: ip.redirectUrl,
      };
    },
  }),

  // ------------------------------------------------- admin: recarga (R$) --
  adminGetRechargePacks: defineAction({
    description:
      "Admin: returns the real-money recharge packs currently on sale (BRL prices in centavos), as edited in the Painel Admin or the built-in defaults.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({ packs: z.array(rechargePackSchema) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      return { packs: await getRechargePacks(ctx) };
    },
  }),

  adminSaveRechargePacks: defineAction({
    description:
      "Admin: replaces the real-money recharge packs on sale; the new prices apply in the Área de Recarga immediately.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(), packs: z.array(rechargePackSchema).min(1).max(24) }),
    response: z.object({ packs: z.array(rechargePackSchema) }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const ids = new Set(args.packs.map((p) => p.id));
      if (ids.size !== args.packs.length) {
        throw new Error("Dois pacotes com o mesmo id — corrija antes de salvar.");
      }
      for (const p of args.packs) {
        if (p.payLink) assertHttpLink(p.payLink, `link de pagamento do pacote ${p.id}`);
      }
      await setTextSetting(ctx, "rechargePacks", JSON.stringify(args.packs));
      ctx.invalidateQueries();
      return { packs: await getRechargePacks(ctx) };
    },
  }),

  // Versão 2.41: the owner's own InfinitePay payment links, sent by him in
  // chat on 2026-12-07 — one per BRL pack and one for the Elite Pass.
  // They are the exact same values the Painel Admin (Recarga tab) saves:
  // each pack's payLink plus the "elitePassPayLink" setting. Prices and
  // amounts are NOT touched here — only the links are (re)written.
  applyOwnerPaymentLinks: defineAction({
    description:
      "Applies the owner's InfinitePay payment links to the recharge packs and the Elite Pass (the same values the Painel Admin Recarga tab edits), without changing any price or amount.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({
      packs: z.array(rechargePackSchema),
      elitePassPayLink: z.string(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const linksByPackId: Record<string, string> = {
        "brl-gemas-60":
          "https://link.infinitepay.io/tiago-guilherme-467/VC0yLTItUg-ILfqtUGPox-2,90",
        "brl-gemas-320":
          "https://link.infinitepay.io/tiago-guilherme-467/VC1DLTItUg-2iabu25Ujz-19,90",
        "brl-gemas-800":
          "https://link.infinitepay.io/tiago-guilherme-467/VC1DLTItUg-j7qFlOjTYE-39,90",
        "brl-gemas-2200":
          "https://link.infinitepay.io/tiago-guilherme-467/VC1DLTItUg-IyP7iM4aVM-69,90",
        "brl-moedas-12000":
          "https://link.infinitepay.io/tiago-guilherme-467/VC05LTItUg-ipeJKKfnVH-9,90",
        "brl-moedas-70000":
          "https://link.infinitepay.io/tiago-guilherme-467/VC1DLTItUg-i69D1W4qNT-29,90",
      };
      const eliteLink =
        "https://link.infinitepay.io/tiago-guilherme-467/VC1DLTItUg-r4cLs4uiZK-24,90";
      const packs = await getRechargePacks(ctx);
      const next = packs.map((p) => {
        const link = linksByPackId[p.id];
        return link ? { ...p, payLink: link } : p;
      });
      for (const p of next) {
        if (p.payLink) assertHttpLink(p.payLink, `link de pagamento do pacote ${p.id}`);
      }
      assertHttpLink(eliteLink, "link de pagamento do Passe de Elite");
      await setTextSetting(ctx, "rechargePacks", JSON.stringify(next));
      await setTextSetting(ctx, "elitePassPayLink", eliteLink);
      ctx.invalidateQueries();
      return {
        packs: await getRechargePacks(ctx),
        elitePassPayLink: await getLinkSetting(ctx, "elitePassPayLink"),
      };
    },
  }),

  adminListOrders: defineAction({
    description:
      "Admin: lists the most recent real-money recharge orders with player name, amount in BRL centavos, payment status and whether the order runs on the automatic InfinitePay checkout (autoCheckout) or on a manual payment link.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({
      orders: z.array(
        z.object({
          id: z.number(),
          profileId: z.number(),
          profileName: z.string(),
          kind: z.string(),
          title: z.string(),
          amountCents: z.number(),
          gems: z.number(),
          coins: z.number(),
          status: z.string(),
          autoCheckout: z.boolean(),
          captureMethod: z.string(),
          createdAt: z.number(),
        }),
      ),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.purchaseOrders)
        .orderBy(desc(schema.purchaseOrders.id))
        .limit(60);
      const out = [];
      for (const o of rows) {
        const prof = await db
          .select()
          .from(schema.profiles)
          .where(eq(schema.profiles.id, o.profileId))
          .limit(1);
        out.push({
          id: o.id,
          profileId: o.profileId,
          profileName: prof[0]?.name ?? `Perfil ${o.profileId}`,
          kind: o.kind,
          title: o.title,
          amountCents: o.amountCents,
          gems: o.gems,
          coins: o.coins,
          status: o.status,
          autoCheckout: o.orderNsu.length > 0,
          captureMethod: o.captureMethod,
          createdAt: o.createdAt.getTime(),
        });
      }
      return { orders: out };
    },
  }),

  adminConfirmOrder: defineAction({
    description:
      "Admin: marks a recharge order as paid and credits what it bought (diamantes, moedas or the Elite Pass). Manual fallback — with the InfinitePay API connected, paid orders credit automatically via payment_check and this stays as the owner's override for manual-link orders.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(), orderId: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.purchaseOrders)
        .where(eq(schema.purchaseOrders.id, args.orderId))
        .limit(1);
      const order = rows[0];
      if (!order) throw new Error("Pedido não encontrado.");
      if (order.status === "pago") throw new Error("Este pedido já foi confirmado e creditado.");
      if (order.status === "cancelado") throw new Error("Este pedido está cancelado.");
      // Same atomic claim + credit the automatic InfinitePay path uses:
      // only the single call that flips aguardando_pagamento → pago may
      // credit, so a double tap (or two admin devices, or a manual
      // confirm racing the automatic one) never credits an order twice.
      await creditPaidOrder(ctx, order);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminCancelOrder: defineAction({
    description: "Admin: cancels a recharge order that is still awaiting payment (nothing was credited).",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(), orderId: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.purchaseOrders)
        .where(eq(schema.purchaseOrders.id, args.orderId))
        .limit(1);
      const order = rows[0];
      if (!order) throw new Error("Pedido não encontrado.");
      if (order.status !== "aguardando_pagamento") {
        throw new Error("Só pedidos aguardando pagamento podem ser cancelados.");
      }
      const cancelled = await db
        .update(schema.purchaseOrders)
        .set({ status: "cancelado" })
        .where(
          and(
            eq(schema.purchaseOrders.id, order.id),
            eq(schema.purchaseOrders.status, "aguardando_pagamento"),
          ),
        )
        .returning({ id: schema.purchaseOrders.id });
      if (cancelled.length === 0) throw new Error("Este pedido já foi confirmado ou cancelado.");
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  // ------------------------------------------------- Fragmentos (v3.2) --
  getFragments: defineAction({
    description:
      "Fragmentos de tacos (v3.2): saldo, meta, conversão e posse dos 9 tacos exclusivos de fragmentos do jogador. Só leitura — fragmento só nasce no servidor (roleta, vitória online, baú, missões/evento).",
    request: z.object({ profileId: z.number().int().positive(), sessionToken: z.string().min(8).max(128).optional() }),
    response: z.object({
      cues: z.array(z.object({
        cueId: z.string(), required: z.number(), active: z.boolean(),
        dupCoins: z.number(), amount: z.number(), owned: z.boolean(), canForge: z.boolean(),
      })),
    }),
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      return fragmentsState(ctx, profile.id);
    },
  }),

  forgeCue: defineAction({
    description:
      "Fragmentos de tacos (v3.2): forja um taco exclusivo debitando os fragmentos atomicamente no servidor — entrega uma vez só, corrida não duplica, sobra converte em moedas. Sem saldo ou já possuindo, recusa sem cobrar nada.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      cueId: z.string().min(1).max(60),
    }),
    response: z.object({
      cueId: z.string(), convertedCoins: z.number(), coins: z.number(), remaining: z.number(),
    }),
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      await enforceBan(ctx, profile);
      const result = await forgeFragmentCue(ctx, profile.id, args.cueId);
      ctx.invalidateQueries();
      return result;
    },
  }),

  adminGetFragments: defineAction({
    description:
      "Admin (dono): config dos Fragmentos de Tacos — meta/conversão/participação de cada taco, drop de vitória online (taxa e quantidade) e fragmento de missão. Staff não acessa.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: fragmentsConfigSchema,
    async handler(ctx, args): Promise<FragmentsConfig> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      return getFragmentsConfig(ctx);
    },
  }),

  adminUpdateFragments: defineAction({
    description:
      "Admin (dono): salva a config dos Fragmentos de Tacos — vale na hora para forja, drop online, missões, roleta e baú. Staff não acessa.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      config: fragmentsConfigSchema }),
    response: fragmentsConfigSchema,
    async handler(ctx, args): Promise<FragmentsConfig> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const ids = args.config.cues.map((c) => c.cueId);
      if (new Set(ids).size !== ids.length || !FRAGMENT_CUE_IDS.every((id) => ids.includes(id as never))) {
        throw new Error("A config precisa dos 9 tacos de fragmentos, um de cada.");
      }
      if (args.config.onlineDrop.min > args.config.onlineDrop.max) {
        throw new Error("A quantidade mínima do drop não pode ser maior que a máxima.");
      }
      await setTextSetting(ctx, "fragmentsConfig", JSON.stringify(args.config));
      ctx.invalidateQueries();
      return getFragmentsConfig(ctx);
    },
  }),

  // ------------------------------------- Avisos + Baú drop (dono) --
  getHomeNotices: defineAction({
    description:
      "Avisos globais + Baú drop: avisos do dono ainda no ar que o jogador não fechou e baús drop flutuantes que ele ainda não pegou (com quantidade sobrando). Leitura leve para o polling curto da home/lobby; em partida o cliente nem chama — aparece ao voltar ao lobby.",
    request: z.object({ profileId: z.number().int().positive(), sessionToken: z.string().min(8).max(128).optional() }),
    response: z.object({
      broadcasts: z.array(broadcastViewSchema),
      drops: z.array(chestDropViewSchema),
      serverNow: z.number(),
    }),
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      return homeNotices(ctx, profile.id);
    },
  }),

  dismissBroadcast: defineAction({
    description:
      "Aviso global: o jogador fecha o painel e não vê esse aviso de novo (dispensa gravada no servidor, vale em qualquer aparelho). Fechar duas vezes não dá erro.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      broadcastId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      const db = ctx.db<typeof schema>();
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      await db.insert(schema.broadcastDismissals).values({
        broadcastId: args.broadcastId, profileId: profile.id, dismissedAt: Date.now(),
      }).onConflictDoNothing();
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  claimChestDrop: defineAction({
    description:
      "Baú drop flutuante: resgata o prêmio uma única vez por jogador — reserva atômica da quantidade, claim único no servidor, expirado/encerrado/esgotado recusado sem creditar nada. O prêmio (moedas, diamantes, item, fragmentos, dias de VIP, frase ou Baú GG guardado) é entregue na hora pelos mesmos helpers dos outros prêmios; item/frase repetidos convertem em moeda.",
    request: z.object({
      profileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128).optional(),
      dropId: z.number().int().positive(),
    }),
    response: dropClaimResultSchema,
    async handler(ctx, args) {
      await requireSession(ctx, args.profileId, args.sessionToken);
      const profile = await loadProfile(ctx, args.profileId);
      await enforceBan(ctx, profile);
      const result = await claimChestDrop(ctx, profile, args.dropId);
      ctx.invalidateQueries();
      return result;
    },
  }),

  adminGetNotices: defineAction({
    description:
      "Admin (dono): avisos e baús drop recentes com contadores — quantos fecharam cada aviso e quantos resgataram cada baú, quem está no ar, expirado ou encerrado. Staff não acessa.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({
      broadcasts: z.array(broadcastViewSchema.extend({
        endedAt: z.number(), dismissedCount: z.number(),
      })),
      drops: z.array(chestDropViewSchema.extend({ endedAt: z.number() })),
      serverNow: z.number(),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const broadcastRows = await db.select().from(schema.broadcasts)
        .orderBy(desc(schema.broadcasts.id)).limit(20);
      const dismissals = broadcastRows.length
        ? await db.select({ broadcastId: schema.broadcastDismissals.broadcastId })
            .from(schema.broadcastDismissals)
            .where(inArray(schema.broadcastDismissals.broadcastId, broadcastRows.map((b) => b.id)))
        : [];
      const dismissedBy = new Map<number, number>();
      for (const d of dismissals) dismissedBy.set(d.broadcastId, (dismissedBy.get(d.broadcastId) ?? 0) + 1);
      const dropRows = await db.select().from(schema.chestDrops)
        .orderBy(desc(schema.chestDrops.id)).limit(20);
      return {
        broadcasts: broadcastRows.map((b) => ({
          ...broadcastView(b), endedAt: b.endedAt, dismissedCount: dismissedBy.get(b.id) ?? 0,
        })),
        drops: dropRows.map((d) => ({ ...chestDropView(d), endedAt: d.endedAt })),
        serverNow: Date.now(),
      };
    },
  }),

  adminSendBroadcast: defineAction({
    description:
      "Admin (dono): envia o painel de aviso global — título, mensagem e duração em minutos. Aparece para todos que estão online (polling da home) e para quem entrar depois, até expirar ou o dono encerrar. Staff não envia.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
      title: z.string().trim().min(1).max(80),
      message: z.string().trim().min(1).max(600),
      durationMinutes: z.number().int().min(1).max(10080),
    }),
    response: broadcastViewSchema,
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      const rows = await db.insert(schema.broadcasts).values({
        title: args.title, message: args.message,
        createdBy: args.callerProfileId, createdAt: now,
        expiresAt: now + args.durationMinutes * 60000, endedAt: 0,
      }).returning();
      await logAdminAction(ctx, args.callerProfileId, "aviso_global", null,
        `Aviso "${args.title}" por ${args.durationMinutes} min`);
      ctx.invalidateQueries();
      return broadcastView(rows[0]!);
    },
  }),

  adminEndBroadcast: defineAction({
    description:
      "Admin (dono): encerra um aviso global antes do prazo — some da tela de todo mundo no próximo polling. Staff não acessa.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
      broadcastId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      await db.update(schema.broadcasts).set({ endedAt: Date.now() })
        .where(and(eq(schema.broadcasts.id, args.broadcastId), eq(schema.broadcasts.endedAt, 0)));
      await logAdminAction(ctx, args.callerProfileId, "aviso_global_encerrar", null,
        `Aviso #${args.broadcastId} encerrado`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminCreateChestDrop: defineAction({
    description:
      "Admin (dono): solta o baú drop flutuante — prêmio (moedas, diamantes, item do catálogo, fragmentos de um taco, dias de VIP, frase rápida ou Baú GG guardado), quantidade total de baús (0 = ilimitado) e tempo no ar em minutos. Um resgate por jogador; acabou a quantidade, some para todos. Staff não acessa.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
      rewardKind: dropRewardKindSchema,
      rewardAmount: z.number().int().min(0).max(10000000),
      rewardItemId: z.string().trim().max(60).default(""),
      totalQuantity: z.number().int().min(0).max(1000000),
      durationMinutes: z.number().int().min(1).max(10080),
    }),
    response: chestDropViewSchema,
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      await assertDropReward(ctx, args.rewardKind, args.rewardAmount, args.rewardItemId);
      const db = ctx.db<typeof schema>();
      const now = Date.now();
      const rows = await db.insert(schema.chestDrops).values({
        rewardKind: args.rewardKind,
        rewardAmount: args.rewardKind === "item" || args.rewardKind === "phrase" ? 1 : args.rewardAmount,
        rewardItemId: args.rewardItemId,
        totalQuantity: args.totalQuantity,
        claimedCount: 0,
        createdBy: args.callerProfileId,
        createdAt: now,
        expiresAt: now + args.durationMinutes * 60000,
        endedAt: 0,
      }).returning();
      await logAdminAction(ctx, args.callerProfileId, "bau_drop", null,
        `Baú drop ${args.rewardKind} x${args.rewardAmount} ${args.rewardItemId} qtd=${args.totalQuantity === 0 ? "ilimitado" : args.totalQuantity} por ${args.durationMinutes} min`);
      ctx.invalidateQueries();
      return chestDropView(rows[0]!);
    },
  }),

  adminEndChestDrop: defineAction({
    description:
      "Admin (dono): encerra um baú drop antes do prazo — some da tela de todo mundo e nenhum resgate novo passa. Quem já pegou fica com o prêmio. Staff não acessa.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
      dropId: z.number().int().positive(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      await db.update(schema.chestDrops).set({ endedAt: Date.now() })
        .where(and(eq(schema.chestDrops.id, args.dropId), eq(schema.chestDrops.endedAt, 0)));
      await logAdminAction(ctx, args.callerProfileId, "bau_drop_encerrar", null,
        `Baú drop #${args.dropId} encerrado`);
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminGetRoulette: defineAction({
    description:
      "Admin: returns the Roleta de Prêmios configuration — the prize table (kind, amount, chance percentage and color per segment), the roulette advertiser link and the AdMob IDs (App ID and the 'Roleta Premiada' rewarded unit ID) — for editing in the Painel Admin.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: rouletteConfigSchema,
    async handler(ctx, args): Promise<RouletteConfig> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      return getRouletteConfig(ctx);
    },
  }),

  adminUpdateRoulette: defineAction({
    description:
      "Admin: saves the Roleta de Prêmios configuration — every prize's kind, amount, chance percentage and color, the roulette advertiser link and the AdMob IDs (App ID and rewarded unit ID for the 'Roleta Premiada' block). Applies instantly to the wheel, the draw and the ads. Prize ids must be unique and at least one chance must be above zero.",
    request: rouletteConfigSchema.extend({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: rouletteConfigSchema,
    async handler(ctx, args): Promise<RouletteConfig> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const ids = new Set(args.prizes.map((p) => p.id));
      if (ids.size !== args.prizes.length) {
        throw new Error("Cada prêmio da roleta precisa de um id diferente.");
      }
      if (!args.prizes.some((p) => p.chance > 0)) {
        throw new Error("Pelo menos um prêmio precisa ter chance maior que zero.");
      }
      for (const prize of args.prizes) {
        if (prize.kind === "fragment") {
          const cueIds = prize.cueIds ?? [];
          if (cueIds.length === 0) {
            throw new Error("O prêmio de fragmento precisa de pelo menos um taco selecionado.");
          }
          if (!cueIds.every((id) => FRAGMENT_CUE_IDS.includes(id))) {
            throw new Error("Taco de fragmento desconhecido no prêmio da roleta.");
          }
        }
      }
      if (args.adLink.trim()) assertHttpLink(args.adLink, "link dos anúncios da roleta");
      const config: RouletteConfig = {
        prizes: args.prizes as RoulettePrize[],
        adLink: args.adLink.trim(),
        admobAppId: args.admobAppId?.trim() || ADMOB_APP_ID,
        admobRewardedUnitId: args.admobRewardedUnitId?.trim() || ADMOB_REWARDED_UNIT_ID,
        admobRewardedName: args.admobRewardedName?.trim() || ADMOB_REWARDED_NAME,
      };
      await setTextSetting(ctx, "rouletteConfig", JSON.stringify(config));
      ctx.invalidateQueries();
      return config;
    },
  }),

  adminAntiXitSimulations: defineAction({
    description:
      "Admin: runs the GG AntiXit invasion simulation battery — synthetic cheat payloads (impossible ball counts, out-of-range shot parameters, rate-limit probes, risk-signal scoring) judged by the pure AntiXit rules. Read-only: nothing is recorded, paid or blocked in real data.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({
      passed: z.number(),
      total: z.number(),
      results: z.array(
        z.object({
          name: z.string(),
          expected: z.string(),
          blocked: z.boolean(),
          ok: z.boolean(),
          detail: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      // Each case feeds a synthetic attack (or an honest control) to
      // the SAME pure rules the live guards call, and checks the
      // verdict matches the expected behaviour. No database writes:
      // the battery proves the rules still bite after any refactor.
      const now = Date.now();
      const cases: Array<{
        name: string;
        expected: string;
        run: () => { blocked: boolean; detail: string };
      }> = [
        {
          name: "9 Ball com 15 bolas encaçapadas",
          expected: "bloquear",
          run: () => {
            const v = validateMatchRequest({ mode: "9ball", ballsPotted: 15, difficulty: "medio", won: true });
            return { blocked: !v.ok, detail: v.reasons.join(", ") || "sem motivos" };
          },
        },
        {
          name: "Vitória no 9 Ball com 0 bolas encaçapadas",
          expected: "bloquear",
          run: () => {
            const v = validateMatchRequest({ mode: "9ball", ballsPotted: 0, difficulty: "medio", won: true });
            return { blocked: !v.ok, detail: v.reasons.join(", ") || "sem motivos" };
          },
        },
        {
          name: "Vitória no 8 Ball com 9 bolas (o jogador só encaçapa 8: 7 do grupo + a 8)",
          expected: "bloquear",
          run: () => {
            const v = validateMatchRequest({ mode: "8ball", ballsPotted: 9, difficulty: "medio", won: true });
            return { blocked: !v.ok, detail: v.reasons.join(", ") || "sem motivos" };
          },
        },
        {
          name: "Derrota no 9 Ball com 9 bolas (quem encaçapa a 9 vence)",
          expected: "bloquear",
          run: () => {
            const v = validateMatchRequest({ mode: "9ball", ballsPotted: 9, difficulty: "medio", won: false });
            return { blocked: !v.ok, detail: v.reasons.join(", ") || "sem motivos" };
          },
        },
        {
          name: "Vitória honesta de 8 Ball com 8 bolas (7 do grupo + a 8)",
          expected: "liberar",
          run: () => {
            const v = validateMatchRequest({ mode: "8ball", ballsPotted: 8, difficulty: "medio", won: true });
            return { blocked: !v.ok, detail: v.ok ? "payload plausível" : v.reasons.join(", ") };
          },
        },
        {
          name: "Vitória honesta de 8 Ball com 0 bolas (adversário encaçapou a 8 antes da hora)",
          expected: "liberar",
          run: () => {
            const v = validateMatchRequest({ mode: "8ball", ballsPotted: 0, difficulty: "medio", won: true });
            return { blocked: !v.ok, detail: v.ok ? "payload plausível" : v.reasons.join(", ") };
          },
        },
        {
          name: "8 Ball com 16 bolas encaçapadas",
          expected: "bloquear",
          run: () => {
            const v = validateMatchRequest({ mode: "8ball", ballsPotted: 16, difficulty: "medio", won: true });
            return { blocked: !v.ok, detail: v.reasons.join(", ") || "sem motivos" };
          },
        },
        {
          name: "Partida honesta de 8 Ball (7 bolas, vitória)",
          expected: "liberar",
          run: () => {
            const v = validateMatchRequest({ mode: "8ball", ballsPotted: 7, difficulty: "medio", won: true });
            return { blocked: !v.ok, detail: v.ok ? "payload plausível" : v.reasons.join(", ") };
          },
        },
        {
          name: "Tacada com força 1.5 (acima do máximo do motor)",
          expected: "bloquear",
          run: () => {
            const v = evaluateShot({ angle: 1.2, power: 1.5, spinX: 0, spinY: 0 });
            return { blocked: !v.ok, detail: v.reasons.join(", ") || "sem motivos" };
          },
        },
        {
          name: "Tacada com efeito 3.0 (acima de qualquer habilidade)",
          expected: "bloquear",
          run: () => {
            const v = evaluateShot({ angle: 1.2, power: 0.5, spinX: 3, spinY: 0 });
            return { blocked: !v.ok, detail: v.reasons.join(", ") || "sem motivos" };
          },
        },
        {
          // Versão 2.48 (falso positivo do AntiXit, 08/12/2026): ângulo
          // negativo NÃO é impossível — é a mesma direção de 5,78 rad.
          // O motor acumula a mira sem normalizar, então -0,5 rad é
          // tacada honesta. O que continua impossível é ângulo não-finito.
          name: "Tacada com ângulo -0,5 rad (direção válida, normalizada)",
          expected: "liberar",
          run: () => {
            const v = evaluateShot({ angle: -0.5, power: 0.5, spinX: 0, spinY: 0 });
            return { blocked: !v.ok, detail: v.ok ? "ângulo normalizado para [0, 2π)" : v.reasons.join(", ") };
          },
        },
        {
          name: "Tacada com ângulo NaN (não-finito)",
          expected: "bloquear",
          run: () => {
            const v = evaluateShot({ angle: NaN, power: 0.5, spinX: 0, spinY: 0 });
            return { blocked: !v.ok, detail: v.reasons.join(", ") || "sem motivos" };
          },
        },
        {
          // Versão 2.48: efeito 1,3 é legítimo (pad ±1 × stat Efeito
          // até ~1,3); o teto ao vivo é 1,85 (Chama Tripla trava em 1,8).
          name: "Tacada com efeito 1,3 (Efeito alto, dentro do teto ao vivo)",
          expected: "liberar",
          run: () => {
            const v = evaluateShot({ angle: 1.2, power: 0.5, spinX: 1.3, spinY: 0 }, { maxSpin: 1.85 });
            return { blocked: !v.ok, detail: v.ok ? "efeito dentro do teto ao vivo" : v.reasons.join(", ") };
          },
        },
        {
          name: "Tacada honesta (força 0.8, efeito moderado)",
          expected: "liberar",
          run: () => {
            const v = evaluateShot({ angle: 2.4, power: 0.8, spinX: 0.4, spinY: -0.6 });
            return { blocked: !v.ok, detail: v.ok ? "parâmetros dentro do motor" : v.reasons.join(", ") };
          },
        },
        {
          name: "Segunda partida 5s depois da anterior (mínimo 20s)",
          expected: "bloquear",
          run: () => {
            const limited = isRateLimited(now - 5_000, now, ANTIXIT_LIMITS.matchMinIntervalMs);
            return { blocked: limited, detail: limited ? "intervalo mínimo não cumprido" : "intervalo aceito" };
          },
        },
        {
          name: "Anúncio 1s depois do anterior (mínimo 5s)",
          expected: "bloquear",
          run: () => {
            const limited = isRateLimited(now - 1_000, now, ANTIXIT_LIMITS.adMinIntervalMs);
            return { blocked: limited, detail: limited ? "intervalo mínimo não cumprido" : "intervalo aceito" };
          },
        },
        {
          name: "Sinais combinados de fraude (payload + recompensa repetida)",
          expected: "risco alto",
          run: () => {
            const r = scoreSignals(["invalid_payload", "impossible_ball_count", "repeated_reward"]);
            return {
              blocked: r.level === "high",
              detail: `risco ${r.score}/100 · ${r.level} · ${r.action}`,
            };
          },
        },
      ];
      const results = cases.map((c) => {
        const r = c.run();
        const expectBlocked = c.expected !== "liberar";
        return {
          name: c.name,
          expected: c.expected,
          blocked: r.blocked,
          ok: r.blocked === expectBlocked,
          detail: r.detail,
        };
      });
      return {
        passed: results.filter((r) => r.ok).length,
        total: results.length,
        results,
      };
    },
  }),

  adminSecurityEvents: defineAction({
    description:
      "Admin: returns the GG AntiXit V2 security log — every blocked cheat attempt (scripted match farming, concurrent record replay, ad spam, replayed tournament bonuses, fake champion claims) with its risk score, newest first.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({
      total: z.number(),
      events: z.array(
        z.object({
          id: z.number(),
          profileId: z.number().nullable(),
          profileName: z.string(),
          kind: z.string(),
          detail: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      await requireStaffOrOwner(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const all = await db.select().from(schema.securityEvents);
      const rows = await db
        .select()
        .from(schema.securityEvents)
        .orderBy(desc(schema.securityEvents.id))
        .limit(60);
      const events = [];
      for (const r of rows) {
        let profileName = "—";
        if (r.profileId !== null) {
          const p = await db
            .select()
            .from(schema.profiles)
            .where(eq(schema.profiles.id, r.profileId))
            .limit(1);
          profileName = p[0]?.name ?? `Perfil ${r.profileId} (removido)`;
        }
        events.push({
          id: r.id,
          profileId: r.profileId,
          profileName,
          kind: r.kind,
          detail: r.detail,
          createdAt: r.createdAt.toISOString(),
        });
      }
      return { total: all.length, events };
    },
  }),

  // M1 — leitura da trilha de auditoria do Admin: quem fez o quê, em
  // quem, com quais valores e quando. A tabela nunca é apagada por
  // reset/delete de perfil.
  adminListAuditLog: defineAction({
    description:
      "Admin: lists the Admin audit trail (who did what to whom, with values and timestamps) — newest first.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128),
      pin: z.string().min(4).max(8).optional(),
      limit: z.number().int().min(1).max(200).optional(),
    }),
    response: z.object({
      total: z.number(),
      entries: z.array(
        z.object({
          id: z.number(),
          adminProfileId: z.number(),
          action: z.string(),
          targetProfileId: z.number().nullable(),
          detail: z.string(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      const panelRole = await requireStaffOrOwner(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.adminAuditLog)
        .orderBy(desc(schema.adminAuditLog.id))
        .limit(args.limit ?? 100);
      const total = await db
        .select({ count: sql<number>`count(*)` })
        .from(schema.adminAuditLog);
      return {
        total: Number(total[0]?.count ?? rows.length),
        entries: rows.map((r) => ({
          id: r.id,
          adminProfileId: r.adminProfileId,
          action: r.action,
          targetProfileId: r.targetProfileId,
          // v4.9: staff não vê detalhe financeiro (carteira/salário)
          detail:
            panelRole === "owner"
              ? r.detail
              : maskAuditDetailForStaff(r.action, r.detail),
          createdAt: r.createdAt.toISOString(),
        })),
      };
    },
  }),

  // --------------------------------------------- cargos / equipe (v2.77) --
  // O dono dá/tirar o cargo de admin (staff com painel limitado) e
  // define o salário mensal em diamantes. Só o dono — staff chamando
  // estas ações pela API é negado em requireAdmin.
  adminGetTeam: defineAction({
    description:
      "Owner only: lists the admin team (staff role holders) with role grant date, last monthly diamond salary and next salary date, plus the current salary amount.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({
      salaryGems: z.number(),
      team: z.array(z.object({
        profileId: z.number(),
        name: z.string(),
        avatar: z.string(),
        photoUrl: z.string(),
        level: z.number(),
        roleGrantedAt: z.number(),
        lastSalaryAt: z.number().nullable(),
        lastSalaryAmount: z.number().nullable(),
        nextSalaryAt: z.number(),
      })),
    }),
    async handler(ctx, args) {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.profiles)
        .where(and(eq(schema.profiles.role, "admin"), eq(schema.profiles.deleted, 0)))
        .orderBy(schema.profiles.id);
      const now = new Date();
      const team = [];
      for (const r of rows) {
        const last = await lastAdminSalary(ctx, r.id);
        team.push({
          profileId: r.id,
          name: r.name,
          avatar: r.avatar,
          photoUrl: await photoUrlFor(ctx, r),
          level: r.level,
          roleGrantedAt: r.roleGrantedAt ?? 0,
          lastSalaryAt: last?.at ?? null,
          lastSalaryAmount: last?.amount ?? null,
          nextSalaryAt: await nextAdminSalaryAt(ctx, r, now),
        });
      }
      return { salaryGems: await adminSalaryAmount(ctx), team };
    },
  }),

  adminSetRole: defineAction({
    description:
      "Owner only: grants or removes the admin (staff) role of a player. Staff get the limited moderation panel and the monthly diamond salary from the next 1st of the month.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      profileId: z.number().int().positive(),
      role: z.enum(["player", "admin"]) }),
    response: z.object({ ok: z.literal(true), role: z.enum(["player", "admin"]) }),
    async handler(ctx, args): Promise<{ ok: true; role: "player" | "admin" }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      if (args.profileId === args.callerProfileId) {
        throw new Error("Você já é o dono — não precisa de cargo.");
      }
      if (await isOwnerProfile(ctx, args.profileId)) {
        throw new Error("A conta do dono não recebe cargo — ela já manda em tudo.");
      }
      const target = await loadProfile(ctx, args.profileId, { allowBanned: true });
      const db = ctx.db<typeof schema>();
      await db.update(schema.profiles)
        .set({
          role: args.role,
          roleGrantedAt: args.role === "admin" ? Date.now() : 0,
        })
        .where(eq(schema.profiles.id, target.id));
      await logAdminAction(
        ctx, args.callerProfileId, "adminSetRole", target.id,
        JSON.stringify({ jogador: target.name, cargo: args.role }),
      );
      ctx.invalidateQueries();
      return { ok: true, role: args.role };
    },
  }),

  adminSetAdminSalary: defineAction({
    description:
      "Owner only: sets the monthly diamond salary paid automatically to each admin (staff) on the 1st of the month. Applies to the next payments.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      salaryGems: z.number().int().min(0).max(100000) }),
    response: z.object({ ok: z.literal(true), salaryGems: z.number() }),
    async handler(ctx, args): Promise<{ ok: true; salaryGems: number }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      await setTextSetting(ctx, ADMIN_SALARY_KEY, String(args.salaryGems));
      await logAdminAction(
        ctx, args.callerProfileId, "adminSetAdminSalary", null,
        JSON.stringify({ salarioDiamantes: args.salaryGems }),
      );
      ctx.invalidateQueries();
      return { ok: true, salaryGems: args.salaryGems };
    },
  }),

  // ------------------------------------------- PIN de segurança (Admin) --
  // Versão 2.47: o Painel Admin pede um PIN toda vez que abre, além de
  // dono + sessão válida. O PIN é validado no servidor (hash SHA-256 em
  // game_settings, chave admin_pin_hash); enquanto o PIN for o de
  // fábrica, o dono só consegue trocar o PIN (ver requireAdmin) —
  // informando o PIN atual + sessão válida, sem ficar trancado fora.
  adminVerifyPin: defineAction({
    description:
      "Admin: verifies the Admin Panel security PIN (owner + valid session + correct PIN). Called every time the Admin Panel opens; a wrong PIN is logged in the AntiXit log and the panel stays closed.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().regex(/^\d{4,8}$/, "O PIN precisa ter de 4 a 8 dígitos.") }),
    response: z.object({
      ok: z.literal(true),
      pinIsDefault: z.boolean(),
      mustChangePin: z.boolean(),
    }),
    async handler(ctx, args) {
      await requireOwnerSession(ctx, args.callerProfileId, args.sessionToken);
      // M2: a verificação do PIN na abertura do Admin também conta
      // tentativas (5 erros = bloqueio de 15 min).
      if (!(await verifyAdminPinLimited(ctx, args.callerProfileId, args.pin))) {
        await logSecurityEvent(
          ctx,
          args.callerProfileId,
          "admin_pin_errado",
          "PIN de segurança incorreto ao abrir o Painel Admin.",
        );
        throw new Error("PIN incorreto — tente de novo.");
      }
      // PIN de fábrica: a tela abre direto na troca de PIN — as
      // outras ações de dono ficam bloqueadas no servidor até trocar.
      const pinIsDefault = await adminPinIsDefault(ctx);
      return { ok: true as const, pinIsDefault, mustChangePin: pinIsDefault };
    },
  }),

  adminChangePin: defineAction({
    description:
      "Admin: changes the Admin Panel security PIN — requires the current PIN plus owner + valid session. The new PIN (4–8 digits) is stored only as a SHA-256 hash.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().regex(/^\d{4,8}$/, "O PIN atual precisa ter de 4 a 8 dígitos."),
      newPin: z.string().regex(/^\d{4,8}$/, "O novo PIN precisa ter de 4 a 8 dígitos.") }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args) {
      // allowDefaultPin: trocar o PIN é a saída do bloqueio — vale
      // com sessão do dono + PIN atual, mesmo sendo o de fábrica.
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin, {
        allowDefaultPin: true,
      });
      if (hashAdminPin(args.newPin) === hashAdminPin(DEFAULT_ADMIN_PIN)) {
        throw new Error("Escolha um PIN diferente do PIN de fábrica.");
      }
      await setTextSetting(ctx, ADMIN_PIN_KEY, hashAdminPin(args.newPin));
      return { ok: true as const };
    },
  }),

  // ------------------------------------------------- banimento (Admin) --
  // Versão 2.47: o dono bane/desbane manualmente e lê o histórico de
  // punições. Banir apaga as sessões do perfil (o token guardado no
  // aparelho morre) e o loadProfile passa a recusar login e ações com
  // "Conta banida". O dono nunca pode ser banido (nem por ele mesmo).
  adminBanProfile: defineAction({
    description:
      "Admin: bans a profile manually — temporary (default 7 days) or permanent — with a reason. A banned profile cannot log in or perform actions until the ban expires or the Admin unbans it.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      profileId: z.number().int().positive(),
      type: z.enum(["temporario", "permanente"]),
      reason: z.string().trim().min(3).max(200),
      days: z.number().int().min(1).max(365).optional(),
    }),
    response: z.object({ ok: z.literal(true), type: z.string(), bannedUntil: z.number() }),
    async handler(ctx, args): Promise<{ ok: true; type: string; bannedUntil: number }> {
      await requireStaffOrOwner(ctx, args.callerProfileId, args.sessionToken, args.pin);
      if (args.profileId === args.callerProfileId) {
        throw new Error("Você não pode banir a sua própria conta.");
      }
      if (await isOwnerProfile(ctx, args.profileId)) {
        throw new Error("A conta do dono não pode ser banida.");
      }
      // Staff não bane outro admin — só o dono mexe na equipe.
      if (
        (await profileRole(ctx, args.profileId)) === "admin" &&
        !(await isOwnerProfile(ctx, args.callerProfileId))
      ) {
        throw new Error("Só o dono pode banir um admin da equipe.");
      }
      const target = await loadProfile(ctx, args.profileId, { allowBanned: true });
      const type: PunishmentType =
        args.type === "permanente" ? "ban_permanente" : "ban_temporario";
      const expiresAt =
        type === "ban_temporario"
          ? Date.now() + (args.days ?? 7) * 24 * 60 * 60 * 1000
          : 0;
      await applyPunishment(
        ctx, target.id, type, `Ban manual: ${args.reason}`,
        JSON.stringify({ acao: "adminBanProfile", tipo: args.type, dias: args.days ?? 7 }),
        "admin", expiresAt,
      );
      await logAdminAction(
        ctx,
        args.callerProfileId,
        "adminBanProfile",
        target.id,
        JSON.stringify({ tipo: args.type, dias: args.days ?? 7, motivo: args.reason }),
      );
      await logSecurityEvent(
        ctx, target.id, "ban_manual",
        `Admin baniu o perfil ${target.id} (${target.name}): ${type === "ban_permanente" ? "permanente" : `temporário por ${args.days ?? 7} dias`} — ${args.reason}`,
      );
      ctx.invalidateQueries();
      return { ok: true, type, bannedUntil: expiresAt };
    },
  }),

  adminUnbanProfile: defineAction({
    description:
      "Admin: lifts a profile's ban (temporary or permanent). Strikes are reset; the ban history stays recorded, so a new infraction after an unban still counts as reoffending.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      profileId: z.number().int().positive(),
      reason: z.string().trim().min(3).max(200).optional(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      await requireStaffOrOwner(ctx, args.callerProfileId, args.sessionToken, args.pin);
      // v4.9: mesma trava de alvo do adminBanProfile — staff não
      // desbane outro admin (nem a si mesmo, nem o dono); só o dono
      // mexe na equipe.
      if (args.profileId === args.callerProfileId) {
        throw new Error("Você não pode desbanir a sua própria conta.");
      }
      if (await isOwnerProfile(ctx, args.profileId)) {
        throw new Error("A conta do dono não pode ser alvo desta ação.");
      }
      if (
        (await profileRole(ctx, args.profileId)) === "admin" &&
        !(await isOwnerProfile(ctx, args.callerProfileId))
      ) {
        throw new Error("Só o dono pode desbanir um admin da equipe.");
      }
      const db = ctx.db<typeof schema>();
      const target = await loadProfile(ctx, args.profileId, { allowBanned: true });
      await db
        .update(schema.profiles)
        .set({ bannedUntil: 0, bannedPermanent: 0, strikes: 0 })
        .where(eq(schema.profiles.id, target.id));
      await db
        .update(schema.punishments)
        .set({ active: 0 })
        .where(
          and(
            eq(schema.punishments.profileId, target.id),
            eq(schema.punishments.active, 1),
          ),
        );
      await logAdminAction(
        ctx,
        args.callerProfileId,
        "adminUnbanProfile",
        target.id,
        JSON.stringify({ motivo: args.reason ?? "" }),
      );
      await logSecurityEvent(
        ctx, target.id, "desban_manual",
        `Admin desbaniu o perfil ${target.id} (${target.name})${args.reason ? ` — ${args.reason}` : ""}.`,
      );
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  adminListPunishments: defineAction({
    description:
      "Admin: lists punishments (strikes and bans) — all of them, or one player's history when profileId is given — newest first, with the player's name and whether the ban is still active.",
    request: z.object({
      callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional(),
      profileId: z.number().int().positive().optional(),
      limit: z.number().int().min(1).max(100).optional(),
    }),
    response: z.object({
      total: z.number(),
      punishments: z.array(
        z.object({
          id: z.number(),
          profileId: z.number(),
          profileName: z.string(),
          type: z.string(),
          reason: z.string(),
          evidence: z.string(),
          appliedBy: z.string(),
          active: z.number(),
          expiresAt: z.number(),
          createdAt: z.string(),
        }),
      ),
    }),
    async handler(ctx, args) {
      await requireStaffOrOwner(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const db = ctx.db<typeof schema>();
      const all = await db
        .select()
        .from(schema.punishments)
        .orderBy(desc(schema.punishments.id));
      const filtered = args.profileId
        ? all.filter((r) => r.profileId === args.profileId)
        : all;
      const limit = args.limit ?? 60;
      const rows = filtered.slice(0, limit);
      const punishments = [];
      for (const r of rows) {
        const p = await db
          .select()
          .from(schema.profiles)
          .where(eq(schema.profiles.id, r.profileId))
          .limit(1);
        punishments.push({
          id: r.id,
          profileId: r.profileId,
          profileName: p[0]?.name ?? `Perfil ${r.profileId} (removido)`,
          type: r.type,
          reason: r.reason,
          evidence: r.evidence,
          appliedBy: r.appliedBy,
          active: r.active,
          expiresAt: r.expiresAt,
          createdAt: r.createdAt.toISOString(),
        });
      }
      return { total: filtered.length, punishments };
    },
  }),

  // ------------------------------------------------------------ supabase --
  // Versão 2.39: the owner's Supabase project is configured (URL +
  // publishable key in server/src/supabase.ts) and its Postgres schema is
  // prepared (supabase/migrations). This action is the Admin panel's live
  // status: it pings the project with the publishable key and reports
  // whether the hosting environment already carries DATABASE_URL. The
  // connection string itself is never returned — only whether it exists.
  getSupabaseStatus: defineAction({
    description:
      "Admin: live Supabase integration status — project URL and publishable key, Auth/REST health checks against the owner's project, the active database mode (local until the hosting environment provides DATABASE_URL) and the prepared Postgres migration info.",
    request: z.object({ callerProfileId: z.number().int().positive(),
      sessionToken: z.string().min(8).max(128), pin: z.string().min(4).max(8).optional() }),
    response: z.object({
      mode: z.enum(["local", "supabase"]),
      supabaseUrl: z.string(),
      publishableKey: z.string(),
      authOk: z.boolean(),
      authStatus: z.number(),
      restReachable: z.boolean(),
      restStatus: z.number(),
      databaseUrlConfigured: z.boolean(),
      serviceRoleConfigured: z.boolean(),
      postgresMigrationFile: z.string(),
      postgresTables: z.number(),
      checkedAt: z.string(),
    }),
    privileged: [Privileged.readDatabaseEnv],
    async handler(ctx, args): Promise<{
      mode: "local" | "supabase";
      supabaseUrl: string;
      publishableKey: string;
      authOk: boolean;
      authStatus: number;
      restReachable: boolean;
      restStatus: number;
      databaseUrlConfigured: boolean;
      serviceRoleConfigured: boolean;
      postgresMigrationFile: string;
      postgresTables: number;
      checkedAt: string;
    }> {
      await requireAdmin(ctx, args.callerProfileId, args.sessionToken, args.pin);
      const health = await checkSupabaseHealth();
      // Booleans only: whether the hosting environment carries the
      // variables — the connection string itself never leaves the host.
      const env = await ctx.executePrivileged(Privileged.readDatabaseEnv, {});
      return {
        mode: env.databaseUrlConfigured ? "supabase" : "local",
        supabaseUrl: SUPABASE_URL,
        publishableKey: SUPABASE_PUBLISHABLE_KEY,
        authOk: health.authOk,
        authStatus: health.authStatus,
        restReachable: health.restReachable,
        restStatus: health.restStatus,
        databaseUrlConfigured: env.databaseUrlConfigured,
        serviceRoleConfigured: env.serviceRoleConfigured,
        postgresMigrationFile: POSTGRES_MIGRATION_FILE,
        postgresTables: POSTGRES_TABLE_COUNT,
        checkedAt: new Date().toISOString(),
      };
    },
  }),
} satisfies ActionsModule;
