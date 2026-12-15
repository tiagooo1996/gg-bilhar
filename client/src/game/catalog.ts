// GG Bilhar — client catalog: shop items, missions, achievements, avatars and
// clearly-labeled demo data (ranking rivals, tournament opponents).

import {
  Crown,
  Medal,
  Shield,
  Sparkles,
  Trophy,
  type LucideIcon,
} from "lucide-react";
// Pente fino B-V5: rosto desenhado por avatar (Raposa não é esquilo,
// Astronauta não é foguete) — componentes com as props do ícone.
import {
  AstroArt,
  CatArt,
  DragonArt,
  FoxArt,
  LionArt,
  QueenArt,
  RobotArt,
  SharkArt,
  SkullArt,
} from "./AvatarArt";
import type { FrameArtKind } from "./ShopArt";

export type Rarity = "comum" | "raro" | "epico" | "lendario";

export type SkinRank = "S" | "A" | "B" | "C";

export const RANK_COLORS: Record<SkinRank, string> = {
  S: "#f5c542",
  A: "#e879f9",
  B: "#38bdf8",
  C: "#4ade80",
};

/** Rank de exibição de um item: o rank próprio da pele, quando ela tem
 * um; senão o rank da raridade — lendário S, épico A, raro B, comum C.
 * Assim TODOS os itens da loja mostram o mesmo selo de letra de rank
 * no canto do card (antes o selo só aparecia nas skins que tinham rank,
 * e tacos, mesas, bolas, avatares, efeitos e molduras ficavam sem). */
export const RANK_FOR_RARITY: Record<Rarity, SkinRank> = {
  lendario: "S",
  epico: "A",
  raro: "B",
  comum: "C",
};

export function rankOf(item: ShopItem): SkinRank {
  return item.rank ?? RANK_FOR_RARITY[item.rarity];
}

// ------------------------------------------------------- cue stats/skills --
// Every cue and cue skin has its own stat block (each one strong at one
// thing, weak at another — none is unbeatable) and one ACTIVE ability the
// player fires from a button beside the power bar during a match. Stats
// feed the engine: Precisão lengthens the target guide, Força scales the
// shot's top speed, Efeito scales spin strength, Controle slows spin
// decay, Sorte powers the Aipo's luck shot.
export interface CueStats {
  precisao: number;
  forca: number;
  efeito: number;
  controle: number;
  sorte?: number;
}

export type AbilityKind =
  | "mira-firme"
  | "tacada-ouro"
  | "mira-neon"
  | "efeito-perfeito"
  | "corte-luz"
  | "assinatura-ouro"
  | "furia-dragao"
  | "chama-tripla"
  | "sorte-aipo"
  // v3.2: Fênix — segunda chance na bola 8 (1x por partida)
  | "renascimento-fenix";

export interface CueAbility {
  kind: AbilityKind;
  name: string;
  desc: string;
  uses: number; // uses per match
  cooldownSec: number; // recharge between activations
  durationSec?: number; // timed aim aids (Mira Neon, Corte de Luz, Assinatura)
  powerMult?: number; // next-shot power multiplier (Tacada de Ouro, Fúria)
  spinMult?: number; // next-shot spin multiplier (Chama Tripla)
  color: string; // accent colour of the ability button / in-match flash
}

// distinctive 3D silhouette built on the in-match cue, one per special
// skin, so the equipped skin is recognisable on the table — not just a tint
export type CueShape =
  | "trident"
  | "glove"
  | "umbrella"
  | "rocket"
  | "racket"
  | "celery"
  | "saber"
  | "pen"
  | "dragon"
  | "ice"
  | "prism"
  // Coleção Elemental (Versão 2.11): one silhouette per element, built
  // procedurally in the preview and in the match from the owner's
  // reference sheets — flames/lava, ice crystals, lightning, and so on
  | "inferno"
  | "frostbite"
  | "thunder"
  | "phantom"
  | "dragonking"
  | "phoenix"
  | "divine"
  | "venom"
  // Versão 2.29: the owner's real 3D model (the skull baseball bat GLB
  // he rendered and sent) as the Venom's in-match cue — see models.ts
  | "skullbat"
  // Versão 2.30 (Passe Dragon): the owner's Gohan staff GLB as the paid
  // pass cue's in-match model — same loader path as the skull bat
  | "gohanstaff"
  | "bloodmoon"
  | "arcane"
  | "ocean"
  | "diamond"
  // Evento de Natal (Versão 2.72): chifres de rena + nariz vermelho
  // na ponta do cabo da skin exclusiva das missões
  | "reindeer"
  // Versão 2.74: três tacos personalizados pedidos pelo dono — a
  // vassoura de verdade, o foguete espacial (diferente da skin
  // Foguete amarela) e a katana com tsuba dourada
  | "broom"
  | "rocketship"
  | "katana"
  // Versão 2.74: o modelo EXATO que o dono mandou (alabarda black
  // anime com asa de morcego e runas vermelhas, GLB dele) — asa para
  // cima na partida e na loja, com fogo na lâmina (models.ts)
  | "blackanime"
  // v3.2: tacos de fragmentos — arte aprovada como textura (fragmentCue.ts)
  | "fragmento";

/** Procedural surface design painted onto the 3D cue's shaft and butt
 * (see cueArt.ts) so the in-match cue carries the SAME artwork as its
 * reference render — engraved gold filigree, dragon scales, red flames,
 * neon circuits, lava cracks, crystal facets and so on — instead of a
 * flat colour wash. One design per cue/skin, matched to the reference
 * images in todos-os-tacos-gg-bilhar.zip and the elemental sheets. */
export type CueDesign =
  | "wood"
  | "carbon-pro"
  | "gold-engraved"
  | "silver-engraved"
  | "red-flames"
  | "neon-circuit"
  | "crystal"
  | "legend"
  | "elite"
  | "trident-regal"
  | "dragon-scales"
  | "pen-gold"
  | "saber-energy"
  | "rocket-art"
  | "glove-art"
  | "umbrella-art"
  | "racket-art"
  | "celery-art"
  | "lava"
  | "ice-crystal"
  | "lightning"
  | "phantom-art"
  | "dragonking-art"
  | "phoenix-art"
  | "divine-art"
  | "venom-art"
  // Passe Dragon free cue: light wood shaft, dark-teal butt with orange
  // stars and gold bands, from the owner's render
  | "dragon-stars"
  | "bloodmoon-art"
  | "arcane-art"
  | "ocean-art"
  | "diamond-art"
  | "ice-eternal"
  // Novos tacos (lote 2026-12-08): aurora boreal e eclipse dourado
  | "aurora-art"
  | "eclipse-art"
  // Taco Prisma: cristal prismático que refrata a luz em ciano e violeta
  // (o Taco de Cristal fica com o "crystal" azul-elétrico — os dois
  // usavam o mesmo design e as mesmas cores, e eram idênticos na loja)
  | "prism-art"
  // Evento de Natal (Versão 2.72): vermelho/verde/ouro com flocos de neve
  | "christmas-art"
  // Versão 2.74: madeira e palha da vassoura, painéis do foguete
  // espacial e ondas de aço da katana
  | "broom-art"
  | "rocketship-art"
  | "katana-art"
  // v3.0 (Lote D): set GG combinando, degrau raro e Carnaval
  | "coroa-gg-art"
  | "madeira-nobre-art"
  | "carnaval-art";

/** The 12 elemental skins share the generic glow-effect pipeline in the
 * engine (trail, strike burst, contact sparks and pocket explosion all in
 * the skin's own glow colour), on top of their own 3D silhouette. */
export const ELEMENTAL_SHAPES: CueShape[] = [
  "inferno",
  "frostbite",
  "thunder",
  "phantom",
  "dragonking",
  "phoenix",
  "divine",
  "venom",
  // Versão 2.29: the Venom's real-model shape rides the same generic
  // glow pipeline (contact sparks and pocket burst in its toxic green)
  // — the bespoke emblem branch in buildCue is never reached for it,
  // since buildCue diverts to the owner's GLB model first
  "skullbat",
  // Versão 2.74: a alabarda black anime do dono rides o mesmo pipeline
  // de brilho (faíscas e explosão na caçapa em laranja de fogo)
  "blackanime",
  // Passe Dragon: the Gohan staff model cue rides the same pipeline —
  // its sparks and pocket bursts come out in electric Dragon blue
  "gohanstaff",
  "bloodmoon",
  "arcane",
  "ocean",
  "diamond",
];

export interface ShopItem {
  id: string;
  name: string;
  category: "tacos" | "mesas" | "avatares" | "efeitos" | "molduras" | "peles" | "bolas" | "fotos";
  rarity: Rarity;
  price: number;
  blurb: string;
  // Fotos do jogo (Versão 2.59): travadas — não estão à venda (sem
  // preço, sem botão de comprar) e escolher uma como foto de perfil
  // é grátis. O servidor é a autoridade: buyItem recusa e equipItem
  // permite equipar sem possuir. Um override do Admin nunca destrava
  // (ver applyCatalogSync e resolveItemDef no servidor).
  locked?: boolean;
  // Fotos com requisito (Versão 2.60): o desbloqueio é decidido no
  // servidor, nunca no cliente — o cliente só mostra o requisito.
  // unlockOnlineWins: vitórias ONLINE para liberar (vitória contra a
  // IA não conta); staffOnly: só moderador/staff; ownerOnly: só o dono.
  unlockOnlineWins?: number;
  staffOnly?: boolean;
  ownerOnly?: boolean;
  // cues and cue skins only: stat block + active ability
  stats?: CueStats;
  ability?: CueAbility;
  // cue skins ("Skins"): rank letter, gem pricing and unlock source
  rank?: SkinRank;
  currency?: "gems";
  eventOnly?: boolean;
  rewardOnly?: boolean;
  passOnly?: boolean;
  // v3.2: taco exclusivo de fragmentos — nunca vendável por moedas/
  // diamantes, só forjando com fragmentos (servidor é a autoridade;
  // fragmentCost é o custo padrão de exibição, o Admin pode mudar).
  fragmentOnly?: boolean;
  fragmentCost?: number;
  // visual keys used by the 3D scene / previews
  cueColors?: { shaft: string; wrap: string; tip: string };
  // emissive glow color for the in-match 3D cue (neon / energy skins), so
  // the equipped cue is unmistakable on the table, not just a tint change
  cueGlow?: string;
  // distinctive 3D silhouette built on the in-match cue (the Tridente
  // Flamejante gets a real three-pronged trident head on its butt end, the
  // Luva de Boxe a real glove, and so on — see CueShape)
  cueShape?: CueShape;
  // procedural surface artwork painted on the 3D cue (see CueDesign)
  cueDesign?: CueDesign;
  felt?: string;
  rail?: string;
  avatarKey?: string;
  fxColor?: string;
  frameCss?: string;
  // moldura com coroa (ex.: Moldura Dourada da Coroa): o AvatarBadge
  // desenha uma coroinha dourada sobre o anel quando equipada
  crown?: boolean;
  // conjuntos de bolas (categoria "bolas"): mapa de cores 1–15 usado
  // pelo engine e pelos pratos/placas; ballDisc é a cor do disco do
  // número (branco no clássico/neon, dourado no conjunto dourado)
  ballColors?: Record<number, string>;
  ballDisc?: string;
  // conjunto neon (ex.: Bolas Neon): as bolas brilham com a própria cor
  // no preview da loja — sem isso o Neon parecia idêntico ao Clássico
  ballGlow?: boolean;
  // Evento de Natal (Versão 2.72): selo "Natal" no card da loja e
  // guirlanda desenhada na moldura; feltPattern pinta o feltro
  // natalino (guirlanda + neve) da Mesa Natalina no engine/preview
  christmas?: boolean;
  // v3.0 (Lote D): item do Evento de Carnaval GG — selo/venda só
  // durante o evento de tema "carnaval" do Admin → Evento (o
  // servidor recusa a compra fora da janela, como o Natal).
  carnival?: boolean;
  feltPattern?: "natal" | "gg" | "verde-ouro" | "azul-diamante" | "vermelha-fogo";
  // Pente fino B-A5: arte própria da moldura (anel de gemas, medalha,
  // neon...) desenhada em ShopArt.tsx — a UI usa no card/detalhe/
  // perfil; frameCss continua sendo a cor da borda simples (placa).
  frameArt?: FrameArtKind;
  // Passe Dragon display models: the owner's medal / gem-frame GLBs,
  // shown as a real 3D still in the item preview (see models.ts)
  modelKey?: "saiyanicon" | "gemframe";
}

export const RARITY_COLORS: Record<Rarity, string> = {
  comum: "#9aa3b2",
  raro: "#38bdf8",
  epico: "#c084fc",
  lendario: "#f5c542",
};

export const RARITY_LABELS: Record<Rarity, string> = {
  comum: "Comum",
  raro: "Raro",
  epico: "Épico",
  lendario: "Lendário",
};

export const SHOP_ITEMS: ShopItem[] = [
  // tacos
  { id: "cue-classic", name: "Taco Clássico de Madeira", category: "tacos", rarity: "comum", price: 0, blurb: "O taco de todo dia: madeira clara, pegada firme.", cueColors: { shaft: "#c89b62", wrap: "#5b3a1e", tip: "#3b82f6" }, cueGlow: "#f5c542", cueDesign: "wood",
    stats: { precisao: 70, forca: 70, efeito: 60, controle: 70 },
    ability: { kind: "mira-firme", name: "Mira Firme", desc: "Próxima tacada com a linha de mira estendida além da primeira bola.", uses: 1, cooldownSec: 12, color: "#e9d5ff" } },
  { id: "cue-pro-black", name: "Taco Profissional Preto", category: "tacos", rarity: "raro", price: 1200, blurb: "Acabamento fosco preto com detalhes em aço.", cueColors: { shaft: "#23242a", wrap: "#0c0c10", tip: "#e5e7eb" }, cueGlow: "#38bdf8", cueDesign: "carbon-pro",
    stats: { precisao: 78, forca: 76, efeito: 66, controle: 80 },
    ability: { kind: "mira-firme", name: "Mira Firme", desc: "Próxima tacada com a linha de mira estendida além da primeira bola.", uses: 2, cooldownSec: 12, color: "#e9d5ff" } },
  { id: "cue-neon", name: "Taco Roxo Neon", category: "tacos", rarity: "epico", price: 4000, blurb: "Negro metálico com circuitos de neon roxo vivos.", cueColors: { shaft: "#160b2a", wrap: "#0a0614", tip: "#e9d5ff" }, cueGlow: "#a855f7", cueDesign: "neon-circuit",
    stats: { precisao: 92, forca: 75, efeito: 88, controle: 90 },
    ability: { kind: "mira-neon", name: "Mira Neon", desc: "Mostra a trajetória completa da tacada por 8 segundos.", uses: 2, cooldownSec: 18, durationSec: 8, color: "#a855f7" } },
  { id: "cue-gold", name: "Taco Dourado da Coroa", category: "tacos", rarity: "epico", price: 8000, blurb: "Ouro maciço entalhado, aura roxa e faíscas douradas.", cueColors: { shaft: "#e3aa2e", wrap: "#c1911f", tip: "#1c1a17" }, cueGlow: "#a855f7", cueDesign: "gold-engraved",
    stats: { precisao: 85, forca: 95, efeito: 80, controle: 85 },
    ability: { kind: "tacada-ouro", name: "Tacada de Ouro", desc: "+30% de força na próxima tacada, sem perder precisão.", uses: 1, cooldownSec: 20, powerMult: 1.3, color: "#f5c542" } },
  { id: "cue-crystal", name: "Taco de Cristal", category: "tacos", rarity: "lendario", price: 2800, currency: "gems", blurb: "Cristal facetado com raios azuis elétricos por dentro.", cueColors: { shaft: "#eafcff", wrap: "#cfeef7", tip: "#ffffff" }, cueGlow: "#38bdf8", cueShape: "prism", cueDesign: "crystal",
    stats: { precisao: 88, forca: 70, efeito: 95, controle: 92 },
    ability: { kind: "efeito-perfeito", name: "Efeito Perfeito", desc: "Efeito máximo na próxima tacada, sem desvio lateral.", uses: 2, cooldownSec: 15, color: "#22d3ee" } },
  { id: "cue-legend", name: "Taco Lendário GG", category: "tacos", rarity: "lendario", price: 4200, currency: "gems", blurb: "Forjado para campeões: preto, ouro e violeta.", cueColors: { shaft: "#171021", wrap: "#f5c542", tip: "#f5c542" }, cueGlow: "#f5c542", cueDesign: "legend",
    stats: { precisao: 90, forca: 88, efeito: 85, controle: 90 },
    ability: { kind: "tacada-ouro", name: "Tacada de Ouro", desc: "+30% de força na próxima tacada, sem perder precisão.", uses: 1, cooldownSec: 20, powerMult: 1.3, color: "#f5c542" } },
  { id: "cue-silver", name: "Taco Prata", category: "tacos", rarity: "raro", price: 2500, blurb: "Prata polida com entalhes em espiral, painéis negros e brilho roxo.", cueColors: { shaft: "#d7dbe0", wrap: "#17181d", tip: "#e5e7eb" }, cueGlow: "#a855f7", cueDesign: "silver-engraved",
    stats: { precisao: 91, forca: 72, efeito: 76, controle: 89 },
    ability: { kind: "mira-firme", name: "Foco de Prata", desc: "Próxima tacada com a linha de mira estendida além da primeira bola.", uses: 2, cooldownSec: 12, color: "#d7dbe0" } },
  { id: "cue-red", name: "Taco Vermelho Chamas", category: "tacos", rarity: "epico", price: 5000, blurb: "Corpo negro com chamas vermelhas vivas pintadas de ponta a ponta.", cueColors: { shaft: "#171114", wrap: "#0d0a0c", tip: "#3b82f6" }, cueGlow: "#ef4444", cueDesign: "red-flames",
    stats: { precisao: 76, forca: 93, efeito: 84, controle: 74 },
    ability: { kind: "chama-tripla", name: "Chama Vermelha", desc: "Próxima tacada com efeito triplo e rastro de chamas vermelhas.", uses: 2, cooldownSec: 15, spinMult: 3, color: "#ef4444" } },
  // Lote 2026-12-08: dois tacos novos desenhados fora do jogo
  { id: "cue-aurora", name: "Taco Aurora Boreal", category: "tacos", rarity: "epico", price: 6500, blurb: "Verde-azulado e violeta, como o céu do norte.", cueColors: { shaft: "#14b8a6", wrap: "#312e81", tip: "#e0f2fe" }, cueGlow: "#2dd4bf", cueDesign: "aurora-art",
    stats: { precisao: 90, forca: 84, efeito: 90, controle: 88 },
    ability: { kind: "mira-neon", name: "Aurora da Mira", desc: "Mostra a trajetória completa da tacada por 9 segundos, sob a luz da aurora.", uses: 2, cooldownSec: 18, durationSec: 9, color: "#2dd4bf" } },
  { id: "cue-eclipse", name: "Taco Eclipse Dourado", category: "tacos", rarity: "lendario", price: 900, currency: "gems", blurb: "Preto profundo com filigranas de ouro e a lua do eclipse brilhando na ponta.", cueColors: { shaft: "#171114", wrap: "#0d0a0c", tip: "#f5c542" }, cueGlow: "#f5c542", cueDesign: "eclipse-art",
    stats: { precisao: 93, forca: 94, efeito: 88, controle: 92 },
    ability: { kind: "tacada-ouro", name: "Eclipse de Ouro", desc: "+35% de força na próxima tacada, sem perder precisão.", uses: 1, cooldownSec: 20, powerMult: 1.35, color: "#f5c542" } },
  // mesas
  { id: "table-blue", name: "Mesa Azul (Padrão)", category: "mesas", rarity: "comum", price: 0, blurb: "Feltro azul royal e trilhos de madeira polida: a mesa clássica dos salões.", felt: "#1577d2", rail: "#6b4423" },
  { id: "table-green", name: "Mesa Verde Clássica", category: "mesas", rarity: "raro", price: 1500, blurb: "O verde tradicional dos salões de sinuca.", felt: "#0b6e35", rail: "#5b3a1e" },
  { id: "table-black", name: "Mesa Preta Premium", category: "mesas", rarity: "epico", price: 4500, blurb: "Feltro preto premium com o logo GG dourado no centro e trilhos grafite.", felt: "#15151c", rail: "#2a2a33" },
  { id: "table-neon", name: "Mesa Violeta Neon", category: "mesas", rarity: "epico", price: 5000, blurb: "Feltro violeta profundo com trilhos neon brilhando em volta.", felt: "#2e1065", rail: "#a855f7" },
  // Lote 2026-12-08: mesas desenhadas fora do jogo. A Neon Roxa é
  // DIFERENTE da "Mesa Violeta Neon" que já existia (felt neon vivo +
  // trilhos dourados, em vez de violeta profundo + trilhos neon).
  { id: "table-neon-roxa", name: "Mesa Neon Roxa", category: "mesas", rarity: "epico", price: 5500, blurb: "Feltro roxo neon vivo com trilhos dourados brilhando em volta da mesa.", felt: "#9333ea", rail: "#c9a227" },
  { id: "table-madeira-clara", name: "Mesa Madeira Clara", category: "mesas", rarity: "raro", price: 1800, blurb: "Feltro verde claro e vivo com trilhos de carvalho claro.", felt: "#1a9e4b", rail: "#d9b078" },
  // Conjuntos de bolas (categoria nova "bolas", lote 2026-12-08). O
  // clássico é o conjunto inicial de todo jogador (preço 0).
  { id: "balls-classic", name: "Bolas Clássicas", category: "bolas", rarity: "comum", price: 0, blurb: "O conjunto clássico de sempre: cores tradicionais, números bem legíveis.", ballColors: { 1: "#f6c90e", 2: "#1d4ed8", 3: "#dc2626", 4: "#7c3aed", 5: "#f97316", 6: "#16a34a", 7: "#991b1b", 8: "#111114", 9: "#f6c90e", 10: "#1d4ed8", 11: "#dc2626", 12: "#7c3aed", 13: "#f97316", 14: "#16a34a", 15: "#991b1b" } },
  { id: "balls-neon", name: "Bolas Neon", category: "bolas", rarity: "epico", price: 2600, blurb: "As 15 bolas em cores neon vivas, com brilho neon e números bem legíveis.", ballGlow: true, ballColors: { 1: "#ffe600", 2: "#00c2ff", 3: "#ff1e3c", 4: "#c026ff", 5: "#ff7a00", 6: "#00ff85", 7: "#ff00a8", 8: "#0a0a0f", 9: "#ffe600", 10: "#00c2ff", 11: "#ff1e3c", 12: "#c026ff", 13: "#ff7a00", 14: "#00ff85", 15: "#ff00a8" } },
  { id: "balls-douradas", name: "Bolas Douradas", category: "bolas", rarity: "lendario", price: 600, currency: "gems", blurb: "Lisas douradas, 8 preta e listradas pretas.", ballColors: { 1: "#f5c542", 2: "#f5c542", 3: "#f5c542", 4: "#f5c542", 5: "#f5c542", 6: "#f5c542", 7: "#f5c542", 8: "#111114", 9: "#111114", 10: "#111114", 11: "#111114", 12: "#111114", 13: "#111114", 14: "#111114", 15: "#111114" }, ballDisc: "#ffedb3" },
  // avatares
  { id: "avatar-astro", name: "Avatar Astronauta", category: "avatares", rarity: "comum", price: 0, blurb: "Pronto para decolar na mesa.", avatarKey: "astro" },
  { id: "avatar-fox", name: "Avatar Raposa", category: "avatares", rarity: "raro", price: 700, blurb: "Esperto e rápido no contra-ataque.", avatarKey: "fox" },
  { id: "avatar-shark", name: "Avatar Tubarão", category: "avatares", rarity: "raro", price: 600, blurb: "Sente o cheiro da vitória de longe.", avatarKey: "shark" },
  { id: "avatar-robot", name: "Avatar Robô", category: "avatares", rarity: "epico", price: 900, blurb: "Calcula cada ângulo em milissegundos.", avatarKey: "robot" },
  { id: "avatar-queen", name: "Avatar Rainha", category: "avatares", rarity: "epico", price: 1200, blurb: "Rainha da mesa: coroa dourada e olhar de campeã.", avatarKey: "queen" },
  { id: "avatar-skull", name: "Avatar Caveira", category: "avatares", rarity: "lendario", price: 3500, blurb: "Os adversários tremem antes da saída.", avatarKey: "skull" },
  // Fotos do pódio do campeonato (Versão 2.59): as 3 imagens do pódio
  // geradas para o dono. Categoria própria "fotos" (aba Fotos na
  // loja), travadas — não estão à venda, escolher como foto de perfil
  // é grátis. O avatarKey é o próprio id do item: equipItem grava o
  // id como avatar do perfil e o AvatarBadge rende a imagem (ver
  // AVATAR_IMAGES em itemImages.ts).
  { id: "foto-campeao-gg", name: "Foto Campeão do GG", category: "fotos", rarity: "lendario", price: 0, blurb: "Foto de perfil do campeão do GG Bilhar — prêmio do campeonato.", avatarKey: "foto-campeao-gg", locked: true },
  { id: "foto-vice-campeao-gg", name: "Foto Vice-Campeão do GG", category: "fotos", rarity: "epico", price: 0, blurb: "Foto de perfil do vice-campeão do GG Bilhar — prêmio do campeonato.", avatarKey: "foto-vice-campeao-gg", locked: true },
  { id: "foto-3-lugar-gg", name: "Foto 3º Lugar do GG", category: "fotos", rarity: "raro", price: 0, blurb: "Foto de perfil do 3º lugar do GG Bilhar — prêmio do campeonato.", avatarKey: "foto-3-lugar-gg", locked: true },
  // Fotos de vitórias e exclusivas (Versão 2.60): mesmo lugar e tamanho
  // das do pódio, travadas para compra. O desbloqueio é do servidor:
  // vitórias ONLINE (IA não conta), moderador/staff e dono. O cliente
  // só exibe o requisito; equipar sem cumprir é recusado no servidor.
  { id: "foto-veterano-gg", name: "Foto Veterano do GG", category: "fotos", rarity: "epico", price: 0, blurb: "Foto de perfil de 100 vitórias online — conquista de veterano do GG Bilhar.", avatarKey: "foto-veterano-gg", locked: true, unlockOnlineWins: 100 },
  { id: "foto-mestre-gg", name: "Foto Mestre do GG", category: "fotos", rarity: "lendario", price: 0, blurb: "Foto de perfil de 500 vitórias online — conquista de mestre do GG Bilhar.", avatarKey: "foto-mestre-gg", locked: true, unlockOnlineWins: 500 },
  { id: "foto-lenda-gg", name: "Foto Lenda do GG", category: "fotos", rarity: "lendario", price: 0, blurb: "Foto de perfil de 10.000 vitórias online — conquista de lenda do GG Bilhar.", avatarKey: "foto-lenda-gg", locked: true, unlockOnlineWins: 10000 },
  { id: "foto-moderador-gg", name: "Foto Moderador do GG", category: "fotos", rarity: "lendario", price: 0, blurb: "Foto de perfil exclusiva para moderadores do GG Bilhar.", avatarKey: "foto-moderador-gg", locked: true, staffOnly: true },
  { id: "foto-dono-gg", name: "Foto Dono do GG", category: "fotos", rarity: "lendario", price: 0, blurb: "Foto de perfil exclusiva do dono do GG Bilhar.", avatarKey: "foto-dono-gg", locked: true, ownerOnly: true },
  // efeitos de tacada
  { id: "fx-none", name: "Sem Efeito", category: "efeitos", rarity: "comum", price: 0, blurb: "Tacada limpa, sem rastro.", fxColor: "" },
  { id: "fx-fire", name: "Rastro de Fogo", category: "efeitos", rarity: "raro", price: 1100, blurb: "A bola branca deixa um rastro em chamas.", fxColor: "#ff7a1a" },
  { id: "fx-ice", name: "Rastro de Gelo", category: "efeitos", rarity: "raro", price: 1100, blurb: "Cristais de gelo ciano atrás da bola branca.", fxColor: "#22d3ee" },
  { id: "fx-bolt", name: "Rastro de Raio", category: "efeitos", rarity: "epico", price: 1600, blurb: "Energia roxa crepitando atrás da bola.", fxColor: "#c084fc" },
  { id: "fx-star", name: "Rastro de Estrelas", category: "efeitos", rarity: "lendario", price: 2200, blurb: "Estrelas douradas marcam o caminho da tacada.", fxColor: "#f5c542" },
  // molduras
  { id: "frame-none", name: "Sem Moldura", category: "molduras", rarity: "comum", price: 0, blurb: "Avatar limpo, sem moldura.", frameCss: "transparent", frameArt: "none" },
  { id: "frame-neon", name: "Moldura Neon", category: "molduras", rarity: "raro", price: 1300, blurb: "Anel rosa neon brilhante em volta do avatar.", frameCss: "#e879f9", frameArt: "neon" },
  { id: "frame-gold", name: "Moldura Dourada", category: "molduras", rarity: "epico", price: 1500, blurb: "Anel de ouro metálico com brilho de campeão.", frameCss: "#f5c542", frameArt: "gold" },
  { id: "frame-diamond", name: "Moldura Diamante", category: "molduras", rarity: "lendario", price: 8000, blurb: "Anel cravejado de diamantes para poucos.", frameCss: "#a5f3fc", frameArt: "diamond" },
  // Lote 2026-12-08: a moldura desenhada tem COROA — é um item novo,
  // distinto da "Moldura Dourada" simples que já existia (frame-gold).
  { id: "frame-vip", name: "Moldura VIP GG", category: "molduras", rarity: "lendario", price: 0, rewardOnly: true, blurb: "Moldura dourada fina com gemas roxas, coroa e placa VIP, exclusiva de quem é VIP GG.", frameCss: "#f5c542", crown: true, frameArt: "vip" },
  { id: "frame-coroa-dourada", name: "Moldura Dourada da Coroa", category: "molduras", rarity: "lendario", price: 500, currency: "gems", blurb: "Anel de ouro metálico com uma coroa dourada no topo do avatar.", frameCss: "#f5c542", crown: true, frameArt: "crown" },
  // Skins — cue skins in the style of the reference prints: ranked,
  // some priced in gems, one event-exclusive and one ad-track final reward.
  // They equip into the cue slot; in the 3D match the cue takes their colors.
  { id: "skin-sabre-pixel", name: "Sabre de Luz Pixel", category: "peles", rarity: "lendario", price: 3500, currency: "gems", rank: "S", blurb: "Lâmina de energia ciano com raios roxos em espiral.", cueColors: { shaft: "#e6fbff", wrap: "#22122e", tip: "#a5f3fc" }, cueGlow: "#22d3ee", cueShape: "saber", cueDesign: "saber-energy",
    stats: { precisao: 90, forca: 82, efeito: 78, controle: 88 },
    ability: { kind: "corte-luz", name: "Corte de Luz", desc: "Mostra a linha de desvio da bola branca por 8 segundos.", uses: 2, cooldownSec: 18, durationSec: 8, color: "#22d3ee" } },
  { id: "skin-caneta-dourada", name: "Caneta Dourada", category: "peles", rarity: "epico", price: 0, eventOnly: true, rank: "A", blurb: "Caneta-tinteiro de luxo toda em ouro polido, com a pena dourada na ponta do taco.", cueColors: { shaft: "#dcb13a", wrap: "#b98c1e", tip: "#f5c542" }, cueGlow: "#f5c542", cueShape: "pen", cueDesign: "pen-gold",
    stats: { precisao: 96, forca: 65, efeito: 85, controle: 94 },
    ability: { kind: "assinatura-ouro", name: "Assinatura de Ouro", desc: "Guias de precisão estendidas em tacadas longas por 10 segundos.", uses: 2, cooldownSec: 18, durationSec: 10, color: "#f5c542" } },
  { id: "skin-dragao-fogo", name: "Pele do Dragão do Fogo", category: "peles", rarity: "lendario", price: 0, rewardOnly: true, rank: "S", blurb: "Escamas de ouro, chamas vermelhas e o dragão dourado.", cueColors: { shaft: "#17171c", wrap: "#7a5210", tip: "#f5c542" }, cueGlow: "#fb923c", cueShape: "dragon", cueDesign: "dragon-scales",
    stats: { precisao: 80, forca: 98, efeito: 90, controle: 75 },
    ability: { kind: "furia-dragao", name: "Fúria do Dragão", desc: "Próxima tacada com força de saída máxima e explosão de chamas.", uses: 1, cooldownSec: 25, powerMult: 1.5, color: "#fb4d1a" } },
  { id: "skin-tridente", name: "Tridente Flamejante", category: "peles", rarity: "epico", price: 8000, rank: "A", blurb: "Branco, roxo e ouro, com o tridente dourado em chamas.", cueColors: { shaft: "#f3ead8", wrap: "#131009", tip: "#f5c542" }, cueGlow: "#f97316", cueShape: "trident", cueDesign: "trident-regal",
    stats: { precisao: 78, forca: 90, efeito: 92, controle: 80 },
    ability: { kind: "chama-tripla", name: "Chama Tripla", desc: "Próxima tacada com efeito triplo e rastro de fogo.", uses: 2, cooldownSec: 15, spinMult: 3, color: "#f97316" } },
  { id: "skin-foguete", name: "Foguete", category: "peles", rarity: "raro", price: 2500, rank: "B", blurb: "Um foguete amarelo soltando fogo pelo escapamento.", cueColors: { shaft: "#ecd9a8", wrap: "#d9a40a", tip: "#7c4a21" }, cueGlow: "#f97316", cueShape: "rocket", cueDesign: "rocket-art",
    stats: { precisao: 55, forca: 99, efeito: 45, controle: 50 },
    ability: { kind: "tacada-ouro", name: "Decolagem do Foguete", desc: "+35% de força na próxima tacada, com explosão de fumaça e fogo — segure firme, a precisão é baixa.", uses: 1, cooldownSec: 20, powerMult: 1.35, color: "#f97316" } },
  { id: "skin-luva-boxe", name: "Luva de Boxe", category: "peles", rarity: "comum", price: 2000, rank: "C", blurb: "Negro e ouro, com a luva de boxe vermelha na ponta.", cueColors: { shaft: "#16130f", wrap: "#20060a", tip: "#f8f7f2" }, cueGlow: "#a855f7", cueShape: "glove", cueDesign: "glove-art",
    stats: { precisao: 60, forca: 95, efeito: 50, controle: 65 },
    ability: { kind: "tacada-ouro", name: "Soco Certeiro", desc: "+25% de força na próxima tacada, com impacto de soco e poeira.", uses: 1, cooldownSec: 18, powerMult: 1.25, color: "#ef4444" } },
  { id: "skin-guarda-chuva", name: "Guarda-Chuva", category: "peles", rarity: "comum", price: 1500, rank: "C", blurb: "Guarda-chuva roxo e negro com bordados de ouro.", cueColors: { shaft: "#171321", wrap: "#100a1a", tip: "#f5c542" }, cueGlow: "#a855f7", cueShape: "umbrella", cueDesign: "umbrella-art",
    stats: { precisao: 74, forca: 58, efeito: 70, controle: 95 },
    ability: { kind: "mira-firme", name: "Guarda Firme", desc: "Próxima tacada com a linha de mira estendida além da primeira bola.", uses: 2, cooldownSec: 12, color: "#7dd3fc" } },
  { id: "skin-raquete", name: "Raquete", category: "peles", rarity: "comum", price: 1200, rank: "C", blurb: "Raquete de carbono negro com aro de ouro e brilho neon roxo na ponta do taco.", cueColors: { shaft: "#14151a", wrap: "#0c0c11", tip: "#f8f7f2" }, cueGlow: "#a855f7", cueShape: "racket", cueDesign: "racket-art",
    stats: { precisao: 72, forca: 70, efeito: 95, controle: 78 },
    ability: { kind: "efeito-perfeito", name: "Efeito de Raquete", desc: "Efeito máximo na próxima tacada, sem desvio lateral.", uses: 2, cooldownSec: 15, color: "#38bdf8" } },
  { id: "skin-aipo", name: "Aipo", category: "peles", rarity: "comum", price: 800, rank: "C", blurb: "Um talo de aipo com folhas e faixas douradas art déco na ponta do taco.", cueColors: { shaft: "#b9ecb4", wrap: "#8bd450", tip: "#f0fdf4" }, cueGlow: "#4ade80", cueShape: "celery", cueDesign: "celery-art",
    stats: { precisao: 66, forca: 64, efeito: 70, controle: 72, sorte: 99 },
    ability: { kind: "sorte-aipo", name: "Sorte do Aipo", desc: "Na próxima tacada, uma bola sua que parar na boca da caçapa cai dentro.", uses: 1, cooldownSec: 20, color: "#86efac" } },
  // Coleção Elemental (Versão 2.11) — the 12 elemental skins the owner
  // sent reference art for: in the shop's Skins tab they show their
  // STATIC art (tiles sliced from the owner's reference sheet) — skins
  // never spin; only the cues in the Tacos tab use the rotating 3D
  // preview. On the table each one carries its own colours, glow and 3D
  // silhouette, leaves its trail / strike / contact / pocket effects in
  // its own glow colour, and has its own stat block + active ability.
  { id: "skin-inferno", name: "Inferno", category: "peles", rarity: "lendario", price: 3200, currency: "gems", rank: "S", blurb: "Lava viva nas fendas e línguas de fogo na ponta.", cueColors: { shaft: "#220b04", wrap: "#170604", tip: "#ffb37a" }, cueGlow: "#ff5a00", cueShape: "inferno", cueDesign: "lava",
    stats: { precisao: 82, forca: 97, efeito: 88, controle: 76 },
    ability: { kind: "furia-dragao", name: "Erupção Infernal", desc: "Próxima tacada com força máxima e explosão de lava e chamas no impacto.", uses: 1, cooldownSec: 25, powerMult: 1.5, color: "#ff5a00" } },
  { id: "skin-frostbite", name: "Frostbite", category: "peles", rarity: "epico", price: 7000, rank: "A", blurb: "Azul profundo com floco de neve e cristais de gelo.", cueColors: { shaft: "#1e6fd9", wrap: "#0b2c52", tip: "#e0f2fe" }, cueGlow: "#38bdf8", cueShape: "frostbite", cueDesign: "ice-crystal",
    stats: { precisao: 93, forca: 72, efeito: 90, controle: 91 },
    ability: { kind: "efeito-perfeito", name: "Congelamento Absoluto", desc: "Efeito máximo na próxima tacada, sem desvio lateral — precisão de gelo.", uses: 2, cooldownSec: 15, color: "#38bdf8" } },
  { id: "skin-thunder", name: "Thunder", category: "peles", rarity: "epico", price: 8000, rank: "A", blurb: "Espiral negra e ouro crepitando de eletricidade.", cueColors: { shaft: "#16110a", wrap: "#0d0d12", tip: "#fde047" }, cueGlow: "#facc15", cueShape: "thunder", cueDesign: "lightning",
    stats: { precisao: 86, forca: 94, efeito: 82, controle: 80 },
    ability: { kind: "tacada-ouro", name: "Descarga do Trovão", desc: "+40% de força na próxima tacada, com descarga de raios dourados.", uses: 1, cooldownSec: 20, powerMult: 1.4, color: "#facc15" } },
  { id: "skin-phantom", name: "Phantom", category: "peles", rarity: "epico", price: 7000, rank: "A", blurb: "Fumaça espectral violeta e uma gema fantasma.", cueColors: { shaft: "#2e1065", wrap: "#17082e", tip: "#d8b4fe" }, cueGlow: "#a855f7", cueShape: "phantom", cueDesign: "phantom-art",
    stats: { precisao: 94, forca: 74, efeito: 86, controle: 92 },
    ability: { kind: "corte-luz", name: "Passo Fantasma", desc: "Mostra a linha de desvio da bola branca por 9 segundos, como um fantasma da tacada.", uses: 2, cooldownSec: 18, durationSec: 9, color: "#a855f7" } },
  { id: "skin-dragon-king", name: "Dragon King", category: "peles", rarity: "lendario", price: 2500, currency: "gems", rank: "S", blurb: "Escamas esmeralda e o dragão dourado enrolado.", cueColors: { shaft: "#065f46", wrap: "#022c22", tip: "#f5c542" }, cueGlow: "#10b981", cueShape: "dragonking", cueDesign: "dragonking-art",
    stats: { precisao: 88, forca: 95, efeito: 84, controle: 86 },
    ability: { kind: "furia-dragao", name: "Fúria do Rei Dragão", desc: "Próxima tacada com força máxima e explosão esmeralda e dourada.", uses: 1, cooldownSec: 25, powerMult: 1.55, color: "#10b981" } },
  { id: "skin-phoenix", name: "Phoenix", category: "peles", rarity: "lendario", price: 3400, currency: "gems", rank: "S", blurb: "Fogo vermelho: penas de fênix em ouro e carmesim, com chamas vivas na ponta.", cueColors: { shaft: "#991b1b", wrap: "#450a0a", tip: "#fbbf24" }, cueGlow: "#ef4444", cueShape: "phoenix", cueDesign: "phoenix-art",
    stats: { precisao: 84, forca: 92, efeito: 96, controle: 82 },
    ability: { kind: "chama-tripla", name: "Renascimento da Fênix", desc: "Próxima tacada com efeito triplo e rastro de fogo vermelho da fênix.", uses: 2, cooldownSec: 16, spinMult: 3, color: "#ef4444" } },
  { id: "skin-divine", name: "Divine", category: "peles", rarity: "lendario", price: 2200, currency: "gems", rank: "S", blurb: "Luz celestial: branco e ouro sagrado, auréola dourada e estrela de luz na ponta.", cueColors: { shaft: "#fefce8", wrap: "#a16207", tip: "#ffffff" }, cueGlow: "#fde68a", cueShape: "divine", cueDesign: "divine-art",
    stats: { precisao: 96, forca: 80, efeito: 84, controle: 95 },
    ability: { kind: "mira-neon", name: "Visão Celestial", desc: "Mostra a trajetória completa da tacada por 10 segundos, banhada em luz.", uses: 2, cooldownSec: 18, durationSec: 10, color: "#fde68a" } },
  { id: "skin-venom", name: "Venom", category: "peles", rarity: "epico", price: 6000, rank: "A", blurb: "Caveira verde e chamas tóxicas subindo pelo cabo.", cueColors: { shaft: "#0c100b", wrap: "#05070a", tip: "#bef264" }, cueGlow: "#39ff14", cueShape: "skullbat", cueDesign: "venom-art",
    stats: { precisao: 80, forca: 84, efeito: 97, controle: 84 },
    ability: { kind: "efeito-perfeito", name: "Toxina Precisa", desc: "Efeito máximo na próxima tacada, sem desvio lateral — o veneno vai exatamente onde você mirar.", uses: 2, cooldownSec: 15, color: "#39ff14" } },
  { id: "skin-blood-moon", name: "Blood Moon", category: "peles", rarity: "epico", price: 2000, currency: "gems", rank: "A", blurb: "A lua de sangue brilha com fumaça carmesim.", cueColors: { shaft: "#450a0a", wrap: "#1c0505", tip: "#fca5a5" }, cueGlow: "#dc2626", cueShape: "bloodmoon", cueDesign: "bloodmoon-art",
    stats: { precisao: 87, forca: 93, efeito: 81, controle: 83 },
    ability: { kind: "tacada-ouro", name: "Eclipse Sangrento", desc: "+45% de força na próxima tacada, sob a lua de sangue.", uses: 1, cooldownSec: 20, powerMult: 1.45, color: "#dc2626" } },
  { id: "skin-arcane", name: "Arcane", category: "peles", rarity: "epico", price: 7500, rank: "A", blurb: "Magia mística: runas roxas girando em volta de uma gema arcana na ponta do taco.", cueColors: { shaft: "#4c1d95", wrap: "#2e1065", tip: "#e9d5ff" }, cueGlow: "#c084fc", cueShape: "arcane", cueDesign: "arcane-art",
    stats: { precisao: 95, forca: 76, efeito: 94, controle: 90 },
    ability: { kind: "assinatura-ouro", name: "Runas Arcanas", desc: "Guias de precisão estendidas em tacadas longas por 12 segundos.", uses: 2, cooldownSec: 18, durationSec: 12, color: "#c084fc" } },
  { id: "skin-ocean-soul", name: "Ocean Soul", category: "peles", rarity: "epico", price: 6500, rank: "A", blurb: "Espirais de maré em azul profundo e gota do oceano.", cueColors: { shaft: "#075985", wrap: "#082f49", tip: "#bae6fd" }, cueGlow: "#0ea5e9", cueShape: "ocean", cueDesign: "ocean-art",
    stats: { precisao: 90, forca: 78, efeito: 89, controle: 94 },
    ability: { kind: "mira-firme", name: "Fluxo das Marés", desc: "Próxima tacada com a linha de mira estendida além da primeira bola, fluindo como a maré.", uses: 2, cooldownSec: 12, color: "#0ea5e9" } },
  { id: "skin-diamond", name: "Diamond", category: "peles", rarity: "lendario", price: 2800, currency: "gems", rank: "S", blurb: "Diamantes facetados em azul, violeta e ouro.", cueColors: { shaft: "#dbeafe", wrap: "#2b2160", tip: "#ffffff" }, cueGlow: "#67e8f9", cueShape: "diamond", cueDesign: "diamond-art",
    stats: { precisao: 97, forca: 82, efeito: 91, controle: 96 },
    ability: { kind: "mira-neon", name: "Brilho Prismático", desc: "Mostra a trajetória completa da tacada por 8 segundos, refratada como um diamante.", uses: 2, cooldownSec: 18, durationSec: 8, color: "#67e8f9" } },
  // Loja de Diamantes — premium items priced in gems (diamantes)
  // Taco Prisma: cristal prismático que refrata a luz em ciano e
  // violeta — cores e design próprios, violetas, para não ser idêntico
  // ao Taco de Cristal (antes os dois tinham as mesmas cores, o mesmo
  // design "crystal" e o mesmo formato "prism": o mesmo render).
  { id: "cue-prisma", name: "Taco Prisma", category: "tacos", rarity: "lendario", price: 2400, currency: "gems", blurb: "Cristal prismático em ciano e violeta.", cueColors: { shaft: "#c4b5fd", wrap: "#4c1d95", tip: "#ffffff" }, cueGlow: "#a855f7", cueShape: "prism", cueDesign: "prism-art",
    stats: { precisao: 94, forca: 80, efeito: 90, controle: 93 },
    ability: { kind: "mira-neon", name: "Mira Prisma", desc: "Mostra a trajetória completa da tacada por 8 segundos.", uses: 2, cooldownSec: 18, durationSec: 8, color: "#22d3ee" } },
  // Skin do Gelo Eterno: gelo azul mais profundo e brilho frio mais forte,
  // para não parecer o mesmo taco claro dos cristais (antes o shaft era
  // quase branco e o visual era o mesmo render claro do Prisma/Cristal).
  { id: "skin-gelo-eterno", name: "Skin do Gelo Eterno", category: "peles", rarity: "epico", price: 1600, currency: "gems", rank: "A", blurb: "Gelo eterno azul-cristal: cristais de gelo na ponta do taco e brilho frio.", cueColors: { shaft: "#7dd3fc", wrap: "#0369a1", tip: "#e0f2fe" }, cueGlow: "#38bdf8", cueShape: "ice", cueDesign: "ice-eternal",
    stats: { precisao: 88, forca: 72, efeito: 93, controle: 90 },
    ability: { kind: "efeito-perfeito", name: "Zero Absoluto", desc: "Efeito máximo na próxima tacada, sem desvio lateral.", uses: 2, cooldownSec: 15, color: "#7dd3fc" } },
  { id: "table-diamond", name: "Mesa Diamante", category: "mesas", rarity: "lendario", price: 800, currency: "gems", blurb: "Feltro azul-diamante com facetas e brilhos.", felt: "#073763", rail: "#1f2937" },
  { id: "avatar-dragon", name: "Avatar Dragão", category: "avatares", rarity: "lendario", price: 350, currency: "gems", blurb: "O dragão guardião da mesa.", avatarKey: "dragon" },
  { id: "fx-diamond", name: "Rastro de Diamante", category: "efeitos", rarity: "lendario", price: 450, currency: "gems", blurb: "Faíscas de diamante azul-gelo atrás da bola branca.", fxColor: "#a5f3fc" },
  { id: "frame-prism", name: "Moldura Prisma", category: "molduras", rarity: "epico", price: 300, currency: "gems", blurb: "Anel prismático ciano, violeta e rosa em volta do avatar.", frameCss: "#22d3ee", frameArt: "prism" },
  // Passe de Elite exclusives — granted by pass rewards, never sold
  { id: "frame-elite", name: "Moldura Elite", category: "molduras", rarity: "epico", price: 0, passOnly: true, blurb: "Anel violeta profundo com detalhes dourados de elite.", frameCss: "#7c3aed", frameArt: "elite" },
  { id: "cue-elite", name: "Taco Elite GG", category: "tacos", rarity: "lendario", price: 0, passOnly: true, blurb: "Preto, violeta e ouro: o taco dos membros Elite.", cueColors: { shaft: "#1b1030", wrap: "#7c3aed", tip: "#f5c542" }, cueGlow: "#a855f7", cueDesign: "elite",
    stats: { precisao: 93, forca: 90, efeito: 88, controle: 92 },
    ability: { kind: "tacada-ouro", name: "Tacada Elite", desc: "+30% de força na próxima tacada, sem perder precisão.", uses: 2, cooldownSec: 20, powerMult: 1.3, color: "#a855f7" } },
  // ------------------------------------------------ Passe Dragon (2.30) --
  // The first Elite Pass season, themed by the owner: his banner, his two
  // rendered cues (simple one on the FREE track, the Gohan one on the
  // PAID track), the 7-star sphere as the paid profile picture, his gem
  // frame and his Saiyan medal. Granted by the pass, never sold.
  { id: "cue-dragon-free", name: "Taco Dragon das Runas", category: "tacos", rarity: "raro", price: 0, passOnly: true, blurb: "Madeira clara com empunhadura azul-petróleo coberta de estrelas laranjas e anéis de ouro.", cueColors: { shaft: "#d9b380", wrap: "#0d2b33", tip: "#f8fafc" }, cueGlow: "#22d3ee", cueDesign: "dragon-stars",
    stats: { precisao: 78, forca: 76, efeito: 82, controle: 80 },
    ability: { kind: "mira-firme", name: "Guia das Runas", desc: "As runas se alinham e a mira fica firme e estável na próxima tacada.", uses: 2, cooldownSec: 18, color: "#22d3ee" } },
  { id: "cue-dragon-elite", name: "Taco Dragon do Gohan", category: "tacos", rarity: "lendario", price: 0, passOnly: true, blurb: "Azul e ouro com o rosto do Gohan, chamas azuis e raios em azul elétrico.", cueColors: { shaft: "#1d4ed8", wrap: "#0b1e3a", tip: "#f5c542" }, cueGlow: "#38bdf8", cueShape: "gohanstaff",
    stats: { precisao: 92, forca: 94, efeito: 90, controle: 88 },
    ability: { kind: "chama-tripla", name: "Chama do Dragão", desc: "Chamas azuis e raios em volta do taco: spin triplo na próxima tacada.", uses: 2, cooldownSec: 20, spinMult: 3, color: "#38bdf8" } },
  { id: "avatar-dragon-sphere", name: "Esfera do Dragão — 7 Estrelas", category: "avatares", rarity: "epico", price: 0, passOnly: true, blurb: "A esfera do dragão de 7 estrelas como foto de perfil.", avatarKey: "dragon-sphere" },
  { id: "frame-dragon", name: "Moldura Dragon de Diamantes", category: "molduras", rarity: "lendario", price: 0, passOnly: true, blurb: "Anel de ouro cravejado de diamantes azuis em volta do avatar.", frameCss: "#2563eb", modelKey: "gemframe", frameArt: "gems" },
  { id: "medal-dragon", name: "Medalha Super Saiyajin", category: "molduras", rarity: "epico", price: 0, passOnly: true, blurb: "Medalha com o rosto Super Saiyajin e anel azul elétrico.", frameCss: "#38bdf8", modelKey: "saiyanicon", frameArt: "medal" },
  // ------------------------------------------------ Evento de Natal GG --
  // Versão 2.72: itens temáticos compráveis só durante o evento
  // (12/12 a 26/12/2026); a skin da rena é a recompensa exclusiva
  // das missões de Natal e nunca está à venda.
  { id: "cue-noel", name: "Taco Noel", category: "tacos", rarity: "epico", price: 6500, christmas: true, blurb: "Espiral festiva com flocos, árvore de Natal, laço vermelho e sino dourado.", cueColors: { shaft: "#dc2626", wrap: "#166534", tip: "#38bdf8" }, cueGlow: "#f5c542", cueShape: "fragmento", cueDesign: "christmas-art",
    stats: { precisao: 90, forca: 84, efeito: 88, controle: 90 },
    ability: { kind: "mira-neon", name: "Nevasca da Mira", desc: "Mostra a trajetória completa da tacada por 8 segundos, sob a neve.", uses: 2, cooldownSec: 18, durationSec: 8, color: "#7dd3fc" } },
  { id: "table-natal", name: "Mesa Natalina", category: "mesas", rarity: "epico", price: 5500, christmas: true, blurb: "Feltro verde pinheiro com guirlanda, luzinhas e neve em volta do logo GG.", felt: "#0b5d34", rail: "#7f1d1d", feltPattern: "natal" },
  { id: "balls-natal", name: "Bolas Natalinas", category: "bolas", rarity: "epico", price: 3200, christmas: true, blurb: "Vermelho, verde, dourado e azul-gelo: lisas cheias e listradas brancas com faixa.", ballColors: { 1: "#f6c90e", 2: "#15803d", 3: "#dc2626", 4: "#0ea5e9", 5: "#f97316", 6: "#166534", 7: "#991b1b", 8: "#111114", 9: "#f6c90e", 10: "#15803d", 11: "#dc2626", 12: "#0ea5e9", 13: "#f97316", 14: "#166534", 15: "#991b1b" } },
  { id: "frame-natal", name: "Moldura Natalina", category: "molduras", rarity: "epico", price: 1800, christmas: true, blurb: "Guirlanda verde com bolinhas vermelhas e douradas em volta do avatar.", frameCss: "#16a34a", frameArt: "christmas" },
  { id: "fx-neve", name: "Rastro de Neve", category: "efeitos", rarity: "raro", price: 1400, christmas: true, blurb: "Flocos de neve brancos e macios atrás da bola branca.", fxColor: "#ffffff" },
  { id: "skin-rena-noel", name: "Rena do Noel", category: "peles", rarity: "epico", price: 0, rewardOnly: true, rank: "A", christmas: true, blurb: "Chifres de rena, nariz vermelho brilhante e sino dourado na ponta do cabo.", cueColors: { shaft: "#b45309", wrap: "#b91c1c", tip: "#dc2626" }, cueGlow: "#f87171", cueShape: "reindeer", cueDesign: "christmas-art",
    stats: { precisao: 88, forca: 86, efeito: 92, controle: 89 },
    ability: { kind: "efeito-perfeito", name: "Voo da Rena", desc: "Efeito máximo na próxima tacada, sem desvio lateral — voo direto ao alvo.", uses: 2, cooldownSec: 15, color: "#f87171" } },
  // ------------------------------------------------ Versão 2.74 -------
  // Três tacos personalizados pedidos pelo dono: a Vassoura (pedido
  // dele), o Foguete Espacial e a Katana (escolhas do Sol). O Foguete
  // Espacial é DIFERENTE da skin "Foguete" que já existia (amarela,
  // categoria peles): este é branco/vermelho/azul, categoria tacos,
  // com janelinha, aletas e chama — nome, arte e modelo próprios.
  { id: "cue-vassoura", name: "Taco Vassoura", category: "tacos", rarity: "epico", price: 5500, blurb: "Cabo torcido, espiral roxa, cerdas de palha amarradas na base, laço e abóbora.", cueColors: { shaft: "#b07a3f", wrap: "#7c4a21", tip: "#e9d5ff" }, cueGlow: "#a855f7", cueShape: "fragmento", cueDesign: "broom-art",
    stats: { precisao: 84, forca: 88, efeito: 95, controle: 82 },
    ability: { kind: "efeito-perfeito", name: "Varredura Mágica", desc: "Efeito máximo na próxima tacada, sem desvio lateral — varre a mesa inteira.", uses: 2, cooldownSec: 15, color: "#fbbf24" } },
  { id: "cue-foguete-espacial", name: "Taco Foguete Espacial", category: "tacos", rarity: "lendario", price: 1500, currency: "gems", blurb: "Foguete branco e vermelho com janelinha, aletas azuis e chama viva na cauda.", cueColors: { shaft: "#f8fafc", wrap: "#1d4ed8", tip: "#38bdf8" }, cueGlow: "#38bdf8", cueShape: "rocketship", cueDesign: "rocketship-art",
    stats: { precisao: 82, forca: 98, efeito: 78, controle: 76 },
    ability: { kind: "tacada-ouro", name: "Propulsão Máxima", desc: "+40% de força na próxima tacada, com a chama do foguete empurrando.", uses: 1, cooldownSec: 20, powerMult: 1.4, color: "#38bdf8" } },
  { id: "cue-katana", name: "Taco Katana", category: "tacos", rarity: "lendario", price: 1800, currency: "gems", blurb: "Lâmina de aço brilhante com guarda dourada e cabo enrolado em vermelho.", cueColors: { shaft: "#1e293b", wrap: "#7f1d1d", tip: "#e2e8f0" }, cueGlow: "#e2e8f0", cueShape: "katana", cueDesign: "katana-art",
    stats: { precisao: 97, forca: 88, efeito: 84, controle: 95 },
    ability: { kind: "corte-luz", name: "Corte Preciso", desc: "Mostra a linha de desvio da bola branca por 9 segundos, num corte só.", uses: 2, cooldownSec: 18, durationSec: 9, color: "#e2e8f0" } },
  // O quarto taco da v2.74, refeito na v2.75 com a textura que o
  // dono mandou (arte dele: runas vermelhas, asa de morcego para
  // cima, trevos) e fogo discreto. Preço definido por ele: 2.100 dima.
  { id: "cue-black-anime", name: "Taco Black Anime", category: "tacos", rarity: "lendario", price: 2100, currency: "gems", blurb: "Taco negro com runas vermelhas, asa de morcego para cima e trevos dourados.", cueColors: { shaft: "#17121c", wrap: "#3b0a12", tip: "#ff3b30" }, cueGlow: "#ff5a00", cueShape: "blackanime", cueDesign: "red-flames",
    stats: { precisao: 95, forca: 99, efeito: 90, controle: 92 },
    ability: { kind: "tacada-ouro", name: "Fúria Flamejante", desc: "+40% de força na próxima tacada, com a asa em chamas empurrando.", uses: 2, cooldownSec: 20, powerMult: 1.4, color: "#ff5a00" } },
  // ------------------------------------------------ v3.0 (Lote D) -----
  // Set GG combinando (vitrine): taco + mesa + bolas + rastro na
  // identidade da casa (preto / roxo neon / dourado / azul). O Taco
  // Coroa GG é o novo teto de gasto e o taco mais forte do jogo —
  // preço e poder finalmente combinam no topo.
  // ---- Tacos de Fragmentos (v3.2): exclusivos, só forjando ----
  { id: "cue-frag-bambu", name: "Taco de Bambu", category: "tacos", rarity: "comum", price: 0, fragmentOnly: true, fragmentCost: 5, blurb: "Bambu dourado leve e firme, com anéis de ouro.", cueColors: { shaft: "#d9b878", wrap: "#8a6a2f", tip: "#f5c542" }, cueGlow: "#a3e635", cueShape: "fragmento",
    stats: { precisao: 58, forca: 52, efeito: 50, controle: 60 },
    ability: { kind: "mira-firme", name: "Mira de Bambu", desc: "A linha de mira fica um pouco mais longa e firme na próxima tacada.", uses: 2, cooldownSec: 16, color: "#a3e635" } },
  { id: "cue-frag-retro", name: "Taco Retrô", category: "tacos", rarity: "comum", price: 0, fragmentOnly: true, fragmentCost: 5, blurb: "Madeira antiga de salão clássico, pesada e certeira.", cueColors: { shaft: "#8a5a33", wrap: "#5b3a1e", tip: "#e8dcc3" }, cueGlow: "#f59e0b", cueShape: "fragmento",
    stats: { precisao: 54, forca: 62, efeito: 48, controle: 56 },
    ability: { kind: "tacada-ouro", name: "Força Retrô", desc: "A próxima tacada sai com mais força, como nos salões antigos.", uses: 2, cooldownSec: 18, powerMult: 1.18, color: "#f59e0b" } },
  { id: "cue-frag-tsunami", name: "Taco Tsunami", category: "tacos", rarity: "raro", price: 0, fragmentOnly: true, fragmentCost: 12, blurb: "Ondas vivas enroladas no cabo, espuma azul-elétrica.", cueColors: { shaft: "#0e4d7a", wrap: "#082f4d", tip: "#38bdf8" }, cueGlow: "#38bdf8", cueShape: "fragmento",
    stats: { precisao: 68, forca: 66, efeito: 82, controle: 70 },
    ability: { kind: "efeito-perfeito", name: "Corrente Tsunami", desc: "Efeito máximo na próxima tacada, sem desviar a branca.", uses: 2, cooldownSec: 20, color: "#38bdf8" } },
  { id: "cue-frag-vulcao", name: "Taco Vulcão", category: "tacos", rarity: "raro", price: 0, fragmentOnly: true, fragmentCost: 12, blurb: "Pedra vulcânica rachada com lava viva por dentro.", cueColors: { shaft: "#2b2118", wrap: "#17110d", tip: "#ff6a00" }, cueGlow: "#ff6a00", cueShape: "fragmento",
    stats: { precisao: 64, forca: 80, efeito: 62, controle: 66 },
    ability: { kind: "tacada-ouro", name: "Erupção", desc: "A próxima tacada sai com +30% de força.", uses: 2, cooldownSec: 20, powerMult: 1.3, color: "#ff6a00" } },
  { id: "cue-frag-fenix", name: "Taco Fênix", category: "tacos", rarity: "epico", price: 0, fragmentOnly: true, fragmentCost: 40, blurb: "Cabeça de fênix dourada e penas de fogo no cabo.", cueColors: { shaft: "#7c2d12", wrap: "#431407", tip: "#ffb020" }, cueGlow: "#ff8c2a", cueShape: "fragmento",
    stats: { precisao: 80, forca: 78, efeito: 76, controle: 82 },
    ability: { kind: "renascimento-fenix", name: "Renascimento", desc: "Se a bola 8 cair antes da hora, ela volta para a mesa uma vez por partida.", uses: 1, cooldownSec: 0, color: "#ff8c2a" } },
  { id: "cue-frag-tempestade", name: "Taco Tempestade", category: "tacos", rarity: "epico", price: 0, fragmentOnly: true, fragmentCost: 40, blurb: "Nuvens de tempestade e raios roxos presos no cabo.", cueColors: { shaft: "#241a3d", wrap: "#120a26", tip: "#c084fc" }, cueGlow: "#a855f7", cueShape: "fragmento",
    stats: { precisao: 84, forca: 76, efeito: 80, controle: 78 },
    ability: { kind: "corte-luz", name: "Olho da Tempestade", desc: "Mostra a linha de desvio da bola alvo por alguns segundos.", uses: 2, cooldownSec: 22, durationSec: 6, color: "#a855f7" } },
  { id: "cue-frag-samurai", name: "Taco Samurai", category: "tacos", rarity: "epico", price: 0, fragmentOnly: true, fragmentCost: 40, blurb: "Guarda dourada de katana, cordão vermelho e flores de cerejeira.", cueColors: { shaft: "#d8c49a", wrap: "#1c1a22", tip: "#38bdf8" }, cueGlow: "#e879f9", cueShape: "fragmento",
    stats: { precisao: 92, forca: 74, efeito: 72, controle: 86 },
    ability: { kind: "mira-neon", name: "Corte Samurai", desc: "Precisão máxima: trajetória completa da tacada por alguns segundos.", uses: 2, cooldownSec: 24, durationSec: 6, color: "#e879f9" } },
  { id: "cue-frag-dragao-celestial", name: "Taco Dragão Celestial", category: "tacos", rarity: "lendario", price: 0, fragmentOnly: true, fragmentCost: 100, blurb: "Um dragão dourado enrolado no cabo, entre nuvens azuis.", cueColors: { shaft: "#3b2a6b", wrap: "#1d1440", tip: "#f5c542" }, cueGlow: "#38bdf8", cueShape: "fragmento",
    stats: { precisao: 95, forca: 92, efeito: 90, controle: 93 },
    ability: { kind: "assinatura-ouro", name: "Voo Celestial", desc: "Mira perfeita com força extra na próxima tacada.", uses: 2, cooldownSec: 24, durationSec: 6, powerMult: 1.2, color: "#38bdf8" } },
  { id: "cue-frag-rei-gg", name: "Taco Rei GG", category: "tacos", rarity: "lendario", price: 0, fragmentOnly: true, fragmentCost: 100, blurb: "Preto, roxo e ouro com gemas roxas: o taco do rei.", cueColors: { shaft: "#241536", wrap: "#120826", tip: "#a855f7" }, cueGlow: "#f5c542", cueShape: "fragmento",
    stats: { precisao: 98, forca: 96, efeito: 95, controle: 97 },
    ability: { kind: "furia-dragao", name: "Decreto Real", desc: "Tudo no máximo: força, efeito e mira perfeita na próxima tacada.", uses: 2, cooldownSec: 26, durationSec: 6, powerMult: 1.35, spinMult: 2, color: "#f5c542" } },
  { id: "cue-coroa-gg", name: "Taco Coroa GG", category: "tacos", rarity: "lendario", price: 6500, currency: "gems", blurb: "Preto, ouro e violeta com a coroa GG: o taco de quem manda na mesa.", cueColors: { shaft: "#171021", wrap: "#2e1065", tip: "#f5c542" }, cueGlow: "#a855f7", cueDesign: "coroa-gg-art",
    stats: { precisao: 96, forca: 96, efeito: 92, controle: 94 },
    ability: { kind: "tacada-ouro", name: "Coroação GG", desc: "+40% de força na próxima tacada, com a coroa GG brilhando.", uses: 2, cooldownSec: 20, powerMult: 1.4, color: "#f5c542" } },
  // v4.2: 3 mesas verticais do pacote do dono (arte 2D + textura de
  // feltro dele; tabelas de madeira/ouro e filete neon na cor de
  // cada uma no motor — física e caçapas intactas).
  { id: "table-verde-ouro", name: "Mesa Verde Ouro", category: "mesas", rarity: "epico", price: 6000, blurb: "Feltro verde clássico com logo GG discreto, tabelas de madeira e filete verde com ouro.", felt: "#0c753d", rail: "#69351c", feltPattern: "verde-ouro" },
  { id: "table-azul-diamante", name: "Mesa Azul Diamante", category: "mesas", rarity: "lendario", price: 900, currency: "gems", blurb: "Feltro azul diamante com logo GG discreto, tabelas escuras e filete azul com ouro.", felt: "#0f4191", rail: "#1d2948", feltPattern: "azul-diamante" },
  { id: "table-vermelha-fogo", name: "Mesa Vermelha Fogo", category: "mesas", rarity: "epico", price: 6500, blurb: "Feltro vermelho fogo com logo GG discreto, tabelas escuras e filete vermelho com ouro.", felt: "#81151c", rail: "#311819", feltPattern: "vermelha-fogo" },
  { id: "table-gg-arena", name: "Mesa GG Arena", category: "mesas", rarity: "lendario", price: 1200, currency: "gems", blurb: "Feltro preto com o logo GG dourado e trilhos de neon roxo.", felt: "#0d0a18", rail: "#7c3aed", feltPattern: "gg" },
  { id: "balls-gg-neon-dourado", name: "Bolas GG Neon Dourado", category: "bolas", rarity: "lendario", price: 900, currency: "gems", blurb: "Preto, ouro e neon roxo: o conjunto oficial da casa.", ballGlow: true, ballDisc: "#ffedb3", ballColors: { 1: "#f5c542", 2: "#111114", 3: "#f5c542", 4: "#111114", 5: "#f5c542", 6: "#111114", 7: "#f5c542", 8: "#0a0a0f", 9: "#a855f7", 10: "#a855f7", 11: "#a855f7", 12: "#a855f7", 13: "#a855f7", 14: "#a855f7", 15: "#a855f7" } },
  { id: "fx-coroa-dourada", name: "Rastro Coroa Dourada", category: "efeitos", rarity: "lendario", price: 700, currency: "gems", blurb: "Coroas douradas marcam o caminho da bola branca.", fxColor: "#f5c542" },
  // Degraus que faltavam: primeiro upgrade de taco, primeiro
  // conjunto de bolas raro e um efeito raro no padrão da casa.
  { id: "cue-madeira-nobre", name: "Taco Madeira Nobre", category: "tacos", rarity: "raro", price: 900, blurb: "Madeira nobre escura com filete dourado: o primeiro upgrade.", cueColors: { shaft: "#6b4423", wrap: "#3a2412", tip: "#f5c542" }, cueGlow: "#f5c542", cueDesign: "madeira-nobre-art",
    stats: { precisao: 74, forca: 72, efeito: 64, controle: 76 },
    ability: { kind: "mira-firme", name: "Mira Firme", desc: "Próxima tacada com a linha de mira estendida além da primeira bola.", uses: 2, cooldownSec: 12, color: "#e9d5ff" } },
  { id: "balls-cristal-azul", name: "Bolas Cristal Azul", category: "bolas", rarity: "raro", price: 1400, blurb: "Azul cristal com números bem legíveis em todas as bolas.", ballColors: { 1: "#7dd3fc", 2: "#38bdf8", 3: "#0ea5e9", 4: "#2563eb", 5: "#67e8f9", 6: "#0284c7", 7: "#1d4ed8", 8: "#0c1a2e", 9: "#7dd3fc", 10: "#38bdf8", 11: "#0ea5e9", 12: "#2563eb", 13: "#67e8f9", 14: "#0284c7", 15: "#1d4ed8" } },
  { id: "fx-roxo-neon", name: "Rastro Roxo Neon", category: "efeitos", rarity: "raro", price: 1300, blurb: "Neon roxo vivo atrás da bola branca, no padrão da casa.", fxColor: "#a855f7" },
  // Avatares que já existiam desenhados (AvatarArt) e só faltavam
  // entrar na loja.
  { id: "avatar-gato", name: "Avatar Gato da Mesa", category: "avatares", rarity: "raro", price: 800, blurb: "Silencioso, rápido e de olho na caçapa.", avatarKey: "cat" },
  { id: "avatar-leao", name: "Avatar Leão Rei", category: "avatares", rarity: "epico", price: 1500, blurb: "O rei da mesa não pede licença.", avatarKey: "lion" },
  // Moldura comprável em arte premium (nível Moldura VIP): anel
  // fino de neon roxo, gemas, coroa e placa GG.
  { id: "frame-neon-roxo-gg", name: "Moldura Neon Roxo GG", category: "molduras", rarity: "epico", price: 400, currency: "gems", blurb: "Anel fino de neon roxo com gemas e placa GG.", frameCss: "#a855f7", frameArt: "neon-gg" },
  // Primeiro item de evento fora do Natal: vendido só durante o
  // Evento de Carnaval GG (Admin → Evento, tema "carnaval"); quem
  // comprar continua usando depois que o evento acaba.
  { id: "skin-carnaval", name: "Carnaval GG", category: "peles", rarity: "epico", price: 6500, rank: "A", carnival: true, blurb: "Confete, brilho e samba: a skin oficial do Carnaval GG.", cueColors: { shaft: "#2e1065", wrap: "#17082e", tip: "#f5c542" }, cueGlow: "#e879f9", cueDesign: "carnaval-art",
    stats: { precisao: 88, forca: 86, efeito: 94, controle: 87 },
    ability: { kind: "chama-tripla", name: "Explosão de Confete", desc: "Próxima tacada com efeito triplo e rastro de confete colorido.", uses: 2, cooldownSec: 15, spinMult: 3, color: "#e879f9" } },
  // ------------------------------------------------ v4.0 -------------
  // 12 tacos personalizados do dono (pacote Assets Completos):
  // arte dele no card, modelo 3D próprio com emblema contido
  // (fragmentCue.ts), raridade do pacote. Lendários abaixo do
  // teto do Taco Coroa GG (6.500 diamantes).
  { id: "cue-rei-de-ouro", name: "Taco Rei de Ouro", category: "tacos", rarity: "lendario", price: 6000, currency: "gems", blurb: "Preto e ouro com o leão coroado e espiral dourada no cabo.", cueColors: { shaft: "#17130a", wrap: "#0d0b06", tip: "#f5c542" }, cueGlow: "#f5aa1e", cueShape: "fragmento",
    stats: { precisao: 94, forca: 95, efeito: 88, controle: 93 },
    ability: { kind: "tacada-ouro", name: "Rugido do Rei", desc: "+40% de força na próxima tacada, com o rugido do leão de ouro.", uses: 2, cooldownSec: 20, powerMult: 1.4, color: "#f5aa1e" } },
  { id: "cue-dragao-de-fogo", name: "Taco Dragão de Fogo", category: "tacos", rarity: "lendario", price: 5200, currency: "gems", blurb: "O dragão vermelho enrolado no cabo, entre chamas vivas.", cueColors: { shaft: "#2a0a06", wrap: "#170604", tip: "#ff3b30" }, cueGlow: "#ef4444", cueShape: "fragmento",
    stats: { precisao: 88, forca: 97, efeito: 90, controle: 84 },
    ability: { kind: "furia-dragao", name: "Fúria do Dragão de Fogo", desc: "Próxima tacada com força máxima e explosão de chamas do dragão.", uses: 1, cooldownSec: 25, powerMult: 1.5, color: "#ef4444" } },
  { id: "cue-lobo-de-gelo", name: "Taco Lobo de Gelo", category: "tacos", rarity: "epico", price: 2100, currency: "gems", blurb: "Azul elétrico com o lobo de gelo e raios congelados no cabo.", cueColors: { shaft: "#0b2c52", wrap: "#071a33", tip: "#7dd3fc" }, cueGlow: "#38bdf8", cueShape: "fragmento",
    stats: { precisao: 93, forca: 82, efeito: 88, controle: 92 },
    ability: { kind: "efeito-perfeito", name: "Presa de Gelo", desc: "Efeito máximo na próxima tacada, sem desvio lateral — a presa acerta onde mirar.", uses: 2, cooldownSec: 15, color: "#38bdf8" } },
  { id: "cue-pantera-roxa", name: "Taco Pantera Roxa", category: "tacos", rarity: "epico", price: 2200, currency: "gems", blurb: "Preto profundo com espiral roxa e a pantera de olhos brilhantes.", cueColors: { shaft: "#1c0b2e", wrap: "#0d0618", tip: "#e879f9" }, cueGlow: "#c026ff", cueShape: "fragmento",
    stats: { precisao: 92, forca: 86, efeito: 90, controle: 91 },
    ability: { kind: "corte-luz", name: "Passo da Pantera", desc: "Mostra a linha de desvio da bola branca por 9 segundos, em silêncio como a pantera.", uses: 2, cooldownSec: 18, durationSec: 9, color: "#c026ff" } },
  { id: "cue-alien-venom", name: "Taco Alien Venom", category: "tacos", rarity: "epico", price: 2300, currency: "gems", blurb: "Verde tóxico com o alienígena e espirais venenosas no cabo.", cueColors: { shaft: "#0a1f0a", wrap: "#051205", tip: "#4ade80" }, cueGlow: "#39ff14", cueShape: "fragmento",
    stats: { precisao: 87, forca: 88, efeito: 97, controle: 85 },
    ability: { kind: "efeito-perfeito", name: "Toxina Alienígena", desc: "Efeito máximo na próxima tacada, sem desvio lateral — o veneno alienígena obedece à mira.", uses: 2, cooldownSec: 15, color: "#39ff14" } },
  { id: "cue-bola-8-royal", name: "Taco Bola 8 Royal", category: "tacos", rarity: "raro", price: 4500, blurb: "Mármore preto e branco com a bola 8 coroada no cabo.", cueColors: { shaft: "#e5e7eb", wrap: "#111114", tip: "#38bdf8" }, cueGlow: "#e2e8f0", cueShape: "fragmento",
    stats: { precisao: 89, forca: 84, efeito: 82, controle: 90 },
    ability: { kind: "mira-neon", name: "Mira Royal", desc: "Mostra a trajetória completa da tacada por 7 segundos, como realeza da mesa.", uses: 2, cooldownSec: 18, durationSec: 7, color: "#e2e8f0" } },
  { id: "cue-sakura-dourada", name: "Taco Sakura Dourada", category: "tacos", rarity: "raro", price: 4800, blurb: "Rosa vivo com flores de cerejeira e galhos dourados no cabo.", cueColors: { shaft: "#f9a8d4", wrap: "#831843", tip: "#f472b6" }, cueGlow: "#f472b6", cueShape: "fragmento",
    stats: { precisao: 90, forca: 80, efeito: 89, controle: 91 },
    ability: { kind: "mira-firme", name: "Pétala Certeira", desc: "Próxima tacada com a linha de mira estendida além da primeira bola, leve como pétala.", uses: 2, cooldownSec: 12, color: "#f472b6" } },
  { id: "cue-escorpiao-rubro", name: "Taco Escorpião Rubro", category: "tacos", rarity: "epico", price: 2400, currency: "gems", blurb: "Preto e vermelho com o escorpião rubro pronto para picar.", cueColors: { shaft: "#2a0606", wrap: "#170303", tip: "#ff3b30" }, cueGlow: "#dc2626", cueShape: "fragmento",
    stats: { precisao: 86, forca: 92, efeito: 94, controle: 83 },
    ability: { kind: "chama-tripla", name: "Picada Rubra", desc: "Próxima tacada com efeito triplo e rastro vermelho da picada.", uses: 2, cooldownSec: 15, spinMult: 3, color: "#dc2626" } },
  { id: "cue-raio-cosmico", name: "Taco Raio Cósmico", category: "tacos", rarity: "epico", price: 2500, currency: "gems", blurb: "Azul profundo cortado por raios cósmicos brilhantes.", cueColors: { shaft: "#0a1e4a", wrap: "#050f2a", tip: "#60a5fa" }, cueGlow: "#3b82f6", cueShape: "fragmento",
    stats: { precisao: 91, forca: 93, efeito: 85, controle: 87 },
    ability: { kind: "tacada-ouro", name: "Descarga Cósmica", desc: "+40% de força na próxima tacada, com descarga de raios cósmicos.", uses: 1, cooldownSec: 20, powerMult: 1.4, color: "#3b82f6" } },
  { id: "cue-galaxia-estelar", name: "Taco Galáxia Estelar", category: "tacos", rarity: "lendario", price: 5000, currency: "gems", blurb: "Roxo profundo com um planeta brilhante e poeira de estrelas.", cueColors: { shaft: "#2e1065", wrap: "#17082e", tip: "#e879f9" }, cueGlow: "#c026ff", cueShape: "fragmento",
    stats: { precisao: 95, forca: 89, efeito: 92, controle: 94 },
    ability: { kind: "mira-neon", name: "Órbita Perfeita", desc: "Mostra a trajetória completa da tacada por 10 segundos, em órbita perfeita.", uses: 2, cooldownSec: 18, durationSec: 10, color: "#c026ff" } },
  { id: "cue-serpente-dourada", name: "Taco Serpente Dourada", category: "tacos", rarity: "lendario", price: 5400, currency: "gems", blurb: "A serpente de ouro enrolada no cabo preto, escama por escama.", cueColors: { shaft: "#17130a", wrap: "#0d0b06", tip: "#f5c542" }, cueGlow: "#f5c542", cueShape: "fragmento",
    stats: { precisao: 92, forca: 91, efeito: 96, controle: 90 },
    ability: { kind: "chama-tripla", name: "Bote Dourado", desc: "Próxima tacada com efeito triplo e rastro dourado da serpente.", uses: 2, cooldownSec: 16, spinMult: 3, color: "#f5c542" } },
  { id: "cue-dragao-de-gelo", name: "Taco Dragão de Gelo", category: "tacos", rarity: "lendario", price: 5600, currency: "gems", blurb: "Cristal azul com o dragão de gelo e facetas congeladas.", cueColors: { shaft: "#7dd3fc", wrap: "#0b3d66", tip: "#e0f2fe" }, cueGlow: "#7dd3fc", cueShape: "fragmento",
    stats: { precisao: 94, forca: 90, efeito: 93, controle: 95 },
    ability: { kind: "efeito-perfeito", name: "Sopro Congelante", desc: "Efeito máximo na próxima tacada, sem desvio lateral — sopro de gelo direto ao alvo.", uses: 2, cooldownSec: 15, color: "#7dd3fc" } },
];

// ------------------------------------------------------------- recarga -----
// Área de Recarga packs — mirrors EXCHANGE_PACKS on the server.
export interface ExchangePack {
  id: string;
  payCurrency: "coins" | "gems";
  pay: number;
  getCurrency: "coins" | "gems";
  get: number;
  tag?: string;
}

export const EXCHANGE_PACKS: ExchangePack[] = [
  { id: "pack-moedas-s", payCurrency: "gems", pay: 50, getCurrency: "coins", get: 4000 },
  { id: "pack-moedas-m", payCurrency: "gems", pay: 120, getCurrency: "coins", get: 9600, tag: "Mais popular" },
  { id: "pack-moedas-l", payCurrency: "gems", pay: 300, getCurrency: "coins", get: 24000, tag: "Melhor valor" },
  { id: "pack-gemas-s", payCurrency: "coins", pay: 3000, getCurrency: "gems", get: 30 },
  { id: "pack-gemas-m", payCurrency: "coins", pay: 8000, getCurrency: "gems", get: 80, tag: "Mais popular" },
  { id: "pack-gemas-l", payCurrency: "coins", pay: 20000, getCurrency: "gems", get: 200, tag: "Melhor valor" },
];

// --------------------------------------------------------- Passe de Elite --
// Mirrors PASS_TIERS on the server: cumulative points per tier and the
// reward of each track.
export interface PassRewardDef {
  coins?: number;
  gems?: number;
  itemId?: string;
}

export interface PassTierDef {
  tier: number;
  points: number;
  free: PassRewardDef;
  elite: PassRewardDef;
}

export const PASS_TIERS: PassTierDef[] = [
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

// ------------------------------------------------- Assistir e Ganhar track --
// Mirrors AD_TIERS on the server: reward unlocked at each total-views mark.
export interface AdTier {
  views: number;
  kind: "coins" | "gems" | "trial" | "skin";
  amount?: number;
  label: string;
}

/** Tacos exclusivos de fragmentos (v3.2), na ordem da tela. */
export const FRAGMENT_CUE_IDS = [
  "cue-frag-bambu",
  "cue-frag-retro",
  "cue-frag-tsunami",
  "cue-frag-vulcao",
  "cue-frag-fenix",
  "cue-frag-tempestade",
  "cue-frag-samurai",
  "cue-frag-dragao-celestial",
  "cue-frag-rei-gg",
] as const;

export const AD_TIERS: AdTier[] = [
  { views: 3, kind: "coins", amount: 3000, label: "3.000 moedas" },
  { views: 6, kind: "gems", amount: 30, label: "30 diamantes" },
  { views: 10, kind: "trial", label: "Taco Dourado da Coroa por 1h" },
  { views: 15, kind: "coins", amount: 10000, label: "10.000 moedas" },
  { views: 20, kind: "gems", amount: 100, label: "100 diamantes" },
  { views: 25, kind: "coins", amount: 60000, label: "60.000 moedas" },
  { views: 30, kind: "skin", label: "Pele do Dragão do Fogo — para sempre" },
];

// ------------------------------------------------------- live catalog sync --
// The Painel Admin edits the shop live: the server stores edited items,
// brand-new items and removed ids (getCatalogSync), and the app applies them
// over the built-in catalog below. Everything in the game — shop, previews
// and the in-match cue/table — reads through getShopItems()/itemById(), so an
// admin edit shows up everywhere without an app update.
let effectiveItems: ShopItem[] = SHOP_ITEMS;

/** Renomes do pente fino v2.82 (só exibição — id/preço/inventário não
 * mudam): nome antigo conhecido por id, para um override do Admin
 * salvo antes do renome não ressuscitar o nome velho na loja. */
const RENAMED_ITEM_OLD_NAMES: Record<string, string> = {
  "skin-gelo-eterno": "Pele Gelo Eterno",
  "balls-natal": "Bolas Natal",
  "table-neon": "Mesa Roxo Neon",
  "frame-dragon": "Moldura Dragon de Gemas",
  "cue-gold": "Taco Dourado Lendário",
};

export function getShopItems(): ShopItem[] {
  return effectiveItems;
}

export function applyCatalogSync(
  overrides: ShopItem[],
  customItems: ShopItem[],
  removedIds: string[],
): void {
  const removed = new Set(removedIds);
  const byId = new Map<string, ShopItem>();
  for (const item of SHOP_ITEMS) {
    if (!removed.has(item.id)) byId.set(item.id, item);
  }
  for (const item of overrides) {
    if (removed.has(item.id)) continue;
    const builtin = byId.get(item.id);
    // Fotos travadas (Versão 2.59): um override do Admin nunca destrava
    // uma foto do jogo — o locked do item embutido sobrevive à edição.
    // Pente fino v2.82 (integração): override salvo ANTES dos renomes
    // guarda o nome antigo no JSON — se o nome gravado é exatamente o
    // nome antigo conhecido daquele id, vale o nome novo do catálogo
    // (nome editado de propósito pelo dono, diferente dos dois, fica).
    // E os campos visuais que o editor do Admin não mandava
    // (frameArt/christmas/ballGlow/feltPattern/modelKey/crown) vêm do
    // item embutido quando o override não os traz — editar preço no
    // Admin não pode apagar a arte da moldura nem o efeito neon.
    const renamed = builtin !== undefined && RENAMED_ITEM_OLD_NAMES[item.id] === item.name;
    byId.set(item.id, {
      ...item,
      name: renamed ? builtin.name : item.name,
      locked: builtin?.locked ?? item.locked,
      // v3.2: taco de fragmentos nunca vira vendável por override.
      fragmentOnly: builtin?.fragmentOnly ?? item.fragmentOnly,
      fragmentCost: builtin?.fragmentCost ?? item.fragmentCost,
      cueShape: builtin?.fragmentOnly ? builtin.cueShape : item.cueShape,
      // Moldura VIP (Versão 2.92): override salvo antes da arte nova
      // guarda frameArt "crown" — a arte VIP vence esse valor antigo.
      frameArt:
        item.id === "frame-vip" && item.frameArt === "crown"
          ? "vip"
          : (item.frameArt ?? builtin?.frameArt),
      // v4.9 (auditoria): override salvo antes da correção não traz
      // passOnly/eventOnly/rewardOnly — herda do item embutido para
      // editar preço/nome não pôr à venda item de passe/evento/
      // recompensa. false EXPLÍCITO (Admin desligou de propósito)
      // é respeitado: ?? só herda quando o campo está ausente.
      passOnly: item.passOnly ?? builtin?.passOnly,
      eventOnly: item.eventOnly ?? builtin?.eventOnly,
      rewardOnly: item.rewardOnly ?? builtin?.rewardOnly,
      unlockOnlineWins: item.unlockOnlineWins ?? builtin?.unlockOnlineWins,
      staffOnly: item.staffOnly ?? builtin?.staffOnly,
      ownerOnly: item.ownerOnly ?? builtin?.ownerOnly,
      christmas: item.christmas ?? builtin?.christmas,
      carnival: item.carnival ?? builtin?.carnival,
      ballGlow: item.ballGlow ?? builtin?.ballGlow,
      feltPattern: item.feltPattern ?? builtin?.feltPattern,
      modelKey: item.modelKey ?? builtin?.modelKey,
      crown: item.crown ?? builtin?.crown,
    });
  }
  for (const item of customItems) {
    if (!removed.has(item.id)) byId.set(item.id, item);
  }
  effectiveItems = [...byId.values()];
}

export function itemById(id: string): ShopItem {
  return (
    effectiveItems.find((i) => i.id === id) ??
    effectiveItems[0] ??
    SHOP_ITEMS[0]!
  );
}

export interface AvatarDef {
  key: string;
  label: string;
  // drawn Lucide icon rendered by the UI — no emoji anywhere in the game
  icon: LucideIcon;
  bg: string;
}

export const AVATARS: AvatarDef[] = [
  { key: "astro", label: "Astronauta", icon: AstroArt, bg: "linear-gradient(135deg,#312e81,#7c3aed)" },
  { key: "fox", label: "Raposa", icon: FoxArt, bg: "linear-gradient(135deg,#9a3412,#ea580c)" },
  { key: "shark", label: "Tubarão", icon: SharkArt, bg: "linear-gradient(135deg,#0c4a6e,#0284c7)" },
  { key: "robot", label: "Robô", icon: RobotArt, bg: "linear-gradient(135deg,#334155,#0ea5e9)" },
  { key: "queen", label: "Rainha", icon: QueenArt, bg: "linear-gradient(135deg,#831843,#db2777)" },
  { key: "skull", label: "Caveira", icon: SkullArt, bg: "linear-gradient(135deg,#1c1917,#57534e)" },
  { key: "dragon", label: "Dragão", icon: DragonArt, bg: "linear-gradient(135deg,#065f46,#0ea5e9)" },
  { key: "cat", label: "Gato", icon: CatArt, bg: "linear-gradient(135deg,#713f12,#eab308)" },
  { key: "lion", label: "Leão", icon: LionArt, bg: "linear-gradient(135deg,#78350f,#d97706)" },
  // Passe Dragon (paid track): the owner's 7-star dragon sphere as the
  // profile picture — AvatarBadge renders its real image (AVATAR_IMAGES
  // in itemImages.ts) instead of the fallback icon below
  { key: "dragon-sphere", label: "Esfera do Dragão — 7 Estrelas", icon: Sparkles, bg: "linear-gradient(135deg,#b45309,#f97316)" },
  // Fotos do pódio do campeonato (Versão 2.59): o AvatarBadge rende a
  // imagem real (AVATAR_IMAGES) — ícone e fundo aqui são só o fallback
  // caso a imagem falhe, e o label alimenta o alt da imagem.
  { key: "foto-campeao-gg", label: "Foto Campeão do GG", icon: Trophy, bg: "linear-gradient(135deg,#713f12,#f5c542)" },
  { key: "foto-vice-campeao-gg", label: "Foto Vice-Campeão do GG", icon: Medal, bg: "linear-gradient(135deg,#334155,#c0c6d4)" },
  { key: "foto-3-lugar-gg", label: "Foto 3º Lugar do GG", icon: Medal, bg: "linear-gradient(135deg,#7c2d12,#d08a4e)" },
  // Fotos de vitórias e exclusivas (Versão 2.60): fallback do AvatarBadge.
  { key: "foto-veterano-gg", label: "Foto Veterano do GG", icon: Trophy, bg: "linear-gradient(135deg,#1e3a8a,#3b82f6)" },
  { key: "foto-mestre-gg", label: "Foto Mestre do GG", icon: Medal, bg: "linear-gradient(135deg,#14532d,#22c55e)" },
  { key: "foto-lenda-gg", label: "Foto Lenda do GG", icon: Crown, bg: "linear-gradient(135deg,#7f1d1d,#ef4444)" },
  { key: "foto-moderador-gg", label: "Foto Moderador do GG", icon: Shield, bg: "linear-gradient(135deg,#1e3a8a,#1e40af)" },
  { key: "foto-dono-gg", label: "Foto Dono do GG", icon: Crown, bg: "linear-gradient(135deg,#713f12,#f5c542)" },
];

export function avatarByKey(key: string): AvatarDef {
  return AVATARS.find((a) => a.key === key) ?? AVATARS[0]!;
}

export interface MissionDef {
  id: string;
  title: string;
  desc: string;
  kind: "diaria" | "semanal";
}

export const MISSIONS: MissionDef[] = [
  { id: "daily-play-1", title: "Entrar na mesa", desc: "Jogue 1 partida hoje", kind: "diaria" },
  { id: "daily-pot-5", title: "Mão quente", desc: "Encaçape 5 bolas hoje", kind: "diaria" },
  { id: "daily-win-1", title: "Vitória do dia", desc: "Vença 1 partida hoje", kind: "diaria" },
  { id: "daily-win-3", title: "Vitória tripla", desc: "Vença 3 partidas hoje", kind: "diaria" },
  { id: "daily-win-hard", title: "Desafio expert", desc: "Vença a IA — Expert", kind: "diaria" },
  { id: "weekly-win-5", title: "Sequência vencedora", desc: "Vença 5 partidas nesta semana", kind: "semanal" },
  { id: "weekly-pot-40", title: "Colecionador de caçapas", desc: "Encaçape 40 bolas nesta semana", kind: "semanal" },
];

export interface AchievementDef {
  id: string;
  title: string;
  desc: string;
  icon: string;
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "first-win", title: "Primeira vitória", desc: "Vença sua primeira partida", icon: "trophy" },
  { id: "wins-10", title: "Veterano", desc: "Vença 10 partidas", icon: "medal" },
  { id: "wins-50", title: "Lenda da mesa", desc: "Vença 50 partidas", icon: "crown" },
  { id: "pot-100", title: "Encaçapador", desc: "Encaçape 100 bolas no total", icon: "target" },
  { id: "pot-500", title: "Máquina de caçapas", desc: "Encaçape 500 bolas no total", icon: "flame" },
  { id: "win-hard", title: "Caçador de experts", desc: "Vença a IA — Expert", icon: "zap" },
  { id: "win-9ball", title: "Rei do 9 Ball", desc: "Vença uma partida de 9 Ball", icon: "nine" },
  { id: "champion", title: "Campeão de torneio", desc: "Vença um torneio GG Bilhar", icon: "award" },
  { id: "rich-5000", title: "Cofre cheio", desc: "Acumule 5.000 moedas", icon: "coins" },
  { id: "collector-5", title: "Colecionador", desc: "Tenha 10 itens no inventário", icon: "package" },
  // v3.3 (pedido do dono): 2 conquistas bem difíceis, de longo prazo,
  // com recompensa à altura paga pelo servidor uma única vez.
  { id: "online-wins-500", title: "Lenda Viva GG", desc: "Vença 500 partidas online — prêmio: 50.000 moedas + 250 diamantes", icon: "crown" },
  { id: "pot-5000", title: "Imortal da Mesa", desc: "Encaçape 5.000 bolas no total — prêmio: 25.000 moedas + 100 diamantes", icon: "flame" },
];

// ------------------------------------------------------- demo data (labeled) --
// Ranking rivals and tournament opponents are demonstration data for this
// first version, as the brief allows ("dados locais ou de teste claramente
// identificados"). They are rendered with a visible "demonstração" label.

export interface RankRow {
  name: string;
  avatar: string;
  level: number;
  wins: number;
  points: number;
}

export const DEMO_RANKING: RankRow[] = [
  { name: "ReiDaMesa", avatar: "lion", level: 32, wins: 412, points: 9840 },
  { name: "SinucaPro", avatar: "shark", level: 29, wins: 377, points: 9120 },
  { name: "RainhaDo8", avatar: "queen", level: 27, wins: 340, points: 8650 },
  { name: "TacoDeOuro", avatar: "astro", level: 25, wins: 301, points: 7980 },
  { name: "Fantasma", avatar: "skull", level: 24, wins: 288, points: 7410 },
  { name: "BilharBoy", avatar: "fox", level: 21, wins: 244, points: 6720 },
  { name: "MiraLaser", avatar: "robot", level: 19, wins: 205, points: 5980 },
  { name: "GataDaMesa", avatar: "cat", level: 17, wins: 176, points: 5230 },
];

export const DEMO_OPPONENTS = [
  "BilharBoy",
  "MiraLaser",
  "GataDaMesa",
  "Fantasma",
  "TacoDeOuro",
  "SinucaPro",
  "RainhaDo8",
];

export const AI_NAMES: Record<string, string> = {
  facil: "IA — Aprendiz",
  medio: "IA — Desafiante",
  dificil: "IA — Expert",
};

/** Display persona for the AI plates in a match (reference-game style):
 * a level badge and an XP bar fill per difficulty. Presentation only —
 * the bar carries no numbers, just the persona's progress fill. */
export const AI_LEVELS: Record<string, { level: number; xpPct: number }> = {
  facil: { level: 6, xpPct: 40 },
  medio: { level: 12, xpPct: 65 },
  dificil: { level: 15, xpPct: 82 },
};

export const BALL_COLORS: Record<number, string> = {
  1: "#f6c90e",
  2: "#1d4ed8",
  3: "#dc2626",
  4: "#7c3aed",
  5: "#f97316",
  6: "#16a34a",
  7: "#991b1b",
  8: "#111114",
  9: "#f6c90e",
  10: "#1d4ed8",
  11: "#dc2626",
  12: "#7c3aed",
  13: "#f97316",
  14: "#16a34a",
  15: "#991b1b",
};

/** Cores e disco do número do conjunto de bolas equipado — o engine, os
 * pratos da partida e a pré-visualização da loja leem daqui, nunca do
 * BALL_COLORS fixo. Item desconhecido cai no clássico. */
export function ballSetColors(itemId: string | undefined | null): Record<number, string> {
  return itemById(itemId ?? "balls-classic").ballColors ?? BALL_COLORS;
}

export function ballSetDisc(itemId: string | undefined | null): string {
  return itemById(itemId ?? "balls-classic").ballDisc ?? "#f8f7f2";
}

/** O conjunto equipado tem o efeito neon na partida (halo + rastro)?
 * Só itens marcados com `ballGlow` (Bolas Neon) — clássico e douradas
 * não ganham o efeito. */ 
export function ballSetGlow(itemId: string | undefined | null): boolean {
  return itemById(itemId ?? "balls-classic").ballGlow === true;
}

/** Padrão pintado no feltro da mesa equipada. A Mesa Diamante ganha
 * facetas/faíscas (pente fino B-V6) sem alargar o enum feltPattern
 * do catálogo/servidor/Admin — quem monta a partida/preview lê
 * daqui: feltPattern: feltPatternOf(itemDaMesa). */
export function feltPatternOf(item: ShopItem): "natal" | "diamante" | "gg" | "verde-ouro" | "azul-diamante" | "vermelha-fogo" | undefined {
  if (item.id === "table-diamond") return "diamante";
  return item.feltPattern;
}
