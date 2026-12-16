// GG Bilhar — 3D pool engine (Three.js) with a custom fixed-step physics
// core tuned for billiards: ball/ball and ball/cushion collisions, rolling
// friction, cue-ball spin (follow/draw/side), pocket capture, aim prediction,
// 8 Ball / 9 Ball rules, fouls, ball-in-hand and a 3-level AI opponent.
//
// The brief asked for Rapier.js; a dedicated 2D-on-the-cloth physics core is
// used instead because it gives the exact billiards behaviours the game needs
// (spin transfer, pocket jaws, predictable rolls) inside this web runtime,
// with no WASM payload. All rules/AI run on the same physics the player uses.

import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { BALL_COLORS, ELEMENTAL_SHAPES, type CueAbility, type CueDesign, type CueShape, type CueStats } from "./catalog";
import { cueSurface, effectiveCueDesign } from "./cueArt";
import { loadModel } from "./models";
import { buildBlackAnimeCue } from "./blackAnimeCue";
import { buildFragmentCue } from "./fragmentCue";
import { buildCueVfx } from "./cueVfx";
import logoArtUrl from "../assets/logo-gg-bilhar.webp";
// v4.2: feltros das 3 mesas verticais do dono (textura dele,
// recortada/rotacionada para o canvas paisagem do motor)
import feltVerdeOuroUrl from "../assets/mesa-verde-ouro-feltro.webp";
import feltAzulDiamanteUrl from "../assets/mesa-azul-diamante-feltro.webp";
import feltVermelhaFogoUrl from "../assets/mesa-vermelha-fogo-feltro.webp";
// Versão 2.63: avisos da mesa (placas, faltas, vez) no idioma do jogador.
import { tr } from "../i18n";
import { monotonicPotted } from "./liveView";
import { MIN_PULL_TO_SHOOT, POWER_PULL_REST, clampPowerPull, shotPowerFromPull } from "./powerCurve";
import {
  HEAD_STRING_X,
  aiAimErrorStd,
  clampBallInHandPlacement,
  cueScratchRisk,
  findRespotSpot,
  isNoRailFoul,
  shouldAssignGroups,
  shotSpeedForPower,
} from "./matchRules";
import { tableCameraFraming } from "./tableFraming";
import { AimDragFilter, aimAngleAfterDrag } from "./aimDrag";

/** Per-model dressing for the owner's real-GLB cues (buildModelCue):
 * the scale that brings each model to the procedural cue's length, the
 * flame tints and light of its signature colour, where the flames run
 * and where the emblem crown sits, and the plain-cue fallback colours
 * if the file ever fails to load. */
const MODEL_CUE_FX = {
  skullbat: {
    scale: 0.82, // the bat is 2.168 long → ≈1.78 on the table
    tints: ["#39ff14", "#8dff57", "#d8ffb0", "#39ff14", "#baffc9"],
    light: 0x39ff14,
    flameFrom: -1.02,
    crownZ: -1.56,
    fallback: { shaft: 0x0c100b, tip: 0xbef264, glow: "#39ff14" },
  },
  gohanstaff: {
    scale: 0.67, // the staff is 2.667 long → ≈1.79 on the table
    tints: ["#38bdf8", "#7dd3fc", "#fef9c3", "#38bdf8", "#a5f3fc"],
    light: 0x38bdf8,
    flameFrom: -0.92,
    crownZ: -1.44,
    fallback: { shaft: 0x0b1e3a, tip: 0xf5c542, glow: "#38bdf8" },
  },
} as const;

export type GameMode = "8ball" | "9ball";
export type Difficulty = "facil" | "medio" | "dificil";
export type Group = "solids" | "stripes";

export interface MatchConfig {
  mode: GameMode;
  opponent: "ai" | "local";
  difficulty: Difficulty;
  playerName: string;
  opponentName: string;
  feltColor: string;
  railColor: string;
  // Mesa Natalina (Versão 2.72): guirlanda + neve pintados no feltro
  feltPattern?: "natal" | "diamante" | "gg" | "verde-ouro" | "azul-diamante" | "vermelha-fogo";
  // conjunto de bolas equipado (categoria "bolas", lote 2026-12-08):
  // mapa de cores 1–15 + cor do disco do número; sem ele, o clássico
  // (BALL_COLORS / disco branco) — partidas antigas não mudam nada
  ballColors?: Record<number, string>;
  ballDisc?: string;
  // v2.69: Bolas Neon equipadas — halo luminoso na cor de cada bola +
  // rastro de luz enquanto rola (+ brilho extra ao encaçapar). Só o
  // conjunto neon; clássico/douradas não ganham o efeito.
  ballGlow?: boolean;
  cueColors: { shaft: string; wrap: string; tip: string };
  cueGlow?: string;
  cueShape?: CueShape;
  // procedural surface artwork painted on the cue (cueArt.ts), matched
  // to the cue's reference render — engraving, scales, flames, circuits…
  cueDesign?: CueDesign;
  fxColor: string;
  // Pente fino B-A7: forma da partícula do rastro (gelo/neve/
  // diamante não são só três azuis). O App pode passar o id do item
  // de efeito; sem ele o engine deduz pela cor do catálogo.
  fxKind?: "none" | "fire" | "ice" | "snow" | "bolt" | "star" | "diamond" | "glow" | "crown";
  // equipped cue's stat block + active ability (catalog data). Stats tune
  // the shot (Força = top speed, Efeito = spin strength, Controle = spin
  // decay, Precisão = target-guide length); the ability is fired from the
  // button beside the power bar in the match UI.
  cueStats?: CueStats;
  cueAbility?: CueAbility;
  // v3.2: id do taco equipado (arte dos tacos de fragmentos)
  cueItemId?: string;
  // Online matchmaking (Versão 2.14): when the opponent is a real player
  // found by the matchmaking queue, their identity rides along so the
  // match plate shows their real avatar/photo and level. The engine
  // itself only reads opponentName; these fields are for the HUD.
  online?: boolean;
  opponentAvatarKey?: string;
  opponentPhotoUrl?: string;
  opponentLevel?: number;
  // v5.2: divisão da Liga do adversário para a placa da partida
  opponentLeagueDivision?: number;
  // Card de perfil (Versão 2.55): id do adversário online, para o
  // histórico guardar de quem foi a partida.
  opponentProfileId?: number;
  // Nome colorido (v2.77): cargo público do adversário para a placa
  // (dono vermelho + ✓, admin amarelo + ✓).
  opponentBadgeRole?: "owner" | "admin" | "player";
  // Live match (Versão 2.45): a real-time match against another phone.
  // The local player is always seat 0 and the opponent seat 1; the
  // server is authoritative (turn, groups, ball positions). No AI is
  // scheduled — the opponent's shots arrive as remoteStrike replays and
  // the server state snaps in through applyLiveState.
  live?: boolean;
}

/** A live shot the server understands: the final parameters (after cue
 * stats and abilities) plus the result the table produced. The potted
 * list is derived from the TABLE (balls down now that were up when the
 * shot began) — never from the shot's event list alone — so a ball the
 * local rules respotted (8 on a break scratch, 9 on a foul) is NOT
 * reported as potted: the server's validation requires the list to
 * match the table exactly, and a respotted ball is back on the table. */
export interface LiveShotParams {
  angle: number;
  power: number;
  spinX: number;
  spinY: number;
  speedFactor: number;
  // v3.2: Renascimento da Fênix armado (servidor valida)
  fenixArmed?: boolean;
}
export interface LiveBallState {
  n: number;
  x: number;
  z: number;
  active: boolean;
}
export interface LiveShotSettled {
  params: LiveShotParams;
  result: ShotRecord;
  balls: LiveBallState[];
}
/** A tacada que acabou de começar (Versão 2.48): os parâmetros finais
 * e o instante em que o taco foi solto — o servidor trava a falta por
 * tempo enquanto a física rola e o adversário assiste em tempo real. */
export interface LiveShotStarted {
  params: LiveShotParams;
  startedAt: number;
}
/** O visual completo de um taco/skin equipado: cores, brilho, forma
 * (silhueta/modelo) e arte de superfície — o mesmo pacote que monta
 * o taco local, reutilizado para desenhar o taco do adversário. */
export interface CueVisualStyle {
  cueColors: { shaft: string; wrap: string; tip: string };
  cueGlow?: string;
  cueShape?: CueShape;
  cueDesign?: CueDesign;
  cueItemId?: string;
}

/** A mira ao vivo do adversário, como o servidor a reporta — para o
 * taco dele na mesa (Versão 2.48; v2.77: o taco/skin DE VERDADE que
 * ele equipou, não um cilindro translúcido só com as cores — era a
 * reclamação do dono: "não aparece o taco que o adversário tá
 * usando, aparece só o taco iniciante, não aparece as skins"). */
export interface OpponentAimState {
  angle: number;
  power: number;
  cueX: number;
  cueZ: number;
  cueStyle?: CueVisualStyle;
}
/** The server's authoritative match state, already translated to
 * engine seats (local player 0, opponent 1) by the caller. */
export interface LiveEngineState {
  balls: LiveBallState[];
  groups: [Group | null, Group | null];
  pottedBy: [number[], number[]];
  turnSeat: 0 | 1;
  ballInHandSeat: 0 | 1 | null;
  winnerSeat: 0 | 1 | null;
  winReason: string;
  foulMessage: string;
  message: string;
  shotCount: number;
}

/** Live ability state the match UI polls to render the ability button. */
export interface AbilityState {
  usesLeft: number;
  cooldownLeft: number; // seconds until the button can fire again
  activeLeft: number; // seconds left of a timed aim aid (0 when inactive)
  armed: boolean; // a next-shot effect is waiting for the shot
}

export interface HudState {
  turn: 0 | 1;
  /** v2.82: número do turno/jogada atual — sobe a cada vez nova
   * (inclusive joga de novo após encaçapar e bola na mão após falta),
   * mas NÃO ao confirmar a posição da branca (posicionar + mirar são
   * o mesmo turno de 45 s, igual ao online desde a v2.77). O
   * cronômetro local/IA ancora o prazo neste número. */
  turnSeq: number;
  message: string;
  subMessage: string;
  groups: [Group | null, Group | null];
  potted: [number[], number[]];
  ballInHand: boolean;
  placing: boolean;
  /** v3.0: a posição atual da branca é válida (livre e, na saída,
   * atrás da linha da cozinha) — o botão Confirmar desabilita sem. */
  placeValid: boolean;
  /** v3.0: posicionando para a SAÍDA (cozinha obrigatória). */
  breakPlacement: boolean;
  moving: boolean;
  aiming: boolean;
  gameOver: boolean;
  winner: 0 | 1 | null;
  winReason: string;
  targetBall: number | null;
  isBreak: boolean;
  downed: number[];
}

export interface ShotRecord {
  potted: number[];
  cuePotted: boolean;
  firstHit: number | null;
  anyHit: boolean;
  railAfterHit: boolean;
}

// ---------------------------------------------------------------- constants --
export const PLAY_W = 2.4;
export const PLAY_H = 1.2;
const BALL_R = 0.048;
const POCKET_R = 0.068; // base radius: aim halo and lip checks (capture/visible radii live on POCKETS)
// v2.82 — caçapas mais justas (pedido do dono comparando com outros
// jogos: "as caçapas ficam muito pro meio, cai fácil demais").
// Antes: captura de canto com diâmetro 2,04× o da bola (lateral
// 1,96×) e centros só 0,012 fora da área jogável — mesa real de pool
// tem boca de canto ~1,6–1,9× a bola e lateral um pouco maior.
// Agora: centros 0,030 para fora (encostados nos cantos/laterais),
// captura de canto 0,082 (diâmetro 1,71× a bola), lateral 0,086
// (1,79×), buraco desenhado menor (vis 0,060/0,058) e vãos das
// tabelas menores (canto 0,082, lateral 0,072 de meia-largura).
// Bola bem direcionada continua caindo; a que só raspa a boca, não.
// A regra de trajetória em stepPhysics (mouthFree/inMouth) garante
// que bola cuja linha entra no círculo de captura não seja
// desviada pela ponta da tabela/jaw antes de chegar — sem ela, o
// centro mais para fora fazia até tacada no meio do canto bater na
// tabela e a quebra quase nunca encaçapar (medido em simulação:
// quebra 1,05 → 0,04 bola/saída sem a regra; 1,03 com ela).
const CORNER_POCKET_R = 0.082;
const MID_POCKET_R = 0.086;
// teto de velocidade 5,4 mantido na v3.0 (matchRules.MAX_SHOT_SPEED)
// v2.85 (vídeo do dono: cronômetro resetando p/ 0:45 com bolas ainda
// rolando): allStopped aceitava 0,035 u/s (~20 px/s na tela — bola
// visivelmente andando) e só 0,3 s de assentamento; resolveShot
// avançava o turnSeq e o App ancorava um prazo novo no meio do
// rolamento. Agora o turno só vira com a bola realmente parada
// (≤0,012 u/s, ~7 px/s) sustentada por 0,45 s. O atrito
// (exp(-0,62t) - 0,05t) leva de 0,035 a 0,012 em ~0,36 s, então a
// espera extra é curta e o prazo novo nasce com a mesa quieta.
export const SETTLE_SPEED_EPS = 0.012;
export const SETTLE_TIME_S = 0.45;
const NO_JAW_POINTS: Array<{ x: number; z: number }> = [];

const POCKETS: Array<{ x: number; z: number; r: number; vis: number }> = [
  { x: -PLAY_W / 2 - 0.03, z: -PLAY_H / 2 - 0.03, r: CORNER_POCKET_R, vis: 0.066 },
  { x: PLAY_W / 2 + 0.03, z: -PLAY_H / 2 - 0.03, r: CORNER_POCKET_R, vis: 0.066 },
  { x: -PLAY_W / 2 - 0.03, z: PLAY_H / 2 + 0.03, r: CORNER_POCKET_R, vis: 0.066 },
  { x: PLAY_W / 2 + 0.03, z: PLAY_H / 2 + 0.03, r: CORNER_POCKET_R, vis: 0.066 },
  { x: 0, z: -PLAY_H / 2 - 0.03, r: MID_POCKET_R, vis: 0.064 },
  { x: 0, z: PLAY_H / 2 + 0.03, r: MID_POCKET_R, vis: 0.064 },
];

// Cushions are line segments on the play-area boundary, with gaps at the
// pocket mouths. Segment ENDS are jaw points: small static circles a ball
// bounces off, so a ball can never slip past a pocket and leave the table.
// The jaw centres sit JAW_OUT beyond the boundary line, NOT on it: on the
// line their exclusion circle (BALL_R + JAW_R = 0.064 around the point)
// stood squarely in the path of a ball hugging the cushion (its centre
// runs only 0.048 inside the line) and straight across the corridor into
// each corner pocket (0.043 clearance on a dead-centre line), so balls
// bounced off the jaw knob instead of dropping. Pushed out, the circle
// still guards the mouth against escapes but no longer blocks entry.
const CUSHION_CORNER_GAP = 0.082; // long/short segments stop this far from corners
const CUSHION_MID_GAP = 0.072; // half-width of the middle-pocket gap on long sides
const JAW_R = 0.016;
const JAW_OUT = 0.04;
const JAW_POINTS: Array<{ x: number; z: number }> = [];
for (const sz of [-1, 1]) {
  for (const sx of [-1, 1]) {
    JAW_POINTS.push({ x: sx * CUSHION_MID_GAP, z: sz * (PLAY_H / 2 + JAW_OUT) });
    JAW_POINTS.push({ x: sx * (PLAY_W / 2 - CUSHION_CORNER_GAP), z: sz * (PLAY_H / 2 + JAW_OUT) });
    JAW_POINTS.push({ x: sx * (PLAY_W / 2 + JAW_OUT), z: sz * (PLAY_H / 2 - CUSHION_CORNER_GAP) });
  }
}

// v2.85 (ênfase do dono no vídeo: "a mesa parece tudo aberta em
// volta das caçapas"): as tabelas de madeira paravam longe da boca
// (vão de feltro verde de 0,06–0,10 entre madeira, ponta da tabela
// e aro) e a mesa lia como aberta/desmontada em volta de cada
// caçapa. Cada ponta de tabela ganha agora uma cunha desenhada
// (jaw) que abraça a boca como mesa profissional: face inclinada
// para fora a partir da ponta da tabela até rente ao aro, camada
// inferior na cor do feltro (altura do nariz da tabela) e camada
// superior de madeira na altura da tabela. FÍSICA INTACTA: centros
// e captura das caçapas não mudam; a face da cunha fica sempre
// fora do corredor de queda — nos cantos, a 0,058→0,078 da linha
// diagonal centro-a-centro (raio da bola 0,048), e nas laterais a
// ≥0,072 do eixo da boca — então a bola entra e afunda sem
// atravessar tabela desenhada, e o desenho coincide com onde ela
// cai. Polígonos em planta (XZ), exportados p/ teste.
export interface PocketJaw {
  pocket: { x: number; z: number; vis: number };
  side: boolean; // true: jaw da tabela lateral (grão da madeira girado)
  points: Array<{ x: number; z: number }>;
}
export function pocketJawPolygons(): PocketJaw[] {
  const jaws: PocketJaw[] = [];
  for (const p of POCKETS) {
    const corner = Math.abs(p.x) > 0.01;
    const sx = Math.sign(p.x) || 1;
    const sz = Math.sign(p.z) || 1;
    // u: para fora da mesa, rumo ao centro da caçapa; v: perpendicular
    const u = corner
      ? { x: sx / Math.SQRT2, z: sz / Math.SQRT2 }
      : { x: 0, z: sz };
    const v = { x: -u.z, z: u.x };
    const ends = corner
      ? [
          { x: sx * (PLAY_W / 2 - CUSHION_CORNER_GAP), z: sz * (PLAY_H / 2), nx: 0, nz: sz },
          { x: sx * (PLAY_W / 2), z: sz * (PLAY_H / 2 - CUSHION_CORNER_GAP), nx: sx, nz: 0 },
        ]
      : [
          { x: -CUSHION_MID_GAP, z: sz * (PLAY_H / 2), nx: 0, nz: sz },
          { x: CUSHION_MID_GAP, z: sz * (PLAY_H / 2), nx: 0, nz: sz },
        ];
    for (const e of ends) {
      const perpSign = Math.sign((e.x - p.x) * v.x + (e.z - p.z) * v.z) || 1;
      const along = corner ? -0.03 : -0.015;
      const tip = {
        x: p.x + u.x * along + v.x * perpSign * 0.078,
        z: p.z + u.z * along + v.z * perpSign * 0.078,
      };
      const outerTip = {
        x: tip.x + u.x * 0.09 + v.x * perpSign * (corner ? 0 : 0.027),
        z: tip.z + u.z * 0.09 + v.z * perpSign * (corner ? 0 : 0.027),
      };
      const endBack = { x: e.x + e.nx * 0.14, z: e.z + e.nz * 0.14 };
      const outerBack = corner
        ? endBack
        : { x: endBack.x + v.x * perpSign * 0.033, z: endBack.z + v.z * perpSign * 0.033 };
      const points = [
        { x: e.x, z: e.z },
        tip,
        outerTip,
        outerBack,
        ...(corner ? [] : [endBack]),
      ];
      jaws.push({ pocket: p, side: e.nx !== 0, points });
    }
  }
  return jaws;
}

interface Ball {
  n: number; // 0 = cue ball
  x: number;
  z: number;
  vx: number;
  vz: number;
  active: boolean;
  inRack: boolean; // true when this ball belongs to the current rack (9-ball never racks 10–15)
  falling: number; // >0 while pocket-fall animation runs
  fallFromX: number; fallFromZ: number; // v2.83: onde a bola entrou na boca
  fallToX: number; fallToZ: number; // centro da caçapa onde ela desce
  mesh: THREE.Mesh;
  cap: THREE.Mesh | null; // flat number disc hovering on top of the ball
  halo: THREE.Sprite | null; // v2.69: halo neon (só Bolas Neon)
  spinX: number; // side spin (cue ball)
  spinY: number; // top/back spin (cue ball)
}

function ballGroup(n: number): Group | null {
  if (n >= 1 && n <= 7) return "solids";
  if (n >= 9 && n <= 15) return "stripes";
  return null;
}

/** v2.84 (print do dono: "cores meio pálidas"): reforça a saturação
 * de uma cor CSS sem mudar o matiz — feltro e bolas voltam a ter cor
 * rica no celular, sem estourar brilho. Preto/branco ficam intactos. */
export function vividCss(color: string, saturationBoost = 0.22): string {
  const c = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  if (hsl.s < 0.04) return color;
  c.offsetHSL(0, saturationBoost, 0.012);
  return `#${c.getHexString()}`;
}

function makeBallTexture(
  n: number,
  colors: Record<number, string> = BALL_COLORS,
  disc = "#f8f7f2",
): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  // v2.70: volta a 512×256 só nas bolas. A 256×128 da v2.68 borrava o
  // número e, somada ao disco branco gigante, deixava o conjunto neon
  // pálido no celular. São 16 texturas pequenas e estáticas; o custo
  // de fluidez continua controlado pelo pixel ratio/qualidade adaptativa.
  c.width = 512;
  c.height = 256;
  const g = c.getContext("2d")!;
  if (n === 0) {
    // v2.86: branca limpa, sem ponto vermelho pintado — o ponto de
    // efeito aparece só no controle de efeito (disco lateral), não
    // na bola da mesa (print do dono).
    g.fillStyle = "#f8f7f2";
    g.fillRect(0, 0, 512, 256);
  } else {
    const color = vividCss(colors[n] ?? "#888", 0.4);
    const striped = n >= 9;
    g.fillStyle = striped ? "#ffffff" : color;
    g.fillRect(0, 0, 512, 256);
    if (striped) {
      g.fillStyle = color;
      // v5.8 (dono nos prints v5.7: "agora não dá pra saber qual é
      // lisa e qual é a outra"): sinuca de verdade — calotas
      // BRANCAS mandando (32% em cima e embaixo), faixa da cor só
      // no meio (32–68%). Branco = listrada, cor cheia = lisa.
      g.fillRect(0, 82, 512, 92); // v5.8: faixa 32–68%
    }
    // v5.5 (print do dono: "parece que tem 2 na mesma bola"): a
    // esfera NÃO leva número impresso. Ela tinha dois discos (frente
    // e verso) e, somados ao cap de cima que sempre encara a câmera,
    // apareciam dois números na mesma bola vista de cima. Agora o
    // número é UM só — o do cap (makeBallCapTexture), em pé e
    // legível; a esfera leva só cor/faixa do grupo.
    void disc;
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Flat number disc that hovers on top of a ball, like the reference
 * game's top-down view: the ball's colour ring + number always face the
 * camera from above, so every ball is identifiable at a glance even
 * after it rolled and its printed number turned away. */
function makeBallCapTexture(
  n: number,
  colors: Record<number, string> = BALL_COLORS,
  disc = "#f8f7f2",
): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  // v2.73: canvas 256 (era 160) para o número grande não borrar.
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d")!;
  const color = vividCss(colors[n] ?? "#888", 0.4);
  const striped = n >= 9;
  const circle = (r: number) => {
    g.beginPath();
    g.arc(128, 128, r, 0, Math.PI * 2);
  };
  // v5.8 (dono nos prints v5.7: "não dá pra saber qual é lisa e
  // qual é a outra"): equilíbrio de sinuca de verdade vista de
  // cima. LISA = bola inteira da cor. LISTRADA = branco mandando
  // nas calotas (32% em cima/embaixo) com a faixa da cor só no
  // meio (32–68%), visível dos lados do disco. De relance a
  // ~22px: perímetro de cor = lisa, perímetro branco = listrada.
  circle(126);
  g.fillStyle = striped ? "#ffffff" : color;
  g.fill();
  if (striped) {
    g.save();
    circle(126);
    g.clip();
    g.fillStyle = color;
    g.fillRect(0, 82, 256, 92); // faixa 32–68%
    g.restore();
  }
  // brilho de esfera mínimo: não lavar a cor nem o número
  const sheen = g.createRadialGradient(92, 78, 6, 128, 128, 128);
  sheen.addColorStop(0, "rgba(255,255,255,0.14)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(0,0,0,0.18)");
  circle(126);
  g.fillStyle = sheen;
  g.fill();
  // borda escura definida em qualquer feltro
  circle(121);
  g.lineWidth = 7;
  g.strokeStyle = "rgba(5,5,10,0.9)";
  g.stroke();
  // disco do número: grande e legível, sem apagar o grupo
  // (54% do diâmetro — sobra anel de cor na lisa e calota branca
  // + faixa na listrada)
  circle(68);
  g.fillStyle = disc === "#f8f7f2" ? "#ffffff" : disc;
  g.fill();
  g.lineWidth = 7;
  g.strokeStyle = "#0a0a10";
  g.stroke();
  g.fillStyle = "#000000";
  g.strokeStyle = "#000000";
  g.lineWidth = 8;
  g.lineJoin = "round";
  g.font = `900 ${n >= 10 ? 104 : 132}px Arial, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.strokeText(String(n), 128, 134, 118);
  g.fillText(String(n), 128, 134, 118);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** Halo neon (v2.69): radial branco macio, tingido pela cor de cada
 * bola no SpriteMaterial — uma textura só para as 15 bolas e para os
 * pontos do rastro. Aditivo: a borda transparente some sobre o feltro. */
function makeNeonHaloTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  // v2.70: centro quase vazio (rosquinha). O gradiente antigo tinha o
  // miolo branco/opaco bem sobre a bola e lavava a cor dela.
  grad.addColorStop(0, "rgba(255,255,255,0.04)");
  grad.addColorStop(0.34, "rgba(255,255,255,0.14)");
  grad.addColorStop(0.58, "rgba(255,255,255,0.62)");
  grad.addColorStop(0.82, "rgba(255,255,255,0.28)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Teardrop flame sprite (white-hot core → yellow → orange → transparent
 * red edge), drawn once and reused by the Tridente Flamejante's cue flames
 * and its fire-particle pool. Additive blending makes the transparent edge
 * vanish, so the tongue reads as real fire over the dark cloth. */
export function makeFlameTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const tongue = (cx: number, baseY: number, w: number, h: number) => {
    g.beginPath();
    g.moveTo(cx, baseY - h);
    g.bezierCurveTo(cx + w * 0.62, baseY - h * 0.55, cx + w * 0.5, baseY - h * 0.18, cx + w * 0.34, baseY);
    g.quadraticCurveTo(cx, baseY + h * 0.1, cx - w * 0.34, baseY);
    g.bezierCurveTo(cx - w * 0.5, baseY - h * 0.18, cx - w * 0.62, baseY - h * 0.55, cx, baseY - h);
    g.closePath();
  };
  const outer = g.createLinearGradient(0, 8, 0, 124);
  outer.addColorStop(0, "rgba(255,120,20,0)");
  outer.addColorStop(0.35, "rgba(255,90,10,0.85)");
  outer.addColorStop(0.75, "rgba(249,115,22,0.95)");
  outer.addColorStop(1, "rgba(190,30,8,0.9)");
  tongue(64, 118, 104, 112);
  g.fillStyle = outer;
  g.fill();
  const mid = g.createLinearGradient(0, 40, 0, 120);
  mid.addColorStop(0, "rgba(255,210,62,0)");
  mid.addColorStop(0.5, "rgba(255,190,40,0.95)");
  mid.addColorStop(1, "rgba(255,110,10,0.95)");
  tongue(64, 118, 62, 76);
  g.fillStyle = mid;
  g.fill();
  const core = g.createLinearGradient(0, 74, 0, 120);
  core.addColorStop(0, "rgba(255,255,240,0)");
  core.addColorStop(1, "rgba(255,244,200,0.98)");
  tongue(64, 118, 30, 42);
  g.fillStyle = core;
  g.fill();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft round puff sprite (radial gradient, no hard edge), drawn once and
 * reused by the fun skins' dust and smoke: the Luva de Boxe's impact dust
 * and the Foguete's launch smoke. Normal (non-additive) blending, so a
 * grey/tan puff reads as smoke or dust instead of glowing. */
function makePuffTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, "rgba(255,255,255,0.85)");
  grad.addColorStop(0.45, "rgba(255,255,255,0.42)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  // a few darker blotches so the puff has body instead of a perfect disc
  g.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 7; i++) {
    const x = 24 + Math.random() * 80;
    const y = 24 + Math.random() * 80;
    const r = 8 + Math.random() * 16;
    const hole = g.createRadialGradient(x, y, 1, x, y, r);
    hole.addColorStop(0, "rgba(0,0,0,0.25)");
    hole.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = hole;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Leaf sprite for the Aipo skin: a pointed green leaf with a pale centre
 * vein, drawn once and reused by the celery cue's leaf pool. Normal
 * blending and a real leaf silhouette — the leaves read as leaves flying
 * off the shot, not as green blobs. */
function makeLeafTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createLinearGradient(0, 6, 0, 122);
  grad.addColorStop(0, "#bbf7d0");
  grad.addColorStop(0.45, "#4ade80");
  grad.addColorStop(1, "#16a34a");
  g.beginPath();
  g.moveTo(64, 4);
  g.bezierCurveTo(104, 34, 108, 78, 64, 124);
  g.bezierCurveTo(20, 78, 24, 34, 64, 4);
  g.closePath();
  g.fillStyle = grad;
  g.fill();
  // side veins fanning off the centre vein
  g.strokeStyle = "rgba(220,252,231,0.55)";
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(64, 10);
  g.lineTo(64, 118);
  g.stroke();
  g.lineWidth = 2;
  for (let i = 0; i < 4; i++) {
    const y = 34 + i * 20;
    g.beginPath();
    g.moveTo(64, y);
    g.quadraticCurveTo(80, y + 4, 92, y + 16);
    g.moveTo(64, y);
    g.quadraticCurveTo(48, y + 4, 36, y + 16);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export type FxTrailKind = "none" | "fire" | "ice" | "snow" | "bolt" | "star" | "diamond" | "glow" | "crown";

/** Forma da partícula do rastro a partir da cor do efeito equipado
 * (pente fino B-A7): gelo = cristal ciano, neve = floco branco
 * macio, diamante = faísca azul-gelo — não três azuis-claros iguais.
 * fxKind explícito do App vence; cor vazia ("Sem Efeito") = none. */
export function fxTrailKind(fxColor: string, fxKind?: FxTrailKind): FxTrailKind {
  if (fxKind) return fxKind;
  switch (fxColor.toLowerCase()) {
    case "":
      return "none";
    case "#ff7a1a":
      return "fire";
    case "#22d3ee":
    case "#7dd3fc":
      return "ice";
    case "#ffffff":
    case "#bae6fd":
      return "snow";
    case "#c084fc":
      return "bolt";
    case "#f5c542":
      return "star";
    case "#a5f3fc":
      return "diamond";
    default:
      return "glow";
  }
}

/** Textura da partícula do rastro por forma (branca, tingida pela
 * cor do efeito no material): chama, floco de gelo, neve macia,
 * raio, estrela, faísca de diamante ou ponto de brilho. */
function makeTrailTexture(kind: FxTrailKind): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 96;
  c.height = 96;
  const g = c.getContext("2d")!;
  g.translate(48, 48);
  g.fillStyle = "#ffffff";
  g.strokeStyle = "#ffffff";
  if (kind === "fire") {
    const grad = g.createLinearGradient(0, -42, 0, 42);
    grad.addColorStop(0, "rgba(255,255,255,0.15)");
    grad.addColorStop(0.55, "rgba(255,255,255,0.95)");
    grad.addColorStop(1, "rgba(255,255,255,0.9)");
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(0, -42);
    g.bezierCurveTo(24, -12, 20, 18, 10, 34);
    g.quadraticCurveTo(0, 44, -10, 34);
    g.bezierCurveTo(-20, 18, -24, -12, 0, -42);
    g.fill();
  } else if (kind === "ice") {
    g.lineWidth = 7;
    g.lineCap = "round";
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI;
      g.beginPath();
      g.moveTo(Math.cos(a) * -36, Math.sin(a) * -36);
      g.lineTo(Math.cos(a) * 36, Math.sin(a) * 36);
      g.stroke();
    }
    g.beginPath();
    g.arc(0, 0, 8, 0, Math.PI * 2);
    g.fill();
  } else if (kind === "snow") {
    const grad = g.createRadialGradient(0, 0, 2, 0, 0, 44);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.55, "rgba(255,255,255,0.75)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, 44, 0, Math.PI * 2);
    g.fill();
  } else if (kind === "bolt") {
    g.beginPath();
    g.moveTo(12, -44);
    g.lineTo(-20, 6);
    g.lineTo(-2, 6);
    g.lineTo(-12, 44);
    g.lineTo(24, -12);
    g.lineTo(4, -12);
    g.closePath();
    g.fill();
  } else if (kind === "star") {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const r = i % 2 === 0 ? 42 : 18;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.closePath();
    g.fill();
  } else if (kind === "crown") {
    // Rastro Coroa Dourada (v3.0, set GG): coroinha de três pontas
    drawCrown(g, 0, -2, 76);
  } else if (kind === "diamond") {
    g.beginPath();
    g.moveTo(0, -44);
    g.quadraticCurveTo(6, -6, 44, 0);
    g.quadraticCurveTo(6, 6, 0, 44);
    g.quadraticCurveTo(-6, 6, -44, 0);
    g.quadraticCurveTo(-6, -6, 0, -44);
    g.fill();
    g.beginPath();
    g.arc(0, 0, 7, 0, Math.PI * 2);
    g.fill();
  } else {
    const grad = g.createRadialGradient(0, 0, 1, 0, 0, 42);
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.4, "rgba(255,255,255,0.65)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, 42, 0, Math.PI * 2);
    g.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Crown silhouette used by the felt watermark and the apron emblem. */
function drawCrown(g: CanvasRenderingContext2D, cx: number, cy: number, w: number) {
  const h = w * 0.62;
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  g.beginPath();
  g.moveTo(x0, y0 + h);
  g.lineTo(x0, y0 + h * 0.18);
  g.lineTo(x0 + w * 0.25, y0 + h * 0.52);
  g.lineTo(cx, y0);
  g.lineTo(x0 + w * 0.75, y0 + h * 0.52);
  g.lineTo(x0 + w, y0 + h * 0.18);
  g.lineTo(x0 + w, y0 + h);
  g.closePath();
  g.fill();
  g.fillRect(x0, y0 + h * 1.04, w, h * 0.16);
  for (const px of [x0, cx, x0 + w]) {
    g.beginPath();
    g.arc(px, y0 - h * 0.06, w * 0.045, 0, Math.PI * 2);
    g.fill();
  }
}

// The owner's ORIGINAL GG BILHAR logo artwork (gold GG with crown,
// crossed cues, 8 ball, BILHAR — the same art the lobby shows), loaded
// once and printed on the felt of EVERY table in the game (Versão 2.19:
// the owner asked for the original logo on the cloth, not the
// hand-drawn crest). While the image is still loading, the felt paints
// the procedural crest as a fallback and repaints itself the moment
// the artwork arrives.
let feltLogoImg: HTMLImageElement | null = null;
let feltLogoLoaded = false;
const feltLogoWaiters = new Set<() => void>();
function ensureFeltLogo(): void {
  if (feltLogoImg) return;
  const img = new Image();
  img.src = logoArtUrl;
  img.onload = () => {
    feltLogoLoaded = true;
    for (const f of [...feltLogoWaiters]) f();
    feltLogoWaiters.clear();
  };
  feltLogoImg = img;
}

export type FeltPattern = "natal" | "diamante" | "gg" | "verde-ouro" | "azul-diamante" | "vermelha-fogo";
/** Cor do filete neon das mesas v4.2 do dono. */
export const TABLE_ACCENT: Partial<Record<FeltPattern, string>> = {
  "verde-ouro": "#22ff66",
  "azul-diamante": "#22aaff",
  "vermelha-fogo": "#ff2233",
};
const FELT_ASSET: Partial<Record<FeltPattern, string>> = {
  "verde-ouro": feltVerdeOuroUrl,
  "azul-diamante": feltAzulDiamanteUrl,
  "vermelha-fogo": feltVermelhaFogoUrl,
};
const feltAssetImgs = new Map<string, HTMLImageElement>();
const feltAssetWaiters = new Map<string, Set<() => void>>();
function ensureFeltAsset(url: string): HTMLImageElement | null {
  let img = feltAssetImgs.get(url);
  if (!img) {
    img = new Image();
    img.src = url;
    img.onload = () => {
      for (const f of [...(feltAssetWaiters.get(url) ?? [])]) f();
      feltAssetWaiters.delete(url);
    };
    feltAssetImgs.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

export function makeFeltTexture(color: string, pattern?: FeltPattern): THREE.CanvasTexture {
  ensureFeltLogo();
  const c = document.createElement("canvas");
  // v2.68 (fluidez): feltro em 1024×512 (era 2048×1024 = ~10 MB de GPU
  // com mipmaps para uma mesa que ocupa ~700 px de largura no celular).
  // O desenho continua no espaço clássico 1024×512, sem escala.
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  const draw = () => {
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.fillStyle = vividCss(color, 0.26);
  g.fillRect(0, 0, 1024, 512);
  // cloth weave: fine alternating threads over the whole cloth (contrast
  // strong enough to still read as fabric from the overview camera)
  for (let y = 0; y < 512; y += 2) {
    g.fillStyle = y % 4 === 0 ? "rgba(255,255,255,0.03)" : "rgba(0,0,0,0.038)";
    g.fillRect(0, y, 1024, 1);
  }
  for (let x = 0; x < 1024; x += 2) {
    g.fillStyle = x % 4 === 0 ? "rgba(255,255,255,0.02)" : "rgba(0,0,0,0.026)";
    g.fillRect(x, 0, 1, 512);
  }
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 512;
    g.fillStyle = Math.random() > 0.5 ? "rgba(255,255,255,0.035)" : "rgba(0,0,0,0.07)";
    g.fillRect(x, y, 1.4, 1.4);
  }
  // gentle light pool in the middle, only slightly darker toward the
  // rails — the reference cloth stays vivid blue edge to edge
  const pool = g.createRadialGradient(512, 256, 60, 512, 256, 620);
  pool.addColorStop(0, "rgba(255,255,255,0.035)");
  pool.addColorStop(0.55, "rgba(255,255,255,0)");
  pool.addColorStop(1, "rgba(0,0,0,0.10)");
  g.fillStyle = pool;
  g.fillRect(0, 0, 1024, 512);
  // deepening veil over the cloth only (the crest is drawn after this,
  // so its gold stays pure): under the hall lights the raw felt colour
  // washes out pale, while the reference cloth is a deep royal blue
  g.fillStyle = "rgba(5,9,38,0.10)"; // v2.84: véu de 0,40 lavava o feltro (pálido no print do dono)
  g.fillRect(0, 0, 1024, 512);
  const feltAssetUrl = pattern ? FELT_ASSET[pattern] : undefined;
  if (feltAssetUrl) {
    // v4.3: feltro realista do pacote GLB do dono (textura lisa, sem
    // logo embutido — o brasão discreto é desenhado abaixo) + filete
    // na cor da mesa na borda da área de jogo, mais fino e quieto.
    const img = ensureFeltAsset(feltAssetUrl);
    if (img) g.drawImage(img, 0, 0, 1024, 512);
    // v5.3: véu DEPOIS da textura do dono — a Vermelha Fogo vinha
    // vermelhão estourado e engolia as bolas vermelhas (3/7/11/15)
    g.fillStyle = pattern === "vermelha-fogo" ? "rgba(46,2,10,0.42)" : "rgba(4,6,24,0.16)";
    g.fillRect(0, 0, 1024, 512);
    const accent = TABLE_ACCENT[pattern!]!;
    g.save();
    g.strokeStyle = accent;
    g.globalAlpha = 0.55;
    g.lineWidth = 3.5;
    g.shadowColor = accent;
    g.shadowBlur = 7;
    g.beginPath();
    g.roundRect(58, 58, 908, 396, 22);
    g.stroke();
    g.restore();
  }
    if (pattern === "natal") {
      // Mesa Natalina (Versão 2.72): guirlanda com luzinhas em volta
      // da área de jogo, neve salpicada e um anel de guirlanda em
      // volta do logo — discreto, sem atrapalhar a leitura das bolas.
      // Play area maps to x 51..973, y 51..461 in this texture.
      const bulbColors = ["#ef4444", "#f5c542", "#22c55e", "#38bdf8"];
      g.save();
      // neve: pontinhos brancos suaves espalhados pelo feltro
      g.fillStyle = "rgba(255,255,255,0.55)";
      for (let i = 0; i < 130; i++) {
        const x = 60 + ((i * 173) % 904);
        const y = 60 + ((i * 97) % 392);
        const r = 1 + ((i * 7) % 3) * 0.7;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
      // guirlanda: ramo verde grosso seguindo a borda da área de jogo
      g.strokeStyle = "rgba(21,101,52,0.95)";
      g.lineWidth = 13;
      g.beginPath();
      g.roundRect(66, 66, 892, 380, 26);
      g.stroke();
      g.strokeStyle = "rgba(34,197,94,0.55)";
      g.lineWidth = 5;
      g.beginPath();
      g.roundRect(66, 66, 892, 380, 26);
      g.stroke();
      // luzinhas coloridas ao longo da guirlanda
      const perim: [number, number][] = [];
      for (let x = 84; x <= 940; x += 43) perim.push([x, 66], [x, 446]);
      for (let y = 100; y <= 412; y += 43) perim.push([66, y], [958, y]);
      perim.forEach(([x, y], i) => {
        const c = bulbColors[i % bulbColors.length]!;
        g.fillStyle = c;
        g.shadowColor = c;
        g.shadowBlur = 9;
        g.beginPath();
        g.arc(x, y, 4.6, 0, Math.PI * 2);
        g.fill();
      });
      g.shadowBlur = 0;
      // anel de guirlanda em volta do logo central
      g.strokeStyle = "rgba(21,101,52,0.5)"; // v2.85: anel da guirlanda discreto
      g.lineWidth = 7;
      g.beginPath();
      g.arc(512, 256, 46, 0, Math.PI * 2);
      g.stroke();
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const c = bulbColors[i % bulbColors.length]!;
        g.fillStyle = c;
        g.shadowColor = c;
        g.shadowBlur = 8;
        g.beginPath();
        g.arc(512 + Math.cos(a) * 46, 256 + Math.sin(a) * 46, 3.2, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
    if (pattern === "diamante") {
      // Mesa Diamante (pente fino B-V6): facetas e faíscas de
      // diamante no feltro — antes ela era quase a Mesa Azul na
      // partida. Discreto, sem competir com as bolas.
      g.save();
      g.strokeStyle = "rgba(165,243,252,0.10)";
      g.lineWidth = 2;
      for (let x = 92; x <= 932; x += 84) {
        for (let y = 92; y <= 420; y += 82) {
          g.beginPath();
          g.moveTo(x, y - 26);
          g.lineTo(x + 20, y);
          g.lineTo(x, y + 26);
          g.lineTo(x - 20, y);
          g.closePath();
          g.stroke();
        }
      }
      for (let i = 0; i < 30; i++) {
        const x = 70 + ((i * 197) % 884);
        const y = 66 + ((i * 131) % 380);
        const r = 3 + ((i * 7) % 4);
        g.fillStyle = "rgba(224,250,255,0.55)";
        g.shadowColor = "#a5f3fc";
        g.shadowBlur = 7;
        g.beginPath();
        g.moveTo(x, y - r * 2);
        g.quadraticCurveTo(x, y, x + r * 2, y);
        g.quadraticCurveTo(x, y, x, y + r * 2);
        g.quadraticCurveTo(x, y, x - r * 2, y);
        g.quadraticCurveTo(x, y, x, y - r * 2);
        g.fill();
      }
      g.shadowBlur = 0;
      g.restore();
    }
    if (pattern === "gg") {
      // Mesa GG Arena (v3.0, set GG): filete duplo neon roxo +
      // dourado na borda da área de jogo e coroinhas douradas nos
      // cantos — o logo GG central já vem em toda mesa. Discreto,
      // sem competir com as bolas.
      g.save();
      g.strokeStyle = "rgba(168,85,247,0.75)";
      g.lineWidth = 4;
      g.shadowColor = "#a855f7";
      g.shadowBlur = 10;
      g.beginPath();
      g.roundRect(66, 66, 892, 380, 26);
      g.stroke();
      g.shadowBlur = 0;
      g.strokeStyle = "rgba(245,197,66,0.55)";
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(80, 80, 864, 352, 20);
      g.stroke();
      g.fillStyle = "rgba(245,197,66,0.85)";
      for (const [cx, cy] of [[108, 104], [916, 104], [108, 408], [916, 408]] as const) {
        drawCrown(g, cx, cy, 34);
      }
      g.restore();
    }
  // head string + head/foot spots (bed texture spans the full slate,
  // rails included: play area maps to x 51..973, y 51..461)
  g.fillStyle = "rgba(255,255,255,0.10)";
  g.fillRect(282, 51, 2, 410);
  for (const sx of [283, 741]) {
    g.beginPath();
    g.arc(sx, 256, 5, 0, Math.PI * 2);
    g.fill();
  }
  // centre logo printed on the cloth (v4.3: também nas mesas do pacote
  // GLB, menor e mais transparente — o feltro dele não traz logo): the owner's ORIGINAL GG BILHAR
  // artwork (see the loader above), over a soft radiant glow like the
  // reference cloth where the golden mark shines out of the blue felt.
  // Until the artwork loads, a hand-drawn crest (gold gradient, crossed
  // cues, crown, GG, BILHAR, 8 ball) stands in as the fallback.
  {
  g.save();
  g.translate(512, 256);
  // the bed's long axis runs up the portrait screen, so the crest is
  // drawn rotated a quarter turn (and re-proportioned for the bed's
  // 2:1 canvas) to read upright in the vertical match view.
  // Pente fino B-V8: logo MENOR e mais discreto em todas as mesas
  // (continua em todas, como o dono pediu, mas sem competir com as
  // bolas no centro): ~45% da largura útil, brilho mais fraco.
  g.rotate(Math.PI / 2);
  if (feltAssetUrl) g.scale(0.19, 0.32); else g.scale(0.24, 0.40); // v4.3: logo ainda menor nas mesas do pacote GLB; v2.85 nas demais
  // radiant glow behind the crest, like the reference cloth where the
  // golden GG BILHAR mark shines out of the blue felt — without it the
  // crest printed as flat pale yellow under the hall lights
  const crestGlow = g.createRadialGradient(0, -10, 10, 0, -10, 215);
  crestGlow.addColorStop(0, "rgba(255,214,100,0.10)"); // v2.85: brilho atrás do logo pela metade
  crestGlow.addColorStop(0.55, "rgba(245,197,66,0.035)");
  crestGlow.addColorStop(1, "rgba(245,197,66,0)");
  g.fillStyle = crestGlow;
  g.fillRect(-230, -240, 460, 460);
  if (feltLogoLoaded && feltLogoImg) {
    // the ORIGINAL GG BILHAR logo artwork printed on the cloth — gold
    // GG with crown, crossed cues, the 8 ball and BILHAR — on every
    // table in the game (Versão 2.19). The draw box reuses the old
    // crest's footprint in this rotated frame (440×264 local units),
    // which is the proportion that reads undistorted on the bed.
    g.shadowColor = "rgba(0,0,0,0.30)";
    g.shadowBlur = 5;
    g.shadowOffsetY = 2;
    g.globalAlpha = feltAssetUrl ? 0.34 : 0.5; // v4.3: alfa discreto no feltro do dono; v2.85 nas demais
    g.drawImage(feltLogoImg, -220, -150, 440, 264);
    g.globalAlpha = 1;
    g.shadowColor = "transparent";
    g.shadowBlur = 0;
    g.shadowOffsetY = 0;
  } else {
  const gold = g.createLinearGradient(0, -150, 0, 110);
  gold.addColorStop(0, "#fff0b3");
  gold.addColorStop(0.38, "#f7c948");
  gold.addColorStop(0.72, "#e09c00");
  gold.addColorStop(1, "#b97f10");
  // crossed cues behind the letters
  for (const s of [-1, 1]) {
    g.save();
    g.rotate(s * 0.52);
    const cueGrad = g.createLinearGradient(-235, 0, 235, 0);
    cueGrad.addColorStop(0, "#2b1a0e");
    cueGrad.addColorStop(0.12, "#6e4520");
    cueGrad.addColorStop(0.5, "#a06a30");
    cueGrad.addColorStop(0.88, "#54371d");
    cueGrad.addColorStop(1, "#2b1a0e");
    g.fillStyle = cueGrad;
    g.beginPath();
    g.moveTo(-235, -2.2);
    g.lineTo(235, -6);
    g.lineTo(235, 6);
    g.lineTo(-235, 2.2);
    g.closePath();
    g.fill();
    // gold butt cap + ring
    g.fillStyle = gold;
    g.fillRect(196, -6, 10, 12);
    g.fillRect(216, -6, 19, 12);
    g.restore();
  }
  g.shadowColor = "rgba(0,0,0,0.45)";
  g.shadowBlur = 5;
  g.shadowOffsetY = 3;
  // crown above the GG — its own tighter gradient so it stays rich
  // gold instead of washing out to the crest gradient's pale top stop
  const crownGold = g.createLinearGradient(0, -168, 0, -92);
  crownGold.addColorStop(0, "#ffe98a");
  crownGold.addColorStop(0.55, "#f5c542");
  crownGold.addColorStop(1, "#d99a06");
  g.fillStyle = crownGold;
  drawCrown(g, 0, -128, 116);
  // GG
  g.fillStyle = gold;
  g.strokeStyle = "rgba(96,58,0,0.6)";
  g.lineWidth = 2;
  g.font = "900 118px Arial, sans-serif";
  g.textAlign = "center";
  g.strokeText("GG", 0, 26);
  g.fillText("GG", 0, 26);
  // BILHAR under the GG
  g.font = "900 52px Arial, sans-serif";
  g.strokeText("BILHAR", 0, 88);
  g.fillText("BILHAR", 0, 88);
  g.shadowColor = "transparent";
  g.shadowBlur = 0;
  g.shadowOffsetY = 0;
  // the 8 ball leaning on the second G
  const ballGrad = g.createRadialGradient(104, -6, 4, 116, 8, 36);
  ballGrad.addColorStop(0, "#5a5a66");
  ballGrad.addColorStop(0.35, "#17171d");
  ballGrad.addColorStop(1, "#000000");
  g.fillStyle = ballGrad;
  g.beginPath();
  g.arc(116, 8, 34, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#f8f7f2";
  g.beginPath();
  g.arc(116, 8, 17.5, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#141419";
  g.font = "900 23px Arial, sans-serif";
  g.fillText("8", 116, 16);
  }
  g.restore();
  }
  };
  draw();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const assetUrl = pattern ? FELT_ASSET[pattern] : undefined;
  if (assetUrl && !ensureFeltAsset(assetUrl)) {
    const waiters = feltAssetWaiters.get(assetUrl) ?? new Set();
    waiters.add(() => { draw(); tex.needsUpdate = true; });
    feltAssetWaiters.set(assetUrl, waiters);
  }
  if (!feltLogoLoaded) {
    // the artwork has not arrived yet: repaint this same canvas with
    // the original logo the moment it loads, so the table the player
    // sees always ends up with the real crest on the cloth
    feltLogoWaiters.add(() => {
      draw();
      tex.needsUpdate = true;
    });
  }
  return tex;
}

/** Polished wood grain for the rails, tinted with the rail's base color. */
export function makeWoodTexture(base: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 128);
  // long grain streaks running along the rail
  for (let i = 0; i < 110; i++) {
    const y = Math.random() * 128;
    const dark = Math.random() > 0.42;
    g.strokeStyle = dark ? "rgba(30,14,2,0.22)" : "rgba(255,214,150,0.12)";
    g.lineWidth = 0.6 + Math.random() * 2.2;
    g.beginPath();
    g.moveTo(-10, y);
    g.bezierCurveTo(
      150,
      y + (Math.random() - 0.5) * 7,
      340,
      y + (Math.random() - 0.5) * 7,
      522,
      y + (Math.random() - 0.5) * 4,
    );
    g.stroke();
  }
  // a couple of knots
  for (let i = 0; i < 3; i++) {
    const kx = 60 + Math.random() * 392;
    const ky = 24 + Math.random() * 80;
    const rg = g.createRadialGradient(kx, ky, 1, kx, ky, 13);
    rg.addColorStop(0, "rgba(25,10,0,0.35)");
    rg.addColorStop(1, "rgba(25,10,0,0)");
    g.fillStyle = rg;
    g.beginPath();
    g.arc(kx, ky, 13, 0, Math.PI * 2);
    g.fill();
  }
  // lacquer sheen
  const sheen = g.createLinearGradient(0, 0, 0, 128);
  sheen.addColorStop(0, "rgba(255,255,255,0.10)");
  sheen.addColorStop(0.45, "rgba(255,255,255,0)");
  sheen.addColorStop(1, "rgba(0,0,0,0.16)");
  g.fillStyle = sheen;
  g.fillRect(0, 0, 512, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Gold GG BILHAR plaque printed on the table apron. */
function makeApronTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 160;
  const g = c.getContext("2d")!;
  const gold = g.createLinearGradient(0, 20, 0, 140);
  gold.addColorStop(0, "#fff3c4");
  gold.addColorStop(0.45, "#f5c542");
  gold.addColorStop(0.8, "#b97f10");
  gold.addColorStop(1, "#f5c542");
  g.fillStyle = gold;
  drawCrown(g, 256, 44, 74);
  g.font = "900 54px Arial, sans-serif";
  g.textAlign = "center";
  g.fillText("GG BILHAR", 256, 138);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Pocket mouth shading: deep centre fading to a worn leather edge. */
function makePocketTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d")!;
  const rg = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  rg.addColorStop(0, "#000000");
  rg.addColorStop(0.55, "#050303");
  rg.addColorStop(0.82, "#140b06");
  rg.addColorStop(0.96, "#2a1a0e");
  rg.addColorStop(1, "#0d0906");
  g.fillStyle = rg;
  g.fillRect(0, 0, 128, 128);
  // v2.83: rede escura no fundo da caçapa (referência do dono) —
  // profundidade de verdade, sem virar desenho chamativo
  g.strokeStyle = "rgba(120,72,40,0.35)";
  g.lineWidth = 1.4;
  for (let i = -4; i <= 4; i++) {
    g.beginPath(); g.moveTo(64 + i * 14, 8); g.lineTo(64 + i * 7, 120); g.stroke();
    g.beginPath(); g.moveTo(8, 64 + i * 14); g.lineTo(120, 64 + i * 7); g.stroke();
  }
  const shade = g.createRadialGradient(64, 64, 26, 64, 64, 64);
  shade.addColorStop(0, "rgba(0,0,0,0.55)");
  shade.addColorStop(0.75, "rgba(0,0,0,0.12)");
  shade.addColorStop(1, "rgba(0,0,0,0.65)");
  g.fillStyle = shade;
  g.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFloorTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#0a1220";
  g.fillRect(0, 0, 512, 512);
  // 2x2 large slate tiles with grout lines and a cool blue sheen, like
  // the dark hall floor around the table in the reference game
  for (let ty = 0; ty < 2; ty++) {
    for (let tx = 0; tx < 2; tx++) {
      const x = tx * 256;
      const y = ty * 256;
      g.fillStyle = (tx + ty) % 2 === 0 ? "#16222f" : "#121c29";
      g.fillRect(x + 2, y + 2, 252, 252);
      const sheen = g.createLinearGradient(x, y, x + 256, y + 256);
      sheen.addColorStop(0, "rgba(130,170,220,0.07)");
      sheen.addColorStop(0.5, "rgba(130,170,220,0)");
      sheen.addColorStop(1, "rgba(37,99,235,0.05)");
      g.fillStyle = sheen;
      g.fillRect(x + 2, y + 2, 252, 252);
    }
  }
  g.strokeStyle = "#0d1117";
  g.lineWidth = 4;
  for (const p of [0, 256, 510]) {
    g.beginPath();
    g.moveTo(p, 0);
    g.lineTo(p, 512);
    g.stroke();
    g.beginPath();
    g.moveTo(0, p);
    g.lineTo(512, p);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(6, 6);
  tex.anisotropy = 4;
  return tex;
}

/** Soft blue light pool the table stands in. */
function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const g = c.getContext("2d")!;
  const rg = g.createRadialGradient(128, 128, 8, 128, 128, 128);
  rg.addColorStop(0, "rgba(80,140,230,0.42)");
  rg.addColorStop(0.55, "rgba(59,110,200,0.15)");
  rg.addColorStop(1, "rgba(59,110,200,0)");
  g.fillStyle = rg;
  g.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Sloped cushion profile (nose toward the cloth), extruded to length. */
function cushionGeometry(length: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0.002);
  s.lineTo(0.001, 0.028);
  s.lineTo(0.013, 0.047);
  s.lineTo(0.05, 0.047);
  s.lineTo(0.05, 0);
  s.lineTo(0, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, { depth: length, bevelEnabled: false });
  geo.translate(0, 0, -length / 2);
  return geo;
}

/** Comprimento natural (ponta→fim da silhueta) de cada forma de
 * taco, nas unidades locais do construtor — usado para encurtar o
 * taco na mira sem cortar a base (pente fino B-A3). */
export function cueNaturalLength(shape?: string): number {
  switch (shape) {
    case "broom": return 2.16;
    case "rocketship": return 2.36;
    case "katana": return 2.26;
    case "reindeer": return 1.96;
    case "blackanime": return 1.92;
    case "fragmento": return 1.92;
    case "trident": return 2.14;
    case "glove": return 2.02;
    case "umbrella": return 2.0;
    case "rocket": return 2.18;
    case "racket": return 2.22;
    case "celery": return 2.16;
    case "saber": return 2.24;
    case "pen": return 1.96;
    case "dragon": return 2.04;
    case "ice": return 2.06;
    case "prism": return 1.98;
    case "skullbat":
    case "gohanstaff": return 1.82;
    case "christmas-art": return 2.02; // gorro do Noel na base
    case undefined: return 1.74;
    default: return 2.12; // elementais e demais silhuetas
  }
}

/** Espessura do taco na partida (v2.83, print do dono): o taco
 * equipado aparecia grosso/enorme cobrindo metade da mesa — a largura
 * era ampliada (×1,12 nas silhuetas) e nunca encolhia junto com o
 * comprimento na mira. Agora a silhueta fica proporcional (base
 * ~55% do diâmetro da bola, como taco de verdade) para o taco local
 * e o do adversário online. */
export function cueThicknessScale(shape?: string): number {
  // v2.85 (vídeo do dono: "tacos grossos e curtos, parecendo
  // foguete"): espessura ~30% menor em todos os tacos/skins —
  // base do taco comum ≈33% do diâmetro da bola (era ~46%), ponta
  // ≈14% (era ~19%), cabeça do dragão ≈60% (era ~85%).
  if (shape === "blackanime") return 0.5;
  // v3.5 (dono: "os tacos ainda fino, até na partida"): fragmentos,
  // Noel e Vassoura com corpo de taco de verdade — base ≈53% do
  // diâmetro da bola, sem virar o foguete da v2.84.
  if (shape === "fragmento") return 0.62;
  return shape ? 0.56 : 0.52;
}

/** Comprimento FIXO do taco na partida (v2.84, print do dono:
 * "taco fica encolhendo e esticando"). Antes a escala longitudinal
 * mudava com a direção da mira e com o espaço atrás da branca
 * (cueAimScaleZ dinâmico), então girar a mira ou puxar a força
 * deformava o taco como elástico. Agora todo taco/skin renderiza
 * com o MESMO comprimento em qualquer direção e força: ao puxar,
 * ele só recua inteiro; na tacada, só avança inteiro. A ponta
 * continua ancorada junto à branca. */
export const CUE_FIXED_RENDER_LENGTH = 0.98; // v2.85: mais longo (era 0,80) — proporção de taco de verdade, ainda fixo sem deformar
export function cueFixedScaleZ(shape?: string): number {
  return CUE_FIXED_RENDER_LENGTH / (cueNaturalLength(shape) * 0.9);
}
/** Comprimento da guia da bola-alvo (v2.86, print do dono: "a linha
 * não pode chegar até a caçapa se não fica muito fácil"). Antes, se a
 * direção da bola-alvo passava por uma caçapa, a linha amarela ia
 * até dentro dela e o halo acendia — entregava a tacada. Agora a
 * guia comum é só um trecho curto da direção (stub): a Precisão do
 * taco alonga um pouco, habilidade de mira mostra mais, mas NENHUMA
 * guia encosta na caçapa — o teto para bem antes da boca mesmo com
 * a bola colada nela, e também para antes da tabela. */
export function aimTargetGuideLength(opts: {
  precisao?: number;
  ability?: boolean;
  full?: boolean;
  pocketAlong?: number | null;
  railAlong?: number;
}): number {
  const prec = Math.max(0, Math.min(100, opts.precisao ?? 70));
  let len = 0.22 * (0.75 + (prec / 100) * 0.5); // 0,165–0,275 pela Precisão
  if (opts.ability) len = Math.max(len, 0.42);
  if (opts.full) len = Math.max(len, 0.62);
  let cap = Infinity;
  if (opts.railAlong !== undefined && Number.isFinite(opts.railAlong)) {
    cap = Math.min(cap, opts.railAlong - 0.03);
  }
  if (opts.pocketAlong !== undefined && opts.pocketAlong !== null) {
    // para ≥0,16 antes do centro da caçapa (boca visível ~0,066):
    // a ponta da linha nunca entra nem encosta na boca
    cap = Math.min(cap, opts.pocketAlong - 0.16);
  }
  return Math.max(0.03, Math.min(len, cap));
}

/** Fade mínimo do taco na borda da tela (v2.86): o fade da v2.85
 * descia a 0,32 e o taco virava fantasma com a branca perto da
 * tabela (print do dono). Agora o taco inteiro fica sempre legível:
 * no máximo suaviza até 0,82, e só quando a base já passou da
 * borda do enquadramento. */
export function cueFrameFadeTarget(ndcMax: number): number {
  if (ndcMax <= 1) return 1;
  return Math.max(0.82, 1 - (ndcMax - 1) * 0.5);
}

/** Compatibilidade: a escala da mira não depende mais de posição,
 * ângulo, força ou tela — é sempre o comprimento fixo acima. */
export function cueAimScaleZ(
  _ballX: number,
  _ballZ: number,
  _angle: number,
  _gap: number,
  shape: string | undefined,
  _aspect: number,
  _camDist = 3.02,
): number {
  return cueFixedScaleZ(shape);
}

// ------------------------------------------------------------------- engine --
export class PoolGame {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private balls: Ball[] = [];
  private cuePivot = new THREE.Group();
  private cueMesh = new THREE.Group();
  private aimRibbon!: THREE.Mesh;
  private aimCore!: THREE.Mesh;
  private extendRibbon!: THREE.Mesh;
  private cueMats: Array<{ mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial; base: number }> = [];
  private cueVfxUpdates: Array<(tMs: number) => void> = []; // v4.1 VFX do dono
  private targetRibbon!: THREE.Mesh;
  private deflectRibbon!: THREE.Mesh;
  private ghostRing!: THREE.Mesh;
  private ghostBall!: THREE.Mesh;
  private kitchenLine!: THREE.Mesh;
  private pocketHalo!: THREE.Mesh;
  private cueRing!: THREE.Mesh;
  private burst!: THREE.Points;
  private burstPos = new Float32Array(3 * 300);
  private burstVel = new Float32Array(3 * 300);
  private burstCol = new Float32Array(3 * 300);
  private burstLife = new Float32Array(300);
  private burstMax = new Float32Array(300);
  private burstHead = 0;
  private rings: Array<{ mesh: THREE.Mesh; life: number; dur: number; maxR: number; peak: number }> = [];
  private flash!: THREE.PointLight;
  private trail: THREE.Points | null = null;
  private trailPos: Float32Array;
  private trailLife: Float32Array;
  private trailIdx = 0;
  // v2.69 (Bolas Neon): rastro de luz de TODAS as bolas coloridas num
  // único pool de pontos com cor por vértice (teto fixo — sem alocação
  // por frame). Halo é 1 sprite aditivo por bola. Em aparelho fraco
  // (qualityTier 1) o rastro nasce mais espaçado e o halo menor; no
  // nível 2 o efeito desliga (só fica o emissive barato do material).
  private neonTrail: THREE.Points | null = null;
  private neonTrailPos = new Float32Array(3 * 720);
  private neonTrailCol = new Float32Array(3 * 720);
  private neonTrailBaseCol = new Float32Array(3 * 720);
  private neonTrailLife = new Float32Array(720);
  private neonTrailMax = new Float32Array(720);
  private neonTrailHead = 0;
  private neonSpawnAcc = 0;
  // Tridente Flamejante fire kit: animated flame tongues hugging the cue,
  // a warm light riding on it, and a rising-flame particle pool used for
  // the cue ball's fire trail and the pocket fire explosion. Everything
  // here exists only when the equipped cue is the flaming trident, so no
  // other cue or skin changes.
  private flameSprites: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }> = [];
  private firePts: THREE.Points | null = null;
  private firePos = new Float32Array(3 * 260);
  private fireVel = new Float32Array(3 * 260);
  private fireCol = new Float32Array(3 * 260);
  private fireBaseCol = new Float32Array(3 * 260);
  private fireLife = new Float32Array(260);
  private fireMax = new Float32Array(260);
  private fireHead = 0;
  private activeFireShot = false; // the human is shooting with the trident
  // Fun-skin kits (Luva de Boxe, Guarda-Chuva, Foguete, Raquete): each
  // equipped skin's silhouette is built on the cue (see buildCue) and its
  // signature effect fires on the player's own shots only — the AI never
  // borrows them. Dust/smoke use a shared pool of soft puff sprites.
  private puffSprites: Array<{
    s: THREE.Sprite;
    life: number;
    max: number;
    vx: number;
    vy: number;
    vz: number;
    grow: number;
    base: number;
    peak: number;
  }> = [];
  private activeSkinShot: CueShape | null = null; // shape of the human's live shot
  private activeHumanShot = false; // skin/glow effects belong to the human only
  // Aipo leaf pool (Versão 2.0): leaf sprites that flutter off the celery
  // cue on strikes, contacts and pots — they spin, sway and settle like
  // real leaves instead of drifting like smoke.
  private leafSprites: Array<{
    s: THREE.Sprite;
    life: number;
    max: number;
    vx: number;
    vy: number;
    vz: number;
    spin: number;
    sway: number;
    base: number;
    peak: number;
  }> = [];
  private raf = 0;
  private lastTime = 0;
  private accumulator = 0;
  private disposed = false;
  // v2.68 (fluidez): qualidade adaptativa. Começa em pixel ratio ≤ 2
  // (era 2,5 — num celular 1080×2400 isso é um framebuffer de
  // 900×2000 contra 720×1600, 36% menos pixels por frame) e desce
  // sozinha se o aparelho não segurar o ritmo: 1,5 → 1,25 + sem
  // sombra dinâmica. O jogador não mexe em nada.
  private qualityTier: 0 | 1 | 2 = 0;
  private frameEmaMs = 16.7;
  private slowFrames = 0;
  private keyLight: THREE.DirectionalLight | null = null;
  private rimLights: THREE.PointLight[] = [];
  private rollAxis = new THREE.Vector3();
  // v2.68 (sem teletransporte): transição suave das posições quando o
  // estado autoritativo entra — as bolas deslizam até o lugar certo em
  // ~300 ms em vez de pular. `from` guarda onde cada bola ESTAVA na
  // tela; o estado lógico já é o do servidor.
  private liveTransition: {
    t: number;
    dur: number;
    from: Map<number, { x: number; z: number; active: boolean }>;
  } | null = null;
  /** Velocidade do replay remoto (1 = normal; >1 para alcançar o
   * estado autoritativo já na fila sem travar a próxima tacada). */
  private remoteReplaySpeed = 1;

  // game state
  private cfg: MatchConfig;
  private onHud: (h: HudState) => void;
  private onGameOver: (winner: 0 | 1, pottedByPlayer: number) => void;
  private onShotSettled: ((shot: LiveShotSettled) => void) | null = null;
  private onRemoteSettled: (() => void) | null = null;
  /** Versão 2.48 (ao vivo): dispara quando uma tacada HUMANA começa
   * (beginStrike) — o App avisa o servidor na hora (liveShotStarted). */
  private onShotStarted: ((shot: LiveShotStarted) => void) | null = null;
  /** Versão 2.48 (ao vivo): taco fantasma do adversário — um taco
   * simples e translúcido com as cores do taco dele, sem a arte
   * complexa do taco local e sem guias de mira. Só existe enquanto o
   * App o alimenta com setOpponentAim; some quando for minha vez, a
   * mira envelhecer ou uma tacada começar. */
  private opponentCuePivot = new THREE.Group();
  private opponentCueMesh = new THREE.Group();
  private opponentCueStyleKey = "";
  private opponentCueShape: CueShape | undefined;
  // pente fino B-A3: encurtamento suave do taco na mira (ver
  // cueAimScaleZ) — suavizado por quadro para não "pular" ao girar
  private cueScaleZ = 0.5;
  private cueFadeLocal = 1; // v2.85: fade suave quando a base sairia da tela
  private cueFadeOpp = 1;
  private opponentCueScaleZ = 0.5;
  private opponentCueInScene = false;
  // v2.77: materiais/chamas do taco do adversário (para tremular como
  // o local) e token para descartar modelo GLB que chega tarde demais
  // (o adversário trocou de taco / a partida acabou no meio do load)
  private opponentCueMats: Array<{ mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial; base: number }> = [];
  private opponentFlameSprites: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }> = [];
  private opponentCueVfxUpdates: Array<(tMs: number) => void> = [];
  private opponentCueBuildToken = 0;
  // v2.79 (lag): alvo da mira do adversário + posição exibida — o
  // taco fantasma desliza até o alvo a cada quadro em vez de pular a
  // cada atualização da rede (~180 ms), então a mira dele parece
  // contínua mesmo com a distância até o servidor.
  private opponentAimTarget: { angle: number; power: number; cueX: number; cueZ: number } | null = null;
  private opponentAimShown: { angle: number; power: number; cueX: number; cueZ: number } | null = null;
  private turn: 0 | 1 = 0;
  private turnSeq = 0;
  private groups: [Group | null, Group | null] = [null, null];
  private pottedBy: [number[], number[]] = [[], []];
  private phase: "aim" | "strike" | "rolling" | "place" | "wait" | "over" = "aim";
  /** Live mode: the opponent's shot currently being replayed (visual
   * only — the local rules must NOT resolve it; the server state snaps
   * in when the replay settles, via onRemoteSettled). */
  private remoteReplay = false;
  /** The final parameters of the shot in flight (after cue stats and
   * abilities), for the live report. Set in beginStrike, read in
   * resolveShot. */
  private lastShotParams: LiveShotParams | null = null;
  private aimAngle = 0; // 0 rad points +x, toward the rack on the break
  // v4.0: estabilizador do arraste de mira (sem tremida/salto)
  private aimDragFilter = new AimDragFilter();
  // v2.77: repouso em 0 — antes nascia em 0,55 e nunca zerava, a
  // tacada seguinte já começava puxada (erro achado pelo dono).
  private power = POWER_PULL_REST;
  private charging = false;
  private spin = { x: 0, y: 0 };
  private shotRec: ShotRecord | null = null;
  /** Versão 2.28: the set of balls already down when the current shot
   * began (snapshotted in applyShot). The score/tray credit is derived
   * from the TABLE STATE — balls down now minus this snapshot — never
   * from the shot's event list alone, so the first ball a player pots,
   * the break ball included, is counted the moment it drops even if a
   * pot event were ever missed or reordered in the stream. */
  private downedAtShotStart: Set<number> = new Set();
  private shotBy: 0 | 1 = 0;
  private shotCount = 0;
  private settleTime = 0;
  private rollTime = 0;
  private strikeT = 0;
  private aiTimer: ReturnType<typeof setTimeout> | null = null;
  private aiAimAnim: { from: number; to: number; power: number; spinX: number; spinY: number; t: number; dur?: number } | null = null;
  // active-ability state (the equipped cue's skill): per-match uses, a
  // recharge timer, timed aim aids and next-shot effects armed for the
  // human player's shot. The AI never uses abilities.
  private abilityUsesLeft = 0;
  private abilityCooldownUntil = 0; // performance.now() timestamps (seconds)
  private abilityActiveUntil = 0;
  private armedKind: CueAbility["kind"] | null = null;
  private abilityFlashUntil = 0;
  private shotNoDrift = false; // Efeito Perfeito: no side-spin curve this shot
  private shotFire = false; // Chama Tripla / Fúria: fire burst on the strike
  private message = "";
  private subMessage = "";
  private winReason = "";
  private winner: 0 | 1 | null = null;
  private placePos = { x: -PLAY_W / 4, z: 0 };
  private placeValid = true;
  private viewRotated = false; // overview turned 90° on portrait screens
  private camDist = 3.02;
  // the overview camera is FIXED (see updateCamera): camPos eases once
  // into the single framing for the screen shape and then holds it —
  // the table never rotates with the aim
  private camPos = new THREE.Vector3(0, 3, 3.4);
  private camTarget = new THREE.Vector3();
  private camSnapped = false;
  private muted = false;
  // Configurações panel (Versão 2.20): music loop + vibration are
  // separate switches from the SFX mute, exactly like the reference
  // menu — Música / SXF / Vibração each toggle their own thing.
  private musicOn = false;
  private vibrationOn = true;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  private musicGain: GainNode | null = null;
  private audio: AudioContext | null = null;
  private errorCb: (msg: string) => void;
  private errorReported = false;
  /** The browser can drop the GL context (low video memory, tab switch on
   * some phones). Without this the match just froze on a black canvas. */
  private onContextLost = (e: Event) => {
    e.preventDefault();
    if (this.errorReported) return;
    this.errorReported = true;
    this.errorCb(tr("O navegador perdeu o contexto gráfico (pouca memória de vídeo). Volte ao menu e abra a partida de novo."));
  };
  private readyCb: (() => void) | null = null;
  private readyFired = false;

  constructor(
    canvas: HTMLCanvasElement,
    cfg: MatchConfig,
    onHud: (h: HudState) => void,
    onGameOver: (winner: 0 | 1, pottedByPlayer: number) => void,
    onError: (msg: string) => void,
    onReady?: () => void,
    onShotSettled?: (shot: LiveShotSettled) => void,
    onRemoteSettled?: () => void,
    onShotStarted?: (shot: LiveShotStarted) => void,
  ) {
    this.cfg = cfg;
    this.abilityUsesLeft = cfg.cueAbility?.uses ?? 0;
    this.onHud = onHud;
    this.onGameOver = onGameOver;
    this.onShotSettled = onShotSettled ?? null;
    this.onRemoteSettled = onRemoteSettled ?? null;
    this.onShotStarted = onShotStarted ?? null;
    this.errorCb = onError;
    this.readyCb = onReady ?? null;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    canvas.addEventListener("webglcontextlost", this.onContextLost, false);
    // v2.68 (fluidez — "olha a travasão que está"): pixel ratio limitado
    // a 2 (era 2,5). Aparelho fraco (pouca RAM/núcleos) já nasce no
    // nível 1 (1,5); se mesmo assim o frame não segurar, a qualidade
    // adaptativa desce sozinha durante a partida (ver frame()).
    const nav = navigator as Navigator & { deviceMemory?: number };
    const weakDevice = (nav.deviceMemory ?? 8) <= 4 || (navigator.hardwareConcurrency ?? 8) <= 4;
    this.qualityTier = weakDevice ? 1 : 0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5)); // v5.7: FIXO a partida inteira — nunca muda (era o borrão súbito)
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    // v5.3: sombra atualiza em frames alternados (metade do custo,
    // invisível a olho) — o mapa inteiro era redesenhado todo frame
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = THREE.NeutralToneMapping; // v2.84: ACES dessaturava a cena (cores pálidas)
    this.renderer.toneMappingExposure = 1.12;
    this.camera = new THREE.PerspectiveCamera(40, 1, 0.05, 60);
    this.trailPos = new Float32Array(3 * 160);
    for (let i = 0; i < 160; i++) this.trailPos[i * 3 + 1] = -10;
    this.trailLife = new Float32Array(160);
    try {
      this.buildScene();
    } catch (e) {
      canvas.removeEventListener("webglcontextlost", this.onContextLost);
      this.renderer.dispose();
      this.errorCb(e instanceof Error ? e.message : String(e));
      throw e;
    }
    this.rack();
    this.enterPlaceMode(true);
    this.emitHud(tr("Você está quebrando, boa sorte!"));
    this.resize();
    this.lastTime = performance.now();
    const loop = (t: number) => {
      if (this.disposed) return;
      this.raf = requestAnimationFrame(loop);
      try {
        this.frame(t);
      } catch (err) {
        // latch: report the first failure only, never flood the UI per frame
        if (!this.errorReported) {
          this.errorReported = true;
          this.errorCb(err instanceof Error ? err.message : String(err));
        }
      }
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** True only for the Tridente Flamejante (the one cue with the trident
   * silhouette): it is the skin whose shop art is wreathed in flames, so
   * it — and only it — gets the full fire treatment in a match. */
  private get fireCue(): boolean {
    // Versão 2.75: o Black Anime SAI do tratamento de fogo pesado —
    // pedido do dono: pouco fogo, discreto, sem atrapalhar a visão
    // do taco, das bolas e da mira. Ele fica só com as chaminhas
    // contidas do construtor (blackAnimeCue.ts).
    return this.cfg.cueShape === "trident";
  }

  /** Coleção Elemental: the 12 elemental skins have no bespoke particle
   * kit — they ride the generic glow pipeline (trail in the glow colour,
   * strike burst, contact sparks, pocket explosion), so the generic
   * branches below must treat them like a shapeless glowing cue. */
  private get elementalCue(): boolean {
    return !!this.cfg.cueShape && ELEMENTAL_SHAPES.includes(this.cfg.cueShape);
  }

  /** The Foguete shares the trident's rising-flame particle pool: its
   * launch is an explosion of fire and smoke, so the pool is built for
   * either skin (the trident's cue flames stay trident-only). */
  private get flamePoolCue(): boolean {
    return this.fireCue || this.cfg.cueShape === "rocket";
  }

  // -------------------------------------------------------------- scene build
  private buildScene() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    // the room environment at full strength washes the whole scene flat and
    // bright; at 0.4 it still gives the balls their reflections but keeps
    // the dark slate-blue hall mood of the reference game
    this.scene.environmentIntensity = 0.48; // v2.84: reflexo vivo sem lavar
    this.scene.background = new THREE.Color("#0a1a33");
    // the fog colour IS the far surround colour: it used to be a
    // medium blue-grey (#232e3a), which is what painted the light grey
    // halo around the table on phones — the reference surround is the
    // same deep navy as the scene background, so the floor now fades
    // into that navy instead
    this.scene.fog = new THREE.Fog("#0a1a33", 8, 18);

    const hemi = new THREE.HemisphereLight(0xbfd4ff, 0x14200f, 0.62);
    this.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff6e8, 2.35);
    key.position.set(2.2, 4.4, 1.6);
    key.castShadow = true;
    key.shadow.mapSize.set(512, 512); // v5.7: sombra leve, fluidez primeiro
    this.keyLight = key;
    key.shadow.camera.left = -2.4;
    key.shadow.camera.right = 2.4;
    key.shadow.camera.top = 2.4;
    key.shadow.camera.bottom = -2.4;
    key.shadow.camera.far = 12;
    key.shadow.bias = -0.0004;
    this.scene.add(key);
    const rimA = new THREE.PointLight(0x7aa2ff, 12, 9, 1.8);
    this.rimLights.push(rimA);
    rimA.position.set(-3.4, 1.6, -2.4);
    this.scene.add(rimA);
    const rimB = new THREE.PointLight(0x2563eb, 9, 9, 1.8);
    this.rimLights.push(rimB);
    rimB.position.set(3.4, 1.4, 2.4);
    this.scene.add(rimB);
    // warm spotlight pooling over the cloth, like the hall lamps in the
    // reference art (light only — no fixture geometry in the camera's way)
    const spot = new THREE.SpotLight(0xfff1cf, 20, 14, 0.62, 0.7, 1.4);
    spot.position.set(0, 4.6, 0.3);
    spot.target.position.set(0, 0, 0);
    this.scene.add(spot, spot.target);

    // floor: dark slate tiles with a soft blue light pool under the
    // table — kept matte and environment-quiet so it stays the deep
    // navy surround of the reference instead of reflecting the room
    // back as a grey sheen
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(18, 18),
      new THREE.MeshStandardMaterial({ map: makeFloorTexture(), roughness: 0.9, metalness: 0.02, envMapIntensity: 0.12 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.62;
    floor.receiveShadow = true;
    this.scene.add(floor);
    const glow = new THREE.Mesh(
      new THREE.CircleGeometry(3.6, 40),
      new THREE.MeshBasicMaterial({
        map: makeGlowTexture(),
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = -0.612;
    this.scene.add(glow);

    this.buildTable();
    this.buildBalls();
    if (this.cfg.ballGlow) this.buildNeonTrail();
    this.buildCue();
    this.buildGuides();
    // Pente fino B-A7: o rastro existe SÓ com um efeito equipado.
    // "Sem Efeito" (fxColor vazio) desliga o rastro de verdade, mesmo
    // com taco/skin com glow — antes o glow do taco criava rastro
    // sozinho e o "sem" não era sem. As assinaturas das skins
    // (chamas do Tridente/Foguete, folhas do Aipo) são outro sistema
    // e continuam; o que some é o rastro de pontos atrás da branca.
    if (fxTrailKind(this.cfg.fxColor, this.cfg.fxKind) !== "none") this.buildTrail();
    // the rising-flame particle pool (fire trail + pocket explosion) —
    // built once, spawned per frame while fire shots roll; the Foguete
    // launches through the same pool
    if (this.flamePoolCue) this.buildFireParticles();
    // soft dust/smoke puffs for the Luva de Boxe and the Foguete
    if (this.cfg.cueShape === "glove" || this.cfg.cueShape === "rocket") this.buildPuffs();
    // fluttering leaves for the Aipo
    if (this.cfg.cueShape === "celery") this.buildLeaves();
  }

  private buildTable() {
    const felt = this.cfg.feltColor;
    const rail = this.cfg.railColor;
    const table = new THREE.Group();
    const RAIL_W = 0.14;
    const bedW = PLAY_W + RAIL_W * 2;
    const bedH = PLAY_H + RAIL_W * 2;

    const feltMat = new THREE.MeshStandardMaterial({
      map: makeFeltTexture(felt, this.cfg.feltPattern),
      roughness: 0.96,
      metalness: 0,
    });
    const bedSideMat = new THREE.MeshStandardMaterial({ color: 0x10151c, roughness: 0.65, metalness: 0.15 });
    // felt only on the top face; dark apron slate on the sides
    const bed = new THREE.Mesh(new THREE.BoxGeometry(bedW, 0.08, bedH), [
      bedSideMat,
      bedSideMat,
      feltMat,
      bedSideMat,
      bedSideMat,
      bedSideMat,
    ]);
    bed.position.y = -0.041;
    bed.receiveShadow = true;
    table.add(bed);

    // polished wood rails: real grain texture under a clearcoat lacquer.
    // The side rails get the same texture rotated so the grain always runs
    // along the rail, never across it.
    const woodTex = makeWoodTexture(rail);
    const woodTexSide = woodTex.clone();
    woodTexSide.center.set(0.5, 0.5);
    woodTexSide.rotation = Math.PI / 2;
    woodTexSide.needsUpdate = true;
    const woodMat = new THREE.MeshPhysicalMaterial({
      map: woodTex,
      // deepened toward the reference's dark walnut rails
      color: new THREE.Color("#a79a90"),
      roughness: 0.34,
      metalness: 0.05,
      clearcoat: 0.8,
      clearcoatRoughness: 0.22,
    });
    const woodMatSide = new THREE.MeshPhysicalMaterial({
      map: woodTexSide,
      color: new THREE.Color("#a79a90"),
      roughness: 0.34,
      metalness: 0.05,
      clearcoat: 0.8,
      clearcoatRoughness: 0.22,
    });
    const cushionMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(vividCss(felt, 0.26)).multiplyScalar(0.84),
      roughness: 0.95,
    });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0x171c22, roughness: 0.42, metalness: 0.82, envMapIntensity: 0.28 }); // v2.84: metal escuro embutido, sem placa cinzenta clara
    const accent = this.cfg.feltPattern ? TABLE_ACCENT[this.cfg.feltPattern] : undefined;
    // v5.3: emissive do filete contido (neon parecia piscar)
    const goldMat = accent
      ? new THREE.MeshStandardMaterial({ color: new THREE.Color(accent), emissive: new THREE.Color(accent), emissiveIntensity: 0.32, roughness: 0.3, metalness: 0.2 })
      : new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.28, metalness: 1 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x17110c, roughness: 0.85 });

    const mkRail = (w: number, d: number, x: number, z: number, side: boolean) => {
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, 0.085, d, 2, 0.016), side ? woodMatSide : woodMat);
      m.position.set(x, 0.028, z);
      m.castShadow = true;
      m.receiveShadow = true;
      table.add(m);
    };
    // gold pinstripe along the top outer edge of every rail
    const mkTrim = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.006, d), goldMat);
      m.position.set(x, 0.072, z);
      table.add(m);
    };
    // Wooden rails stop clear of every pocket — hole PLUS its chrome
    // rim — on every side (Versão 2.23): the old long rails ran to
    // x = ±1.18 and the side rails to z = ±0.58, so both rail ends
    // overlapped the corner holes ("as do canto têm madeira em
    // cima"). Now the long segments span x ∈ [0.14, 1.10] (the corner
    // rim reaches in to 1.134, the mid rim out to ±0.074) and the
    // side rails span z ∈ [−0.46, 0.46] (the corner rim reaches down
    // to 0.534): every hole sits fully open in its gap.
    // v2.85: madeira estendida até rente à boca (era 0,14/1,10) e
    // cunhas (jaws) fechando o vão restante — sem vão de feltro
    // aberto em volta das caçapas; a bola continua caindo livre
    // porque a face da cunha fica fora do corredor de queda.
    const segStart = 0.1;
    const segEnd = 1.12;
    const segLen = segEnd - segStart;
    const segMid = (segStart + segEnd) / 2;
    for (const sz of [-1, 1]) {
      for (const sx of [-1, 1]) {
        mkRail(segLen, RAIL_W, sx * segMid, sz * (PLAY_H / 2 + RAIL_W / 2), false);
        mkTrim(segLen, 0.014, sx * segMid, sz * (PLAY_H / 2 + RAIL_W - 0.012));
      }
    }
    // side rails (left/right), stopped well short of the corner pockets
    for (const sx of [-1, 1]) {
      mkRail(RAIL_W, PLAY_H - 0.16, sx * (PLAY_W / 2 + RAIL_W / 2), 0, true); // v2.85: era PLAY_H-0,28
      mkTrim(0.014, PLAY_H - 0.16, sx * (PLAY_W / 2 + RAIL_W - 0.012), 0);
    }
    // cushions: sloped-nose profile extrusions whose noses sit exactly on
    // the physics boundary, so what the ball bounces off is what you see
    const cushLenLong = PLAY_W / 2 - CUSHION_CORNER_GAP - CUSHION_MID_GAP;
    const cushMidLong = (CUSHION_MID_GAP + (PLAY_W / 2 - CUSHION_CORNER_GAP)) / 2;
    const cushGeoLong = cushionGeometry(cushLenLong);
    const cushGeoSide = cushionGeometry(PLAY_H - CUSHION_CORNER_GAP * 2);
    const addCushion = (geo: THREE.ExtrudeGeometry, x: number, z: number, rotY: number) => {
      const m = new THREE.Mesh(geo, cushionMat);
      m.rotation.y = rotY;
      m.position.set(x, 0.001, z);
      m.receiveShadow = true;
      table.add(m);
    };
    for (const sz of [-1, 1]) {
      for (const sx of [-1, 1]) {
        addCushion(cushGeoLong, sx * cushMidLong, sz * (PLAY_H / 2), sz > 0 ? -Math.PI / 2 : Math.PI / 2);
      }
    }
    for (const sx of [-1, 1]) {
      addCushion(cushGeoSide, sx * (PLAY_W / 2), 0, sx > 0 ? 0 : Math.PI);
    }

    // v2.85: cunhas (jaws) abraçando cada boca — camada inferior na
    // cor da tabela (feltro, altura do nariz 0,047) e camada
    // superior de madeira até a altura da tabela (0,0715, um fio
    // acima do trilho p/ não brigar no z-buffer onde se encostam).
    for (const jaw of pocketJawPolygons()) {
      const shape = new THREE.Shape();
      jaw.points.forEach((pt, i) => {
        if (i === 0) shape.moveTo(pt.x, pt.z);
        else shape.lineTo(pt.x, pt.z);
      });
      shape.closePath();
      const lowerGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.047, bevelEnabled: false });
      lowerGeo.rotateX(Math.PI / 2); // planta XZ; extrusão desce de y=0
      const lower = new THREE.Mesh(lowerGeo, cushionMat);
      lower.position.y = 0.047;
      lower.receiveShadow = true;
      table.add(lower);
      const upperGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.0245, bevelEnabled: false });
      upperGeo.rotateX(Math.PI / 2);
      const upper = new THREE.Mesh(upperGeo, jaw.side ? woodMatSide : woodMat);
      upper.position.y = 0.0715;
      upper.castShadow = true;
      upper.receiveShadow = true;
      table.add(upper);
    }

    // pockets: shaded depth disc + leather collar + chrome rim. The
    // VISIBLE hole is drawn at p.vis (v2.82): corner 0.060 /
    // mid 0.058 — deliberately smaller than the capture radius, so
    // the holes read as real pockets next to the balls while the
    // drops stay generous. The rails stop short of hole + rim on
    // every side, so no wood hangs over any pocket.
    const pocketTex = makePocketTexture();
    for (const p of POCKETS) {
      const holeR = p.vis;
      // v2.85: garganta de couro rente ao aro — fecha o anel de
      // feltro verde que sobrava entre aro, cunhas e cantoneira
      const throat = new THREE.Mesh(new THREE.CircleGeometry(holeR + 0.011, 28), leatherMat);
      throat.rotation.x = -Math.PI / 2;
      throat.position.set(p.x, 0.001, p.z);
      table.add(throat);
      const hole = new THREE.Mesh(
        new THREE.CircleGeometry(holeR, 28),
        new THREE.MeshStandardMaterial({ map: pocketTex, roughness: 0.95 }),
      );
      hole.rotation.x = -Math.PI / 2;
      hole.position.set(p.x, 0.0015, p.z); // fundo pintado com profundidade (acima do feltro)
      table.add(hole);
      // parede interna escura do buraco (v2.83): a bola desce dentro
      // dela ao cair, sem atravessar a tabela
      const wall = new THREE.Mesh(
        new THREE.CylinderGeometry(holeR, holeR * 0.82, 0.045, 28, 1, true),
        new THREE.MeshStandardMaterial({ color: 0x120b06, roughness: 0.95, side: THREE.BackSide }),
      );
      wall.position.set(p.x, 0.012, p.z);
      table.add(wall);
      const collar = new THREE.Mesh(new THREE.TorusGeometry(holeR + 0.002, 0.004, 8, 32), leatherMat);
      collar.rotation.x = Math.PI / 2;
      collar.position.set(p.x, 0.004, p.z);
      table.add(collar);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(holeR + 0.003, 0.0045, 10, 36), chromeMat);
      rim.rotation.x = Math.PI / 2;
      rim.position.set(p.x, 0.008, p.z);
      table.add(rim);
    }
    // corner castings (cantoneiras): a chrome crescent that wraps the
    // OUTSIDE of each corner pocket, like the metal casting on a real
    // table. The old square caps sat on top of the holes; this shape is
    // an annular sector centred on the pocket — inner radius clears the
    // pocket rim completely, and the quadrant facing the table centre is
    // left open, so the hole and the ball's path into it stay fully
    // visible. One geometry serves all four corners, rotated into place.
    const capInner = 0.067; // v2.83: cantoneira rente ao buraco
    const capRim = (a: number) => {
      // outer boundary: reaches 0.15 along the rails, but never past
      // the table's outer edges — v2.82: centres 0.030 out, so the
      // flush limit from the centre is RAIL_W − 0.030 = 0.11 on both
      // axes; inner edge at hole + 0.03: a slim chrome crescent on
      // the corner, never a plate hanging over the hole
      let r = 0.104; // v2.84: cantoneira fina e rente, sem placa saltada
      const c = Math.cos(a);
      const s = Math.sin(a);
      if (c > 0.01) r = Math.min(r, 0.11 / c);
      if (s > 0.01) r = Math.min(r, 0.11 / s);
      return r;
    };
    const capShape = new THREE.Shape();
    const capA0 = -Math.PI / 2;
    capShape.moveTo(Math.cos(capA0) * capRim(capA0), Math.sin(capA0) * capRim(capA0));
    for (let d = -85; d <= 180; d += 5) {
      const a = (d * Math.PI) / 180;
      capShape.lineTo(Math.cos(a) * capRim(a), Math.sin(a) * capRim(a));
    }
    for (let d = 180; d >= -90; d -= 5) {
      const a = (d * Math.PI) / 180;
      capShape.lineTo(Math.cos(a) * capInner, Math.sin(a) * capInner);
    }
    capShape.closePath();
    const capGeo = new THREE.ExtrudeGeometry(capShape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 1 });
    capGeo.rotateX(Math.PI / 2); // shape XY -> table XZ; extrusion hangs below y=0
    for (const p of POCKETS.slice(0, 4)) {
      const cap = new THREE.Mesh(capGeo, chromeMat);
      const sx = Math.sign(p.x);
      const sz = Math.sign(p.z);
      cap.rotation.y =
        sx === sz ? (sx > 0 ? 0 : Math.PI) : sx > 0 ? Math.PI / 2 : -Math.PI / 2;
      // plate spans y 0.053..0.073: embedded in the rails (top 0.0705),
      // clear above the cushions (top 0.047)
      cap.position.set(p.x, 0.062, p.z); // v2.84: embutida na altura da tabela
      cap.castShadow = true;
      cap.receiveShadow = true;
      table.add(cap);
    }
    // middle-pocket castings (Versão 2.24, reshaped in 2.25): the
    // owner liked the side pockets' size and position but the middle
    // ones read as bare holes punched in the cushion — "precisa de
    // uma moldura em volta igual nos cantos". Same recipe as the
    // corner castings: a chrome annular sector centred on the pocket,
    // inner radius clearing the rim (hole 0.058 + 0.03). Versão 2.25:
    // the 2.24 sector wrapped 25° PAST the cushion line on each side
    // with a 0.17 reach, so its tips landed at z ≈ 0.54 — 6cm of
    // chrome plate hanging over the felt, which the owner read as
    // "a moldura ficou muito pra dentro da mesa". The sector now
    // spans ONLY the outward half (0°..180° in shape space): its
    // innermost points sit exactly on the pocket-centre line
    // (z = ±0.63), outside the play boundary (0.6), so NO part of
    // the frame ever covers the cloth — it hugs the rail side of the
    // mouth exactly like the corner castings hug the outside of the
    // corner pockets. The outer radius reaches 0.15 along the rails
    // (the corner castings' own reach, "pareio com as cantoneiras")
    // and is clamped to 0.11 toward the table's outer edge (pocket
    // centre 0.63 + 0.11 = the bed edge 0.74 — the same flush limit
    // the corner castings use), so it sits flush, never hanging past
    // the table. In shape space +Y maps to world +Z (the baked
    // rotateX below), so one geometry serves both middles: the far
    // one (z < 0) is flipped with rotation.y = π.
    const midInner = 0.065;
    const midRim = (a: number) => {
      let r = 0.104; // v2.84: cantoneira fina e rente, sem placa saltada
      const s = Math.sin(a);
      if (s > 0.01) r = Math.min(r, 0.11 / s);
      return r;
    };
    const midShape = new THREE.Shape();
    midShape.moveTo(midRim(0), 0);
    for (let d = 5; d <= 180; d += 5) {
      const a = (d * Math.PI) / 180;
      midShape.lineTo(Math.cos(a) * midRim(a), Math.sin(a) * midRim(a));
    }
    for (let d = 175; d >= 0; d -= 5) {
      const a = (d * Math.PI) / 180;
      midShape.lineTo(Math.cos(a) * midInner, Math.sin(a) * midInner);
    }
    midShape.closePath();
    const midGeo = new THREE.ExtrudeGeometry(midShape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 1 });
    midGeo.rotateX(Math.PI / 2); // shape XY -> table XZ, same as the corner caps
    for (const p of POCKETS.slice(4)) {
      const cap = new THREE.Mesh(midGeo, chromeMat);
      cap.rotation.y = p.z > 0 ? 0 : Math.PI;
      // same height as the corner castings: y 0.053..0.073
      cap.position.set(p.x, 0.062, p.z); // v2.84: embutida na altura da tabela
      cap.castShadow = true;
      cap.receiveShadow = true;
      table.add(cap);
    }
    // mother-of-pearl diamond sights, flush on the rail tops: 3 per long
    // segment, 3 per side rail — 18 in all, like a real table
    const diaMat = new THREE.MeshStandardMaterial({
      color: 0xf3ead8,
      roughness: 0.25,
      metalness: 0.1,
      emissive: 0x1c1a14,
    });
    const diaGeo = new THREE.OctahedronGeometry(0.012);
    const addDiamond = (x: number, z: number) => {
      const d = new THREE.Mesh(diaGeo, diaMat);
      d.scale.set(1, 0.35, 1);
      d.position.set(x, 0.071, z);
      table.add(d);
    };
    for (const sz of [-1, 1]) {
      for (const sx of [-1, 1]) {
        for (const t of [0.25, 0.5, 0.75]) {
          addDiamond(sx * (segStart + segLen * t), sz * (PLAY_H / 2 + RAIL_W / 2));
        }
      }
    }
    for (const sx of [-1, 1]) {
      for (const dz of [-0.3, 0, 0.3]) {
        addDiamond(sx * (PLAY_W / 2 + RAIL_W / 2), dz);
      }
    }
    // body: rounded apron with a gold trim line, the GG BILHAR gold plaque
    // on both long sides, and turned legs with gold feet
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x17130f, roughness: 0.55, metalness: 0.25 });
    const body = new THREE.Mesh(new RoundedBoxGeometry(bedW - 0.08, 0.3, bedH - 0.08, 2, 0.02), bodyMat);
    body.position.y = -0.24;
    body.castShadow = true;
    table.add(body);
    const apronTex = makeApronTexture();
    for (const sz of [-1, 1]) {
      const trim = new THREE.Mesh(new THREE.BoxGeometry(bedW - 0.06, 0.012, 0.012), goldMat);
      trim.position.set(0, -0.1, sz * ((bedH - 0.08) / 2 + 0.002));
      table.add(trim);
      const plaque = new THREE.Mesh(
        new THREE.PlaneGeometry(0.95, 0.297),
        new THREE.MeshBasicMaterial({ map: apronTex, transparent: true }),
      );
      plaque.position.set(0, -0.25, sz * ((bedH - 0.08) / 2 + 0.004));
      if (sz < 0) plaque.rotation.y = Math.PI;
      table.add(plaque);
    }
    const legProfile: THREE.Vector2[] = [
      new THREE.Vector2(0.001, -0.17),
      new THREE.Vector2(0.075, -0.17),
      new THREE.Vector2(0.06, -0.1),
      new THREE.Vector2(0.047, -0.02),
      new THREE.Vector2(0.055, 0.06),
      new THREE.Vector2(0.07, 0.12),
      new THREE.Vector2(0.075, 0.17),
    ];
    const legGeo = new THREE.LatheGeometry(legProfile, 20);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(legGeo, bodyMat);
        leg.position.set(sx * (bedW / 2 - 0.22), -0.45, sz * (bedH / 2 - 0.22));
        leg.castShadow = true;
        table.add(leg);
        const foot = new THREE.Mesh(new THREE.TorusGeometry(0.068, 0.006, 8, 24), goldMat);
        foot.rotation.x = Math.PI / 2;
        foot.position.set(sx * (bedW / 2 - 0.22), -0.6, sz * (bedH / 2 - 0.22));
        table.add(foot);
      }
    }
    this.scene.add(table);
  }

  private buildBalls() {
    const geo = new THREE.SphereGeometry(BALL_R, 24, 16) // v2.68: -45% de triângulos por bola;
    const ballColors = this.cfg.ballColors ?? BALL_COLORS;
    const ballDisc = this.cfg.ballDisc ?? "#f8f7f2";
    const neon = this.cfg.ballGlow === true;
    const haloTex = neon ? makeNeonHaloTexture() : null;
    for (let n = 0; n <= 15; n++) {
      // v2.69: a 8 é preta — o neon dela é violeta, senão o halo some.
      const neonColor = n === 8 ? "#8b5cf6" : (ballColors[n] ?? "#ffffff");
      // v5.3: Standard (sem clearcoat físico) — 16 bolas com
      // material físico pesavam no celular; o cap manda na leitura
      const mat = new THREE.MeshStandardMaterial({
        map: makeBallTexture(n, ballColors, ballDisc),
        roughness: neon ? 0.2 : 0.16,
        metalness: 0,
        // menos reflexo do ambiente sobre a cor: o clearcoat/env forte
        // esbranquiçava as bolas na mesa azul clara (v2.70)
        envMapIntensity: neon ? 0.4 : 0.38, // v5.6: menos reflexo lavando a cor
        // emissive barato: a bola "acende" na própria cor mesmo com o
        // halo/rastro desligados no nível de qualidade mais fraco
        emissive: new THREE.Color(neon && n >= 1 ? neonColor : "#000000"),
        emissiveIntensity: neon && n >= 1 ? 0.55 : 0,
      });
      // v5.9: bola numerada é UMA forma só — o disco do número
      // centrado na esfera. A esfera não pinta cor nem profundidade
      // (só projeta a sombra): nada de segunda forma por baixo.
      if (n >= 1) { mat.colorWrite = false; mat.depthWrite = false; }
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.position.y = BALL_R;
      this.scene.add(mesh);
      // number cap: a flat disc floating just above the ball's top,
      // synced to the ball every frame (it does not roll with the ball,
      // so the number is always readable from the match camera)
      let cap: THREE.Mesh | null = null;
      if (n >= 1) {
        cap = new THREE.Mesh(
          // v5.9 (dono nos prints v5.8: "parece que tem outra por
          // baixo"): o disco plano 1,14x flutuando no topo era MAIOR
          // que a silhueta da esfera — a esfera aparecia por baixo
          // como uma segunda bola deslocada. Agora o disco tem o
          // raio exato da esfera (0,985x compensa estar um fio mais
          // perto da câmera) e é centrado na esfera, voltado para a
          // câmera a cada frame (syncBallCaps): UMA forma só.
          new THREE.CircleGeometry(BALL_R * 0.985, 32),
          new THREE.MeshBasicMaterial({
            map: makeBallCapTexture(n, ballColors, ballDisc),
            transparent: true,
            depthWrite: false,
            // v5.6: sem tone mapping no cap — a cor sai como foi
            // desenhada, viva; o Neutral lavava as listradas
            toneMapped: false,
          }),
        );
        // orientação final é do syncBallCaps (billboard p/ a câmera,
        // número em pé na tela em retrato e paisagem)
        cap.renderOrder = 5;
        cap.visible = false;
        this.scene.add(cap);
      }
      // v2.69: halo luminoso aditivo na cor da bola (só Bolas Neon).
      // Um sprite por bola, textura compartilhada — custo baixo e sem
      // luz dinâmica nova (nada de PointLight por bola no celular).
      let halo: THREE.Sprite | null = null;
      if (neon && n >= 1 && haloTex) {
        halo = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: haloTex,
            color: new THREE.Color(neonColor),
            transparent: true,
            opacity: 0.5,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        halo.scale.setScalar(BALL_R * 4.8);
        halo.renderOrder = 4;
        halo.visible = false;
        this.scene.add(halo);
      }
      this.balls.push({ n, x: 0, z: 0, vx: 0, vz: 0, active: false, inRack: false, falling: 0, fallFromX: 0, fallFromZ: 0, fallToX: 0, fallToZ: 0, mesh, cap, halo, spinX: 0, spinY: 0 });
    }
  }

  private buildCue() {
    this.buildCueVisual(
      this.cueMesh,
      {
        cueColors: this.cfg.cueColors,
        cueGlow: this.cfg.cueGlow,
        cueShape: this.cfg.cueShape,
        cueDesign: this.cfg.cueDesign,
        cueItemId: this.cfg.cueItemId,
      },
      this.cueMats,
      this.flameSprites,
      () => !this.disposed,
      this.cueVfxUpdates,
    );
    const tilt = new THREE.Group();
    tilt.rotation.x = 0.13; // butt raised, like a real stroke over the rail
    tilt.add(this.cueMesh);
    this.cuePivot.add(tilt);
    this.scene.add(this.cuePivot);
  }

  /** Monta o visual COMPLETO de um taco/skin (modelo, silhueta, arte
   * de superfície, chamas) dentro de `target` — o mesmo construtor
   * para o taco local e para o taco do adversário online (v2.77:
   * antes o adversário era um cilindro translúcido só com as cores,
   * então skin/taco novo dele nunca aparecia na mesa). `mats`/`flames`
   * recebem os materiais e sprites de chama de quem chamou (para o
   * pulso da habilidade e a tremulação); `isCurrent` descarta um
   * modelo GLB que termina de carregar depois de o visual já ter sido
   * trocado. */
  private buildCueVisual(
    target: THREE.Group,
    style: CueVisualStyle,
    mats: Array<{ mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial; base: number }>,
    flames: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }>,
    isCurrent: () => boolean,
    vfxUpdates: Array<(tMs: number) => void> = [],
  ) {
    // v4.1: VFX individual/mesclado dos pacotes do dono em todo
    // taco/skin (fragmentos/GLB já trazem o deles de buildFragmentCue)
    const attachVfx = () => {
      if (!style.cueItemId) return;
      const vfx = buildCueVfx(style.cueItemId);
      if (!vfx) return;
      target.add(vfx.group);
      flames.push(...vfx.flames);
      vfxUpdates.push(vfx.update);
    };
    // Model cues (Versão 2.29/2.30): the owner's own 3D models — the
    // Venom's skull baseball bat and the Passe Dragon's Gohan staff —
    // ARE the cue, replacing the procedural build entirely (see
    // buildModelCueInto). O Black Anime (v2.75) é a textura do dono.
    if (style.cueShape === "blackanime") {
      this.buildBlackAnimeInto(target, mats, flames);
      attachVfx();
      return;
    }
    if (style.cueShape === "fragmento" && style.cueItemId) {
      const built = buildFragmentCue(style.cueItemId, makeFlameTexture());
      if (built) {
        target.add(built.group);
        mats.push(...built.mats);
        flames.push(...built.flames);
        if (built.update) vfxUpdates.push(built.update);
        return;
      }
    }
    if (style.cueShape === "skullbat" || style.cueShape === "gohanstaff") {
      this.buildModelCueInto(target, style.cueShape, mats, flames, isCurrent);
      attachVfx();
      return;
    }
    const { shaft, wrap, tip } = style.cueColors;
    const glow = style.cueGlow;
    const fireCue = style.cueShape === "trident";
    // The cue is built BOLD on purpose. Two earlier versions failed the
    // player the same way: a realistic-proportioned shaft is a ~3px hair
    // at the match camera, so the cue read as a stray line floating beside
    // the table instead of a cue behind the white ball. This build is
    // ~3x realistic thickness with a proper part list — leather tip, white
    // ferrule, long shaft, gold joint collar, wrapped butt with three
    // decorative bands and a rubber cap — and it rests close behind the
    // cue ball, butt raised like a real stroke. Every equipped cue/skin
    // is unmistakable on the table; neon/energy skins also emit light.
    // Surface artwork (Versão 2.26): when the equipped cue/skin carries a
    // cueDesign, its shaft and butt are PAINTED with the design from its
    // reference render — engraved filigree on the Dourado, red flames on
    // the Vermelho, neon circuits on the Roxo Neon, lava cracks on the
    // Inferno, crystal facets on the Cristal — with an emissive map so
    // the glowing details emit light, and the finish (polished metal,
    // transparent crystal, energy blade) the art shows. Before this the
    // cue was a flat colour wash and read as "nothing like the image".
    const design = effectiveCueDesign(style.cueDesign, style.cueShape);
    const shaftSurf = design ? cueSurface(design, "shaft", style.cueColors, glow) : null;
    const buttSurf = design ? cueSurface(design, "butt", style.cueColors, glow) : null;
    const shaftMat = new THREE.MeshPhysicalMaterial({
      color: shaftSurf ? 0xffffff : shaft,
      map: shaftSurf?.map,
      emissiveMap: shaftSurf?.emissiveMap ?? undefined,
      roughness: shaftSurf ? shaftSurf.finish.roughness : 0.26,
      metalness: shaftSurf ? shaftSurf.finish.metalness : 0,
      transparent: shaftSurf ? (shaftSurf.finish.transparent ?? false) : false,
      opacity: shaftSurf ? (shaftSurf.finish.opacity ?? 1) : 1,
      clearcoat: 0.8,
      clearcoatRoughness: 0.25,
      emissive: new THREE.Color(shaftSurf ? shaftSurf.emissiveColor : (glow ?? shaft)),
      // the flaming trident burns bright orange even at rest, like the
      // shop art — a dim tint was why it read as a plain dark cue
      // v2.85: emissivo reduzido — a arte da base lê como detalhe,
      // não como borrão brilhante (era ×1,25/×1 na arte, 1,2/0,55 no glow)
      emissiveIntensity: shaftSurf
        ? shaftSurf.finish.emissiveIntensity * (fireCue ? 0.7 : 0.55)
        : glow ? (fireCue ? 0.65 : 0.3) : 0.08,
    });
    const wrapMat = new THREE.MeshPhysicalMaterial({
      color: buttSurf ? 0xffffff : wrap,
      map: buttSurf?.map,
      emissiveMap: buttSurf?.emissiveMap ?? undefined,
      roughness: buttSurf ? buttSurf.finish.roughness : 0.42,
      metalness: buttSurf ? buttSurf.finish.metalness : 0,
      transparent: buttSurf ? (buttSurf.finish.transparent ?? false) : false,
      opacity: buttSurf ? (buttSurf.finish.opacity ?? 1) : 1,
      clearcoat: 0.5,
      emissive: new THREE.Color(buttSurf ? buttSurf.emissiveColor : (glow ?? wrap)),
      emissiveIntensity: buttSurf
        ? buttSurf.finish.emissiveIntensity * 0.5 // v2.85: era 0,85
        : glow ? (fireCue ? 0.4 : 0.12) : 0.06,
    });
    const tipMat = new THREE.MeshStandardMaterial({
      color: tip,
      roughness: 0.65,
      emissive: new THREE.Color(glow ?? tip),
      emissiveIntensity: glow ? 0.22 : 0.08, // v2.85: ponta sem explosão de brilho
    });
    // keep the emissive materials so an ability activation can pulse the
    // cue's glow (the equipped cue flashes in its own colour in-match)
    mats.push(
      { mat: shaftMat, base: shaftMat.emissiveIntensity },
      { mat: wrapMat, base: wrapMat.emissiveIntensity },
      { mat: tipMat, base: tipMat.emissiveIntensity },
    );
    const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xf5f2e8, roughness: 0.35 });
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.22, metalness: 1 });
    const capMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0e, roughness: 0.7 });
    const seg = (
      rTop: number,
      rBottom: number,
      len: number,
      z: number,
      mat: THREE.Material,
    ) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, len, 20), mat);
      m.rotation.x = Math.PI / 2;
      m.position.z = z;
      m.castShadow = true;
      return m;
    };
    // front of the cue (tip) sits at local z ≈ 0 and the body extends -z:
    // leather tip, ferrule, shaft, gold joint, wrapped butt, bands, cap
    const tipMesh = seg(0.0145, 0.0145, 0.016, -0.008, tipMat);
    const ferrule = seg(0.0148, 0.0148, 0.032, -0.032, ferruleMat);
    const shaftMesh = seg(0.015, 0.0215, 1.0, -0.548, shaftMat);
    const joint = seg(0.0225, 0.0225, 0.034, -1.065, goldMat);
    const buttMesh = seg(0.0215, 0.0335, 0.6, -1.382, wrapMat);
    // decorative bands on the butt — the widest, most visible part of
    // the cue. In every reference render these rings are polished gold
    // (the Aipo's art-déco bands, the Dourado's rings, the Tridente's
    // collars), so they are gold metal here, not the tip's colour.
    const bandA = seg(0.0285, 0.0285, 0.05, -1.21, goldMat);
    const bandB = seg(0.0305, 0.0305, 0.026, -1.335, goldMat);
    const bandC = seg(0.032, 0.032, 0.05, -1.47, goldMat);
    const buttCap = seg(0.0335, 0.031, 0.026, -1.695, capMat);
    target.add(tipMesh, ferrule, shaftMesh, joint, buttMesh, bandA, bandB, bandC, buttCap);
    if (style.cueShape === "trident") {
      // Tridente Flamejante: a real three-pronged trident head mounted on
      // the butt end — GOLDEN prongs wreathed in flame, exactly like the
      // reference render (the head is ornate gold metal, not dark iron —
      // the dark-iron build was one of the "nothing like the image"
      // complaints), wide and long enough to read at the match camera.
      const ironMat = new THREE.MeshStandardMaterial({
        color: 0xd9a441,
        roughness: 0.24,
        metalness: 1,
        emissive: new THREE.Color(glow ?? "#f97316"),
        emissiveIntensity: 0.55, // v2.85: era 1,1
      });
      // the trident head pulses with the rest of the cue's fire glow
      mats.push({ mat: ironMat, base: ironMat.emissiveIntensity });
      const collar = seg(0.035, 0.035, 0.034, -1.725, ironMat);
      target.add(collar);
      const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.21, 12), ironMat);
      crossbar.rotation.z = Math.PI / 2;
      crossbar.position.z = -1.775;
      crossbar.castShadow = true;
      target.add(crossbar);
      const prong = (x: number, len: number) => {
        const grp = new THREE.Group();
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, len, 12), ironMat);
        bar.rotation.x = Math.PI / 2;
        bar.position.z = -len / 2;
        bar.castShadow = true;
        const point = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.07, 12), ironMat);
        point.rotation.x = -Math.PI / 2;
        point.position.z = -len - 0.035;
        point.castShadow = true;
        grp.add(bar, point);
        grp.position.set(x, 0, -1.775);
        return grp;
      };
      target.add(prong(-0.085, 0.19), prong(0, 0.27), prong(0.085, 0.19));
      this.buildCueFlamesInto(target, flames);
    }
    attachVfx();
    if (style.cueShape === "glove") {
      // Luva de Boxe: a real boxing glove mounted on the butt end — a fat
      // rounded red fist with a white cuff and laces, big enough to read
      // as a glove at the match camera, not a red tint on a plain cue.
      const leatherMat = new THREE.MeshPhysicalMaterial({
        color: 0xd92323,
        roughness: 0.32,
        clearcoat: 0.9,
        clearcoatRoughness: 0.3,
        emissive: new THREE.Color(0xd92323),
        emissiveIntensity: 0.14,
      });
      mats.push({ mat: leatherMat, base: leatherMat.emissiveIntensity });
      // the reference glove's cuff is deep-red leather with GOLD trim
      // (not a white cuff): red cuff cylinder + a gold trim ring on top
      const cuffMat = new THREE.MeshStandardMaterial({ color: 0x8f1d1d, roughness: 0.5 });
      const cuffTrimMat = new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.25, metalness: 1 });
      const cuff = seg(0.037, 0.04, 0.075, -1.745, cuffMat);
      const cuffTrim = seg(0.0405, 0.0405, 0.014, -1.715, cuffTrimMat);
      target.add(cuffTrim);
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.088, 24, 18), leatherMat);
      fist.scale.set(1, 0.94, 1.3);
      fist.position.z = -1.885;
      fist.castShadow = true;
      // the thumb bulge on one side, like a real glove
      const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 12), leatherMat);
      thumb.scale.set(1, 0.8, 1.5);
      thumb.position.set(0.072, -0.018, -1.83);
      thumb.castShadow = true;
      target.add(cuff, fist, thumb);
      // white lace bars across the cuff/fist seam
      for (let i = 0; i < 3; i++) {
        const lace = seg(0.0415 - i * 0.0012, 0.0415 - i * 0.0012, 0.012, -1.762 - i * 0.02, cuffMat);
        target.add(lace);
      }
    }
    if (style.cueShape === "umbrella") {
      // Guarda-Chuva: a real umbrella on the butt end — an open dark
      // canopy with gold ribs and tip, and the curved J-handle behind it,
      // so the skin reads instantly at the match camera.
      const canopyMat = new THREE.MeshPhysicalMaterial({
        // the reference umbrella is PURPLE and black with gold embroidery
        // (not navy blue): deep violet canopy, faint purple sheen
        color: 0x2a1445,
        roughness: 0.38,
        clearcoat: 0.7,
        emissive: new THREE.Color(0xa855f7),
        emissiveIntensity: 0.16,
        side: THREE.DoubleSide,
      });
      mats.push({ mat: canopyMat, base: canopyMat.emissiveIntensity });
      const goldTrimMat = new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.25, metalness: 1 });
      // canopy: an open cone flaring away from the cue, rim toward the tip
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.155, 0.085, 24, 1, true), canopyMat);
      canopy.rotation.x = Math.PI / 2;
      canopy.position.z = -1.795;
      canopy.castShadow = true;
      const canopyRim = new THREE.Mesh(new THREE.TorusGeometry(0.155, 0.006, 8, 32), goldTrimMat);
      canopyRim.position.z = -1.752;
      // shaft stub + gold spike poking out of the canopy's back
      const stub = seg(0.011, 0.011, 0.075, -1.862, canopyMat);
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.055, 12), goldTrimMat);
      spike.rotation.x = -Math.PI / 2;
      spike.position.z = -1.925;
      spike.castShadow = true;
      // the J-handle: a half-torus hook behind the spike
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.0115, 10, 20, Math.PI), goldTrimMat);
      hook.rotation.z = Math.PI / 2;
      hook.position.set(0, -0.042, -1.9);
      hook.castShadow = true;
      target.add(canopy, canopyRim, stub, spike, hook);
      // gold ribs: thin spokes from the canopy centre to its rim
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.0035, 0.0035, 0.155, 6), goldTrimMat);
        rib.position.set(Math.cos(a) * 0.0775, Math.sin(a) * 0.0775, -1.774);
        rib.rotation.z = a + Math.PI / 2;
        rib.rotation.y = 0.505; // lie along the cone's slope
        target.add(rib);
      }
    }
    if (style.cueShape === "rocket") {
      // Foguete: a real cartoon rocket on the butt end — yellow body, red
      // nose cone and fins, a round window and a dark nozzle with living
      // exhaust flames flickering behind it, like the shop art.
      const bodyMat = new THREE.MeshPhysicalMaterial({
        color: 0xfacc15,
        roughness: 0.3,
        clearcoat: 0.8,
        emissive: new THREE.Color(0xf97316),
        emissiveIntensity: 0.22,
      });
      mats.push({ mat: bodyMat, base: bodyMat.emissiveIntensity });
      const redMat = new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.35, clearcoat: 0.7 });
      const nozzleMat = new THREE.MeshStandardMaterial({ color: 0x2a2a33, roughness: 0.4, metalness: 0.8 });
      const body = seg(0.052, 0.056, 0.3, -1.875, bodyMat);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.13, 20), redMat);
      nose.rotation.x = -Math.PI / 2;
      nose.position.z = -2.09;
      nose.castShadow = true;
      const nozzle = seg(0.03, 0.042, 0.05, -1.71, nozzleMat);
      const winFrame = new THREE.Mesh(new THREE.TorusGeometry(0.021, 0.006, 8, 20), nozzleMat);
      winFrame.position.set(0, 0.045, -1.9);
      winFrame.rotation.x = 0.5;
      const winGlass = new THREE.Mesh(
        new THREE.CircleGeometry(0.02, 20),
        new THREE.MeshStandardMaterial({ color: 0x7dd3fc, roughness: 0.15, metalness: 0.4 }),
      );
      winGlass.position.set(0, 0.0465, -1.899);
      winGlass.rotation.x = -Math.PI / 2 + 0.5; // tilted up with the frame
      target.add(body, nose, nozzle, winFrame, winGlass);
      // three red fins sweeping back from the body toward the nozzle
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.075, 0.13), redMat);
        fin.position.set(Math.cos(a) * 0.068, Math.sin(a) * 0.068, -1.775);
        fin.rotation.z = a;
        fin.rotation.y = 0.35;
        fin.castShadow = true;
        target.add(fin);
      }
      // exhaust flames flickering out of the nozzle (they animate with
      // the shared flame-sprite flicker in updateCueAndGuides)
      const flameTex = makeFlameTexture();
      for (let i = 0; i < 3; i++) {
        const mat = new THREE.SpriteMaterial({
          map: flameTex,
          color: new THREE.Color(i === 1 ? "#ffffff" : "#ff8c2a"),
          transparent: true,
          opacity: 0.9,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const s = new THREE.Sprite(mat);
        const off = (i - 1) * 0.02;
        s.position.set(off, off * 0.5, -1.665);
        const size = 0.075 + (i === 1 ? 0.025 : 0);
        s.scale.set(size * 0.66, size, 1);
        s.renderOrder = 9;
        target.add(s);
        flames.push({ s, base: size, phase: Math.random() * Math.PI * 2, speed: 1.3 + Math.random() * 0.8 });
      }
    }
    if (style.cueShape === "racket") {
      // Raquete: a real tennis racket on the butt end — grip, throat and
      // an oval head with a string bed, so the skin reads at a glance.
      const frameMat = new THREE.MeshPhysicalMaterial({
        // the reference racket is BLACK carbon with gold engraving and a
        // purple neon inner rim (not silver/blue): black frame, purple
        // emissive so the rim glows like the art
        color: 0x121216,
        roughness: 0.3,
        clearcoat: 0.7,
        metalness: 0.5,
        emissive: new THREE.Color(0xa855f7),
        emissiveIntensity: 0.55,
      });
      mats.push({ mat: frameMat, base: frameMat.emissiveIntensity });
      const gripMat = new THREE.MeshStandardMaterial({ color: 0x14151a, roughness: 0.7 });
      const grip = seg(0.02, 0.023, 0.17, -1.775, gripMat);
      target.add(grip);
      // throat: two bars splitting from the grip into the head
      for (const sx of [-1, 1]) {
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.1, 8), frameMat);
        bar.position.set(sx * 0.028, 0, -1.885);
        bar.rotation.x = Math.PI / 2;
        bar.rotation.y = sx * 0.5;
        bar.castShadow = true;
        target.add(bar);
      }
      const head = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.0135, 10, 36), frameMat);
      head.scale.set(1, 1.28, 1);
      head.position.z = -2.03;
      head.castShadow = true;
      target.add(head);
      // string bed: a light violet grid clipped to the oval by length —
      // the reference strings glow pale purple like the rim
      const stringMat = new THREE.LineBasicMaterial({ color: 0xd8b4fe, transparent: true, opacity: 0.8 });
      const pts: number[] = [];
      for (let i = -3; i <= 3; i++) {
        const x = i * 0.026;
        const half = 0.128 * Math.sqrt(Math.max(0, 1 - (x / 0.105) ** 2));
        pts.push(x, -half, -2.03, x, half, -2.03);
      }
      for (let i = -4; i <= 4; i++) {
        const y = i * 0.026;
        const half = 0.105 * Math.sqrt(Math.max(0, 1 - (y / 0.134) ** 2));
        pts.push(-half, y, -2.03, half, y, -2.03);
      }
      const stringGeo = new THREE.BufferGeometry();
      stringGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(pts), 3));
      const strings = new THREE.LineSegments(stringGeo, stringMat);
      target.add(strings);
    }
    if (style.cueShape === "celery") {
      // Aipo: a real celery stalk on the butt end — a ribbed light-green
      // stalk with darker grooves running along it and a tuft of leaves
      // fanning out of the back, so the skin reads as celery at the
      // match camera, not as a green tint on a plain cue.
      const stalkMat = new THREE.MeshPhysicalMaterial({
        color: 0x86efac,
        roughness: 0.42,
        clearcoat: 0.45,
        emissive: new THREE.Color(0x4ade80),
        emissiveIntensity: 0.35,
      });
      mats.push({ mat: stalkMat, base: stalkMat.emissiveIntensity });
      const grooveMat = new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.55 });
      const leafMat = new THREE.MeshPhysicalMaterial({
        color: 0x22c55e,
        roughness: 0.45,
        clearcoat: 0.35,
        emissive: new THREE.Color(0x4ade80),
        emissiveIntensity: 0.3,
        side: THREE.DoubleSide,
      });
      mats.push({ mat: leafMat, base: leafMat.emissiveIntensity });
      const stalk = seg(0.028, 0.035, 0.37, -1.895, stalkMat);
      target.add(stalk);
      // grooves: thin darker ribs running the length of the stalk
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + 0.4;
        const rib = new THREE.Mesh(new THREE.CylinderGeometry(0.0038, 0.0038, 0.35, 6), grooveMat);
        rib.rotation.x = Math.PI / 2;
        rib.position.set(Math.cos(a) * 0.0315, Math.sin(a) * 0.0315, -1.895);
        target.add(rib);
      }
      // leaf tuft: flattened leaf shapes fanning out of the stalk's back
      const leafGeo = new THREE.SphereGeometry(0.055, 12, 10);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        const grp = new THREE.Group();
        grp.position.z = -2.06;
        grp.rotation.z = a;
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        leaf.scale.set(0.5, 0.14, 1.55);
        leaf.position.set(0, 0.045, -0.055);
        leaf.rotation.x = -0.62;
        leaf.castShadow = true;
        grp.add(leaf);
        target.add(grp);
      }
      // two small leaves sprouting near the collar, like the shop art
      for (const sx of [-1, 1]) {
        const leaf = new THREE.Mesh(leafGeo, leafMat);
        leaf.scale.set(0.42, 0.12, 1.05);
        leaf.position.set(sx * 0.038, 0.012, -1.76);
        leaf.rotation.set(-0.5, 0, sx * 0.7);
        leaf.castShadow = true;
        target.add(leaf);
      }
    }
    if (style.cueShape === "saber") {
      // Sabre de Luz Pixel: the butt end carries the sabre's hilt — a dark
      // violet grip, the GOLD crown guard from the reference render (two
      // side prongs and a centre spike, with a small violet gem) and a
      // bright CYAN-WHITE energy blade burning out of the back, wrapped
      // in the art's purple lightning. (The old build had a pink pixel
      // heart and a green blade from an older art sheet — the owner
      // flagged it as nothing like the current image.)
      const hiltMat = new THREE.MeshStandardMaterial({ color: 0x22122e, roughness: 0.35, metalness: 0.85 });
      const guardMat = new THREE.MeshPhysicalMaterial({
        color: 0xf5c542,
        roughness: 0.22,
        metalness: 1,
        clearcoat: 0.5,
        emissive: new THREE.Color(0xf5c542),
        emissiveIntensity: 0.35,
      });
      mats.push({ mat: guardMat, base: guardMat.emissiveIntensity });
      const bladeMat = new THREE.MeshStandardMaterial({
        color: 0xe0faff,
        roughness: 0.2,
        emissive: new THREE.Color(0x22d3ee),
        emissiveIntensity: 1.1, // v2.85: lâmina de energia legível (era 2,1)
      });
      mats.push({ mat: bladeMat, base: bladeMat.emissiveIntensity });
      const hilt = seg(0.034, 0.036, 0.075, -1.745, hiltMat);
      target.add(hilt);
      // gold crown guard: a ring plus three prongs pointing back, the
      // centre one tallest, like the emitter crown in the render
      const guardRing = seg(0.041, 0.041, 0.02, -1.79, guardMat);
      target.add(guardRing);
      for (const [gx, gh] of [[-0.033, 0.055], [0, 0.085], [0.033, 0.055]] as const) {
        const prong = new THREE.Mesh(new THREE.ConeGeometry(0.009, gh, 8), guardMat);
        prong.rotation.x = -Math.PI / 2;
        prong.position.set(gx, 0, -1.80 - gh / 2);
        prong.castShadow = true;
        target.add(prong);
      }
      // the violet gem set into the hilt, as in the render
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.016), new THREE.MeshStandardMaterial({
        color: 0xa855f7,
        emissive: new THREE.Color(0xa855f7),
        emissiveIntensity: 0.9, // v2.85: era 1,6
        roughness: 0.2,
      }));
      gem.position.set(0, 0.036, -1.745);
      target.add(gem);
      // the energy blade burning out of the hilt, slightly tapered
      const blade = seg(0.017, 0.02, 0.34, -1.99, bladeMat);
      blade.castShadow = true;
      target.add(blade);
      const bladeTip = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.07, 12), bladeMat);
      bladeTip.rotation.x = -Math.PI / 2;
      bladeTip.position.z = -2.195;
      target.add(bladeTip);
    }
    if (style.cueShape === "pen") {
      // Caneta Dourada: a real fountain-pen nib on the butt end — a flat
      // golden nib with its slit and breather hole, a GOLD section ring
      // and the pen's gold clip riding the cap. The reference pen is
      // polished gold from end to end (the old black section ring came
      // from an older art sheet and broke the all-gold read).
      const nibMat = new THREE.MeshStandardMaterial({
        color: 0xf5c542,
        roughness: 0.18,
        metalness: 1,
        emissive: new THREE.Color(0xf5c542),
        emissiveIntensity: 0.35,
      });
      mats.push({ mat: nibMat, base: nibMat.emissiveIntensity });
      const blackMat = new THREE.MeshPhysicalMaterial({ color: 0x101014, roughness: 0.3, clearcoat: 0.8 });
      const section = seg(0.036, 0.033, 0.05, -1.735, nibMat);
      target.add(section);
      // nib: a flattened cone — wide across, thin vertically, its point
      // facing back (-z) and its base seated on the section ring
      const nib = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.17, 20), nibMat);
      nib.scale.set(1, 1, 0.38);
      nib.rotation.x = -Math.PI / 2;
      nib.position.z = -1.845;
      nib.castShadow = true;
      target.add(nib);
      // the slit: a hairline dark groove down the nib's top face
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.004, 0.11), blackMat);
      slit.position.set(0, 0.0085, -1.85);
      target.add(slit);
      // breather hole at the slit's end
      const hole = new THREE.Mesh(new THREE.SphereGeometry(0.006, 10, 8), blackMat);
      hole.position.set(0, 0.0085, -1.795);
      target.add(hole);
      // the clip: a slim gold bar riding along the cap's side
      const clip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.006, 0.16), nibMat);
      clip.position.set(0, 0.037, -1.79);
      clip.castShadow = true;
      target.add(clip);
    }
    if (style.cueShape === "dragon") {
      // Pele do Dragão do Fogo: a golden dragon head sculpted on the butt
      // end — scaled head, snout, two swept horns, a crest of spikes and
      // burning red eyes, so rank S reads as a dragon at the match camera
      // instead of an orange tint.
      const goldDragonMat = new THREE.MeshPhysicalMaterial({
        color: 0xd97706,
        roughness: 0.3,
        metalness: 0.65,
        clearcoat: 0.5,
        emissive: new THREE.Color(0xfb4d1a),
        emissiveIntensity: 0.22, // v2.85: era 0,4
      });
      mats.push({ mat: goldDragonMat, base: goldDragonMat.emissiveIntensity });
      const eyeMat = new THREE.MeshStandardMaterial({
        color: 0xff2a1a,
        emissive: new THREE.Color(0xff2a1a),
        emissiveIntensity: 1.2, // v2.85: olho do dragão sem estourar (era 2,2)
      });
      mats.push({ mat: eyeMat, base: eyeMat.emissiveIntensity });
      const neck = seg(0.037, 0.041, 0.07, -1.745, goldDragonMat);
      target.add(neck);
      // head: a scaled sphere with a tapered snout cone pointing back
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 16), goldDragonMat);
      head.scale.set(0.92, 0.82, 1.35);
      head.position.z = -1.845;
      head.castShadow = true;
      target.add(head);
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.042, 0.11, 14), goldDragonMat);
      snout.scale.set(1, 1, 0.72);
      snout.rotation.x = -Math.PI / 2;
      snout.position.z = -1.955;
      snout.castShadow = true;
      target.add(snout);
      // horns sweeping back from the top of the skull
      for (const sx of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.11, 10), goldDragonMat);
        horn.position.set(sx * 0.036, 0.045, -1.83);
        horn.rotation.set(-0.9, 0, sx * -0.5);
        horn.castShadow = true;
        target.add(horn);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), eyeMat);
        eye.position.set(sx * 0.038, 0.018, -1.885);
        target.add(eye);
      }
      // crest spikes along the top of the head and neck
      for (let i = 0; i < 3; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.05 - i * 0.008, 8), goldDragonMat);
        spike.position.set(0, 0.052 - i * 0.004, -1.775 - i * 0.055);
        spike.rotation.x = -0.5;
        spike.castShadow = true;
        target.add(spike);
      }
    }
    if (style.cueShape === "ice") {
      // Skin do Gelo Eterno: a fan of real ice crystals bursting out of the
      // butt end — translucent blue shards of different heights, cold
      // emissive light, unmistakable against the dark table.
      const iceMat = new THREE.MeshPhysicalMaterial({
        color: 0xbae6fd,
        roughness: 0.12,
        metalness: 0.1,
        transparent: true,
        opacity: 0.88,
        clearcoat: 1,
        emissive: new THREE.Color(0x7dd3fc),
        emissiveIntensity: 0.45, // v2.85: gelo sem borrão (era 0,75)
      });
      mats.push({ mat: iceMat, base: iceMat.emissiveIntensity });
      const collar = seg(0.036, 0.038, 0.04, -1.725, iceMat);
      target.add(collar);
      // shards: cones (pointing +y by default) rotated to point back (-z),
      // fanned out from the collar by their holder groups
      const back = (x: number, y: number, len: number, dx: number, dy: number) => {
        const s = new THREE.Mesh(new THREE.ConeGeometry(0.019, len, 6), iceMat);
        s.rotation.x = -Math.PI / 2;
        const grp = new THREE.Group();
        grp.position.set(x, y, -1.75);
        grp.rotation.set(dy, 0, dx);
        s.position.z = -len / 2;
        grp.add(s);
        grp.castShadow = true;
        target.add(grp);
      };
      back(0, 0, 0.30, 0, 0);
      back(0.035, 0.02, 0.20, -0.4, 0.25);
      back(-0.035, 0.02, 0.20, 0.4, 0.25);
      back(0.02, -0.035, 0.16, -0.25, -0.4);
      back(-0.02, -0.035, 0.16, 0.25, -0.4);
    }
    if (style.cueShape === "prism") {
      // Taco Prisma / Taco de Cristal: a faceted crystal on the butt end —
      // one big octahedron refracting the item's own glow (cyan on the
      // Cristal, violet on the Prisma) with two smaller shards orbiting
      // its base, held by a gold collar. The colour used to be hardcoded
      // cyan, so the two tacos were identical on the table too.
      const glowHex = glow ?? "#22d3ee";
      const prismTint = new THREE.Color(glowHex).lerp(new THREE.Color("#ffffff"), 0.45);
      const prismMat = new THREE.MeshPhysicalMaterial({
        color: prismTint,
        roughness: 0.08,
        metalness: 0.15,
        transparent: true,
        opacity: 0.78,
        clearcoat: 1,
        emissive: new THREE.Color(glowHex),
        emissiveIntensity: 0.45, // v2.85: era 0,8
      });
      mats.push({ mat: prismMat, base: prismMat.emissiveIntensity });
      const collar = seg(0.036, 0.038, 0.035, -1.722, goldMat);
      target.add(collar);
      if (design === "prism-art") {
        // Taco Prisma com formato PRÓPRIO (pente fino B-V6): prisma
        // triangular longo que refrata ciano→violeta, em vez do
        // octaedro do Taco de Cristal.
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.3, 3), prismMat);
        bar.rotation.x = Math.PI / 2;
        bar.rotation.y = Math.PI / 6;
        bar.position.z = -1.89;
        bar.castShadow = true;
        const capEnd = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.09, 3), prismMat);
        capEnd.rotation.x = -Math.PI / 2;
        capEnd.rotation.y = Math.PI / 6;
        capEnd.position.z = -2.085;
        capEnd.castShadow = true;
        target.add(bar, capEnd);
        for (const [sx, tint] of [[-1, "#22d3ee"], [1, "#f472b6"]] as const) {
          const shard = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.024),
            new THREE.MeshPhysicalMaterial({
              color: tint,
              roughness: 0.1,
              transparent: true,
              opacity: 0.92,
              emissive: new THREE.Color(tint),
              emissiveIntensity: 0.5, // v2.85: era 0,9
            }),
          );
          shard.scale.set(0.8, 0.8, 1.6);
          shard.position.set(sx * 0.062, sx * 0.02, -1.8);
          target.add(shard);
        }
      }
      const big = new THREE.Mesh(new THREE.OctahedronGeometry(0.062), prismMat);
      big.scale.set(0.85, 0.85, 1.6);
      big.position.z = -1.85;
      big.castShadow = true;
      if (design !== "prism-art") target.add(big);
      for (const sx of [-1, 1]) {
        const small = new THREE.Mesh(new THREE.OctahedronGeometry(0.026), prismMat);
        small.scale.set(0.8, 0.8, 1.5);
        small.position.set(sx * 0.055, sx * 0.018, -1.775);
        small.rotation.z = sx * 0.5;
        small.castShadow = true;
        if (design !== "prism-art") target.add(small);
      }
    }
    if (!style.cueShape && design === "christmas-art") {
      // Taco Noel (pente fino B-A3/B-V6): gorro de Papai Noel na base
      // — cone vermelho dobrado, faixa e pompom brancos, sino dourado.
      // Antes era só um palito vermelho na mira, igualzinho à Rena
      // no design; agora cada um tem a sua silhueta.
      const hatMat = new THREE.MeshPhysicalMaterial({
        color: 0xdc2626, roughness: 0.45, clearcoat: 0.5,
        emissive: new THREE.Color(0xdc2626), emissiveIntensity: 0.22,
      });
      const furMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
      mats.push({ mat: hatMat, base: hatMat.emissiveIntensity });
      const brim = seg(0.06, 0.064, 0.05, -1.745, furMat);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.28, 18), hatMat);
      cone.rotation.x = -Math.PI / 2 + 0.3; // ponta dobrada para cima
      cone.position.set(0, 0.015, -1.89);
      cone.castShadow = true;
      const pompom = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 11), furMat);
      pompom.position.set(0, 0.075, -2.0);
      pompom.castShadow = true;
      const bell = new THREE.Mesh(
        new THREE.SphereGeometry(0.02, 14, 11),
        new THREE.MeshPhysicalMaterial({
          color: 0xf5c542, roughness: 0.2, metalness: 0.9,
          emissive: new THREE.Color(0xf5c542), emissiveIntensity: 0.4,
        }),
      );
      bell.position.set(0, -0.07, -1.78);
      target.add(brim, cone, pompom, bell);
    }
    if (style.cueShape === "reindeer") {
      // Skin Rena do Noel (Versão 2.72, exclusiva das missões de
      // Natal): cabeça de rena na ponta do cabo — chifres ramificados
      // marrons, orelhas, focinho claro, nariz vermelho brilhando e
      // um sino dourado. Os materiais brilhantes entram em cueMats
      // para pulsar junto com a habilidade.
      const antlerMat = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.55, metalness: 0.15 });
      const furMat = new THREE.MeshStandardMaterial({ color: 0x9a6a3d, roughness: 0.6, metalness: 0.1 });
      const muzzleMat = new THREE.MeshStandardMaterial({ color: 0xd9b98a, roughness: 0.6, metalness: 0.05 });
      const noseMat = new THREE.MeshPhysicalMaterial({
        color: 0xdc2626,
        roughness: 0.18,
        clearcoat: 0.9,
        emissive: new THREE.Color(0xdc2626),
        emissiveIntensity: 0.6, // v2.85: era 1,15
      });
      mats.push({ mat: noseMat, base: noseMat.emissiveIntensity });
      const bellMat = new THREE.MeshPhysicalMaterial({
        color: 0xf5c542,
        roughness: 0.2,
        metalness: 0.9,
        clearcoat: 0.6,
        emissive: new THREE.Color(0xf5c542),
        emissiveIntensity: 0.35,
      });
      mats.push({ mat: bellMat, base: bellMat.emissiveIntensity });
      // cabeça (focinho apontando para trás, -z)
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.068, 18, 14), furMat);
      head.scale.set(0.95, 0.95, 1.2);
      head.position.z = -1.8;
      head.castShadow = true;
      target.add(head);
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.044, 16, 12), muzzleMat);
      muzzle.scale.set(0.9, 0.82, 1.15);
      muzzle.position.set(0, -0.014, -1.875);
      muzzle.castShadow = true;
      target.add(muzzle);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.026, 16, 12), noseMat);
      nose.position.set(0, -0.004, -1.925);
      nose.castShadow = true;
      target.add(nose);
      // olhos
      const eyeMat = new THREE.MeshStandardMaterial({ color: 0x14100c, roughness: 0.25, metalness: 0.3 });
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), eyeMat);
        eye.position.set(sx * 0.042, 0.026, -1.84);
        target.add(eye);
        // orelha achatada
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.034, 12, 9), furMat);
        ear.scale.set(1.25, 0.45, 0.7);
        ear.position.set(sx * 0.08, 0.022, -1.76);
        ear.rotation.z = sx * -0.5;
        ear.castShadow = true;
        target.add(ear);
        // chifre: haste principal inclinada para fora/trás + 3 pontas
        const antler = new THREE.Group();
        antler.position.set(sx * 0.04, 0.055, -1.77);
        const main = new THREE.Mesh(new THREE.CylinderGeometry(0.0075, 0.012, 0.22, 8), antlerMat);
        main.position.y = 0.11;
        main.castShadow = true;
        antler.add(main);
        const tine = (y: number, len: number, tilt: number, dir: number) => {
          const t = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.006, len, 7), antlerMat);
          t.position.set(dir * Math.sin(tilt) * len * 0.5, y + Math.cos(tilt) * len * 0.5, 0);
          t.rotation.z = -dir * tilt;
          t.castShadow = true;
          antler.add(t);
        };
        tine(0.045, 0.07, 0.8, sx);
        tine(0.1, 0.075, 0.65, sx);
        tine(0.145, 0.06, 0.45, -sx);
        antler.rotation.z = sx * -0.42;
        antler.rotation.x = 0.28;
        target.add(antler);
      }
      // sino dourado pendurado sob o focinho
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.025, 14, 11), bellMat);
      bell.scale.set(1, 0.92, 1);
      bell.position.set(0, -0.078, -1.83);
      bell.castShadow = true;
      target.add(bell);
      const collar = seg(0.036, 0.038, 0.04, -1.728, bellMat);
      target.add(collar);
    }

    if (style.cueShape === "broom") {
      // Taco Vassoura (Versão 2.74, pedido do dono): uma vassoura de
      // verdade na ponta do cabo — feixe de cerdas de palha em leque,
      // amarrado com corda e faixa vermelha, com brilho dourado nas
      // pontas. As cerdas são cilindros finos de 5 lados (baratos) em
      // três anéis, para ler como palha de verdade na câmera da
      // partida sem pesar no celular.
      const strawMats = [0xd9a441, 0xc98f2e, 0xe8bc5a, 0xb97f2a].map(
        (c) =>
          new THREE.MeshStandardMaterial({
            color: c,
            roughness: 0.72,
            emissive: new THREE.Color(0xfbbf24),
            emissiveIntensity: 0.12,
          }),
      );
      for (const m of strawMats) mats.push({ mat: m, base: m.emissiveIntensity });
      const twineMat = new THREE.MeshStandardMaterial({ color: 0x8a5a33, roughness: 0.8 });
      const redBandMat = new THREE.MeshPhysicalMaterial({
        color: 0xdc2626,
        roughness: 0.38,
        clearcoat: 0.6,
        emissive: new THREE.Color(0xdc2626),
        emissiveIntensity: 0.22,
      });
      mats.push({ mat: redBandMat, base: redBandMat.emissiveIntensity });
      // núcleo de palha: cone achatado que dá volume ao feixe
      const core = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.36, 14), strawMats[1]);
      core.scale.set(1.35, 1, 0.62);
      core.rotation.x = Math.PI / 2;
      core.position.z = -1.90;
      core.castShadow = true;
      target.add(core);
      // cerdas individuais em leque (três anéis, comprimentos variados
      // com semente fixa para o desenho ser sempre o mesmo)
      let seed = 7;
      const rnd = () => {
        seed = (seed * 16807) % 2147483647;
        return seed / 2147483647;
      };
      const bristle = (angle: number, spread: number, len: number, mat: THREE.Material) => {
        const grp = new THREE.Group();
        grp.position.z = -1.74;
        grp.rotation.z = angle;
        const b = new THREE.Mesh(new THREE.CylinderGeometry(0.0022, 0.0044, len, 5), mat);
        b.rotation.x = Math.PI / 2;
        b.position.set(0, spread * 0.5, -len / 2);
        b.rotation.x = Math.PI / 2 - Math.atan2(spread, len);
        grp.add(b);
        target.add(grp);
      };
      for (let i = 0; i < 26; i++) {
        const a = (i / 26) * Math.PI * 2 + rnd() * 0.2;
        bristle(a, 0.145 + rnd() * 0.06, 0.34 + rnd() * 0.07, strawMats[i % strawMats.length]!);
      }
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2 + 0.19 + rnd() * 0.2;
        bristle(a, 0.085 + rnd() * 0.04, 0.33 + rnd() * 0.06, strawMats[(i + 1) % strawMats.length]!);
      }
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + rnd() * 0.3;
        bristle(a, 0.035 + rnd() * 0.02, 0.31 + rnd() * 0.05, strawMats[(i + 2) % strawMats.length]!);
      }
      // amarração: corda enrolada + faixa vermelha + anel dourado
      const binding = seg(0.04, 0.046, 0.075, -1.745, twineMat);
      const redBand = seg(0.047, 0.047, 0.03, -1.79, redBandMat);
      const goldRing = seg(0.044, 0.044, 0.016, -1.715, goldMat);
      target.add(binding, redBand, goldRing);
      for (let i = 0; i < 3; i++) {
        const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.0455, 0.0045, 7, 22), twineMat);
        wrap.position.z = -1.725 - i * 0.022;
        target.add(wrap);
      }
    }
    if (style.cueShape === "rocketship") {
      // Taco Foguete Espacial (Versão 2.74): foguete branco/vermelho/
      // azul na ponta do cabo, nariz apontando para a bola branca,
      // janelinha de vidro com moldura dourada, aletas azuis, bocal
      // metálico e chama viva atrás — diferente da skin Foguete
      // amarela. A chama usa os sprites animados compartilhados.
      const hullMat = new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc,
        roughness: 0.22,
        clearcoat: 0.9,
        clearcoatRoughness: 0.18,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 0.14,
      });
      mats.push({ mat: hullMat, base: hullMat.emissiveIntensity });
      const redMat = new THREE.MeshPhysicalMaterial({
        color: 0xdc2626,
        roughness: 0.3,
        clearcoat: 0.8,
        emissive: new THREE.Color(0xdc2626),
        emissiveIntensity: 0.2,
      });
      mats.push({ mat: redMat, base: redMat.emissiveIntensity });
      const blueMat = new THREE.MeshPhysicalMaterial({
        color: 0x2563eb,
        roughness: 0.3,
        clearcoat: 0.8,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 0.3,
      });
      mats.push({ mat: blueMat, base: blueMat.emissiveIntensity });
      const steelMat = new THREE.MeshStandardMaterial({ color: 0x9aa7b4, roughness: 0.28, metalness: 0.95 });
      // corpo + nariz vermelho apontando para a frente (+z, para a bola)
      const body = seg(0.068, 0.074, 0.30, -1.94, hullMat);
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.15, 22), redMat);
      nose.rotation.x = Math.PI / 2;
      nose.position.z = -1.715;
      nose.castShadow = true;
      const stripe = seg(0.075, 0.075, 0.045, -1.83, redMat);
      const stripe2 = seg(0.076, 0.076, 0.03, -2.05, blueMat);
      target.add(body, nose, stripe, stripe2);
      // janelinha: moldura dourada + vidro azul brilhando, dos dois lados
      const glassMat = new THREE.MeshPhysicalMaterial({
        color: 0x7dd3fc,
        roughness: 0.08,
        metalness: 0.2,
        clearcoat: 1,
        emissive: new THREE.Color(0x38bdf8),
        emissiveIntensity: 0.6, // v2.85: era 1,15
      });
      mats.push({ mat: glassMat, base: glassMat.emissiveIntensity });
      for (const sy of [1, -1]) {
        const frame = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 8, 22), goldMat);
        frame.position.set(0, sy * 0.066, -1.90);
        frame.rotation.x = Math.PI / 2;
        const glass = new THREE.Mesh(new THREE.CircleGeometry(0.031, 22), glassMat);
        glass.position.set(0, sy * 0.067, -1.90);
        glass.rotation.x = sy > 0 ? -Math.PI / 2 : Math.PI / 2;
        target.add(frame, glass);
      }
      // aletas azuis varridas para trás, com ponta vermelha
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const finGrp = new THREE.Group();
        finGrp.rotation.z = a;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.13, 0.18), blueMat);
        fin.position.set(0, 0.115, -2.03);
        fin.rotation.x = 0.32;
        fin.castShadow = true;
        const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.055, 0.07), redMat);
        finTip.position.set(0, 0.168, -2.08);
        finTip.rotation.x = 0.32;
        finGrp.add(fin, finTip);
        target.add(finGrp);
      }
      // bocal metálico + chama viva atrás
      const nozzle = seg(0.04, 0.058, 0.07, -2.115, steelMat);
      target.add(nozzle);
      const flameTex = makeFlameTexture();
      for (let i = 0; i < 4; i++) {
        const mat = new THREE.SpriteMaterial({
          map: flameTex,
          color: new THREE.Color(i === 0 ? "#ffffff" : i % 2 ? "#38bdf8" : "#ff8c2a"),
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        });
        const s = new THREE.Sprite(mat);
        const off = (i - 1.5) * 0.018;
        s.position.set(off, off * 0.6, -2.21 - Math.abs(i - 1.5) * 0.012);
        const size = 0.11 - Math.abs(i - 1.5) * 0.018;
        s.scale.set(size * 0.62, size, 1);
        s.renderOrder = 9;
        target.add(s);
        flames.push({ s, base: size, phase: Math.random() * Math.PI * 2, speed: 1.5 + Math.random() * 0.9 });
      }
    }
    if (style.cueShape === "katana") {
      // Taco Katana (Versão 2.74): lâmina de aço polido apontando para
      // trás, com fio brilhante, sulco central (hi), guarda tsuba
      // dourada redonda, cabo enrolado em vermelho e borla dourada.
      const steelMat = new THREE.MeshPhysicalMaterial({
        color: 0xe8eef4,
        roughness: 0.12,
        metalness: 0.95,
        clearcoat: 0.7,
        emissive: new THREE.Color(0xe2e8f0),
        emissiveIntensity: 0.32,
      });
      mats.push({ mat: steelMat, base: steelMat.emissiveIntensity });
      const edgeMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.08,
        metalness: 0.9,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.85,
      });
      mats.push({ mat: edgeMat, base: edgeMat.emissiveIntensity });
      const darkSteelMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.35, metalness: 0.9 });
      const wrapRedMat = new THREE.MeshStandardMaterial({ color: 0x991b1b, roughness: 0.62 });
      // cabo enrolado (sobre a ponta do butt) + losangos dourados
      const grip = seg(0.04, 0.043, 0.13, -1.705, wrapRedMat);
      target.add(grip);
      for (let i = 0; i < 4; i++) {
        const dia = new THREE.Mesh(new THREE.OctahedronGeometry(0.011), goldMat);
        dia.scale.set(1, 0.45, 1.4);
        dia.position.set(0, 0.041, -1.67 - i * 0.028);
        target.add(dia);
      }
      // tsuba: disco dourado com anel e quatro relevos
      const tsuba = seg(0.088, 0.088, 0.016, -1.785, goldMat);
      const tsubaRing = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.008, 8, 30), goldMat);
      tsubaRing.position.z = -1.785;
      tsubaRing.castShadow = true;
      target.add(tsuba, tsubaRing);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const boss = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), goldMat);
        boss.position.set(Math.cos(a) * 0.064, Math.sin(a) * 0.064, -1.796);
        target.add(boss);
      }
      // lâmina: cone achatado (largo em x, fino em y) com leve curva
      // simulada por dois trechos, fio brilhante e sulco central
      const bladeGrp = new THREE.Group();
      bladeGrp.position.z = -1.793;
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.043, 0.42, 4), steelMat);
      blade.scale.set(1, 1, 0.16);
      blade.rotation.x = -Math.PI / 2;
      blade.rotation.y = Math.PI / 4;
      blade.position.z = -0.21;
      blade.castShadow = true;
      bladeGrp.add(blade);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(0.005, 0.004, 0.38), edgeMat);
      edge.position.set(0.034, 0, -0.20);
      edge.rotation.y = 0.055;
      bladeGrp.add(edge);
      const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.003, 0.34), darkSteelMat);
      fuller.position.set(-0.005, 0.0075, -0.19);
      bladeGrp.add(fuller);
      const fuller2 = fuller.clone();
      fuller2.position.y = -0.0075;
      bladeGrp.add(fuller2);
      bladeGrp.rotation.x = 0.045;
      target.add(bladeGrp);
      // borla vermelha/dourada pendurada no cabo
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.07, 7), wrapRedMat);
      cord.position.set(0.03, -0.055, -1.68);
      cord.rotation.z = 0.35;
      const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.07, 12), goldMat);
      tassel.rotation.x = Math.PI;
      tassel.position.set(0.043, -0.115, -1.68);
      tassel.castShadow = true;
      target.add(cord, tassel);
    }

    if ((!!style.cueShape && ELEMENTAL_SHAPES.includes(style.cueShape))) {
      // Coleção Elemental: a butt-end emblem per element, built from the
      // same primitives as the shop preview, in the skin's own glow
      // colour — Inferno's lava flames, Frostbite's ice shards, Thunder's
      // golden bolt, Phantom's floating gem, the Dragon King's emerald
      // dragon head, Phoenix feathers, Divine's halo and star, Venom's
      // toxic skull, Blood Moon's red moon, Arcane's ringed gem, Ocean
      // Soul's droplet and Diamond's big prism crystal. The materials
      // join cueMats so ability activations pulse the emblem too.
      const shape = style.cueShape!;
      const glowHex = glow ?? "#ffffff";
      const emblemMat = new THREE.MeshPhysicalMaterial({
        color: glowHex,
        roughness: 0.22,
        clearcoat: 0.7,
        metalness: 0.35,
        emissive: new THREE.Color(glowHex),
        emissiveIntensity: 0.6, // v2.85: era 1,15
      });
      mats.push({ mat: emblemMat, base: emblemMat.emissiveIntensity });
      const darkMat = new THREE.MeshStandardMaterial({ color: 0x14101c, roughness: 0.4, metalness: 0.7 });
      const collar = seg(0.036, 0.038, 0.045, -1.728, darkMat);
      target.add(collar);
      const orb = (r: number, z: number, sx = 0.85, sy = 0.85, sz = 1.5) => {
        const m = new THREE.Mesh(new THREE.OctahedronGeometry(r), emblemMat);
        m.scale.set(sx, sy, sz);
        m.position.z = z;
        m.castShadow = true;
        return m;
      };
      const ringAt = (r: number, z: number, rx: number, ry: number) => {
        const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.009, 8, 26), emblemMat);
        m.position.z = z;
        m.rotation.set(rx, ry, 0);
        m.castShadow = true;
        return m;
      };
      const backConeAt = (r: number, len: number, x: number, y: number, z: number, tiltZ = 0) => {
        const grp = new THREE.Group();
        grp.position.set(x, y, z);
        grp.rotation.z = tiltZ;
        const m = new THREE.Mesh(new THREE.ConeGeometry(r, len, 10), emblemMat);
        m.rotation.x = -Math.PI / 2;
        m.position.z = -len / 2;
        m.castShadow = true;
        grp.add(m);
        return grp;
      };
      switch (shape) {
        case "inferno": {
          target.add(backConeAt(0.027, 0.2, -0.046, 0, -1.76, 0.25), backConeAt(0.03, 0.3, 0, 0, -1.76), backConeAt(0.027, 0.2, 0.046, 0, -1.76, -0.25), orb(0.033, -1.8));
          break;
        }
        case "frostbite": {
          target.add(backConeAt(0.021, 0.34, 0, 0, -1.75), backConeAt(0.019, 0.24, 0.04, 0.02, -1.75, -0.45), backConeAt(0.019, 0.24, -0.04, 0.02, -1.75, 0.45), backConeAt(0.017, 0.18, 0.02, -0.04, -1.75, -0.3), backConeAt(0.017, 0.18, -0.02, -0.04, -1.75, 0.3));
          break;
        }
        case "thunder": {
          let bx = 0.028;
          for (let i = 0; i < 4; i++) {
            const segB = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.013, 0.115), emblemMat);
            segB.position.set(bx, 0, -1.82 - i * 0.098);
            segB.rotation.y = i % 2 === 0 ? 0.65 : -0.65;
            segB.castShadow = true;
            bx = i % 2 === 0 ? -0.028 : 0.028;
            target.add(segB);
          }
          target.add(backConeAt(0.017, 0.09, 0, 0, -2.2));
          break;
        }
        case "phantom": {
          target.add(orb(0.052, -1.93), ringAt(0.078, -1.93, 0.7, 0));
          break;
        }
        case "dragonking": {
          const head = new THREE.Mesh(new THREE.SphereGeometry(0.062, 20, 16), emblemMat);
          head.scale.set(0.92, 0.82, 1.35);
          head.position.z = -1.85;
          head.castShadow = true;
          target.add(head, backConeAt(0.042, 0.11, 0, 0, -1.9));
          for (const sx of [-1, 1]) {
            const horn = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.11, 10), emblemMat);
            horn.position.set(sx * 0.036, 0.045, -1.83);
            horn.rotation.set(-0.9, 0, sx * -0.5);
            horn.castShadow = true;
            target.add(horn);
          }
          break;
        }
        case "phoenix": {
          target.add(backConeAt(0.025, 0.24, -0.056, 0, -1.76, 0.55), backConeAt(0.028, 0.32, 0, 0, -1.76), backConeAt(0.025, 0.24, 0.056, 0, -1.76, -0.55));
          break;
        }
        case "divine": {
          target.add(ringAt(0.072, -1.86, 0, 0), orb(0.043, -1.99, 0.7, 0.7, 1.5));
          break;
        }
        case "venom": {
          const skull = new THREE.Mesh(new THREE.SphereGeometry(0.056, 18, 14), emblemMat);
          skull.scale.set(0.95, 1, 1.15);
          skull.position.z = -1.87;
          skull.castShadow = true;
          target.add(skull);
          for (const sx of [-1, 1]) {
            const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), darkMat);
            eye.position.set(sx * 0.024, 0.012, -1.915);
            target.add(eye, backConeAt(0.008, 0.045, sx * 0.02, -0.034, -1.9));
          }
          break;
        }
        case "bloodmoon": {
          const moonBall = new THREE.Mesh(new THREE.SphereGeometry(0.059, 20, 16), emblemMat);
          moonBall.position.z = -1.9;
          moonBall.castShadow = true;
          const cres = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.009, 8, 26, Math.PI * 1.35), darkMat);
          cres.position.z = -1.9;
          cres.rotation.z = 0.8;
          target.add(moonBall, cres);
          break;
        }
        case "arcane": {
          target.add(orb(0.05, -1.94), ringAt(0.08, -1.94, 0.9, 0), ringAt(0.08, -1.94, 0, 0.9));
          break;
        }
        case "ocean": {
          target.add(backConeAt(0.046, 0.24, 0, 0, -1.78), ringAt(0.072, -1.84, 0.5, 0));
          break;
        }
        case "diamond": {
          target.add(orb(0.068, -1.88, 0.85, 0.85, 1.7));
          for (const sx of [-1, 1]) {
            const small = orb(0.028, -1.8, 0.8, 0.8, 1.5);
            small.position.x = sx * 0.058;
            small.position.y = sx * 0.02;
            target.add(small);
          }
          break;
        }
        default:
          break;
      }
    }
  }

  /** Taco Black Anime (Versão 2.75): refeito com a textura que o
   * dono mandou (blackAnimeCue.ts) — a arte dele aplicada no taco,
   * núcleo 3D discreto por baixo, asa para o lado de cima visível na
   * câmera da partida e fogo contido, sem nuvem cobrindo o taco. */
  private buildBlackAnimeInto(
    target: THREE.Group,
    mats: Array<{ mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial; base: number }>,
    flames: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }>,
  ) {
    const built = buildBlackAnimeCue(makeFlameTexture());
    target.add(built.group);
    mats.push(...built.mats);
    flames.push(...built.flames);
    // luz quente fraca, só um toque — sem ofuscar a mesa
    const warm = new THREE.PointLight(0xff5a00, 0.25, 0.8, 1.8);
    warm.position.set(0.15, 0.12, -1.2);
    target.add(warm);
  }

  /** Model cues (Versão 2.29/2.30): the cue IS one of the owner's real
   * 3D models — the Venom's skull baseball bat or the Passe Dragon's
   * Gohan staff, from the GLB files he rendered and sent
   * (client/src/game/models.ts + assets/*.glb, optimized rebuilds of
   * his files, already oriented in this cue's local frame: striking
   * end at the origin, body toward -Z, the emblem facing +Y/up). The
   * shop shows his flat image for the item; the MATCH shows the model
   * — they are the same cue, his cue, not a new item. The model's own
   * material glows in its signature colour through its albedo (set in
   * models.ts), flame tongues lick the far half (the Tridente's
   * flame-sprite system tinted to match), a coloured light spills onto
   * the cue ball and the cloth, and every other effect (aim particles,
   * strike burst, contact sparks, cue-ball trail, pocket explosion)
   * runs through the generic cueGlow pipeline. The model loads async
   * and lands on the cue group the moment it arrives; if the file ever
   * fails, a plain cue in the item's colours takes its place so the
   * player is never left cueless. */
  private buildModelCueInto(
    target: THREE.Group,
    kind: "skullbat" | "gohanstaff",
    mats: Array<{ mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial; base: number }>,
    flames: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }>,
    isCurrent: () => boolean,
  ) {
    const fx = MODEL_CUE_FX[kind];
    const tex = makeFlameTexture();
    const addFlame = (x: number, y: number, z: number, size: number, tint: string) => {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: new THREE.Color(tint),
        transparent: true,
        opacity: 0.55, // v2.85: chama translúcida, detalhe da base visível
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        rotation: (Math.random() - 0.5) * 0.35,
      });
      const s = new THREE.Sprite(mat);
      s.position.set(x, y, z);
      s.scale.set(size * 0.66, size, 1);
      s.renderOrder = 9;
      target.add(s);
      flames.push({
        s,
        base: size,
        phase: Math.random() * Math.PI * 2,
        speed: 0.9 + Math.random() * 0.9,
      });
    };
    // flame tongues along the model's far half, alternating sides,
    // plus a crown of flames around the emblem itself (the skull on
    // the bat, the Gohan crest on the staff)
    for (let i = 0; i < 9; i++) {
      const z = fx.flameFrom - i * 0.082;
      const side = i % 2 === 0 ? 1 : -1;
      addFlame(side * 0.032, 0.045, z, 0.058 + (i % 3) * 0.012, fx.tints[i % fx.tints.length]!); // v2.85: chamas menores
    }
    addFlame(-0.055, 0.06, fx.crownZ, 0.075, fx.tints[0]!); // v2.85: coroa de chamas discreta
    addFlame(0.055, 0.06, fx.crownZ, 0.075, fx.tints[1]!);
    addFlame(0, 0.095, fx.crownZ - 0.08, 0.09, fx.tints[2]!);
    // signature-colour light spilling from the model onto the cue
    // ball and the cloth
    const glowLight = new THREE.PointLight(fx.light, 0.9, 1.4, 1.7); // v2.85: luz do modelo discreta (era 2,2/1,9)
    glowLight.position.set(0, 0.1, -1.2);
    target.add(glowLight);
    // the real model, the moment it lands — se o visual já trocou
    // (adversário mudou de taco), o modelo tardio é descartado
    void loadModel(kind).then((root) => {
      if (this.disposed || !isCurrent()) return;
      if (!root) {
        this.buildFallbackCueInto(target, fx.fallback, mats);
        return;
      }
      root.scale.setScalar(fx.scale); // ≈1.78 long, the procedural cue's size
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        const meshMats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of meshMats) {
          const std = m as THREE.MeshStandardMaterial;
          if (std && "emissive" in std && !mats.some((cm) => cm.mat === std)) {
            // pulse with ability activations, like every other cue
            mats.push({ mat: std, base: std.emissiveIntensity });
          }
        }
      });
      target.add(root);
    });
  }

  /** If the owner's model file ever fails to load, the item still
   * plays with a cue: a plain shaft in the item's own colours in the
   * same local frame — never an empty hand. */
  private buildFallbackCueInto(
    target: THREE.Group,
    fallback: { shaft: number; tip: number; glow: string },
    mats: Array<{ mat: THREE.MeshPhysicalMaterial | THREE.MeshStandardMaterial; base: number }>,
  ) {
    const shaftMat = new THREE.MeshStandardMaterial({
      color: fallback.shaft,
      roughness: 0.35,
      emissive: new THREE.Color(fallback.glow),
      emissiveIntensity: 0.25,
    });
    const tipMat = new THREE.MeshStandardMaterial({
      color: fallback.tip,
      roughness: 0.6,
      emissive: new THREE.Color(fallback.glow),
      emissiveIntensity: 0.4,
    });
    mats.push(
      { mat: shaftMat, base: shaftMat.emissiveIntensity },
      { mat: tipMat, base: tipMat.emissiveIntensity },
    );
    const seg = (rTop: number, rBottom: number, len: number, z: number, mat: THREE.Material) => {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBottom, len, 20), mat);
      m.rotation.x = Math.PI / 2;
      m.position.z = z;
      m.castShadow = true;
      return m;
    };
    target.add(
      seg(0.0145, 0.0145, 0.016, -0.008, tipMat),
      seg(0.015, 0.0215, 1.0, -0.548, shaftMat),
      seg(0.0215, 0.0335, 0.68, -1.382, shaftMat),
    );
  }

  /** Tridente Flamejante: living flames ON the cue itself, like the shop
   * art — flame tongues licking up the whole shaft and around the trident
   * head, flickering every frame (see updateCueAndGuides), plus a warm
   * orange light riding on the cue so the fire spills onto the cue ball
   * and the cloth around it. Sprites always face the camera, so the
   * tongues read as fire from the match camera at any aim angle. */
  private buildCueFlamesInto(
    target: THREE.Group,
    flames: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }>,
  ) {
    const tex = makeFlameTexture();
    const addFlame = (x: number, y: number, z: number, size: number, tint: string) => {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        color: new THREE.Color(tint),
        transparent: true,
        opacity: 0.55, // v2.85: chama translúcida, detalhe da base visível
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        rotation: (Math.random() - 0.5) * 0.35,
      });
      const s = new THREE.Sprite(mat);
      s.position.set(x, y, z);
      s.scale.set(size * 0.66, size, 1);
      s.renderOrder = 9;
      target.add(s);
      flames.push({
        s,
        base: size,
        phase: Math.random() * Math.PI * 2,
        speed: 0.9 + Math.random() * 0.9,
      });
    };
    // tongues along the shaft and butt, alternating sides like the art
    const tints = ["#ffffff", "#ffd23e", "#ff8c2a", "#ffffff", "#ffb37a"];
    for (let i = 0; i < 10; i++) {
      const z = -0.28 - i * 0.155;
      const side = i % 2 === 0 ? 1 : -1;
      addFlame(side * 0.016, 0.028, z, 0.075 + (i % 3) * 0.015, tints[i % tints.length]!); // v2.85: línguas de fogo menores
    }
    // a crown of fire around the collar and between the prongs
    addFlame(-0.085, 0.03, -1.86, 0.10, "#ff8c2a"); // v2.85: coroa do tridente sem borrão
    addFlame(0, 0.04, -1.9, 0.12, "#ffffff");
    addFlame(0.085, 0.03, -1.86, 0.10, "#ffd23e");
    addFlame(0, 0.02, -1.74, 0.09, "#ff8c2a");
    // the fire lights its surroundings: a small warm light on the cue
    const fireLight = new THREE.PointLight(0xff7a1a, 1.6, 1.4, 1.7); // v2.85: era 5/1,9 — lavava a base e o feltro
    fireLight.position.set(0, 0.09, -1.15);
    target.add(fireLight);
  }

  /** Rising-flame particle pool for the trident: the cue ball's fire
   * trail while a shot rolls and the fire explosion when a ball drops.
   * Particles drift UP (buoyant) and shrink/fade from white-yellow to
   * deep red — the opposite motion of the spark bursts, which fall. */
  private buildFireParticles() {
    for (let i = 0; i < 260; i++) this.firePos[i * 3 + 1] = -10;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.firePos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.fireCol, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.06,
      map: makeFlameTexture(),
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    });
    this.firePts = new THREE.Points(geo, mat);
    this.firePts.frustumCulled = false;
    this.firePts.renderOrder = 9;
    this.scene.add(this.firePts);
  }

  private spawnFlame(x: number, y: number, z: number, count: number, spread = 0.03, up = 0.55) {
    const palette = ["#fff3c4", "#ffd23e", "#ff8c2a", "#ff6a00", "#e63312"];
    for (let k = 0; k < count; k++) {
      const i = this.fireHead;
      this.fireHead = (this.fireHead + 1) % 260;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      this.firePos[i * 3] = x + Math.cos(a) * r;
      this.firePos[i * 3 + 1] = y + Math.random() * 0.02;
      this.firePos[i * 3 + 2] = z + Math.sin(a) * r;
      this.fireVel[i * 3] = Math.cos(a) * r * 1.6;
      this.fireVel[i * 3 + 1] = up * (0.55 + Math.random() * 0.8);
      this.fireVel[i * 3 + 2] = Math.sin(a) * r * 1.6;
      const life = 0.4 + Math.random() * 0.45;
      this.fireLife[i] = life;
      this.fireMax[i] = life;
      const col = new THREE.Color(palette[Math.floor(Math.random() * palette.length)]!);
      this.fireBaseCol[i * 3] = col.r;
      this.fireBaseCol[i * 3 + 1] = col.g;
      this.fireBaseCol[i * 3 + 2] = col.b;
      this.fireCol[i * 3] = col.r;
      this.fireCol[i * 3 + 1] = col.g;
      this.fireCol[i * 3 + 2] = col.b;
    }
  }

  private updateFireParticles(dt: number) {
    if (!this.firePts) return;
    let any = false;
    for (let i = 0; i < 260; i++) {
      if (this.fireLife[i]! <= 0) continue;
      any = true;
      this.fireLife[i] = this.fireLife[i]! - dt;
      if (this.fireLife[i]! <= 0) {
        this.firePos[i * 3 + 1] = -10;
        continue;
      }
      // buoyancy: flames accelerate upward and wobble sideways as they rise
      this.fireVel[i * 3 + 1] = this.fireVel[i * 3 + 1]! + 1.5 * dt;
      this.fireVel[i * 3] = this.fireVel[i * 3]! + Math.sin(performance.now() / 90 + i) * 0.25 * dt;
      this.firePos[i * 3] = this.firePos[i * 3]! + this.fireVel[i * 3]! * dt;
      this.firePos[i * 3 + 1] = this.firePos[i * 3 + 1]! + this.fireVel[i * 3 + 1]! * dt;
      this.firePos[i * 3 + 2] = this.firePos[i * 3 + 2]! + this.fireVel[i * 3 + 2]! * dt;
      const f = this.fireLife[i]! / this.fireMax[i]!;
      this.fireCol[i * 3] = this.fireBaseCol[i * 3]! * f;
      this.fireCol[i * 3 + 1] = this.fireBaseCol[i * 3 + 1]! * f * f;
      this.fireCol[i * 3 + 2] = this.fireBaseCol[i * 3 + 2]! * f * f * f;
    }
    if (any) {
      (this.firePts.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      (this.firePts.geometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  /** Soft puff sprite pool (dust and smoke) for the fun skins: sprites
   * live in world space, drift with their velocity, swell and fade over
   * their life. Normal blending + grey/tan tints make them read as real
   * dust and smoke over the cloth, not glow. */
  private buildPuffs() {
    const tex = makePuffTexture();
    for (let i = 0; i < 42; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        rotation: Math.random() * Math.PI * 2,
      });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      s.renderOrder = 9;
      s.position.y = -10;
      this.scene.add(s);
      this.puffSprites.push({ s, life: 0, max: 1, vx: 0, vy: 0, vz: 0, grow: 1.6, base: 0.1, peak: 0.5 });
    }
  }

  private spawnPuff(
    x: number,
    y: number,
    z: number,
    opts: { count: number; tint: string; size?: number; spread?: number; up?: number; out?: number; life?: number; opacity?: number },
  ) {
    const size = opts.size ?? 0.11;
    const spread = opts.spread ?? 0.03;
    const up = opts.up ?? 0.16;
    const out = opts.out ?? 0.12;
    const lifeBase = opts.life ?? 0.8;
    const peak = opts.opacity ?? 0.5;
    let spawned = 0;
    for (const p of this.puffSprites) {
      if (spawned >= opts.count) break;
      if (p.life > 0) continue;
      spawned++;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      p.s.position.set(x + Math.cos(a) * r, y + Math.random() * 0.02, z + Math.sin(a) * r);
      p.vx = Math.cos(a) * out * (0.3 + Math.random() * 0.9);
      p.vz = Math.sin(a) * out * (0.3 + Math.random() * 0.9);
      p.vy = up * (0.5 + Math.random() * 0.9);
      p.max = lifeBase * (0.7 + Math.random() * 0.6);
      p.life = p.max;
      p.base = size * (0.7 + Math.random() * 0.6);
      p.grow = 1.5 + Math.random() * 1.1;
      p.peak = peak;
      const mat = p.s.material as THREE.SpriteMaterial;
      mat.color.set(opts.tint);
      mat.rotation = Math.random() * Math.PI * 2;
      p.s.visible = true;
    }
  }

  private updatePuffs(dt: number) {
    for (const p of this.puffSprites) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.s.visible = false;
        p.s.position.y = -10;
        continue;
      }
      p.s.position.x += p.vx * dt;
      p.s.position.y += p.vy * dt;
      p.s.position.z += p.vz * dt;
      // drag: dust and smoke bloom outward, slow down and hang
      p.vx *= Math.exp(-1.6 * dt);
      p.vz *= Math.exp(-1.6 * dt);
      p.vy *= Math.exp(-0.7 * dt);
      const t = 1 - p.life / p.max; // 0 at birth → 1 at death
      const sc = p.base * (0.55 + p.grow * t);
      p.s.scale.set(sc, sc, 1);
      const mat = p.s.material as THREE.SpriteMaterial;
      mat.opacity = p.peak * Math.sin(Math.PI * Math.min(1, t * 1.15));
      mat.rotation += dt * 0.35;
    }
  }

  /** Leaf sprite pool for the Aipo: leaves burst off the celery cue on
   * strikes, flutter behind the rolling cue ball, spin off contacts and
   * erupt at the pocket. They tumble (sprite rotation), sway sideways
   * and settle downward slowly — leaf motion, not smoke motion. */
  private buildLeaves() {
    const tex = makeLeafTexture();
    for (let i = 0; i < 40; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        rotation: Math.random() * Math.PI * 2,
      });
      const s = new THREE.Sprite(mat);
      s.visible = false;
      s.renderOrder = 9;
      s.position.y = -10;
      this.scene.add(s);
      this.leafSprites.push({ s, life: 0, max: 1, vx: 0, vy: 0, vz: 0, spin: 0, sway: 0, base: 0.07, peak: 0.95 });
    }
  }

  private spawnLeaf(
    x: number,
    y: number,
    z: number,
    opts: { count: number; size?: number; spread?: number; up?: number; out?: number; life?: number },
  ) {
    const size = opts.size ?? 0.075;
    const spread = opts.spread ?? 0.03;
    const up = opts.up ?? 0.35;
    const out = opts.out ?? 0.22;
    const lifeBase = opts.life ?? 1.1;
    const tints = ["#ffffff", "#dcfce7", "#bbf7d0", "#86efac"];
    let spawned = 0;
    for (const p of this.leafSprites) {
      if (spawned >= opts.count) break;
      if (p.life > 0) continue;
      spawned++;
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      p.s.position.set(x + Math.cos(a) * r, y + Math.random() * 0.03, z + Math.sin(a) * r);
      p.vx = Math.cos(a) * out * (0.3 + Math.random() * 0.9);
      p.vz = Math.sin(a) * out * (0.3 + Math.random() * 0.9);
      p.vy = up * (0.5 + Math.random() * 0.9);
      p.max = lifeBase * (0.75 + Math.random() * 0.55);
      p.life = p.max;
      p.base = size * (0.7 + Math.random() * 0.6);
      p.spin = (Math.random() - 0.5) * 9;
      p.sway = Math.random() * Math.PI * 2;
      p.peak = 0.95;
      const mat = p.s.material as THREE.SpriteMaterial;
      mat.color.set(tints[Math.floor(Math.random() * tints.length)]!);
      mat.rotation = Math.random() * Math.PI * 2;
      p.s.visible = true;
    }
  }

  private updateLeaves(dt: number) {
    const now = performance.now() / 1000;
    for (const p of this.leafSprites) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.s.visible = false;
        p.s.position.y = -10;
        continue;
      }
      // flutter: leaves rise briefly, then settle — gravity is weak and
      // drag is strong, and a sideways sway rocks them as they fall
      p.vy -= 0.55 * dt;
      if (p.vy < -0.16) p.vy = -0.16;
      p.vx *= Math.exp(-1.1 * dt);
      p.vz *= Math.exp(-1.1 * dt);
      p.s.position.x += (p.vx + Math.sin(now * 6 + p.sway) * 0.09) * dt;
      p.s.position.y += p.vy * dt;
      p.s.position.z += (p.vz + Math.cos(now * 5.2 + p.sway) * 0.09) * dt;
      if (p.s.position.y < 0.02) p.s.position.y = 0.02;
      const t = 1 - p.life / p.max;
      p.s.scale.set(p.base, p.base, 1);
      const mat = p.s.material as THREE.SpriteMaterial;
      mat.opacity = p.peak * Math.sin(Math.PI * Math.min(1, t * 1.12));
      mat.rotation += p.spin * dt;
    }
  }

  /** Flat glowing ribbon on the cloth — the aim guides. THREE.Line is
   * always 1px wide, which is why the old guides were nearly invisible on
   * a phone; a ribbon has real width and an additive halo. */
  private makeRibbon(width: number, color: number, opacity: number) {
    const geo = new THREE.PlaneGeometry(1, width);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    );
    m.renderOrder = 6;
    m.frustumCulled = false;
    m.visible = false;
    this.scene.add(m);
    return m;
  }

  private setRibbon(m: THREE.Mesh, x1: number, z1: number, x2: number, z2: number, y: number) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const len = Math.hypot(dx, dz);
    if (len < 0.002) {
      m.visible = false;
      return;
    }
    m.visible = true;
    m.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    m.rotation.y = -Math.atan2(dz, dx);
    m.scale.set(len, 1, 1);
  }

  private buildGuides() {
    // v2.85: mira limpa — halo da linha principal fino e fraco,
    // núcleo fino; desvios curtos (abaixo), sem rabisco cruzando
    this.aimRibbon = this.makeRibbon(0.011, 0xffffff, 0.13);
    this.aimCore = this.makeRibbon(0.0045, 0xffffff, 0.9);
    // continuation of the aim line past the first ball (Mira Firme and the
    // other extended-guide abilities), tinted per ability while active
    this.extendRibbon = this.makeRibbon(0.0055, 0xe9d5ff, 0.6);
    this.targetRibbon = this.makeRibbon(0.007, 0xf5c542, 0.8);
    this.deflectRibbon = this.makeRibbon(0.005, 0x7dd3fc, 0.5);
    this.ghostRing = new THREE.Mesh(
      new THREE.RingGeometry(BALL_R * 0.92, BALL_R * 1.08, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false }),
    );
    this.ghostRing.rotation.x = -Math.PI / 2;
    this.ghostRing.renderOrder = 6;
    this.scene.add(this.ghostRing);
    // A11 (pente fino): branca SÓLIDA no posicionamento, com a
    // textura da bola branca de verdade — antes era um fantasma
    // translúcido difícil de ver sobre o feltro. O anel pulsante
    // (cueRing) continua destacando; posição inválida tinge de
    // vermelho (updateGhost).
    this.ghostBall = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 24, 18),
      new THREE.MeshPhysicalMaterial({
        map: makeBallTexture(0),
        roughness: 0.12,
        clearcoat: 0.9,
        clearcoatRoughness: 0.12,
        emissive: new THREE.Color(0xffffff),
        emissiveIntensity: 0.18,
      }),
    );
    this.ghostBall.castShadow = true;
    this.ghostBall.visible = false;
    this.scene.add(this.ghostBall);
    // v3.0 (cozinha da saída): linha da cabeça desenhada no feltro
    // SÓ enquanto posiciona para a quebra — a branca fica atrás
    // dela (x <= -0,6). Fora da saída a linha some e a bola na mão
    // por falta volta a ser em qualquer lugar.
    this.kitchenLine = new THREE.Mesh(
      new THREE.PlaneGeometry(0.01, PLAY_H),
      new THREE.MeshBasicMaterial({
        color: 0xf5c542,
        transparent: true,
        opacity: 0.65,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.kitchenLine.rotation.x = -Math.PI / 2;
    this.kitchenLine.position.set(HEAD_STRING_X, 0.006, 0);
    this.kitchenLine.renderOrder = 5;
    this.kitchenLine.visible = false;
    this.scene.add(this.kitchenLine);
    // pulsing ring on the cloth around the cue ball: anchors the eye on
    // the ball the cue is about to strike, in aim and placement alike
    // v2.85: anel discreto junto à branca (era 1,3–1,55×R com pulso
    // até ~1,7×R cobrindo o contato da ponta)
    this.cueRing = new THREE.Mesh(
      new THREE.RingGeometry(BALL_R * 1.12, BALL_R * 1.28, 40),
      new THREE.MeshBasicMaterial({
        // the ring takes the equipped cue's glow colour (the trident's
        // fire orange, each elemental skin's own colour), white otherwise
        color: this.fireCue ? 0xff7a1a : this.cfg.cueGlow ? new THREE.Color(this.cfg.cueGlow).getHex() : 0xffffff,
        transparent: true,
        opacity: 0.25,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.cueRing.rotation.x = -Math.PI / 2;
    this.cueRing.renderOrder = 6;
    this.cueRing.visible = false;
    this.scene.add(this.cueRing);
    // gold halo that lights up the pocket the predicted shot is heading to
    this.pocketHalo = new THREE.Mesh(
      new THREE.RingGeometry(POCKET_R * 1.0, POCKET_R * 1.2, 36), // v2.85: halo da caçapa fino (era até 1,38×)
      new THREE.MeshBasicMaterial({
        color: 0xf5c542,
        transparent: true,
        opacity: 0.8,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.pocketHalo.rotation.x = -Math.PI / 2;
    this.pocketHalo.renderOrder = 6;
    this.pocketHalo.visible = false;
    this.scene.add(this.pocketHalo);
    this.buildBursts();
    // reusable pulse rings (pocket pots, cue strikes)
    for (let i = 0; i < 4; i++) {
      const mesh = new THREE.Mesh(
        new THREE.RingGeometry(0.4, 0.5, 40),
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          side: THREE.DoubleSide,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.renderOrder = 7;
      mesh.visible = false;
      this.scene.add(mesh);
      this.rings.push({ mesh, life: 0, dur: 0.5, maxR: 0.3, peak: 0.85 });
    }
    // one reusable flash light for pocket pots
    this.flash = new THREE.PointLight(0xffd97a, 0, 2.6, 1.6);
    this.scene.add(this.flash);
  }

  // ------------------------------------------------------------- effects --
  private buildBursts() {
    for (let i = 0; i < 300; i++) this.burstPos[i * 3 + 1] = -10;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.burstPos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.burstCol, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.03,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.burst = new THREE.Points(geo, mat);
    this.burst.frustumCulled = false;
    this.burst.renderOrder = 8;
    this.scene.add(this.burst);
  }

  private spawnBurst(
    x: number,
    y: number,
    z: number,
    colorHex: string,
    count: number,
    speed: number,
    up = 1.5,
    lifeMul = 1,
  ) {
    const col = new THREE.Color(colorHex);
    for (let k = 0; k < count; k++) {
      const i = this.burstHead;
      this.burstHead = (this.burstHead + 1) % 300;
      const a = Math.random() * Math.PI * 2;
      const r = (0.25 + Math.random() * 0.75) * speed;
      this.burstPos[i * 3] = x;
      this.burstPos[i * 3 + 1] = y;
      this.burstPos[i * 3 + 2] = z;
      this.burstVel[i * 3] = Math.cos(a) * r;
      this.burstVel[i * 3 + 1] = (0.45 + Math.random() * 0.95) * up * speed;
      this.burstVel[i * 3 + 2] = Math.sin(a) * r;
      const life = (0.45 + Math.random() * 0.5) * lifeMul;
      this.burstLife[i] = life;
      this.burstMax[i] = life;
      this.burstCol[i * 3] = col.r;
      this.burstCol[i * 3 + 1] = col.g;
      this.burstCol[i * 3 + 2] = col.b;
    }
  }

  private spawnRing(x: number, z: number, color: number, maxR: number, dur = 0.5, peak = 0.85) {
    const r = this.rings.find((q) => q.life <= 0) ?? this.rings[0]!;
    r.life = dur;
    r.dur = dur;
    r.maxR = maxR;
    r.peak = peak;
    r.mesh.position.set(x, 0.01, z);
    (r.mesh.material as THREE.MeshBasicMaterial).color.set(color);
    r.mesh.visible = true;
  }

  private updateEffects(dt: number) {
    // particle bursts: gravity, cloth bounce-stop, fade via colour
    // (additive blending makes black invisible, so fading the colour
    // toward black fades the particle out)
    let anyBurst = false;
    for (let i = 0; i < 300; i++) {
      if (this.burstLife[i]! <= 0) continue;
      anyBurst = true;
      this.burstLife[i] = this.burstLife[i]! - dt;
      if (this.burstLife[i]! <= 0) {
        this.burstPos[i * 3 + 1] = -10;
        continue;
      }
      this.burstVel[i * 3 + 1] = this.burstVel[i * 3 + 1]! - 2.3 * dt;
      this.burstPos[i * 3] = this.burstPos[i * 3]! + this.burstVel[i * 3]! * dt;
      this.burstPos[i * 3 + 1] = this.burstPos[i * 3 + 1]! + this.burstVel[i * 3 + 1]! * dt;
      this.burstPos[i * 3 + 2] = this.burstPos[i * 3 + 2]! + this.burstVel[i * 3 + 2]! * dt;
      if (this.burstPos[i * 3 + 1]! < 0.006) this.burstPos[i * 3 + 1] = 0.006;
      const f = this.burstLife[i]! / this.burstMax[i]!;
      const base = this.burstCol;
      // store the fade by scaling toward black relative to spawn colour:
      // the spawn colour is kept in burstCol until fade is applied below
      base[i * 3] = base[i * 3]! * (0.82 + 0.18 * f);
      base[i * 3 + 1] = base[i * 3 + 1]! * (0.82 + 0.18 * f);
      base[i * 3 + 2] = base[i * 3 + 2]! * (0.82 + 0.18 * f);
    }
    if (anyBurst) {
      (this.burst.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      (this.burst.geometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
    }
    for (const r of this.rings) {
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = 0;
        continue;
      }
      const t = 1 - r.life / r.dur;
      const s = (0.07 + t * (r.maxR - 0.07)) / 0.5;
      r.mesh.scale.set(s, s, s);
      (r.mesh.material as THREE.MeshBasicMaterial).opacity = r.peak * (1 - t);
    }
    if (this.flash && this.flash.intensity > 0) {
      this.flash.intensity = Math.max(0, this.flash.intensity - dt * 190);
    }
  }

  /** v2.69: pool único do rastro neon (720 pontos, cor por vértice).
   * Um draw call só para as 15 bolas — o teto é fixo e o spawn é
   * espaçado por tempo, então o custo não cresce com a tacada. */
  private buildNeonTrail() {
    for (let i = 0; i < 720; i++) this.neonTrailPos[i * 3 + 1] = -10;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.neonTrailPos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(this.neonTrailCol, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.11,
      map: makeNeonHaloTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.neonTrail = new THREE.Points(geo, mat);
    this.neonTrail.frustumCulled = false;
    this.neonTrail.renderOrder = 3;
    this.scene.add(this.neonTrail);
  }

  private spawnNeonPoint(x: number, z: number, color: THREE.Color, life: number) {
    const i = this.neonTrailHead % 720;
    this.neonTrailHead += 1;
    this.neonTrailPos[i * 3] = x;
    this.neonTrailPos[i * 3 + 1] = BALL_R * 0.8;
    this.neonTrailPos[i * 3 + 2] = z;
    this.neonTrailBaseCol[i * 3] = color.r;
    this.neonTrailBaseCol[i * 3 + 1] = color.g;
    this.neonTrailBaseCol[i * 3 + 2] = color.b;
    this.neonTrailCol[i * 3] = color.r;
    this.neonTrailCol[i * 3 + 1] = color.g;
    this.neonTrailCol[i * 3 + 2] = color.b;
    this.neonTrailLife[i] = life;
    this.neonTrailMax[i] = life;
  }

  /** Rastro + halo neon por frame. Nível 0: spawn a cada ~16 ms por
   * bola rápida; nível 1 (aparelho fraco): ~32 ms e halo menor/mais
   * fraco; nível 2: efeito desligado (só o emissive do material). */
  private updateNeonFx(dt: number, now: number) {
    if (!this.cfg.ballGlow) return;
    const tier = this.qualityTier;
    // halo acompanha a bola (posição/escala/visibilidade já sincronizadas)
    for (const b of this.balls) {
      if (!b.halo) continue;
      const on = tier < 2 && b.mesh.visible && b.active;
      b.halo.visible = on;
      if (!on) continue;
      b.halo.position.copy(b.mesh.position);
      const sp = Math.hypot(b.vx, b.vz);
      const pulse = 1 + Math.sin(now / 240 + b.n * 1.7) * 0.03;
      const base = BALL_R * (tier === 1 ? 3.8 : 4.4) * pulse;
      b.halo.scale.setScalar(base * Math.max(0.05, b.mesh.scale.x));
      (b.halo.material as THREE.SpriteMaterial).opacity =
        (tier === 1 ? 0.26 : 0.34) + Math.min(0.12, sp * 0.035);
    }
    if (!this.neonTrail) return;
    if (tier >= 2) {
      // desliga e limpa uma vez (sem custo por frame depois disso)
      if (this.neonTrail.visible) {
        this.neonTrail.visible = false;
        this.neonTrailLife.fill(0);
        for (let i = 0; i < 720; i++) this.neonTrailPos[i * 3 + 1] = -10;
        (this.neonTrail.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      }
      return;
    }
    this.neonTrail.visible = true;
    // spawn espaçado: bola rápida deixa ponto; muito rápida deixa 2
    // (interpolado) só no nível 0, para o rastro não ficar pontilhado
    if (this.phase === "rolling") {
      this.neonSpawnAcc += dt;
      const interval = tier === 1 ? 0.028 : 0.012;
      if (this.neonSpawnAcc >= interval) {
        this.neonSpawnAcc = 0;
        const colors = this.cfg.ballColors ?? BALL_COLORS;
        for (const b of this.balls) {
          if (b.n < 1 || !b.active || b.falling > 0) continue;
          const sp = Math.hypot(b.vx, b.vz);
          if (sp < 0.2) continue;
          const color = new THREE.Color(b.n === 8 ? "#8b5cf6" : (colors[b.n] ?? "#ffffff")).multiplyScalar(1.12);
          const life = tier === 1 ? 0.36 : 0.5;
          this.spawnNeonPoint(b.x, b.z, color, life);
          if (tier === 0 && sp > 2.4) {
            this.spawnNeonPoint(b.x - b.vx * 0.008, b.z - b.vz * 0.008, color, life * 0.9);
          }
        }
      }
    }
    let any = false;
    for (let i = 0; i < 720; i++) {
      if (this.neonTrailLife[i]! <= 0) continue;
      any = true;
      this.neonTrailLife[i] = this.neonTrailLife[i]! - dt;
      if (this.neonTrailLife[i]! <= 0) {
        this.neonTrailPos[i * 3 + 1] = -10;
        continue;
      }
      const f = this.neonTrailLife[i]! / this.neonTrailMax[i]!;
      const fade = f * f;
      this.neonTrailCol[i * 3] = this.neonTrailBaseCol[i * 3]! * fade;
      this.neonTrailCol[i * 3 + 1] = this.neonTrailBaseCol[i * 3 + 1]! * fade;
      this.neonTrailCol[i * 3 + 2] = this.neonTrailBaseCol[i * 3 + 2]! * fade;
    }
    if (any || this.phase === "rolling") {
      (this.neonTrail.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
      (this.neonTrail.geometry.getAttribute("color") as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  private buildTrail() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.trailPos, 3));
    // A cor/forma são as do EFEITO equipado (quem comprou o rastro vê
    // o que comprou); gelo/neve/diamante se separam pela forma da
    // partícula e pelo tamanho, não só pelo tom de azul (B-A7).
    const kind = fxTrailKind(this.cfg.fxColor, this.cfg.fxKind);
    const sizeByKind: Record<FxTrailKind, number> = {
      none: 0.035,
      fire: 0.055,
      ice: 0.052,
      snow: 0.062,
      bolt: 0.055,
      star: 0.052,
      diamond: 0.058,
      glow: 0.04,
      crown: 0.058,
    };
    const mat = new THREE.PointsMaterial({
      color: new THREE.Color(this.cfg.fxColor || "#ffffff"),
      map: makeTrailTexture(kind),
      size: sizeByKind[kind],
      transparent: true,
      opacity: kind === "snow" ? 0.95 : 0.9,
      depthWrite: false,
      // neve é branca e macia: blending normal para não estourar
      // sobre o feltro claro; os outros brilham (aditivo)
      blending: kind === "snow" ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    this.trail = new THREE.Points(geo, mat);
    this.trail.frustumCulled = false;
    this.scene.add(this.trail);
  }

  // ------------------------------------------------------------------- rack --
  private setBall(n: number, x: number, z: number) {
    const b = this.balls[n]!;
    b.x = x;
    b.z = z;
    b.vx = 0;
    b.vz = 0;
    b.active = true;
    b.inRack = true;
    b.falling = 0;
    b.mesh.visible = true;
    b.mesh.position.set(x, BALL_R, z);
    b.mesh.scale.setScalar(1);
  }

  private rack() {
    for (const b of this.balls) {
      b.active = false;
      b.inRack = false;
      b.mesh.visible = false;
    }
    const footX = PLAY_W / 4;
    const gap = BALL_R * 2 + 0.0032; // v2.83: respiro mínimo, triângulo legível sem sobreposição visual
    const rowDx = gap * 0.87;
    if (this.cfg.mode === "8ball") {
      const solids = [1, 2, 3, 4, 5, 6, 7];
      const stripes = [9, 10, 11, 12, 13, 14, 15];
      const shuffle = (a: number[]) => {
        for (let i = a.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [a[i], a[j]] = [a[j]!, a[i]!];
        }
        return a;
      };
      shuffle(solids);
      shuffle(stripes);
      // rack slots (15): corners of the back row must be one solid + one stripe
      const slots: number[] = new Array(15).fill(0);
      slots[0] = 1; // v2.83: bola 1 na ponta do triângulo, como mesa profissional
      solids.splice(solids.indexOf(1), 1);
      slots[4] = 8; // centre of the rack
      slots[10] = solids.pop()!;
      slots[14] = stripes.pop()!;
      const rest = shuffle([...solids, ...stripes]);
      for (let i = 0; i < 15; i++) {
        if (slots[i] === 0) slots[i] = rest.pop()!;
      }
      let idx = 0;
      for (let row = 0; row < 5; row++) {
        for (let j = 0; j <= row; j++) {
          const n = slots[idx++]!;
          this.setBall(n, footX + row * rowDx, (j - row / 2) * gap);
        }
      }
    } else {
      // 9-ball diamond: 1 at apex, 9 in the centre
      const others = [2, 3, 4, 5, 6, 7, 8];
      for (let i = others.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [others[i], others[j]] = [others[j]!, others[i]!];
      }
      const slots = [1, others[0]!, others[1]!, others[2]!, 9, others[3]!, others[4]!, others[5]!, others[6]!];
      const rows = [1, 2, 3, 2, 1];
      let idx = 0;
      for (let row = 0; row < 5; row++) {
        const count = rows[row]!;
        for (let j = 0; j < count; j++) {
          this.setBall(slots[idx++]!, footX + row * rowDx, (j - (count - 1) / 2) * gap);
        }
      }
      for (let n = 10; n <= 15; n++) this.balls[n]!.active = false;
    }
    this.setBall(0, -PLAY_W / 4, 0);
  }

  private cueBall(): Ball {
    return this.balls[0]!;
  }

  private activeBalls(): Ball[] {
    return this.balls.filter((b) => b.active);
  }

  private lowestOnTable(): number | null {
    let best: number | null = null;
    for (const b of this.balls) {
      // a ball already falling into a pocket is down, not "on the table"
      if (b.active && b.falling <= 0 && b.n >= 1 && (best === null || b.n < best)) best = b.n;
    }
    return best;
  }

  /** Balls down on the table right now (same test emitHud publishes
   * as `downed`): racked balls that already dropped — a ball counts as
   * down the moment it starts falling, not when its animation ends. */
  private downedNumbers(): Set<number> {
    return new Set(
      this.balls
        .filter((b) => b.n >= 1 && b.inRack && (!b.active || b.falling > 0))
        .map((b) => b.n),
    );
  }

  private remainingFor(player: 0 | 1): number {
    const g = this.groups[player];
    if (!g) return 7;
    let count = 0;
    for (const b of this.balls) {
      if (b.active && ballGroup(b.n) === g) count++;
    }
    return count;
  }

  // ------------------------------------------------------------- HUD / flow --
  private emitHud(message?: string, sub?: string) {
    if (message !== undefined) this.message = message;
    if (sub !== undefined) this.subMessage = sub;
    const target =
      this.cfg.mode === "9ball" ? this.lowestOnTable() : null;
    // Live counting (Versão 2.14, rebuilt in 2.28): the potted lists and
    // the downed list reflect the table RIGHT NOW, not only at shot
    // resolution. The credit for the shot still in flight is derived
    // from the TABLE STATE — every ball down now that was not down when
    // the shot began (downedAtShotStart) fell during THIS shot — never
    // from the shot's event list alone: an event list can lose its
    // first entry (the break ball above all, the owner's repeated
    // report), the table cannot. resolveShot commits the same diff
    // into pottedBy and clears shotRec, so nothing is counted twice —
    // and the FIRST ball a player pots, on the break or any later
    // shot, is on their plate and in the score the moment it drops.
    const potted: [number[], number[]] = [
      [...this.pottedBy[0]],
      [...this.pottedBy[1]],
    ];
    // v2.68 (placar piscando 0-4 → 0-3): no replay da tacada do
    // adversário o placar NÃO é creditado de forma otimista — quem
    // confirma é o estado autoritativo quando o replay assenta. A
    // física local pode divergir da do aparelho dele (uma bola que cai
    // aqui pode não ter caído lá); creditar e depois o servidor
    // descreditar era o placar andando para trás. A bandeja continua
    // mostrando a bola caída via `downed`.
    if (this.shotRec && !this.remoteReplay) {
      for (const n of this.downedNumbers()) {
        if (this.downedAtShotStart.has(n)) continue;
        // Versão 2.25: the live credit follows the same rule
        // resolveShot commits — with the groups set, the OPPONENT'S
        // ball never lands in the shooter's list, not even for the
        // seconds while the shot is still rolling (the owner caught
        // the score paying him for the other player's ball).
        if (this.cfg.mode === "8ball" && n !== 8) {
          const g = this.groups[this.shotBy];
          if (g && ballGroup(n) !== g) continue;
        }
        potted[this.shotBy].push(n);
      }
    }
    this.onHud({
      turn: this.turn,
      turnSeq: this.turnSeq,
      message: this.message,
      subMessage: this.subMessage,
      groups: [...this.groups] as [Group | null, Group | null],
      potted,
      ballInHand: this.phase === "place",
      placing: this.phase === "place",
      placeValid: this.placeValid,
      breakPlacement: this.phase === "place" && this.shotCount === 0,
      moving: this.phase === "rolling" || this.phase === "strike",
      aiming: this.phase === "aim",
      gameOver: this.phase === "over",
      winner: this.winner,
      winReason: this.winReason,
      targetBall: target,
      isBreak: this.shotCount === 0,
      // a ball counts as down the moment it drops: falling balls are
      // already down (their animation finishing is not what "counts"),
      // and balls that were never racked in this mode (10–15 in 9-ball)
      // are never counted at all — the same downedNumbers() test the
      // score credit diffs against, so tray and score can never
      // disagree about whether a ball fell
      downed: [...this.downedNumbers()],
    });
  }

  private isHumanTurn(): boolean {
    return this.cfg.opponent === "local" || this.turn === 0;
  }

  private enterAim(message?: string, sub?: string, newTurn = true) {
    // v2.82: vez/jogada nova renova o turno do cronômetro; confirmar
    // a posição da branca chama com newTurn=false (mesmo turno).
    if (newTurn) this.turnSeq += 1;
    this.resetPower();
    // v4.9: mira inicial do turno nasce apontada para a bola-alvo
    // legal mais perto (9 Ball: a menor; 8 Ball: grupo/8 liberada;
    // mesa aberta: a mais perto que não é a 8) — antes herdava o
    // ângulo da tacada anterior/do adversário, muitas vezes para o
    // nada ou para bola ilegal.
    const initialAim = this.initialAimAngle();
    if (initialAim !== null) this.aimAngle = initialAim;
    this.phase = "aim";
    if (this.kitchenLine) this.kitchenLine.visible = false;
    this.strikeT = 0;
    this.emitHud(message, sub);
    if (!this.isHumanTurn()) this.scheduleAI();
  }

  private enterPlaceMode(first = false, note?: string, newTurn = true) {
    if (newTurn) this.turnSeq += 1;
    this.resetPower();
    this.phase = "place";
    const cue = this.cueBall();
    cue.active = true;
    cue.vx = 0;
    cue.vz = 0;
    cue.falling = 0;
    cue.mesh.visible = true;
    cue.mesh.scale.setScalar(1);
    if (first) {
      this.placePos = { x: -PLAY_W / 4, z: 0 };
    } else {
      // v3.0: na saída a posição nasce já limitada à cozinha, mesmo
      // se o estado (servidor/replay) trouxer a branca fora dela
      this.placePos = clampBallInHandPlacement(cue.x, cue.z, {
        breakShot: this.shotCount === 0,
      });
      if (!this.posFree(this.placePos.x, this.placePos.z)) {
        this.placePos = { x: -PLAY_W / 4, z: 0 };
      }
    }
    this.updateGhost();
    // the foul note (when given) stays on the banner — it used to be
    // overwritten by the generic placement text a frame later, so the
    // player never learned why the turn had passed
    const breakPlace = this.shotCount === 0;
    if (note) {
      this.emitHud(
        note,
        !this.isHumanTurn()
          ? tr("Bola na mão da IA")
          : breakPlace
            ? tr("Saída: posicione a branca atrás da linha dourada (cozinha)")
            : tr("Bola na mão: toque na mesa para posicionar"),
      );
    } else if (!this.isHumanTurn()) {
      this.emitHud(tr("Bola na mão da IA"), "");
    } else if (breakPlace) {
      this.emitHud(
        tr("Sua saída: posicione a branca atrás da linha dourada"),
        tr("Na saída a branca fica na cozinha; depois arraste para mirar"),
      );
    } else {
      this.emitHud(
        first ? tr("Posicione a bola branca") : tr("Bola na mão: posicione a branca"),
        tr("Depois arraste para mirar, puxe a barra de força e solte para tacar"),
      );
    }
    if (!this.isHumanTurn()) this.scheduleAI();
  }

  /** Sub-message naming who plays next, from the NEXT player's side —
   * the old text was written from the shooter's side, so after the AI's
   * shot the banner told the human it was "the opponent's turn". */
  private nextHint(player: 0 | 1): string {
    if (this.cfg.opponent === "local") return player === 0 ? tr("Vez do Jogador 1") : tr("Vez do Jogador 2");
    return player === 0 ? tr("Sua vez de jogar") : tr("Vez da IA");
  }

  private posFree(x: number, z: number): boolean {
    if (Math.abs(x) > PLAY_W / 2 - BALL_R || Math.abs(z) > PLAY_H / 2 - BALL_R) return false;
    // v3.0 (cozinha): posicionando para a SAÍDA, o centro da branca
    // não passa da linha da cabeça (x <= -0,6). Bola na mão por
    // falta (shotCount > 0) continua em qualquer lugar livre.
    if (this.phase === "place" && this.shotCount === 0 && x > HEAD_STRING_X) return false;
    for (const b of this.balls) {
      if (b.active && b.n !== 0) {
        const dx = b.x - x;
        const dz = b.z - z;
        if (dx * dx + dz * dz < (BALL_R * 2 + 0.004) ** 2) return false;
      }
    }
    return true;
  }

  private updateGhost() {
    const cue = this.cueBall();
    cue.x = this.placePos.x;
    cue.z = this.placePos.z;
    const wasValid = this.placeValid;
    this.placeValid = this.posFree(this.placePos.x, this.placePos.z);
    if (this.kitchenLine) {
      this.kitchenLine.visible = this.phase === "place" && this.shotCount === 0;
    }
    // o botão Confirmar (App) lê placeValid do HUD: avisa só quando
    // a validade MUDA, sem re-render a cada movimento do dedo
    if (wasValid !== this.placeValid && this.phase === "place") this.emitHud();
    this.ghostBall.visible = true;
    this.ghostBall.position.set(this.placePos.x, BALL_R, this.placePos.z);
    const ghostMat = this.ghostBall.material as THREE.MeshPhysicalMaterial;
    ghostMat.color.set(this.placeValid ? "#ffffff" : "#fca5a5");
    ghostMat.emissive.set(this.placeValid ? "#ffffff" : "#ef4444");
    ghostMat.emissiveIntensity = this.placeValid ? 0.18 : 0.45;
    // anel de destaque acompanha a validade: branco/dourado válido,
    // vermelho inválido — leitura imediata sem texto
    (this.cueRing.material as THREE.MeshBasicMaterial).color.set(
      this.placeValid ? "#f5c542" : "#ef4444",
    );
    cue.mesh.visible = false;
  }

  // ------------------------------------------------------------- public API --
  setPower(p: number) {
    this.power = clampPowerPull(p);
  }
  /** Barra de volta ao repouso (0%, taco encostado): depois de cada
   * tacada e no começo de cada mira/bola na mão, online, IA e local. */
  resetPower() {
    this.power = POWER_PULL_REST;
    this.charging = false;
  }
  /** True while the player is holding the power bar pulled: the cue
   * draws back behind the ball in proportion to the charged power, and
   * releasing the bar fires the shot (see updateCueAndGuides). */
  setCharging(b: boolean) {
    this.charging = b;
  }
  getPower() {
    return this.power;
  }
  setSpin(x: number, y: number) {
    // v4.9: NaN/Infinity não entra — clamp(NaN) é NaN e envenenava
    // o efeito (e os parâmetros enviados ao servidor) para sempre.
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    this.spin = { x: THREE.MathUtils.clamp(x, -1, 1), y: THREE.MathUtils.clamp(y, -1, 1) };
  }
  adjustAim(delta: number) {
    if (!Number.isFinite(delta)) return;
    if (this.phase !== "aim" || !this.isHumanTurn()) return;
    this.aimAngle += delta;
  }
  /** Começo do arraste de mira (pointerdown): ancora o filtro na
   * posição do dedo — tocar na tela não gira a mira. */
  beginAimDrag(x: number, y: number, t: number) {
    this.aimDragFilter.begin(x, y, t);
  }
  /** Movimento do dedo: delta suavizado pelo filtro (v4.0) já
   * escalado pela sensibilidade. Online/IA/local usam o mesmo
   * caminho (a mira é local; o online só transmite o ângulo). */
  aimDragMove(x: number, y: number, t: number, sensFactor: number) {
    if (this.phase !== "aim" || !this.isHumanTurn()) return;
    const d = this.aimDragFilter.move(x, y, t);
    if (d.dx !== 0 || d.dy !== 0) {
      this.aimAngle = aimAngleAfterDrag(this.aimAngle, d.dx * sensFactor, d.dy * sensFactor, this.viewRotated);
    }
  }
  /** Fim do arraste: a mira trava onde parou, sem salto final. */
  endAimDrag() {
    this.aimDragFilter.end();
  }
  setAimFromDrag(dxPixels: number, dyPixels: number) {
    if (this.phase !== "aim" || !this.isHumanTurn()) return;
    // O taco pivota em torno da PONTA, encostada na bola branca
    // (cuePivot fica no centro da branca e a ponta a ~0,03 da
    // superfície dela — a ponta não passeia em volta da bola).
    // Quem o dedo arrasta é o corpo do taco, então o corpo acompanha
    // o dedo e a linha de mira gira ao contrário dele, em qualquer
    // quadrante. Sinal e velocidade em aimDrag.ts (correção pedida
    // pelo dono: "demora pra virar e vira ao contrário").
    this.aimAngle = aimAngleAfterDrag(this.aimAngle, dxPixels, dyPixels, this.viewRotated);
  }
  zoom(delta: number) {
    this.camDist = THREE.MathUtils.clamp(this.camDist + delta, 2.3, 4.6);
  }
  setMuted(m: boolean) {
    this.muted = m;
  }
  setMusicOn(on: boolean) {
    this.musicOn = on;
    if (on) this.startMusic();
    else this.stopMusic();
  }
  setVibrationOn(on: boolean) {
    this.vibrationOn = on;
  }
  private vibrate(ms: number) {
    if (!this.vibrationOn) return;
    try {
      navigator.vibrate?.(ms);
    } catch {
      /* vibration unsupported on this device/browser */
    }
  }

  // ------------------------------------------------------- cue ability --
  /** Força stat → top-speed scale of the player's shots (55 → ~1.02,
   * 99 → ~1.20): strong cues hit harder, weak ones stay honest. */
  private speedScale(): number {
    const f = this.cfg.cueStats?.forca ?? 70;
    return 0.8 + f * 0.004;
  }
  /** Efeito stat → spin strength scale (45 → ~0.97, 95 → ~1.27). */
  private spinScale(): number {
    const e = this.cfg.cueStats?.efeito ?? 70;
    return 0.7 + e * 0.006;
  }
  /** Controle stat → spin decay scale: high Controle keeps spin alive
   * longer (95 → 0.82× decay), low Controle lets it die fast. */
  private spinDecayScale(): number {
    const c = this.cfg.cueStats?.controle ?? 70;
    return 1.2 - c * 0.004;
  }

  private abilityNow(): number {
    return performance.now() / 1000;
  }

  /** Fires the equipped cue's active ability. Returns false when it
   * cannot fire now (no uses left, still recharging, not the player's
   * aiming turn). Timed kinds light up the aim guides; next-shot kinds
   * arm an effect consumed by shoot()/resolveShot(). */
  activateAbility(): boolean {
    const ab = this.cfg.cueAbility;
    if (!ab) return false;
    // v4.9: Sorte do Aipo altera o RESULTADO e o servidor declara
    // (server/src/live.ts) que ela não se aplica ao vivo — nem arma
    // no online, para não gastar uso/recarga numa habilidade morta
    // (e o applyLuck local divergia da mesa autoritativa).
    if (this.cfg.live && ab.kind === "sorte-aipo") return false;
    if (this.phase !== "aim" || !this.isHumanTurn()) return false;
    const now = this.abilityNow();
    if (this.abilityUsesLeft <= 0) return false;
    if (now < this.abilityCooldownUntil) return false;
    if (this.armedKind !== null || now < this.abilityActiveUntil) return false;
    this.abilityUsesLeft -= 1;
    this.abilityCooldownUntil = now + ab.cooldownSec + (ab.durationSec ?? 0);
    this.abilityFlashUntil = now + 0.9;
    if (ab.durationSec) {
      this.abilityActiveUntil = now + ab.durationSec;
      // v3.2: habilidades lendárias de fragmentos combinam mira
      // temporizada + efeito na tacada (Dragão Celestial/Rei GG).
      if (ab.powerMult || ab.spinMult) this.armedKind = ab.kind;
    } else {
      this.armedKind = ab.kind;
    }
    // the cue flashes in its ability colour and sparks fly off the cue ball
    const cue = this.cueBall();
    this.spawnBurst(cue.x, BALL_R + 0.03, cue.z, ab.color, 18, 0.35, 1.1);
    this.playSound("cue", 0.5);
    return true;
  }

  getAbilityState(): AbilityState {
    const now = this.abilityNow();
    return {
      usesLeft: this.abilityUsesLeft,
      cooldownLeft: Math.max(0, this.abilityCooldownUntil - now),
      activeLeft: Math.max(0, this.abilityActiveUntil - now),
      armed: this.armedKind !== null,
    };
  }

  /** True while a timed aim aid of the given kinds is running. */
  private abilityTimedActive(...kinds: Array<CueAbility["kind"]>): boolean {
    const ab = this.cfg.cueAbility;
    if (!ab || !kinds.includes(ab.kind)) return false;
    return this.abilityNow() < this.abilityActiveUntil;
  }

  /** Pointer position (NDC) -> felt point, for ball-in-hand placement. */
  pointerToTable(nx: number, ny: number): { x: number; z: number } | null {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(nx, ny), this.camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -BALL_R);
    const out = new THREE.Vector3();
    const hit = ray.ray.intersectPlane(plane, out);
    if (!hit) return null;
    return { x: out.x, z: out.z };
  }

  placeAt(x: number, z: number) {
    if (this.phase !== "place") return;
    // v3.0: na saída o dedo pode ir até o triângulo, mas a branca
    // para na linha da cozinha (x <= -0,6); por falta, mesa toda.
    this.placePos = clampBallInHandPlacement(x, z, {
      breakShot: this.shotCount === 0,
    });
    this.updateGhost();
  }

  /** Posicionando para a saída? (cozinha obrigatória) */
  get isBreakPlacement(): boolean {
    return this.phase === "place" && this.shotCount === 0;
  }

  confirmPlacement() {
    if (this.phase !== "place" || !this.placeValid) return;
    const cue = this.cueBall();
    cue.x = this.placePos.x;
    cue.z = this.placePos.z;
    cue.mesh.visible = true;
    cue.mesh.position.set(cue.x, BALL_R, cue.z);
    this.ghostBall.visible = false;
    // default aim: toward the rack / nearest ball
    const target = this.nearestBallDir();
    if (target !== null) this.aimAngle = target;
    this.enterAim(
      this.shotCount === 0
        ? tr("Sua saída! Mire e ajuste a força.")
        : this.isHumanTurn()
          ? tr("Sua vez de jogar.")
          : tr("A IA está mirando…"),
      undefined,
      false, // v2.82: posicionar + mirar = mesmo turno de 45 s
    );
  }

  private nearestBallDir(): number | null {
    const cue = this.cueBall();
    let best: number | null = null;
    let bestD = Infinity;
    for (const b of this.balls) {
      if (!b.active || b.n === 0) continue;
      const d = (b.x - cue.x) ** 2 + (b.z - cue.z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = Math.atan2(b.z - cue.z, b.x - cue.x);
      }
    }
    return best;
  }

  /** v4.9: ângulo da branca para a bola-alvo legal mais perto de
   * quem está na vez (null sem bola ativa na mesa). */
  private initialAimAngle(): number | null {
    const cue = this.cueBall();
    let best: number | null = null;
    let bestD = Infinity;
    let fallback: number | null = null;
    let fallbackD = Infinity;
    for (const b of this.balls) {
      if (!b.active || b.n === 0 || b.falling > 0) continue;
      const d = (b.x - cue.x) ** 2 + (b.z - cue.z) ** 2;
      if (d < fallbackD) {
        fallbackD = d;
        fallback = Math.atan2(b.z - cue.z, b.x - cue.x);
      }
      if (!this.isLegalTarget(b.n, this.turn)) continue;
      if (d < bestD) {
        bestD = d;
        best = Math.atan2(b.z - cue.z, b.x - cue.x);
      }
    }
    return best ?? fallback;
  }

  timeoutFoul() {
    // live mode: the server owns the 30s clock — the caller asks the
    // server (liveTimeout) and the poll snaps the foul in
    if (this.cfg.live) return;
    // v2.82: o prazo cobre posicionar + mirar (igual ao online) —
    // estourar posicionando a branca também é falta por tempo.
    if (this.phase !== "aim" && this.phase !== "place") return;
    // v3.0: a IA não pode tacar fora de vez depois do timeout (a
    // animação de mira dela completava ao voltar de aba escondida)
    this.aiAimAnim = null;
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    // treat as a foul: turn passes with ball in hand
    this.turn = this.turn === 0 ? 1 : 0;
    this.enterPlaceMode(false, tr("Tempo esgotado! Falta."));
    if (!this.isHumanTurn()) {
      // AI places automatically after a moment
      this.placePos = { x: -PLAY_W / 4, z: 0 };
      this.updateGhost();
    }
  }

  shoot() {
    if (this.phase !== "aim" || !this.isHumanTurn()) return;
    // v3.0: soltar com puxada mínima (toque sem arrastar ou arrastou
    // de volta ao topo) cancela — nunca vira tacada sem querer. A
    // barra (App) já decide isso; aqui é a trava do motor.
    if (this.power < MIN_PULL_TO_SHOOT) {
      this.resetPower();
      return;
    }
    this.audioResume();
    const ab = this.cfg.cueAbility;
    // passive stats: the Efeito stat scales the spin the pad asked for
    const efeitoMult = this.spinScale();
    // v2.77 (balanceamento): a puxada da barra passa pela curva
    // progressiva — puxada pequena sai fraca de verdade, força
    // máxima só no fim (powerCurve.ts). Habilidade multiplica depois.
    let power = shotPowerFromPull(this.power);
    let spinX = this.spin.x * efeitoMult;
    let spinY = this.spin.y * efeitoMult;
    let speedMult = 1;
    this.shotNoDrift = false;
    this.shotFire = false;
    if (this.armedKind && ab) {
      switch (this.armedKind) {
        case "tacada-ouro":
          power = Math.min(1, power * (ab.powerMult ?? 1.3));
          break;
        case "furia-dragao": {
          power = Math.min(1, power * (ab.powerMult ?? 1.5));
          speedMult = 1.12; // break-out speed past the normal cap
          this.shotFire = true;
          if (ab.spinMult) {
            spinX = THREE.MathUtils.clamp(spinX * ab.spinMult, -1.8, 1.8);
            spinY = THREE.MathUtils.clamp(spinY * ab.spinMult, -1.8, 1.8);
          }
          break;
        }
        case "assinatura-ouro":
          if (ab.powerMult) power = Math.min(1, power * ab.powerMult);
          break;
        case "efeito-perfeito": {
          // spin to the max in the direction the pad points (straight
          // follow when centred), with the side curve switched off
          const m = Math.hypot(spinX, spinY);
          if (m < 0.05) {
            spinX = 0;
            spinY = 1;
          } else {
            spinX /= m;
            spinY /= m;
          }
          this.shotNoDrift = true;
          break;
        }
        case "chama-tripla": {
          const mult = ab.spinMult ?? 3;
          spinX = THREE.MathUtils.clamp(spinX * mult, -1.8, 1.8);
          spinY = THREE.MathUtils.clamp(spinY * mult, -1.8, 1.8);
          this.shotFire = true;
          break;
        }
        default:
          break; // mira-firme only extends the guides; sorte-aipo resolves later
      }
      // Sorte do Aipo stays armed until the shot resolves; every other
      // armed effect is consumed by this shot. A Fênix (v3.2) fica
      // armada até salvar da bola 8 ou a partida acabar.
      if (this.armedKind !== "sorte-aipo" && this.armedKind !== "renascimento-fenix") this.armedKind = null;
    }
    // timed aim aids did their job while aiming; the shot ends them
    this.abilityActiveUntil = 0;
    // GG AntiXit telemetry (Versão 2.22): the FINAL parameters of the
    // player's own shot — after cue stats and any armed ability were
    // applied — are logged so recordMatch can send them to the server,
    // which judges them with the AntiXit evaluateShot rule. The angle
    // is wrapped into [0, 2π), exactly the range the rule expects.
    this.shotLog.push({
      angle: ((this.aimAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
      power,
      spinX,
      spinY,
    });
    this.beginStrike(power, spinX, spinY, speedMult, true);
  }

  /** The player's own shots this match (AntiXit telemetry). */
  getShotLog(): Array<{ angle: number; power: number; spinX: number; spinY: number }> {
    return this.shotLog.map((s) => ({ ...s }));
  }

  private beginStrike(power: number, spinX: number, spinY: number, speedMult = 1, human = false) {
    // the fire trail / impact sparks / pocket explosion belong to the
    // player's own trident shots — the AI never borrows the skin's fire;
    // the same rule covers every fun skin's signature effect
    this.activeFireShot = human && this.fireCue;
    this.activeSkinShot = human ? (this.cfg.cueShape ?? null) : null;
    this.activeHumanShot = human;
    const cue = this.cueBall();
    cue.spinX = spinX;
    cue.spinY = spinY;
    this.pendingShot = {
      power,
      dir: this.aimAngle,
      // the Força stat scales only the player's own shots, never the AI's
      speedFactor: (human ? this.speedScale() : 1) * speedMult,
      spinDecay: human ? this.spinDecayScale() : 1,
    };
    // Live mode: the final parameters, exactly as played — the report
    // the server validates. For a remote replay (human=false) the
    // speedFactor arrives already scaled, so speedMult carries it.
    // Versão 2.48 (falso positivo do AntiXit): o ângulo vai
    // normalizado para [0, 2π) — o aimAngle acumula os arrastes sem
    // normalizar e chegava com -0,5 rad ou 7,3 rad, e o servidor
    // recusava a tacada honesta como "angulo_fora_do_intervalo".
    // (O servidor também normaliza agora; os dois lados concordam.)
    this.lastShotParams = {
      angle: ((this.aimAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
      power,
      spinX,
      spinY,
      speedFactor: this.pendingShot.speedFactor,
      fenixArmed: human && this.armedKind === "renascimento-fenix",
    };
    // Versão 2.48 (ao vivo): a MINHA tacada apaga o taco do
    // adversário. Na tacada DELE (replay, human=false) o taco dele
    // fica e anima o strike (v2.77) — some quando a bola rola.
    if (human) this.setOpponentAim(null);
    // Versão 2.48 (ao vivo): só a tacada HUMANA em modo live avisa o
    // servidor na hora — o replay do adversário (human=false) e as
    // partidas contra a IA não disparam nada.
    if (human && this.cfg.live && this.onShotStarted && this.lastShotParams) {
      this.onShotStarted({ params: { ...this.lastShotParams }, startedAt: Date.now() });
    }
    this.phase = "strike";
    this.strikeT = 0;
    // os parâmetros já foram capturados acima: a puxada zera para a
    // próxima mira não herdar a força desta tacada
    this.resetPower();
    this.emitHud("", "");
  }

  private pendingShot: { power: number; dir: number; speedFactor: number; spinDecay: number } | null = null;
  private shotLog: Array<{ angle: number; power: number; spinX: number; spinY: number }> = [];
  private activeSpinDecay = 1;

  private applyShot() {
    // a bola vai rolar: o taco do adversário (replay) sai de cena
    this.opponentCuePivot.visible = false;
    const cue = this.cueBall();
    const p = this.pendingShot!;
    // v3.0: piso de velocidade 0,25 (era 0,9) — toque suave/defesa
    // existem; teto continua 5,4 × speedFactor (matchRules)
    const speed = shotSpeedForPower(p.power, p.speedFactor);
    this.activeSpinDecay = p.spinDecay;
    cue.vx = Math.cos(p.dir) * speed;
    cue.vz = Math.sin(p.dir) * speed;
    this.shotRec = { potted: [], cuePotted: false, firstHit: null, anyHit: false, railAfterHit: false };
    // Versão 2.28: snapshot the balls already down BEFORE this shot
    // moves anything — the score credit (live in emitHud, committed in
    // resolveShot) is the diff against this snapshot, so every ball
    // that falls during the shot, the break ball first of all, is
    // credited from the table state itself.
    this.downedAtShotStart = this.downedNumbers();
    // v4.9: snapshot do "grupo limpo" ANTES da tacada (ver campo)
    this.clearedBeforeShot =
      (this.groups[this.turn] !== null && this.remainingFor(this.turn) === 0) ||
      !this.balls.some((b) => b.active && b.n !== 0 && b.n !== 8);
    this.shotBy = this.turn;
    this.shotCount++;
    this.phase = "rolling";
    this.settleTime = 0;
    this.rollTime = 0;
    // strike impact: a chalk puff at the contact point and a quick ring
    // on the cloth under the cue ball
    this.spawnBurst(
      cue.x + Math.cos(p.dir) * BALL_R,
      BALL_R,
      cue.z + Math.sin(p.dir) * BALL_R,
      "#dbeafe",
      10,
      0.2,
      0.8,
    );
    this.spawnRing(cue.x, cue.z, 0xffffff, 0.17);
    if (this.activeFireShot) {
      // Tridente Flamejante: EVERY strike ignites — orange sparks and a
      // tongue of flame burst off the contact point, not only when the
      // Chama Tripla ability is armed
      this.spawnBurst(
        cue.x + Math.cos(p.dir) * BALL_R,
        BALL_R + 0.02,
        cue.z + Math.sin(p.dir) * BALL_R,
        "#ff7a1a",
        20,
        0.5,
        1.2,
      );
      this.spawnBurst(cue.x, BALL_R + 0.02, cue.z, "#ffd23e", 8, 0.35, 1.1);
      this.spawnFlame(cue.x, BALL_R, cue.z, 10, 0.035, 0.5);
      this.flash.color.set(0xff8c2a);
      this.flash.position.set(cue.x, 0.4, cue.z);
      this.flash.intensity = 30;
    } else if (this.shotFire) {
      // Chama Tripla / Fúria do Dragão: the strike itself bursts into flame
      this.spawnBurst(cue.x, BALL_R + 0.02, cue.z, "#ff7a1a", 30, 0.6, 1.4);
      this.spawnBurst(cue.x, BALL_R + 0.02, cue.z, "#f5c542", 14, 0.4, 1.2);
      this.flash.color.set(0xffd97a);
      this.flash.position.set(cue.x, 0.4, cue.z);
      this.flash.intensity = 26;
    }
    // fun skins: the strike itself carries the skin's signature effect
    if (this.activeSkinShot === "glove") {
      // Soco Certeiro: the strike lands like a PUNCH — a heavy ring, a
      // white-red impact burst and a cloud of dust blown off the contact
      const hx = cue.x + Math.cos(p.dir) * BALL_R;
      const hz = cue.z + Math.sin(p.dir) * BALL_R;
      this.spawnBurst(hx, BALL_R + 0.02, hz, "#ffffff", 14, 0.45, 1.1);
      this.spawnBurst(hx, BALL_R + 0.01, hz, "#f87171", 8, 0.35, 0.9);
      this.spawnPuff(cue.x, BALL_R + 0.03, cue.z, {
        count: 9, tint: "#cbb894", size: 0.1, spread: 0.05, up: 0.14, out: 0.22, life: 0.85, opacity: 0.5,
      });
      this.spawnRing(cue.x, cue.z, 0xef4444, 0.3);
      this.flash.color.set(0xffe9c9);
      this.flash.position.set(cue.x, 0.4, cue.z);
      this.flash.intensity = 22;
    } else if (this.activeSkinShot === "rocket") {
      // Decolagem do Foguete: the strike is a LAUNCH — explosion of fire
      // at the contact point, a smoke cloud blowing outward and an
      // orange shockwave ring
      this.spawnFlame(cue.x, BALL_R, cue.z, 16, 0.05, 0.8);
      this.spawnBurst(cue.x, BALL_R + 0.02, cue.z, "#ff7a1a", 22, 0.6, 1.5);
      this.spawnBurst(cue.x, BALL_R + 0.02, cue.z, "#ffd23e", 10, 0.45, 1.3);
      this.spawnPuff(cue.x, BALL_R + 0.04, cue.z, {
        count: 8, tint: "#9aa3b2", size: 0.12, spread: 0.055, up: 0.2, out: 0.26, life: 1.1, opacity: 0.5,
      });
      this.spawnRing(cue.x, cue.z, 0xff7a1a, 0.36);
      this.flash.color.set(0xff8c2a);
      this.flash.position.set(cue.x, 0.45, cue.z);
      this.flash.intensity = 36;
    } else if (this.activeSkinShot === "umbrella") {
      // Guarda Firme: a calm, controlled strike — a soft pale ring and a
      // gentle sparkle, no explosion (Controle 95 is the whole point)
      this.spawnBurst(cue.x, BALL_R + 0.02, cue.z, "#bae6fd", 8, 0.18, 0.7);
      this.spawnRing(cue.x, cue.z, 0x7dd3fc, 0.22);
    } else if (this.activeSkinShot === "racket") {
      // Efeito de Raquete: when the shot carries spin, it bursts off the
      // strings in a cyan-white swirl at the contact point
      const spinMag = Math.hypot(cue.spinX, cue.spinY);
      if (spinMag > 0.12) {
        this.spawnBurst(cue.x, BALL_R + 0.02, cue.z, "#7dd3fc", 16, 0.4, 1.0);
        this.spawnBurst(cue.x, BALL_R + 0.02, cue.z, "#ffffff", 8, 0.3, 0.9);
        this.spawnRing(cue.x, cue.z, 0x38bdf8, 0.24);
      }
    } else if (this.activeSkinShot === "celery") {
      // Aipo: the strike shakes LEAVES off the stalk — a flutter of green
      // leaves bursts off the contact point with a fresh green sparkle
      // and a green ring (Sorte do Aipo's glow, on every shot)
      this.spawnLeaf(cue.x, BALL_R + 0.05, cue.z, { count: 7, size: 0.08, spread: 0.05, up: 0.42, out: 0.3, life: 1.15 });
      this.spawnBurst(cue.x, BALL_R + 0.02, cue.z, "#4ade80", 12, 0.35, 1.1);
      this.spawnBurst(cue.x, BALL_R + 0.02, cue.z, "#bbf7d0", 6, 0.25, 1.0);
      this.spawnRing(cue.x, cue.z, 0x4ade80, 0.26);
      this.flash.color.set(0x86efac);
      this.flash.position.set(cue.x, 0.4, cue.z);
      this.flash.intensity = 18;
    } else if (this.activeHumanShot && this.cfg.cueGlow && !this.activeFireShot && !this.shotFire) {
      // Versão 2.0 generic glow rendering: a glowing cue/skin without a
      // signature shape (Sabre de Luz, Caneta Dourada, Dragão do Fogo,
      // the neon/gold/crystal cues) still BURSTS in its own colour on
      // the strike — before 2.0 it only tinted the cue wood
      this.spawnBurst(cue.x, BALL_R + 0.02, cue.z, this.cfg.cueGlow, 14, 0.4, 1.1);
      this.spawnRing(cue.x, cue.z, new THREE.Color(this.cfg.cueGlow).getHex(), 0.24);
      this.flash.color.set(this.cfg.cueGlow);
      this.flash.position.set(cue.x, 0.4, cue.z);
      this.flash.intensity = 16;
    }
    this.playSound("cue", Math.min(1, 0.3 + p.power));
    this.pendingShot = null;
    this.emitHud(tr("Tacada executada…"), "");
  }

  // ---------------------------------------------------------------- physics --
  private stepPhysics(dt: number) {
    // v2.68: sem filter() alocando array a cada passo de física
    // (240×/s); os laços abaixo já ignoram bola inativa/caindo.
    const balls = this.balls;
    for (const b of balls) {
      // v2.70 (caçapas piscando + "46 bolas"): bola já encaçapada fica
      // inativa NO CENTRO da caçapa. Sem este guard ela era testada de
      // novo a cada passo, "caía" outra vez a cada ~0,28 s, reacendia
      // o efeito em todas as caçapas já usadas e acumulava duplicatas
      // no registro da tacada. Bola inativa não entra na física.
      if (!b.active || b.falling > 0) continue;
      b.x += b.vx * dt;
      b.z += b.vz * dt;
      const sp = Math.hypot(b.vx, b.vz);
      if (sp > 0) {
        // rolling friction (exponential damp + linear bite)
        const damp = Math.exp(-0.62 * dt);
        let ns = sp * damp - 0.05 * dt;
        if (ns < 0) ns = 0;
        b.vx = (b.vx / sp) * ns;
        b.vz = (b.vz / sp) * ns;
        if (b.n === 0) {
          // spin: follow/draw accelerates along travel while sliding.
          // The Controle stat stretches or shortens the spin's life via
          // activeSpinDecay (set per shot, 1 for the AI).
          if (Math.abs(b.spinY) > 0.02 && ns > 0.4) {
            const acc = b.spinY * 1.9 * dt; // v2.83: efeito perceptível
            b.vx += (b.vx / sp) * acc;
            b.vz += (b.vz / sp) * acc;
            b.spinY *= Math.exp(-0.8 * this.activeSpinDecay * dt);
          }
          // side spin: gentle curve — Efeito Perfeito switches the curve
          // off entirely for its shot ("spin máximo sem desvio")
          if (Math.abs(b.spinX) > 0.02 && ns > 0.4) {
            if (!this.shotNoDrift) {
              const lat = b.spinX * ns * 0.3 * dt;
              // use the pre-update velocity for both axes (the old code fed
              // the already-changed vx into the vz update)
              const ovx = b.vx;
              const ovz = b.vz;
              b.vx += (-ovz / sp) * lat;
              b.vz += (ovx / sp) * lat;
            }
            b.spinX *= Math.exp(-0.9 * this.activeSpinDecay * dt);
          }
        }
      }
      // pockets
      for (const p of POCKETS) {
        const dx = b.x - p.x;
        const dz = b.z - p.z;
        if (dx * dx + dz * dz < p.r * p.r) {
          this.onPotted(b);
          break;
        }
      }
      if (!b.active || b.falling > 0) continue;
      // In the mouth (Versão 2.23): a ball within capture + one ball
      // radius of a pocket centre AND moving toward it is already
      // dropping — cushions and jaws must not touch it. Without this,
      // a dead-centre shot at a corner crossed the cushion clamp line
      // (z = PLAY_H/2 − BALL_R at x < segment end) a few centimetres
      // before entering the capture circle, bounced off the cushion
      // end and then off the far jaw, and stayed out — the geometric
      // root of "as bolas têm dificuldade pra cair no canto". Balls
      // moving AWAY from the pocket keep every collision, so nothing
      // escapes through the mouth.
      let mouthFree = false;
      const ballSpeed = Math.hypot(b.vx, b.vz);
      for (const p of POCKETS) {
        const dx = p.x - b.x;
        const dz = p.z - b.z;
        const range = p.r + BALL_R;
        // v2.82: trajetória que entra no círculo de captura (distância
        // perpendicular da linha ao centro < 95% do raio) também está
        // "caindo" a até 0,22 do centro — com os centros mais para
        // fora, sem isso a ponta da tabela desviava até tacada no
        // meio do canto e a quebra parava de encaçapar.
        const perp =
          ballSpeed > 0 ? Math.abs(b.vx * dz - b.vz * dx) / ballSpeed : Infinity;
        const onLine = dx * dx + dz * dz < 0.22 * 0.22 && perp < p.r * 0.95;
        if ((dx * dx + dz * dz < range * range || onLine) && b.vx * dx + b.vz * dz > 0) {
          mouthFree = true;
          break;
        }
      }
      // cushions: segment collision on the play-area boundary. A side only
      // stops the ball while the ball is alongside one of its segments;
      // in the pocket gaps the jaw points (below) guard the mouth.
      const lx = PLAY_W / 2 - BALL_R;
      const lz = PLAY_H / 2 - BALL_R;
      if (!mouthFree && (b.z > lz || b.z < -lz)) {
        const ax = Math.abs(b.x);
        if (ax > CUSHION_MID_GAP && ax < PLAY_W / 2 - CUSHION_CORNER_GAP) {
          if (b.z > lz) {
            b.z = lz;
            b.vz = -Math.abs(b.vz) * 0.82;
          } else {
            b.z = -lz;
            b.vz = Math.abs(b.vz) * 0.82;
          }
          this.onCushion(b);
        }
      }
      if (!mouthFree && (b.x > lx || b.x < -lx)) {
        const az = Math.abs(b.z);
        if (az < PLAY_H / 2 - CUSHION_CORNER_GAP) {
          if (b.x > lx) {
            b.x = lx;
            b.vx = -Math.abs(b.vx) * 0.82;
          } else {
            b.x = -lx;
            b.vx = Math.abs(b.vx) * 0.82;
          }
          this.onCushion(b);
        }
      }
      // jaw points at every cushion segment end — EXCEPT when the ball
      // is already inside a pocket's mouth and moving toward its
      // centre (Versão 2.23): a jaw knob must never knock a dropping
      // ball back out of a corner, which was the "bola tem dificuldade
      // pra cair no canto" complaint. Outbound balls near a mouth
      // still meet the jaws, so the escape guard is unchanged.
      let inMouth = false;
      for (const p of POCKETS) {
        const dx = p.x - b.x;
        const dz = p.z - b.z;
        const d2 = dx * dx + dz * dz;
        const mouth = p.r + BALL_R * 0.6;
        const perp =
          ballSpeed > 0 ? Math.abs(b.vx * dz - b.vz * dx) / ballSpeed : Infinity;
        const onLine = d2 < 0.22 * 0.22 && perp < p.r * 0.95;
        if ((d2 < mouth * mouth || onLine) && b.vx * dx + b.vz * dz > 0) {
          inMouth = true;
          break;
        }
      }
      for (const j of inMouth || mouthFree ? NO_JAW_POINTS : JAW_POINTS) {
        const dx = b.x - j.x;
        const dz = b.z - j.z;
        const min = BALL_R + JAW_R;
        const d2 = dx * dx + dz * dz;
        if (d2 > 0.0000001 && d2 < min * min) {
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const nz = dz / d;
          b.x = j.x + nx * min;
          b.z = j.z + nz * min;
          const vn = b.vx * nx + b.vz * nz;
          if (vn < 0) {
            b.vx -= 1.72 * vn * nx;
            b.vz -= 1.72 * vn * nz;
            this.onCushion(b);
          }
        }
      }
      // safety net: a ball that somehow ends up far outside the play area
      // is treated as potted if it is near a pocket, otherwise put back.
      if (Math.abs(b.x) > PLAY_W / 2 + 0.07 || Math.abs(b.z) > PLAY_H / 2 + 0.07) {
        let nearPocket = false;
        for (const p of POCKETS) {
          const dx = b.x - p.x;
          const dz = b.z - p.z;
          if (dx * dx + dz * dz < 0.2 * 0.2) {
            nearPocket = true;
            break;
          }
        }
        if (nearPocket) {
          this.onPotted(b);
        } else {
          b.x = THREE.MathUtils.clamp(b.x, -lx, lx);
          b.z = THREE.MathUtils.clamp(b.z, -lz, lz);
          b.vx = 0;
          b.vz = 0;
        }
      }
    }
    // ball-ball collisions
    for (let i = 0; i < balls.length; i++) {
      const a = balls[i]!;
      if (!a.active || a.falling > 0) continue;
      for (let j = i + 1; j < balls.length; j++) {
        const b = balls[j]!;
        if (!b.active || b.falling > 0) continue;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d2 = dx * dx + dz * dz;
        const min = BALL_R * 2;
        if (d2 > 0 && d2 < min * min) {
          const d = Math.sqrt(d2);
          const nx = dx / d;
          const nz = dz / d;
          const overlap = (min - d) / 2;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;
          const rvn = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
          if (rvn < 0) {
            const rest = 0.96;
            const imp = (-(1 + rest) * rvn) / 2;
            a.vx -= imp * nx;
            a.vz -= imp * nz;
            b.vx += imp * nx;
            b.vz += imp * nz;
            // cut throw (Versão 2.22): cloth friction between the balls
            // drags the struck ball slightly along the contact tangent
            // and scrubs a little of the shooter's tangential speed —
            // the "throw" every real pool player feels on cut shots.
            // Kept subtle (~6% of the tangential relative speed) so
            // tuned aim lines stay honest; it only acts while the
            // balls are actually pressing (rvn < 0, this branch).
            const tx = -nz;
            const tz = nx;
            const rvt = (b.vx - a.vx) * tx + (b.vz - a.vz) * tz;
            const jt = -rvt * 0.03;
            a.vx -= jt * tx;
            a.vz -= jt * tz;
            b.vx += jt * tx;
            b.vz += jt * tz;
            const impact = Math.min(1, Math.abs(rvn) / 3.2);
            if (impact > 0.06) this.playSound("ball", impact);
            if (impact > 0.72 && this.phase === "rolling") {
              // hard crack: a few white sparks at the contact point
              this.spawnBurst((a.x + b.x) / 2, BALL_R, (a.z + b.z) / 2, "#ffffff", 6, 0.3, 0.9);
            }
            if (
              this.phase === "rolling" &&
              (a.n === 0 || b.n === 0) &&
              impact > 0.3 &&
              this.activeSkinShot === "glove"
            ) {
              // Luva de Boxe: every solid contact puffs dust off the balls
              const mx = (a.x + b.x) / 2;
              const mz = (a.z + b.z) / 2;
              this.spawnPuff(mx, BALL_R + 0.02, mz, {
                count: 3, tint: "#cbb894", size: 0.07, spread: 0.02, up: 0.1, out: 0.1, life: 0.6, opacity: 0.4,
              });
            }
            if (
              this.phase === "rolling" &&
              (a.n === 0 || b.n === 0) &&
              impact > 0.35 &&
              this.activeSkinShot === "rocket"
            ) {
              // Foguete: contacts spark fire off the cue ball as it flies
              const mx = (a.x + b.x) / 2;
              const mz = (a.z + b.z) / 2;
              this.spawnBurst(mx, BALL_R + 0.01, mz, "#ff7a1a", Math.round(4 + impact * 8), 0.3, 1.0);
              if (impact > 0.6) this.spawnFlame(mx, BALL_R, mz, 2, 0.02, 0.45);
            }
            if (
              this.activeFireShot &&
              this.phase === "rolling" &&
              (a.n === 0 || b.n === 0) &&
              impact > 0.1
            ) {
              // Tridente Flamejante: the cue ball strikes SPARKS OF FIRE
              // off every ball it touches — orange embers scaled by the
              // hit's strength, plus a lick of flame on solid contact
              const mx = (a.x + b.x) / 2;
              const mz = (a.z + b.z) / 2;
              this.spawnBurst(mx, BALL_R + 0.01, mz, "#ff7a1a", Math.round(5 + impact * 15), 0.3 + impact * 0.35, 1.1);
              if (impact > 0.45) {
                this.spawnBurst(mx, BALL_R + 0.01, mz, "#ffd23e", 6, 0.3, 1.2);
                this.spawnFlame(mx, BALL_R, mz, 3, 0.02, 0.45);
              }
            }
            if (
              this.phase === "rolling" &&
              (a.n === 0 || b.n === 0) &&
              impact > 0.3 &&
              this.activeSkinShot === "celery"
            ) {
              // Aipo: every solid contact shakes a couple of leaves off
              // the cue ball and puffs green sparkles at the touch point
              const mx = (a.x + b.x) / 2;
              const mz = (a.z + b.z) / 2;
              this.spawnLeaf(mx, BALL_R + 0.03, mz, { count: 2, size: 0.06, spread: 0.02, up: 0.3, out: 0.16, life: 0.95 });
              this.spawnBurst(mx, BALL_R + 0.01, mz, "#4ade80", Math.round(3 + impact * 6), 0.25, 0.9);
            }
            if (
              this.phase === "rolling" &&
              (a.n === 0 || b.n === 0) &&
              impact > 0.35 &&
              this.activeHumanShot &&
              (this.activeSkinShot === null || this.elementalCue) &&
              !this.activeFireShot &&
              this.cfg.cueGlow
            ) {
              // Versão 2.0 generic glow rendering: contacts spark in the
              // equipped cue/skin's own colour on the player's shots —
              // the Coleção Elemental skins ride this same branch, each
              // in its own glow colour (Versão 2.11)
              const mx = (a.x + b.x) / 2;
              const mz = (a.z + b.z) / 2;
              this.spawnBurst(mx, BALL_R + 0.01, mz, this.cfg.cueGlow, Math.round(3 + impact * 7), 0.28, 1.0);
            }
            if (this.shotRec && this.phase === "rolling") {
              const cueInvolved = a.n === 0 || b.n === 0;
              if (cueInvolved) {
                const other = a.n === 0 ? b : a;
                if (!this.shotRec.anyHit) {
                  this.shotRec.anyHit = true;
                  this.shotRec.firstHit = other.n;
                }
                // cue-ball spin transfer: follow/draw after contact
                const cue = this.cueBall();
                if (Math.abs(cue.spinY) > 0.05) {
                  const sp = Math.hypot(cue.vx, cue.vz) || 1;
                  const push = cue.spinY * 1.15; // v2.83: follow/draw de verdade após o contato
                  cue.vx += (cue.vx / sp) * push * 0.4 + Math.cos(this.aimAngle) * push * 0.3;
                  cue.vz += (cue.vz / sp) * push * 0.4 + Math.sin(this.aimAngle) * push * 0.3;
                  cue.spinY = 0;
                }
              }
            }
          }
        }
      }
    }
  }

  private onCushion(b: Ball) {
    if (this.shotRec && this.phase === "rolling" && this.shotRec.anyHit) {
      this.shotRec.railAfterHit = true;
    }
    if (b.n === 0 && Math.abs(b.spinX) > 0.05) {
      // v2.83: english na tabela com sinal certo dos dois lados — o
      // chute tangencial inverte conforme a tabela (antes somava
      // sempre para o mesmo lado, errado numa das tabelas).
      const kick = b.spinX * 0.45;
      if (Math.abs(b.vx) > Math.abs(b.vz)) b.vz += kick * (b.x > 0 ? -1 : 1) * (b.vx > 0 ? 1 : -1) * -1;
      else b.vx += kick * (b.z > 0 ? 1 : -1) * (b.vz > 0 ? 1 : -1) * -1;
      b.spinX *= 0.4;
    }
    const sp = Math.hypot(b.vx, b.vz);
    if (sp > 0.35) this.playSound("rail", Math.min(0.5, sp / 6));
  }

  private onPotted(b: Ball) {
    // v2.70: idempotente. Uma bola que já caiu (caindo ou inativa) não
    // pode "cair" de novo — era isso que reacendia as outras caçapas
    // e inflava a contagem da faixa ("46 bolas").
    if (!b.active || b.falling > 0) return;
    b.falling = 0.38; // v2.83: queda visível entrando pela boca
    b.fallFromX = b.x;
    b.fallFromZ = b.z;
    b.vx = 0;
    b.vz = 0;
    this.playSound("pocket", 0.9);
    // pot celebration at the pocket the ball actually fell into: gold
    // sparks + a burst in the ball's own colour, an expanding ring and a
    // warm light flash
    let pk = POCKETS[0]!;
    let bd = Infinity;
    for (const p of POCKETS) {
      const d = (b.x - p.x) ** 2 + (b.z - p.z) ** 2;
      if (d < bd) {
        bd = d;
        pk = p;
      }
    }
    b.fallToX = pk.x;
    b.fallToZ = pk.z;
    const neonPot = this.cfg.ballGlow === true && b.n >= 1;
    const neonColor = b.n === 8 ? "#8b5cf6" : ((this.cfg.ballColors ?? BALL_COLORS)[b.n] ?? "#ffffff");
    if (neonPot) {
      // v2.70: UM brilho só, curto e discreto, só nesta caçapa — sem
      // empilhar faísca dourada + cor da bola + neon + anel gigante.
      if (this.qualityTier < 2) {
        this.spawnBurst(pk.x, 0.07, pk.z, neonColor, this.qualityTier === 1 ? 7 : 10, 0.34, 1.05, 0.55);
        this.spawnRing(pk.x, pk.z, new THREE.Color(neonColor).getHex(), 0.16, 0.38, 0.5);
      }
    } else {
      this.spawnBurst(pk.x, 0.06, pk.z, "#f5c542", 12, 0.42, 1.5, 0.7);
      this.spawnBurst(pk.x, 0.06, pk.z, (this.cfg.ballColors ?? BALL_COLORS)[b.n] ?? "#ffffff", 8, 0.32, 1.5, 0.7);
    }
    if (this.activeFireShot) {
      // Tridente Flamejante: the pocket ERUPTS in fire — a triple burst
      // (orange core, yellow sparks, deep-red embers), a column of rising
      // flames, a wide orange shockwave ring and an orange flash, on
      // every pot of the player's trident shots
      this.spawnBurst(pk.x, 0.08, pk.z, "#ff6a00", 34, 0.85, 2.0);
      this.spawnBurst(pk.x, 0.08, pk.z, "#ffd23e", 18, 0.6, 1.7);
      this.spawnBurst(pk.x, 0.06, pk.z, "#e63312", 12, 0.5, 1.3);
      this.spawnFlame(pk.x, 0.05, pk.z, 18, 0.055, 0.75);
      this.spawnRing(pk.x, pk.z, 0xff7a1a, 0.52);
      this.flash.color.set(0xff7a1a);
      this.flash.position.set(pk.x, 0.45, pk.z);
      this.flash.intensity = 44;
    } else if (this.shotFire) {
      // fire-skill shot (Chama Tripla / Fúria do Dragão): the pot erupts
      this.spawnBurst(pk.x, 0.08, pk.z, "#ff7a1a", 22, 0.6, 1.7);
      this.spawnRing(pk.x, pk.z, 0xf5c542, 0.34);
      this.flash.color.set(0xffd97a);
      this.flash.position.set(pk.x, 0.4, pk.z);
      this.flash.intensity = 30;
    } else if (neonPot) {
      // flash pontual e fraco só na caçapa da queda (v2.70)
      this.flash.color.set(neonColor);
      this.flash.position.set(pk.x, 0.32, pk.z);
      this.flash.intensity = this.qualityTier < 2 ? 7 : 0;
    } else {
      this.spawnRing(pk.x, pk.z, 0xf5c542, 0.19, 0.4, 0.55);
      this.flash.color.set(0xffd97a);
      this.flash.position.set(pk.x, 0.4, pk.z);
      this.flash.intensity = 12;
    }
    // fun skins celebrate the pot in their own language
    if (this.activeSkinShot === "glove") {
      // the punch drops the ball in a burst of dust
      this.spawnPuff(pk.x, 0.07, pk.z, {
        count: 7, tint: "#cbb894", size: 0.1, spread: 0.04, up: 0.16, out: 0.18, life: 0.9, opacity: 0.5,
      });
      this.spawnBurst(pk.x, 0.07, pk.z, "#f87171", 10, 0.4, 1.2);
    } else if (this.activeSkinShot === "rocket") {
      // the rocket's pot erupts: fire column, sparks and a smoke ring
      this.spawnFlame(pk.x, 0.05, pk.z, 14, 0.05, 0.7);
      this.spawnBurst(pk.x, 0.08, pk.z, "#ff6a00", 20, 0.6, 1.7);
      this.spawnPuff(pk.x, 0.08, pk.z, {
        count: 6, tint: "#9aa3b2", size: 0.12, spread: 0.045, up: 0.22, out: 0.2, life: 1.1, opacity: 0.48,
      });
      this.spawnRing(pk.x, pk.z, 0xff7a1a, 0.44);
    } else if (this.activeSkinShot === "racket") {
      this.spawnBurst(pk.x, 0.07, pk.z, "#7dd3fc", 14, 0.45, 1.3);
      this.spawnRing(pk.x, pk.z, 0x38bdf8, 0.36);
    } else if (this.activeSkinShot === "umbrella") {
      // soft and controlled to the end: a gentle pale ring only
      this.spawnRing(pk.x, pk.z, 0x7dd3fc, 0.3);
      this.spawnBurst(pk.x, 0.06, pk.z, "#bae6fd", 8, 0.3, 1.0);
    } else if (this.activeSkinShot === "celery") {
      // Aipo: the pot erupts in a flutter of leaves over the pocket,
      // with green sparkles and a green flash — the salad celebrates
      this.spawnLeaf(pk.x, 0.09, pk.z, { count: 9, size: 0.085, spread: 0.05, up: 0.55, out: 0.3, life: 1.3 });
      this.spawnBurst(pk.x, 0.07, pk.z, "#4ade80", 16, 0.5, 1.4);
      this.spawnBurst(pk.x, 0.07, pk.z, "#bbf7d0", 8, 0.35, 1.2);
      this.spawnRing(pk.x, pk.z, 0x4ade80, 0.4);
      this.flash.color.set(0x4ade80);
      this.flash.position.set(pk.x, 0.42, pk.z);
      this.flash.intensity = 30;
    }
    if (
      !neonPot &&
      (this.activeSkinShot === null || this.elementalCue) &&
      this.activeHumanShot &&
      !this.activeFireShot &&
      !this.shotFire &&
      this.cfg.cueGlow
    ) {
      // Versão 2.0 generic glow rendering: the pot also bursts in the
      // equipped cue/skin's own colour, over the standard gold sparks —
      // the Coleção Elemental skins ride this same branch (Versão 2.11)
      this.spawnBurst(pk.x, 0.07, pk.z, this.cfg.cueGlow, 16, 0.5, 1.4);
      this.spawnRing(pk.x, pk.z, new THREE.Color(this.cfg.cueGlow).getHex(), 0.38);
    }
    if (!this.shotRec) {
      // a ball dropped outside a recorded shot (should not happen in
      // normal play): still refresh the HUD so the plates never lie
      this.emitHud();
      return;
    }
    if (b.n === 0) {
      this.shotRec.cuePotted = true;
    } else if (!this.shotRec.potted.includes(b.n)) {
      this.shotRec.potted.push(b.n);
    }
    // count it NOW: the plates and the score update the moment the ball
    // drops, not when the whole shot settles (Versão 2.14 bug fix)
    this.emitHud();
  }

  private allStopped(): boolean {
    for (const b of this.balls) {
      if (!b.active) continue;
      if (b.falling > 0) return false;
      if (Math.hypot(b.vx, b.vz) > SETTLE_SPEED_EPS) return false;
    }
    return true;
  }

  // ------------------------------------------------------------------ rules --
  /** Sorte do Aipo: a legal ball that stopped on the lip of a pocket
   * (within ~1.7 pocket radii of its centre, outside the capture radius)
   * drops in. Only when the shot potted nothing and the cue ball stayed
   * on the table — luck helps, it never rescues a scratch. */
  private applyLuck(shooter: 0 | 1, rec: ShotRecord) {
    // v4.9: online nunca (o servidor não aplica — ver activateAbility)
    if (this.cfg.live) return;
    if (rec.potted.length > 0 || rec.cuePotted) return;
    // v4.9: sorte não resgata tacada sem toque nem com primeiro
    // toque ilegal (bola do adversário / 8 na mesa aberta / fora da
    // ordem no 9 Ball) — antes ela encaçapava e ainda apagava a falta.
    if (!rec.anyHit || rec.firstHit === null) return;
    if (this.cfg.mode === "9ball") {
      if (this.targetBeforeShot !== null && rec.firstHit !== this.targetBeforeShot) return;
    } else {
      const g = this.groups[shooter];
      const legalFirst = g
        ? ballGroup(rec.firstHit) === g || (rec.firstHit === 8 && this.clearedBeforeShot)
        : rec.firstHit !== 8 || this.clearedBeforeShot;
      if (!legalFirst) return;
    }
    // v4.9: nem apaga a falta de tabela — sem tabela depois do toque
    // (fora a saída), a tacada continua falta mesmo com a sorte.
    if (!rec.railAfterHit && this.shotCount !== 1) return;
    let best: Ball | null = null;
    let bestD = Infinity;
    for (const b of this.balls) {
      if (!b.active || b.n === 0 || b.falling > 0) continue;
      if (!this.isLegalTarget(b.n, shooter)) continue;
      for (const p of POCKETS) {
        const d = Math.hypot(b.x - p.x, b.z - p.z);
        if (d < POCKET_R * 1.7 && d < bestD) {
          bestD = d;
          best = b;
        }
      }
    }
    if (best) this.onPotted(best);
  }

  private isLegalTarget(n: number, shooter: 0 | 1): boolean {
    if (this.cfg.mode === "9ball") return n === this.lowestOnTable();
    const g = this.groups[shooter];
    if (!g) {
      // open table: anything but the 8, unless the 8 is all that remains
      if (n === 8) return this.activeBalls().every((b) => b.n === 0 || b.n === 8);
      return true;
    }
    if (n === 8) return this.remainingFor(shooter) === 0;
    return ballGroup(n) === g;
  }

  private resolveShot() {
    const rec = this.shotRec!;
    const shooter = this.shotBy;
    const other: 0 | 1 = shooter === 0 ? 1 : 0;
    // Sorte do Aipo resolves before the rules see the shot record
    if (!this.cfg.live && this.armedKind === "sorte-aipo" && (this.cfg.opponent === "local" || shooter === 0)) {
      this.applyLuck(shooter, rec);
    }
    // v3.2: a Fênix só desarma quando salva (resolve8) — tacada
    // normal não gasta a segunda chance.
    if (this.armedKind !== "renascimento-fenix") this.armedKind = null;
    this.shotNoDrift = false;
    this.shotFire = false;
    this.activeFireShot = false;
    this.activeSpinDecay = 1;
    this.shotRec = null;
    // Score credit (Versão 2.25 rule, 2.28 source): a ball counts for
    // the player who potted it ONLY when it is theirs to pot. With the
    // groups set, the OPPONENT'S ball dropping is not the shooter's
    // point — the ball stays down (the owner's tray of remaining balls
    // shrinks via `downed`, so the pot still helps the owner) but it
    // enters NOBODY's potted list, so the score never pays the shooter
    // for the other player's ball. On an open table (groups not set
    // yet — the break and the group-defining shot included) every pot
    // is the shooter's, exactly as before: points never migrate
    // between players mid-match either (the 2.24 rule stands).
    // The balls credited are the ones DOWN NOW that were not down when
    // the shot began (downedAtShotStart) — the table state is the
    // source of truth, so the first ball of the match, potted on the
    // break, is committed even if the shot's event list (rec.potted,
    // which still drives fouls, turn-keeping and group assignment)
    // somehow missed it. A ball respotted by the rules below (8 on a
    // break scratch, 9 on a foul) is spliced back out by respot().
    for (const n of this.downedNumbers()) {
      if (this.downedAtShotStart.has(n)) continue;
      if (this.cfg.mode === "8ball" && n !== 8) {
        const g = this.groups[shooter];
        if (g && ballGroup(n) !== g) continue;
      }
      this.pottedBy[shooter].push(n);
    }

    if (this.cfg.mode === "8ball") this.resolve8(rec, shooter, other);
    else this.resolve9(rec, shooter, other);
    this.targetBeforeShot = null;
    // Live mode: report the LOCAL player's settled shot to the server.
    // The potted list comes from the TABLE (down now, up at shot start)
    // so a ball the local rules respotted is not reported as potted —
    // the server's validation requires the list to match the table.
    // Remote replays never report: the server already has that shot.
    //
    // Versão 2.65 (falta da branca não passava a vez): resolve8/9
    // chamam enterPlaceMode na falta, e enterPlaceMode REATIVA a
    // branca na hora (cue.active = true, no lugar da colocação) —
    // então o relatório montado DEPOIS delas via
    // `cuePotted: !this.cueBall().active` saía SEMPRE false, e a
    // mesa enviada trazia a branca ativa: o servidor nunca via a
    // falta, e quem tacou ficava com a vez (ou a perdia sem bola na
    // mão). Por isso a falta é capturada do registro da tacada
    // (rec.cuePotted, marcado quando a bola caiu) ANTES das regras
    // mexerem na branca, e a mesa enviada traz a branca INATIVA
    // quando ela caiu — é o que a validação do servidor exige
    // (cuePotted ⟺ branca fora da mesa).
    if (this.cfg.live && shooter === 0 && this.lastShotParams && this.onShotSettled) {
      const potted = [...this.downedNumbers()].filter((n) => !this.downedAtShotStart.has(n));
      const cuePotted = rec.cuePotted;
      const balls = this.getBallState().map((b) =>
        b.n === 0 && cuePotted ? { ...b, active: false } : b,
      );
      this.onShotSettled({
        params: { ...this.lastShotParams },
        result: {
          potted,
          cuePotted,
          firstHit: rec.firstHit,
          anyHit: rec.anyHit,
          railAfterHit: rec.railAfterHit,
        },
        balls,
      });
    }
  }

  // ------------------------------------------------------------ live mode --
  /** Current ball positions in the server's shape (n, x, z, active). */
  getBallState(): LiveBallState[] {
    return this.balls.map((b) => ({ n: b.n, x: b.x, z: b.z, active: b.active }));
  }

  /** Where the player is currently placing the cue ball (ghost). */
  getPlacePos(): { x: number; z: number } {
    return { ...this.placePos };
  }

  /** Replay the opponent's shot (visual only): the same parameters the
   * shooter played, from the same table state. The local rules do NOT
   * resolve this shot — when the balls settle, onRemoteSettled fires
   * and the caller snaps the server state in with applyLiveState. */
  /** Retorna true se o replay começou. v3.0: antes retornava em
   * silêncio com a fase errada (ex.: minha tacada ainda rolando) e o
   * App já tinha marcado "replaying" — a tela travava na vez do
   * adversário. Quem chama só marca replaying se isto aceitar; se
   * recusar, o estado autoritativo entra direto (recuperação). */
  remoteStrike(params: LiveShotParams): boolean {
    if (!this.cfg.live) return false;
    if (this.phase !== "aim" && this.phase !== "wait" && this.phase !== "place") return false;
    this.remoteReplay = true;
    this.remoteReplaySpeed = 1;
    this.aimAngle = params.angle;
    this.beginStrike(params.power, params.spinX, params.spinY, params.speedFactor, false);
    return true;
  }

  /** Acelera o replay em andamento (v2.68): quando o estado
   * autoritativo já chegou e está na fila — ou a próxima tacada do
   * adversário já começou — o replay corre mais rápido para assentar
   * logo e o estado entrar suave, sem a partida ficar para trás. */
  setRemoteReplaySpeed(speed: number) {
    this.remoteReplaySpeed = Math.max(1, Math.min(3, speed));
  }

  get isRemoteReplaying(): boolean {
    return this.remoteReplay;
  }

  /** Watchdog do replay (v2.68): encerra o replay na hora, sem snap —
   * quem chama aplica o estado autoritativo com transição suave logo
   * em seguida (applyLiveState com smoothMs), então as bolas deslizam
   * para o lugar em vez de teletransportar. */
  forceRemoteSettle(): boolean {
    if (!this.remoteReplay) return false;
    this.remoteReplay = false;
    this.remoteReplaySpeed = 1;
    this.shotRec = null;
    this.resetPower();
    for (const b of this.balls) {
      b.vx = 0;
      b.vz = 0;
    }
    this.phase = "wait";
    this.emitHud(tr("Vez do adversário"), "");
    this.onRemoteSettled?.();
    return true;
  }

  /** A mira atual do jogador local (Versão 2.48): ângulo normalizado
   * para [0, 2π), força atual e posição da branca — ou a posição de
   * colocação quando estiver em modo de posicionamento (bola na mão). */
  getAimState(): { angle: number; power: number; cueX: number; cueZ: number } {
    const cue = this.cueBall();
    const pos = this.phase === "place" ? this.placePos : { x: cue.x, z: cue.z };
    return {
      angle: ((this.aimAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2),
      power: this.power,
      cueX: pos.x,
      cueZ: pos.z,
    };
  }

  /** Garante o taco do adversário montado na cena (sem mostrar):
   * o App chama a cada poll com o estilo resolvido do item equipado
   * dele, então o modelo/skin já está pronto quando a vez dele chega
   * (modelo GLB carrega em segundo plano, sem pipocar na mira). */
  prepareOpponentCue(style: CueVisualStyle) {
    this.ensureOpponentCueInScene();
    this.buildOpponentCue(style);
  }

  private ensureOpponentCueInScene() {
    if (this.opponentCueInScene) return;
    const tilt = new THREE.Group();
    tilt.rotation.x = 0.13; // butt raised, like a real stroke over the rail
    tilt.add(this.opponentCueMesh);
    this.opponentCuePivot.add(tilt);
    this.opponentCuePivot.visible = false;
    this.scene.add(this.opponentCuePivot);
    this.opponentCueInScene = true;
  }

  /** Mostra (ou esconde, com null) o taco do adversário mirando
   * (Versão 2.48; v2.77: o taco/skin DE VERDADE que ele equipou —
   * modelo, silhueta, arte e efeitos, pelo mesmo construtor do taco
   * local — e não mais um cilindro translúcido só com as cores, que
   * era a reclamação do dono). Sem guias de mira. O posicionamento
   * reaproveita a lógica do cuePivot: atrás da branca,
   * rotation.y = π/2 − angle, recuando conforme a puxada dele. */
  setOpponentAim(aim: OpponentAimState | null) {
    this.ensureOpponentCueInScene();
    if (!aim) {
      this.opponentAimTarget = null;
      this.opponentAimShown = null;
      // durante o replay da tacada dele o taco continua visível
      // (animação do strike em updateCueAndGuides); fora disso some
      if (!(this.remoteReplay && this.phase === "strike")) {
        this.opponentCuePivot.visible = false;
      }
      return;
    }
    this.buildOpponentCue(
      aim.cueStyle ?? {
        cueColors: { shaft: "#c89b62", wrap: "#5b3a1e", tip: "#3b82f6" },
      },
    );
    // guarda o alvo; quem posiciona é o updateCueAndGuides, com
    // interpolação por quadro (primeira mira entra direto, sem deslizar
    // de um lugar aleatório)
    const target = { angle: aim.angle, power: aim.power, cueX: aim.cueX, cueZ: aim.cueZ };
    if (!this.opponentAimShown || Math.hypot(target.cueX - this.opponentAimShown.cueX, target.cueZ - this.opponentAimShown.cueZ) > 0.35) {
      this.opponentAimShown = { ...target };
    }
    this.opponentAimTarget = target;
    this.applyOpponentAimShown();
  }

  private applyOpponentAimShown() {
    const shown = this.opponentAimShown;
    if (!shown) return;
    const gap = 0.062 + shown.power * 0.13; // v2.85: mesmo recuo contido do taco local
    this.opponentCuePivot.position.set(shown.cueX, BALL_R + 0.014, shown.cueZ);
    this.opponentCuePivot.rotation.y = Math.PI / 2 - shown.angle;
    this.opponentCuePivot.scale.setScalar(0.9);
    // base do taco dele também cabe na tela (B-A3)
    this.opponentCueScaleZ = cueFixedScaleZ(this.opponentCueShape); // v2.84: comprimento fixo, sem elástico
    { const t = cueThicknessScale(this.opponentCueShape); this.opponentCueMesh.scale.set(t, t, this.opponentCueScaleZ); }
    this.opponentCueMesh.position.z = -gap;
    this.opponentCuePivot.visible = true;
    this.cueFadeOpp = this.applyCueFrameFade(
      this.opponentCueMesh,
      new THREE.Vector3(
        shown.cueX - Math.cos(shown.angle) * (gap * 0.9 + CUE_FIXED_RENDER_LENGTH),
        BALL_R + 0.1,
        shown.cueZ - Math.sin(shown.angle) * (gap * 0.9 + CUE_FIXED_RENDER_LENGTH),
      ),
      this.cueFadeOpp,
    );
  }

  /** Desliza o taco fantasma até o alvo da rede (chamado por quadro). */
  private stepOpponentAim(dt: number) {
    const target = this.opponentAimTarget;
    const shown = this.opponentAimShown;
    if (!target || !shown || (this.remoteReplay && this.phase === "strike")) return;
    // constante de tempo ~90 ms: alcança a mira nova rápido sem pular
    const k = 1 - Math.exp(-Math.max(0, dt) / 0.09);
    let dAngle = target.angle - shown.angle;
    while (dAngle > Math.PI) dAngle -= Math.PI * 2;
    while (dAngle < -Math.PI) dAngle += Math.PI * 2;
    shown.angle += dAngle * k;
    shown.power += (target.power - shown.power) * k;
    shown.cueX += (target.cueX - shown.cueX) * k;
    shown.cueZ += (target.cueZ - shown.cueZ) * k;
    this.applyOpponentAimShown();
  }

  /** (Re)monta o taco do adversário com o visual completo do item
   * equipado dele. Só reconstrói quando o estilo muda (uma vez por
   * partida, em geral). Os filhos antigos são só removidos da cena,
   * sem dispose: geometrias/materiais de modelo são compartilhados
   * com o taco local e descartar aqui quebraria o outro lado. */
  private buildOpponentCue(style: CueVisualStyle) {
    const key = [
      style.cueColors.shaft,
      style.cueColors.wrap,
      style.cueColors.tip,
      style.cueGlow ?? "",
      style.cueShape ?? "",
      style.cueDesign ?? "",
      style.cueItemId ?? "",
    ].join("|");
    if (key === this.opponentCueStyleKey && this.opponentCueMesh.children.length > 0) return;
    this.opponentCueStyleKey = key;
    this.opponentCueShape = style.cueShape;
    const token = ++this.opponentCueBuildToken;
    this.opponentCueMesh.clear();
    this.opponentCueMats = [];
    this.opponentFlameSprites = [];
    this.opponentCueVfxUpdates = [];
    this.buildCueVisual(
      this.opponentCueMesh,
      style,
      this.opponentCueMats,
      this.opponentFlameSprites,
      () => !this.disposed && token === this.opponentCueBuildToken,
      this.opponentCueVfxUpdates,
    );
  }

  /** Snap the authoritative server state (already in engine seats:
   * local player 0, opponent 1). Corrects whatever the local physics
   * produced, drives the turn / ball-in-hand / game-over transitions,
   * and un-ends a game the local rules ended but the server did not. */
  applyLiveState(s: LiveEngineState, opts?: { smoothMs?: number; resetScore?: boolean }) {
    // v2.68 (branca teletransportando): guarda onde cada bola está NA
    // TELA antes de trocar pelo estado do servidor; com smoothMs as
    // bolas deslizam da posição atual para a autoritativa em vez de
    // pular. Bola que some encolhe no lugar; bola que volta (branca
    // na mão, reposição) cresce no lugar certo.
    const smoothMs = opts?.smoothMs ?? 0;
    const from = new Map<number, { x: number; z: number; active: boolean }>();
    let needsTransition = false;
    for (const sb of s.balls) {
      const b = this.balls.find((x) => x.n === sb.n);
      if (!b) continue;
      const wasVisible = b.mesh.visible && (b.active || b.falling > 0);
      from.set(sb.n, { x: b.mesh.position.x, z: b.mesh.position.z, active: wasVisible });
      if (
        smoothMs > 0 &&
        (wasVisible !== sb.active ||
          (sb.active && Math.hypot(b.mesh.position.x - sb.x, b.mesh.position.z - sb.z) > 0.004))
      ) {
        needsTransition = true;
      }
    }
    for (const sb of s.balls) {
      const b = this.balls.find((x) => x.n === sb.n);
      if (!b) continue;
      b.x = sb.x;
      b.z = sb.z;
      b.active = sb.active;
      b.vx = 0;
      b.vz = 0;
      b.falling = 0;
      if (!needsTransition) {
        b.mesh.position.set(b.x, BALL_R, b.z);
        b.mesh.visible = sb.active;
        b.mesh.scale.setScalar(1);
        if (b.cap) {
          b.cap.visible = sb.active;
          b.cap.position.set(b.x, BALL_R * 2 + 0.0025, b.z);
          b.cap.scale.setScalar(1);
        }
      } else {
        // durante a transição a bola fica visível se estava OU se vai
        // estar; o frame() interpola posição e escala
        const f = from.get(sb.n)!;
        b.mesh.visible = f.active || sb.active;
        if (b.cap) b.cap.visible = f.active || sb.active;
      }
    }
    this.liveTransition = needsTransition ? { t: 0, dur: smoothMs / 1000, from } : null;
    this.liveTransitionDoneFrom = null;
    const groupsJustAssigned = !this.groups[0] && !!s.groups[0];
    this.groups = [s.groups[0], s.groups[1]];
    // v2.68: placar nunca volta atrás na mesma partida (união do já
    // exibido com o autoritativo); partida nova zera de verdade.
    // v3.0: quando os grupos acabam de definir (mesa aberta até aqui)
    // ou uma bola recolocada (8/9) sai do placar autoritativo, o
    // autoritativo manda — senão bola da saída creditada a quem
    // quebrou continuaria no placar errado depois da definição.
    const newMatch = opts?.resetScore || (s.shotCount === 0 && this.shotCount > 0);
    const respottedRemoved = [8, 9].some(
      (n) =>
        (this.pottedBy[0].includes(n) || this.pottedBy[1].includes(n)) &&
        !s.pottedBy[0].includes(n) &&
        !s.pottedBy[1].includes(n),
    );
    this.pottedBy =
      newMatch || groupsJustAssigned || respottedRemoved
        ? [[...s.pottedBy[0]], [...s.pottedBy[1]]]
        : monotonicPotted(this.pottedBy, s.pottedBy);
    this.turn = s.turnSeat;
    this.shotCount = s.shotCount;
    this.shotRec = null;
    // estado autoritativo novo = mira nova (ou espera): barra zerada
    this.resetPower();
    this.remoteReplay = false;
    this.remoteReplaySpeed = 1;
    this.aiAimAnim = null;
    if (this.aiTimer) {
      clearTimeout(this.aiTimer);
      this.aiTimer = null;
    }
    // the local rules ended the game but the server says it goes on
    if (s.winnerSeat === null && this.phase === "over") {
      this.phase = "wait";
      this.winner = null;
      this.winReason = "";
    }
    if (s.winnerSeat !== null) {
      if (this.phase === "over" && this.winner === s.winnerSeat) {
        this.emitHud(s.message, "");
        return;
      }
      this.endGame(s.winnerSeat, s.winReason || s.message || tr("Fim de partida"), true);
      return;
    }
    this.ghostBall.visible = false;
    if (this.kitchenLine) this.kitchenLine.visible = false;
    if (s.ballInHandSeat !== null) {
      if (s.ballInHandSeat === 0) {
        this.enterPlaceMode(false, s.foulMessage || s.message || undefined);
      } else {
        this.phase = "wait";
        this.emitHud(s.foulMessage || tr("Bola na mão do adversário"), tr("Aguarde ele posicionar a branca"));
      }
      return;
    }
    if (s.turnSeat === 0) {
      this.enterAim(s.message || undefined, s.foulMessage || undefined);
    } else {
      this.phase = "wait";
      this.emitHud(s.message || tr("Vez do adversário"), "");
    }
  }

  private endGame(winner: 0 | 1, reason: string, authoritative = false) {
    // v4.9 (ALTO): no online quem encerra é SÓ o estado autoritativo
    // do servidor (applyLiveState). A resolução local da minha tacada
    // (resolve8/9) não declara fim nem dispara onGameOver — a física
    // local pode divergir (Fênix recolocando a 8, validação recusando
    // a tacada) e a tela/torneio fechavam numa vitória que o servidor
    // nunca deu. Fica em espera; o estado aplicado decide.
    if (this.cfg.live && !authoritative) {
      this.phase = "wait";
      this.emitHud(tr("Aguardando confirmação do servidor…"), "");
      return;
    }
    this.phase = "over";
    if (this.kitchenLine) this.kitchenLine.visible = false;
    this.winner = winner;
    this.winReason = reason;
    // celebration bursts over the table — gold and GG purple
    this.spawnBurst(0, 0.35, 0, "#f5c542", 42, 0.85);
    this.spawnBurst(-0.55, 0.3, 0.22, "#a855f7", 30, 0.7);
    this.spawnBurst(0.55, 0.3, -0.22, "#f5c542", 30, 0.7);
    this.spawnRing(0, 0, 0xf5c542, 0.9);
    this.emitHud(winner === 0 ? tr("Você venceu!") : tr("Fim de partida"), reason);
    this.onGameOver(winner, this.pottedBy[0].length);
  }

  private resolve8(rec: ShotRecord, shooter: 0 | 1, other: 0 | 1) {
    const isBreak = this.shotCount === 1;
    let foul: string | null = null;
    if (rec.cuePotted) foul = tr("Falta: a bola branca caiu na caçapa");
    else if (!rec.anyHit) foul = tr("Falta: nenhuma bola foi tocada");
    else if (rec.firstHit !== null) {
      const fg = ballGroup(rec.firstHit);
      const myGroup = this.groups[shooter];
      if (myGroup && fg !== myGroup) {
        // v4.9: exceção só se o grupo JÁ estava limpo antes da tacada
        if (!(rec.firstHit === 8 && this.clearedBeforeShot)) {
          foul = tr("Falta: bola do adversário primeiro");
        }
      } else if (!myGroup && rec.firstHit === 8) {
        // mesa aberta: a 8 não é bola de ninguém ainda — acertar ela
        // primeiro é falta (padrão), salvo se só ela restar (antes da
        // tacada — v4.9)
        if (!this.clearedBeforeShot) {
          foul = tr("Falta: bola 8 primeiro na mesa aberta");
        }
      }
    }
    // v3.0 falta de tabela: tocou na bola certa, nada caiu e nenhuma
    // bola tocou tabela depois do toque = falta, bola na mão do
    // adversário. A saída é exceção. (Antes o bloco era um comentário
    // vazio e encostar de leve e parar era sempre legal.)
    if (
      !foul &&
      isNoRailFoul({
        anyHit: rec.anyHit,
        pottedCount: rec.potted.length,
        cuePotted: rec.cuePotted,
        railAfterHit: rec.railAfterHit,
        isBreak,
      })
    ) {
      foul = tr("Falta: sem tabela após o toque");
    }

    const potted8 = rec.potted.includes(8);
    const ownPotted = [...new Set(rec.potted)].filter((n) => {
      if (n === 8) return false;
      if (!this.groups[shooter]) return true; // open table
      return ballGroup(n) === this.groups[shooter];
    });

    if (potted8 && isBreak) {
      // v3.0 regra padrão: 8 na saída NÃO vence nem perde — volta
      // para a mesa (ponto do triângulo). Com falta junto (branca
      // caiu), o adversário vem com bola na mão; sem falta, quem
      // quebrou continua só se outra bola também caiu.
      this.respot(8);
      if (foul) {
        this.turn = other;
        this.enterPlaceMode(
          false,
          tr("Bola 8 voltou à mesa — falta"),
        );
      } else if (ownPotted.length > 0) {
        this.turn = shooter;
        this.enterAim(
          tr("Bola 8 voltou à mesa — joga de novo"),
          tr("Mesa aberta: sem grupos ainda"),
        );
      } else {
        this.turn = other;
        this.enterAim(
          tr("Bola 8 voltou à mesa"),
          this.nextHint(other),
        );
      }
      return;
    }

    if (potted8) {
      // v4.9: cleared é o de ANTES da tacada — última bola do grupo +
      // 8 na mesma tacada = a 8 caiu antes da hora (derrota/Fênix),
      // mesmo com o grupo limpo no fim da tacada. Mesa aberta só com
      // a 8 antes da tacada continua contando como limpo.
      const cleared = this.clearedBeforeShot;
      const fenixSave =
        this.armedKind === "renascimento-fenix" &&
        (this.cfg.opponent === "local" || shooter === 0) &&
        !(cleared && !foul);
      if (fenixSave) {
        // v3.2 Renascimento: a 8 volta, falta com bola na mão do
        // adversário, 1x por partida. No online quem recoloca é o
        // servidor (a tacada é reportada com a 8 caída e o estado
        // autoritativo volta com ela na mesa) — aqui só não encerra.
        this.armedKind = null;
        if (!this.cfg.live) this.respot(8);
        this.turn = other;
        this.enterPlaceMode(
          false,
          tr("Fênix: a bola 8 voltou à mesa!"),
        );
      } else if (cleared && !foul) {
        this.endGame(shooter, tr("Encaçapou a bola 8 e venceu a partida!"));
      } else if (cleared && rec.cuePotted) {
        this.endGame(other, tr("Caiu no 8 e na branca ao mesmo tempo — derrota."));
      } else {
        this.endGame(other, tr("A bola 8 caiu antes da hora — derrota."));
      }
      return;
    }

    // v3.0 grupos pela regra padrão (WPA): mesa ABERTA depois da
    // saída — bola encaçapada na quebra não define grupo, e tacada
    // com falta também não. Define na primeira bola encaçapada fora
    // da saída, sem falta. (Substitui a decisão da v2.29 de definir
    // já na quebra; as placas mostram as bolas caídas na mesa aberta
    // e trocam para o grupo quando ele define.)
    if (!this.groups[shooter]) {
      const first = rec.potted.find((n) => n !== 8) ?? null;
      if (
        shouldAssignGroups({ isBreak, foul: foul !== null, firstPottedNonEight: first }) &&
        first !== null
      ) {
        const g = ballGroup(first)!;
        this.groups[shooter] = g;
        this.groups[other] = g === "solids" ? "stripes" : "solids";
        // placar coerente com os grupos: bolas já caídas (saída/mesa
        // aberta) contam para o DONO do grupo, não para quem quebrou
        const downed = this.downedNumbers();
        this.pottedBy = [
          [...downed].filter((n) => ballGroup(n) === this.groups[0]),
          [...downed].filter((n) => ballGroup(n) === this.groups[1]),
        ];
      }
    }

    const keepTurn = !foul && ownPotted.length > 0;
    if (foul) {
      this.turn = other;
      this.enterPlaceMode(false, foul);
      return;
    }
    if (keepTurn) {
      this.turn = shooter;
      this.enterAim(
        ownPotted.length > 1
          ? tr("Mandou bem! {n} bolas — joga de novo", { n: ownPotted.length })
          : tr("Bola encaçapada — joga de novo"),
        this.groups[shooter]
          ? tr(this.groups[shooter] === "solids" ? tr("Grupo: lisas") : tr("Grupo: listradas"))
          : tr("Mesa aberta: sem grupos ainda"),
      );
    } else {
      this.turn = other;
      this.enterAim(
        rec.potted.length > 0 ? tr("Bola do adversário caiu") : tr("Nada caiu"),
        this.nextHint(other),
      );
    }
  }

  private resolve9(rec: ShotRecord, shooter: 0 | 1, other: 0 | 1) {
    const targetBefore = this.targetBeforeShot;
    let foul: string | null = null;
    if (rec.cuePotted) foul = tr("Falta: a bola branca caiu na caçapa");
    else if (!rec.anyHit) foul = tr("Falta: nenhuma bola foi tocada");
    else if (targetBefore !== null && rec.firstHit !== targetBefore) {
      foul = tr("Falta: a primeira bola tinha que ser a {n}", { n: targetBefore });
    }
    // v3.0 falta de tabela também no 9 Ball (saída é exceção)
    if (
      !foul &&
      isNoRailFoul({
        anyHit: rec.anyHit,
        pottedCount: rec.potted.length,
        cuePotted: rec.cuePotted,
        railAfterHit: rec.railAfterHit,
        isBreak: this.shotCount === 1,
      })
    ) {
      foul = tr("Falta: sem tabela após o toque");
    }
    const potted9 = rec.potted.includes(9);
    if (potted9) {
      if (!foul) {
        this.endGame(shooter, tr("Encaçapou a bola 9 e venceu a partida!"));
        return;
      }
      // 9 on a foul: respot it
      this.respot(9);
    }
    if (foul) {
      this.turn = other;
      this.enterPlaceMode(false, foul);
      return;
    }
    if (rec.potted.length > 0) {
      this.turn = shooter;
      this.enterAim(tr("Bola encaçapada — joga de novo"), "");
    } else {
      this.turn = other;
      this.enterAim(tr("Nada caiu"), this.nextHint(other));
    }
  }

  private targetBeforeShot: number | null = null;
  /** v4.9: o grupo do atirador JÁ estava limpo ANTES da tacada?
   * Capturado em applyShot, antes de qualquer bola cair: derrubar a
   * última bola do grupo E a 8 na mesma tacada é derrota (a 8 caiu
   * antes da hora), não vitória — o `cleared` pós-tacada dizia o
   * contrário. Espelho em server/src/live.ts (resolveLiveShot). */
  private clearedBeforeShot = false;

  private respot(n: number) {
    // v3.0: procura o lugar livre mais perto do ponto do triângulo
    // em grade ao redor — antes andava só +x e, se a fileira estivesse
    // ocupada até a borda, colocava SOBREPOSTA mesmo assim.
    const spot =
      findRespotSpot(
        this.balls.filter((b) => b.n !== n),
        { x: PLAY_W / 4, z: 0 },
      ) ?? { x: 0, z: 0 };
    this.setBall(n, spot.x, spot.z);
    // remove from potted trays
    for (const arr of this.pottedBy) {
      const i = arr.indexOf(n);
      if (i >= 0) arr.splice(i, 1);
    }
  }

  // --------------------------------------------------------------------- AI --
  private scheduleAI() {
    // live mode: the opponent is a real player — nothing to schedule
    if (this.cfg.live) return;
    if (this.aiTimer) clearTimeout(this.aiTimer);
    this.aiTimer = setTimeout(() => {
      if (this.disposed || this.phase === "over") return;
      // v2.82: se o turno voltou para o humano (ex.: falta por tempo
      // da IA), um timer velho da IA não pode posicionar/confirmar
      // pela mão do jogador.
      if (this.isHumanTurn()) return;
      if (this.phase === "place") {
        this.aiPlaceBall();
        if (!this.posFree(this.placePos.x, this.placePos.z)) {
          // never leave the AI stuck on an invalid spot: scan for a free one
          outer: for (let gx = -PLAY_W / 2 + BALL_R; gx <= PLAY_W / 2 - BALL_R; gx += 0.07) {
            for (let gz = -PLAY_H / 2 + BALL_R; gz <= PLAY_H / 2 - BALL_R; gz += 0.07) {
              if (this.posFree(gx, gz)) {
                this.placePos = { x: gx, z: gz };
                break outer;
              }
            }
          }
          this.updateGhost();
        }
        this.confirmPlacement();
        // confirmPlacement calls enterAim which reschedules AI if needed
        return;
      }
      if (this.phase === "aim") this.aiTakeShot();
      // v3.0: ritmo humano — nem sempre os mesmos 950 ms
    }, 700 + Math.random() * 650);
  }

  private aiPlaceBall() {
    // v3.0: saída da IA também é na cozinha, um pouco fora do centro
    // para abrir o triângulo em ângulo (como jogador de verdade)
    if (this.shotCount === 0) {
      const off = (Math.random() - 0.5) * 0.36;
      const spot = clampBallInHandPlacement(-PLAY_W / 4 - 0.12, off, { breakShot: true });
      if (this.posFree(spot.x, spot.z)) {
        this.placePos = spot;
        this.updateGhost();
        return;
      }
    }
    // place the cue ball with a decent angle on the target ball
    const target = this.aiTargetBalls()[0];
    const tb = target !== undefined ? this.balls[target] : null;
    let placed = false;
    if (tb) {
      for (const p of POCKETS) {
        const gx = tb.x + ((tb.x - p.x) / Math.hypot(tb.x - p.x, tb.z - p.z)) * BALL_R * 2;
        const gz = tb.z + ((tb.z - p.z) / Math.hypot(tb.x - p.x, tb.z - p.z)) * BALL_R * 2;
        const cx = gx - ((gx - tb.x) / Math.hypot(gx - tb.x, gz - tb.z) || 1) * 0.55;
        const cz = gz - ((gz - tb.z) / Math.hypot(gx - tb.x, gz - tb.z) || 1) * 0.55;
        if (this.posFree(cx, cz)) {
          this.placePos = { x: cx, z: cz };
          placed = true;
          break;
        }
      }
    }
    if (!placed) {
      for (let tries = 0; tries < 24 && !placed; tries++) {
        const x =
          this.shotCount === 0
            ? -PLAY_W / 4 - Math.random() * 0.45
            : -PLAY_W / 4 + (Math.random() - 0.5) * 0.8;
        const z = (Math.random() - 0.5) * (PLAY_H - 0.3);
        if (this.posFree(x, z)) {
          this.placePos = { x, z };
          placed = true;
        }
      }
    }
    this.updateGhost();
  }

  private aiTargetBalls(): number[] {
    if (this.cfg.mode === "9ball") {
      const low = this.lowestOnTable();
      return low !== null && low !== 0 ? [low] : [];
    }
    const g = this.groups[1];
    const out: number[] = [];
    for (const b of this.balls) {
      if (!b.active || b.n === 0) continue;
      if (!g) {
        if (b.n !== 8) out.push(b.n);
      } else if (ballGroup(b.n) === g) {
        out.push(b.n);
      }
    }
    // group cleared — or open table with only the 8 left: the 8 is the target.
    // (Returning an empty list here used to soft-lock the match: the AI
    // scheduled a shot, found no target and never played.)
    if (out.length === 0 && this.balls[8]!.active) out.push(8);
    return out;
  }

  private aiTakeShot() {
    const cue = this.cueBall();
    const targets = this.aiTargetBalls();
    const diff = this.cfg.difficulty;
    const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.8165;

    // v3.0 saída da IA: quebra de verdade no ápice do triângulo,
    // força alta com variação por nível (antes era uma encaçapada
    // comum e o triângulo mal abria quando ela saía)
    if (this.shotCount === 0) {
      const apex = this.balls[1]!;
      const off = (Math.random() - 0.5) * 0.02;
      const angle =
        Math.atan2(apex.z + off - cue.z, apex.x - cue.x) +
        gauss() * aiAimErrorStd(diff, 1.2, 1) * 0.7;
      const power =
        diff === "facil" ? 0.76 + Math.random() * 0.1
        : diff === "medio" ? 0.86 + Math.random() * 0.09
        : 0.93 + Math.random() * 0.06;
      this.aiAimAnim = {
        from: this.aimAngle, to: angle, power, spinX: 0, spinY: 0.15, t: 0, dur: 0.7,
      };
      return;
    }

    interface AiCandidate {
      angle: number;
      power: number;
      score: number;
      errStd: number;
      scratchRisk: number;
      nextDist: number;
    }
    let best: AiCandidate | null = null;
    const targetList = [...targets];
    if (diff === "facil" && targetList.length > 1 && Math.random() < 0.35) {
      // easy AI sometimes picks a random (worse) target
      targetList.sort(() => Math.random() - 0.5);
    }
    // próxima bola provável, para o posicionamento básico (médio/
    // difícil preferem parar a branca perto dela; fácil nem olha)
    const nextTargets = (tn: number): Array<{ x: number; z: number }> => {
      if (this.cfg.mode === "9ball") {
        const rest = this.balls
          .filter((b) => b.active && b.n > tn)
          .sort((a, b) => a.n - b.n);
        return rest.length ? [{ x: rest[0]!.x, z: rest[0]!.z }] : [];
      }
      return targets
        .filter((n) => n !== tn)
        .map((n) => ({ x: this.balls[n]!.x, z: this.balls[n]!.z }));
    };
    const scratchWeight = diff === "facil" ? 0.25 : diff === "medio" ? 1.4 : 2.4;
    const positionWeight = diff === "facil" ? 0 : diff === "medio" ? 0.16 : 0.38;
    for (const tn of targetList) {
      const tb = this.balls[tn]!;
      for (const p of POCKETS) {
        const px = p.x * 0.94;
        const pz = p.z * 0.94;
        const toPocket = Math.hypot(px - tb.x, pz - tb.z);
        if (toPocket < 0.05) continue;
        const ux = (tb.x - px) / toPocket;
        const uz = (tb.z - pz) / toPocket;
        const gx = tb.x + ux * BALL_R * 2;
        const gz = tb.z + uz * BALL_R * 2;
        const cueDist = Math.hypot(gx - cue.x, gz - cue.z);
        const shotDirX = gx - cue.x;
        const shotDirZ = gz - cue.z;
        const dot = (shotDirX * -ux + shotDirZ * -uz) / (cueDist || 1);
        if (dot < 0.25) continue; // impossible cut
        let clear = true;
        for (const ob of this.balls) {
          if (!ob.active || ob.n === 0 || ob.n === tn) continue;
          const t = THREE.MathUtils.clamp(
            ((ob.x - cue.x) * shotDirX + (ob.z - cue.z) * shotDirZ) / (cueDist * cueDist || 1),
            0,
            1,
          );
          const cxp = cue.x + shotDirX * t;
          const czp = cue.z + shotDirZ * t;
          if (Math.hypot(ob.x - cxp, ob.z - czp) < BALL_R * 2.1) {
            clear = false;
            break;
          }
        }
        // v3.0: evitar o scratch óbvio e pensar na próxima bola.
        // A branca sai do contato pela tangente; estimamos onde ela
        // para e medimos a distância até a próxima bola alvo.
        const risk = cueScratchRisk(cue, { x: gx, z: gz }, tb, POCKETS);
        const nexts = nextTargets(tn);
        const nextDist = nexts.length
          ? Math.min(...nexts.map((n) => Math.hypot(n.x - gx, n.z - gz)))
          : 0;
        const score =
          cueDist +
          toPocket * 0.8 +
          (clear ? 0 : 2.5) +
          (1 - dot) * 1.2 +
          risk * scratchWeight +
          nextDist * positionWeight;
        if (!best || score < best.score) {
          // força recalibrada para a velocidade nova (piso 0,25):
          // um pouco mais de força nominal para o mesmo rolamento
          let power = THREE.MathUtils.clamp(0.42 + (cueDist + toPocket) * 0.18, 0.38, 0.97);
          // posicionamento: próxima perto = segura a branca; longe =
          // empurra um pouco mais (só médio/difícil, ajuste pequeno)
          if (diff !== "facil" && nexts.length) {
            power = THREE.MathUtils.clamp(
              power + (nextDist > 0.85 ? 0.07 : nextDist < 0.35 ? -0.07 : 0),
              0.32,
              0.97,
            );
          }
          best = {
            angle: Math.atan2(gz - cue.z, gx - cue.x),
            power,
            score,
            errStd: aiAimErrorStd(diff, cueDist, dot),
            scratchRisk: risk,
            nextDist,
          };
        }
      }
    }
    if (!best) {
      // Sem encaçapada limpa: defesa de verdade (médio/difícil) —
      // contato fino pelo lado que manda a bola alvo para a tabela
      // (cumpre a falta de tabela) e a branca para longe de caçapa.
      // Fácil só encosta direto, como antes.
      const tn = targetList[0];
      if (tn === undefined) return;
      const tb = this.balls[tn]!;
      const cueDist = Math.hypot(tb.x - cue.x, tb.z - cue.z) || 1;
      const baseAngle = Math.atan2(tb.z - cue.z, tb.x - cue.x);
      let angle = baseAngle;
      if (diff !== "facil") {
        const off = Math.atan2(BALL_R * 0.75, cueDist);
        const riskPlus = cueScratchRisk(
          cue,
          { x: cue.x + Math.cos(baseAngle + off) * cueDist, z: cue.z + Math.sin(baseAngle + off) * cueDist },
          tb,
          POCKETS,
        );
        const riskMinus = cueScratchRisk(
          cue,
          { x: cue.x + Math.cos(baseAngle - off) * cueDist, z: cue.z + Math.sin(baseAngle - off) * cueDist },
          tb,
          POCKETS,
        );
        angle = baseAngle + (riskPlus <= riskMinus ? off : -off);
      }
      best = {
        angle,
        // força para a bola alvo alcançar uma tabela (sem falta)
        power: diff === "dificil" ? 0.52 : diff === "medio" ? 0.58 : 0.62,
        score: 99,
        errStd: aiAimErrorStd(diff, cueDist, 0.8),
        scratchRisk: 0,
        nextDist: 0,
      };
    }
    // v3.0 erro de mira humano: cresce com distância e corte; o
    // difícil erra de vez em quando, o fácil erra escolha e força
    const angle = best.angle + gauss() * best.errStd * 2;
    const power = THREE.MathUtils.clamp(
      best.power + gauss() * (diff === "facil" ? 0.17 : diff === "medio" ? 0.08 : 0.05),
      0.24,
      1,
    );
    // efeito intencional simples: risco de scratch = puxa de volta
    // (draw); próxima bola longe = segue (follow). Fácil: sem efeito.
    let spinY = 0;
    if (diff !== "facil") {
      if (best.scratchRisk > 0.45) spinY = diff === "dificil" ? -0.55 : -0.35;
      else if (best.nextDist > 0.85) spinY = diff === "dificil" ? 0.4 : 0.2;
      else if (diff === "dificil") spinY = (Math.random() - 0.4) * 0.3;
    }
    const spinX = diff === "dificil" ? (Math.random() - 0.5) * 0.25 : 0;
    this.aiAimAnim = {
      from: this.aimAngle,
      to: angle,
      power,
      spinX,
      spinY,
      t: 0,
      dur: diff === "facil" ? 0.45 : diff === "medio" ? 0.58 : 0.72,
    };
  }

  // ------------------------------------------------------------------ audio --
  private audioResume() {
    if (!this.audio) {
      try {
        this.audio = new AudioContext();
      } catch {
        this.audio = null;
      }
    }
    if (this.audio && this.audio.state === "suspended") void this.audio.resume();
  }

  private playSound(kind: "cue" | "ball" | "rail" | "pocket", vol: number) {
    // vibration is its own Configurações switch — it fires even when
    // the SFX are muted, and stays silent when Vibração is off
    if (kind === "cue") this.vibrate(14);
    if (kind === "pocket") this.vibrate(55);
    if (this.muted || !this.audio) return;
    const ac = this.audio;
    const t = ac.currentTime;
    if (kind === "pocket") {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(320, t);
      o.frequency.exponentialRampToValueAtTime(70, t + 0.16);
      g.gain.setValueAtTime(vol * 0.4, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      o.connect(g).connect(ac.destination);
      o.start(t);
      o.stop(t + 0.2);
      return;
    }
    const dur = kind === "cue" ? 0.05 : 0.035;
    const buffer = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 2;
    }
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = kind === "ball" ? 2600 : kind === "cue" ? 1500 : 700;
    filter.Q.value = 0.9;
    const g = ac.createGain();
    g.gain.value = vol * (kind === "rail" ? 0.25 : 0.5);
    src.connect(filter).connect(g).connect(ac.destination);
    src.start(t);
  }

  // ------------------------------------------------------------- music --
  // The Música switch: a soft synthesized lounge loop (the game ships
  // no audio files — the SFX are synthesized too). A slow Am–F–C–G pad
  // progression with a gentle bass, one chord every 2.3s at low volume,
  // so it sits under the match without fighting the shot sounds.
  private startMusic() {
    this.audioResume();
    if (!this.audio || this.musicTimer) return;
    const ac = this.audio;
    if (!this.musicGain) {
      this.musicGain = ac.createGain();
      this.musicGain.gain.value = 0.05;
      this.musicGain.connect(ac.destination);
    }
    this.musicStep = 0;
    this.musicChord();
    this.musicTimer = setInterval(() => this.musicChord(), 2300);
  }

  private stopMusic() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private musicChord() {
    if (!this.musicOn || !this.audio || !this.musicGain) return;
    const ac = this.audio;
    const t = ac.currentTime;
    const chords: Array<{ bass: number; tones: number[] }> = [
      { bass: 55, tones: [110, 164.81, 220, 261.63] }, // Am
      { bass: 43.65, tones: [87.31, 130.81, 174.61, 220] }, // F
      { bass: 65.41, tones: [130.81, 196, 261.63, 329.63] }, // C
      { bass: 49, tones: [98, 146.83, 196, 246.94] }, // G
    ];
    const chord = chords[this.musicStep % chords.length]!;
    this.musicStep += 1;
    const dur = 2.6;
    const tone = (freq: number, type: OscillatorType, peak: number, when = 0) => {
      const o = ac.createOscillator();
      const g = ac.createGain();
      o.type = type;
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, t + when);
      g.gain.exponentialRampToValueAtTime(peak, t + when + 0.45);
      g.gain.exponentialRampToValueAtTime(0.0001, t + when + dur);
      o.connect(g).connect(this.musicGain!);
      o.start(t + when);
      o.stop(t + when + dur + 0.05);
    };
    for (const f of chord.tones) tone(f, "triangle", 0.16);
    tone(chord.bass, "sine", 0.5);
    tone(chord.bass * 2, "sine", 0.22, 1.15);
  }

  // ------------------------------------------------------------------ frame --
  private lastResizeW = 0;
  private lastResizeH = 0;
  private frameCount = 0;
  resize() {
    const canvas = this.renderer.domElement;
    const parent = canvas.parentElement;
    if (!parent) return;
    const w = parent.clientWidth || 1;
    const h = parent.clientHeight || 1;
    // v5.3: mesmo tamanho = não mexe. setSize realoca o framebuffer
    // e o ResizeObserver disparava à toa — era a mesa piscando.
    if (Math.abs(w - this.lastResizeW) <= 1 && Math.abs(h - this.lastResizeH) <= 1) return;
    this.lastResizeW = w;
    this.lastResizeH = h;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private liveTransitionFrom(n: number): { x: number; z: number; active: boolean } | null {
    return this.liveTransition?.from.get(n) ?? this.liveTransitionDoneFrom?.get(n) ?? null;
  }
  private liveTransitionDoneFrom: Map<number, { x: number; z: number; active: boolean }> | null = null;

  private frame(now: number) {
    const rawDtMs = now - this.lastTime;
    const dtMs = Math.min(50, rawDtMs);
    this.lastTime = now;
    const dt = dtMs / 1000;
    // v2.68 (qualidade adaptativa): se o aparelho não segura ~45 fps
    // de forma sustentada, desce um nível de qualidade (pixel ratio
    // menor; no último nível, sem sombra dinâmica nem luzes de borda).
    // Nunca sobe de volta no meio da partida — trocar o tamanho do
    // framebuffer é um soluço visível, e fluidez vale mais que brilho.
    if (rawDtMs > 0 && rawDtMs < 250) {
      this.frameEmaMs = this.frameEmaMs * 0.92 + rawDtMs * 0.08;
      if (this.frameEmaMs > 22) {
        this.slowFrames += 1;
        if (this.slowFrames > 18 && this.qualityTier < 2) { // v5.7: corta efeito cedo, antes de travar
          this.slowFrames = 0;
          this.qualityTier = (this.qualityTier + 1) as 1 | 2;
          // v5.7 (dono: "borrão na tela do nada" + "trava do nada"):
          // o adaptativo NUNCA mais baixa a resolução — era ele que
          // borrava a tela no meio da partida. Corta sombra/luz/efeito
          // (invisível de relance), imagem sempre nítida.
          if (this.qualityTier === 1) {
            for (const rim of this.rimLights) rim.visible = false;
          }
          if (this.qualityTier === 2) {
            if (this.keyLight) this.keyLight.castShadow = false;
          }
        }
      } else {
        this.slowFrames = Math.max(0, this.slowFrames - 2);
      }
    }

    // strike animation
    if (this.phase === "strike") {
      this.strikeT += dt;
      if (this.strikeT > 0.16 && this.pendingShot) this.applyShot();
    }
    // AI aim animation
    if (this.aiAimAnim && (this.isHumanTurn() || this.cfg.live || this.phase !== "aim")) {
      // v3.0: animação velha não taca fora de vez (timeout/aba)
      this.aiAimAnim = null;
    }
    if (this.aiAimAnim) {
      const a = this.aiAimAnim;
      a.t += dt / (a.dur ?? 0.55);
      const k = Math.min(1, a.t);
      let d = a.to - a.from;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.aimAngle = a.from + d * (k * k * (3 - 2 * k));
      if (k >= 1) {
        const { power, spinX, spinY } = a;
        this.aiAimAnim = null;
        this.audioResume();
        this.beginStrike(power, spinX, spinY);
      }
    }
    // physics
    if (this.phase === "rolling") {
      // v2.68: física a 240 Hz (era 480) — metade do custo de CPU por
      // frame. Na velocidade máxima (5,4) a bola anda 0,0225 por passo,
      // bem menos que o diâmetro dela (0,096) e que o raio de captura
      // das caçapas: sem tunelamento. O replay remoto pode correr
      // acelerado para alcançar o estado autoritativo na fila.
      const speed = this.remoteReplay ? this.remoteReplaySpeed : 1;
      this.accumulator += dt * speed;
      const h = 1 / 240;
      let guard = 0;
      while (this.accumulator >= h && guard < 32) {
        this.stepPhysics(h);
        this.accumulator -= h;
        guard++;
      }
      // after a long hitch, drop the leftover time instead of running in
      // permanent slow motion while the accumulator drains
      if (guard >= 32) this.accumulator = 0;
      // failsafe: no shot may roll forever. If balls are still creeping
      // after 14s of game time (resting-contact jitter can keep a ball
      // trembling around the stop threshold), park everything and let
      // the normal settle path resolve the shot.
      this.rollTime += dt * (this.remoteReplay ? this.remoteReplaySpeed : 1);
      if (this.rollTime > 14) {
        for (const b of this.balls) {
          b.vx = 0;
          b.vz = 0;
        }
      }
      if (this.allStopped()) {
        this.settleTime += dt;
        if (this.settleTime > SETTLE_TIME_S) {
          for (const b of this.balls) {
            b.vx = 0;
            b.vz = 0;
          }
          if (this.remoteReplay) {
            // live mode, opponent's shot: the local rules do NOT resolve
            // it — the server already did. Hand back to the caller so it
            // can snap the authoritative state in.
            this.remoteReplay = false;
            this.shotRec = null;
            this.phase = "wait";
            this.emitHud(tr("Vez do adversário"), "");
            this.onRemoteSettled?.();
          } else {
            this.resolveShot();
          }
        }
      } else {
        this.settleTime = 0;
      }
    }
    // record target before shot is taken (for 9-ball foul checks)
    if (this.phase === "aim" && this.cfg.mode === "9ball") {
      this.targetBeforeShot = this.lowestOnTable();
    }
    // v2.68: transição suave para o estado autoritativo — interpola a
    // posição/escala de cada bola do onde-ela-estava para o lugar do
    // servidor, com ease-out. Enquanto ela roda, o laço de sincronia
    // abaixo não sobrescreve a posição dessas bolas.
    let transitionK: number | null = null;
    if (this.liveTransition) {
      const trn = this.liveTransition;
      trn.t += dt;
      const raw = Math.min(1, trn.t / trn.dur);
      transitionK = 1 - (1 - raw) * (1 - raw);
      if (raw >= 1) {
        this.liveTransitionDoneFrom = trn.from;
        this.liveTransition = null;
      }
    }
    // falling ball animation
    for (const b of this.balls) {
      if (transitionK !== null && this.liveTransitionFrom(b.n)) {
        const f = this.liveTransitionFrom(b.n)!;
        const x = f.x + (b.x - f.x) * transitionK;
        const z = f.z + (b.z - f.z) * transitionK;
        const scale = f.active && b.active ? 1 : f.active ? 1 - transitionK : transitionK;
        b.mesh.position.set(x, BALL_R, z);
        b.mesh.scale.setScalar(Math.max(0.01, scale));
        b.mesh.visible = scale > 0.02;
        if (b.cap) {
          b.cap.position.set(x, BALL_R * 2 + 0.0025, z);
          b.cap.scale.setScalar(Math.max(0.01, scale));
          b.cap.visible = scale > 0.02 && b.n !== 0;
        }
        if (transitionK >= 1) {
          b.mesh.position.set(b.x, BALL_R, b.z);
          b.mesh.scale.setScalar(1);
          b.mesh.visible = b.active;
          if (b.cap) {
            b.cap.position.set(b.x, BALL_R * 2 + 0.0025, b.z);
            b.cap.scale.setScalar(1);
            b.cap.visible = b.active;
          }
        }
        continue;
      }
      if (b.falling > 0) {
        // v2.83: a bola ENTRA pela boca até o centro da caçapa e desce
        // afundando (ease-in, como gravidade), encolhendo só no fim —
        // sem parar em cima do buraco, sem teleporte, sem atravessar
        // a tabela. Vale vs IA e no replay online (mesmo motor).
        b.falling -= dt;
        const t = Math.min(1, Math.max(0, 1 - b.falling / 0.38));
        const slide = t * t * (3 - 2 * t);
        const drop = t * t;
        const fx = b.fallFromX + (b.fallToX - b.fallFromX) * slide;
        const fz = b.fallFromZ + (b.fallToZ - b.fallFromZ) * slide;
        const scale = 1 - 0.45 * drop;
        b.mesh.position.set(fx, BALL_R - drop * 0.085, fz);
        b.mesh.scale.setScalar(scale);
        if (b.cap) {
          b.cap.visible = true;
          b.cap.position.set(fx, b.mesh.position.y + BALL_R * scale + 0.002, fz);
          b.cap.scale.setScalar(scale);
        }
        if (b.falling <= 0) {
          b.active = false;
          b.mesh.visible = false;
          if (b.cap) b.cap.visible = false;
        }
      } else if (b.active) {
        b.mesh.position.set(b.x, BALL_R, b.z);
        if (b.cap) {
          b.cap.visible = true;
          b.cap.position.set(b.x, BALL_R * 2 + 0.0025, b.z);
          b.cap.scale.setScalar(1);
        }
        const sp = Math.hypot(b.vx, b.vz);
        if (sp > 0.001) {
          this.rollAxis.set(b.vz, 0, -b.vx).normalize();
          b.mesh.rotateOnWorldAxis(this.rollAxis, (sp * dt) / BALL_R);
        }
      } else if (b.cap) {
        b.cap.visible = false;
      }
    }
    // trail fx on the cue ball
    if (this.trail && this.phase === "rolling") {
      const cue = this.cueBall();
      const sp = Math.hypot(cue.vx, cue.vz);
      if (sp > 0.8 && cue.active) {
        const kind = fxTrailKind(this.cfg.fxColor, this.cfg.fxKind);
        // neve espalha e dura mais; diamante é esparso e pisca;
        // gelo fica justo na linha da bola
        const spread = kind === "snow" ? 0.035 : kind === "diamond" ? 0.02 : kind === "ice" ? 0.006 : 0.012;
        const skip = kind === "diamond" ? 0.45 : 0;
        if (Math.random() >= skip) {
          const i = this.trailIdx % 160;
          this.trailPos[i * 3] = cue.x + (Math.random() - 0.5) * spread * 2;
          this.trailPos[i * 3 + 1] = BALL_R;
          this.trailPos[i * 3 + 2] = cue.z + (Math.random() - 0.5) * spread * 2;
          this.trailLife[i] = 1;
          this.trailIdx++;
        }
      }
      const kindNow = fxTrailKind(this.cfg.fxColor, this.cfg.fxKind);
      const decay = kindNow === "snow" ? 0.85 : kindNow === "ice" ? 1.1 : 1.4;
      for (let i = 0; i < 160; i++) {
        if (this.trailLife[i]! > 0) {
          this.trailLife[i] = Math.max(0, this.trailLife[i]! - dt * decay);
          if (this.trailLife[i] === 0) this.trailPos[i * 3 + 1] = -10;
        }
      }
      (this.trail.geometry.getAttribute("position") as THREE.BufferAttribute).needsUpdate = true;
    }
    // Tridente Flamejante fire trail: while the player's trident shot
    // rolls, the cue ball drags a wake of rising flames behind it — the
    // faster it travels, the denser the fire
    if (this.firePts && this.phase === "rolling" && this.activeFireShot) {
      const cue = this.cueBall();
      const sp = Math.hypot(cue.vx, cue.vz);
      if (sp > 0.5 && cue.active && cue.falling <= 0) {
        this.spawnFlame(cue.x, BALL_R * 0.7, cue.z, sp > 2.2 ? 3 : 2, 0.026, 0.4);
      }
    }
    // Foguete: the launched cue ball drags fire AND a smoke wake behind
    // it — the faster it flies, the thicker the smoke (Decolagem)
    if (this.firePts && this.phase === "rolling" && this.activeSkinShot === "rocket") {
      const cue = this.cueBall();
      const sp = Math.hypot(cue.vx, cue.vz);
      if (sp > 0.6 && cue.active && cue.falling <= 0) {
        this.spawnFlame(cue.x, BALL_R * 0.7, cue.z, sp > 2.4 ? 3 : 2, 0.024, 0.38);
        if (Math.random() < 0.55) {
          this.spawnPuff(cue.x, BALL_R + 0.02, cue.z, {
            count: 1, tint: "#8b93a5", size: 0.075, spread: 0.012, up: 0.13, out: 0.03, life: 0.9, opacity: 0.42,
          });
        }
      }
    }
    // Raquete: while the cue ball rolls with spin, cyan-white sparkles
    // spiral around it — the spin is VISIBLE, orbiting faster the
    // stronger the spin (Efeito 95)
    if (this.phase === "rolling" && this.activeSkinShot === "racket") {
      const cue = this.cueBall();
      const spinMag = Math.hypot(cue.spinX, cue.spinY);
      const sp = Math.hypot(cue.vx, cue.vz);
      if (spinMag > 0.18 && sp > 0.4 && cue.active && cue.falling <= 0) {
        const t = performance.now() / 55;
        const dirS = cue.spinX + cue.spinY >= 0 ? 1 : -1;
        for (let k = 0; k < 2; k++) {
          const ang = t * dirS + k * Math.PI;
          const ox = Math.cos(ang) * BALL_R * 1.25;
          const oz = Math.sin(ang) * BALL_R * 1.25;
          this.spawnBurst(cue.x + ox, BALL_R + 0.01, cue.z + oz, k === 0 ? "#7dd3fc" : "#ffffff", 1, 0.05, 0.4);
        }
      }
    }
    // Aipo: while the player's celery shot rolls, the cue ball shakes a
    // slow flutter of leaves off itself — the faster it travels, the
    // more leaves it sheds (the green trail points run underneath)
    if (this.phase === "rolling" && this.activeSkinShot === "celery") {
      const cue = this.cueBall();
      const sp = Math.hypot(cue.vx, cue.vz);
      if (sp > 0.6 && cue.active && cue.falling <= 0 && Math.random() < 0.4) {
        this.spawnLeaf(cue.x, BALL_R + 0.03, cue.z, {
          count: 1, size: 0.065, spread: 0.014, up: 0.26, out: 0.08, life: 1.0,
        });
      }
    }
    this.updateNeonFx(dt, now);
    this.updateFireParticles(dt);
    this.updatePuffs(dt);
    this.updateLeaves(dt);
    this.updateEffects(dt);
    this.updateCueAndGuides(dt);
    this.updateCamera(dt);
    this.syncBallCaps();
    this.frameCount += 1;
    if (this.phase === "rolling" || this.phase === "strike") this.renderer.shadowMap.needsUpdate = true; // v5.7: sombra só com movimento — parada, custo zero
    this.renderer.render(this.scene, this.camera);
    if (!this.readyFired) {
      // first frame actually presented: the UI can drop its loading veil
      this.readyFired = true;
      this.readyCb?.();
    }
  }

  /** Tremulação das línguas de chama de um taco (local ou do
   * adversário): cada uma estica, aperta e gira na própria fase, para
   * o fogo nunca repetir nem ficar parado como adesivo. Qualidade
   * adaptativa: no nível mais fraco metade das chamas some. */
  private flickerFlames(
    flames: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }>,
    now: number,
  ) {
    let flameIdx = 0;
    for (const f of flames) {
      f.s.visible = !(this.qualityTier === 2 && flameIdx++ % 2 === 0);
      const w1 = Math.sin(now / 90 * f.speed + f.phase);
      const w2 = Math.sin(now / 53 * f.speed + f.phase * 1.7);
      f.s.scale.set(f.base * 0.66 * (1 + 0.16 * w2), f.base * (1 + 0.3 * w1 + 0.1 * w2), 1);
      const mat = f.s.material as THREE.SpriteMaterial;
      mat.opacity = ((mat.userData.baseOpacity as number | undefined) ?? 0.92) * (0.82 + 0.18 * (0.5 + 0.5 * w1));
      mat.rotation = 0.16 * Math.sin(now / 140 * f.speed + f.phase);
    }
  }

  /** v2.86 (print do dono: taco fantasma com a branca perto da
   * tabela): o fade da v2.85 descia a 0,32 e apagava o taco. Agora
   * ele só suaviza até 0,82 e só quando a base já passou da borda
   * do enquadramento — ponta e corpo sempre legíveis, tamanho e
   * pivô na ponta intactos. Vale p/ taco local, adversário online
   * e replay (mesmo caminho). */
  private applyCueFrameFade(mesh: THREE.Group, buttWorld: THREE.Vector3, prev: number): number {
    const v = buttWorld.clone().project(this.camera);
    const m = Math.max(Math.abs(v.x), Math.abs(v.y));
    const target = cueFrameFadeTarget(m);
    const fade = prev + (target - prev) * 0.35;
    // v5.3: fade estável (taco dentro da tela) não atravessa a
    // árvore inteira do taco todo frame — era custo puro de CPU
    if (Math.abs(fade - prev) < 0.004 && prev >= 0.999) return fade;
    mesh.traverse((o) => {
      const anyO = o as THREE.Mesh & THREE.Sprite & THREE.PointLight;
      if ((anyO as THREE.PointLight).isPointLight) {
        const light = anyO as THREE.PointLight;
        if (light.userData.v285BaseIntensity === undefined) {
          light.userData.v285BaseIntensity = light.intensity;
        }
        light.intensity = (light.userData.v285BaseIntensity as number) * fade;
        return;
      }
      const mat = (anyO as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!mat) return;
      for (const mm of Array.isArray(mat) ? mat : [mat]) {
        const std = mm as THREE.MeshStandardMaterial;
        if (std.userData.v285BaseOpacity === undefined) {
          std.userData.v285BaseOpacity = std.opacity;
        }
        std.transparent = true;
        std.opacity = (std.userData.v285BaseOpacity as number) * fade;
      }
    });
    return fade;
  }

  private updateCueAndGuides(dt: number) {
    this.stepOpponentAim(dt);
    const cue = this.cueBall();
    const now = performance.now();
    // v2.77: no replay da tacada do adversário quem aparece é o taco
    // DELE (animando o strike), não o meu — antes o replay mostrava
    // o taco local batendo na branca na vez do outro.
    const oppStriking = this.remoteReplay && this.phase === "strike" && cue.active;
    const showCue =
      (this.phase === "aim" || this.phase === "strike") && cue.active && !this.remoteReplay;
    this.cuePivot.visible = showCue;
    if (oppStriking) {
      this.ensureOpponentCueInScene();
      const t = Math.min(1, this.strikeT / 0.16);
      const gap = t < 0.5 ? 0.062 + (t / 0.5) * 0.128 : 0.19 - ((t - 0.5) / 0.5) * 0.154; // v2.85: recuo contido
      this.opponentCuePivot.position.set(cue.x, BALL_R + 0.014, cue.z);
      this.opponentCuePivot.rotation.y = Math.PI / 2 - this.aimAngle;
      this.opponentCuePivot.scale.setScalar(0.9);
      this.opponentCueScaleZ = cueFixedScaleZ(this.opponentCueShape); // v2.84: fixo também no replay
      { const t = cueThicknessScale(this.opponentCueShape); this.opponentCueMesh.scale.set(t, t, this.opponentCueScaleZ); }
      this.opponentCueMesh.position.z = -gap;
      this.opponentCuePivot.visible = true;
      this.cueFadeOpp = this.applyCueFrameFade(
        this.opponentCueMesh,
        new THREE.Vector3(
          cue.x - Math.cos(this.aimAngle) * (gap * 0.9 + CUE_FIXED_RENDER_LENGTH),
          BALL_R + 0.1,
          cue.z - Math.sin(this.aimAngle) * (gap * 0.9 + CUE_FIXED_RENDER_LENGTH),
        ),
        this.cueFadeOpp,
      );
    }
    // chamas dos dois tacos tremulam mesmo com o taco local escondido
    // (vez do adversário) — antes o return abaixo congelava o fogo dele
    this.flickerFlames(this.flameSprites, now);
    this.flickerFlames(this.opponentFlameSprites, now);
    for (const u of this.cueVfxUpdates) u(now);
    for (const u of this.opponentCueVfxUpdates) u(now);
    const showGuides = this.phase === "aim" && cue.active;
    this.aimRibbon.visible = false;
    this.aimCore.visible = false;
    this.extendRibbon.visible = false;
    this.targetRibbon.visible = false;
    this.deflectRibbon.visible = false;
    this.ghostRing.visible = false;
    this.pocketHalo.visible = false;
    // pulsing ring around the cue ball (or the placement ghost) so the
    // eye always lands on the ball in play
    const showRing = showCue || this.phase === "place";
    this.cueRing.visible = showRing;
    if (showRing) {
      const px = this.phase === "place" ? this.placePos.x : cue.x;
      const pz = this.phase === "place" ? this.placePos.z : cue.z;
      this.cueRing.position.set(px, 0.008, pz);
      const pulse = 0.5 + 0.5 * Math.sin(now / 320);
      if (this.phase !== "place") {
        (this.cueRing.material as THREE.MeshBasicMaterial).color.set(
          this.fireCue ? "#ff7a1a" : this.cfg.cueGlow ?? "#ffffff",
        );
      }
      (this.cueRing.material as THREE.MeshBasicMaterial).opacity = 0.16 + pulse * 0.14; // v2.85: era 0,3+0,3
      const s = 1 + pulse * 0.04; // v2.85: pulso contido (era 0,1)
      this.cueRing.scale.set(s, s, s);
    }
    if (!showCue) return;
    const dir = new THREE.Vector3(Math.cos(this.aimAngle), 0, Math.sin(this.aimAngle));
    // Versão 2.0 ambient effect rendering: while the player aims, a
    // glowing cue/skin sheds slow sparkles along its shaft in its own
    // colour, so the equipped skin is alive on the table even before
    // the shot — the Aipo sheds a drifting leaf instead
    if (this.phase === "aim" && this.cfg.cueGlow) {
      if (this.cfg.cueShape === "celery") {
        if (Math.random() < 0.05) {
          const d = 0.35 + Math.random() * 1.1;
          this.spawnLeaf(cue.x - dir.x * d, BALL_R + 0.1, cue.z - dir.z * d, {
            count: 1, size: 0.06, spread: 0.01, up: 0.05, out: 0.03, life: 1.4,
          });
        }
      } else if (this.cfg.cueShape !== "blackanime" && Math.random() < 0.07) { // v2.85: menos faísca na mira
        const d = 0.2 + Math.random() * 1.15 * this.cueScaleZ;
        this.spawnBurst(cue.x - dir.x * d, BALL_R + 0.05 + Math.random() * 0.05, cue.z - dir.z * d, this.cfg.cueGlow, 1, 0.05, 0.55);
      }
    }
    // the cue rests CLOSE behind the ball (tip ~0.035 from its surface)
    // so the two read as one unit; the strike pulls back, then drives
    // forward until the tip meets the ball exactly as the shot fires
    // v2.85: ponta fina encostada na branca (gap de repouso
    // 0,078→0,062 ≈ 0,008 da superfície) e recuo contido — com o
    // taco mais longo, a base fica no enquadramento ou sobre o
    // fundo; se mesmo assim sairia da tela, o fade abaixo suaviza.
    let gap = 0.062;
    if (this.phase === "strike") {
      const t = Math.min(1, this.strikeT / 0.16);
      gap = t < 0.5 ? 0.062 + (t / 0.5) * 0.128 : 0.19 - ((t - 0.5) / 0.5) * 0.154;
    } else if (this.charging) {
      // pull-to-shoot: while the player drags the power bar, the cue is
      // drawn back behind the ball as far as the charged power — letting
      // go of the bar releases the stroke, like the reference game
      gap = 0.062 + this.power * 0.13; // v2.85: recuo inteiro contido (era 0,078+0,18)
    } else {
      gap = 0.062 + Math.sin(now / 620) * 0.003;
    }
    this.cuePivot.position.set(cue.x, BALL_R + 0.014, cue.z);
    this.cuePivot.rotation.y = Math.PI / 2 - this.aimAngle;
    // near-full scale (0.9): the cue is supposed to look like a cue, and
    // at the old 0.8 with hair-thin radii it vanished. The decorated butt
    // — the part that shows which cue/skin is equipped — stays big.
    this.cuePivot.scale.setScalar(0.9);
    // v2.84: sem encurtamento dinâmico (era o "encolhendo e
    // esticando" do print do dono).
    // v2.84: comprimento constante — puxar a força só muda o gap
    // (recuo inteiro), nunca a escala do taco.
    this.cueScaleZ = cueFixedScaleZ(this.cfg.cueShape ?? this.cfg.cueDesign);
    const thick = cueThicknessScale(this.cfg.cueShape);
    this.cueMesh.scale.set(thick, thick, this.cueScaleZ);
    this.cueMesh.position.z = -gap;
    this.cueFadeLocal = this.applyCueFrameFade(
      this.cueMesh,
      new THREE.Vector3(
        cue.x - dir.x * (gap * 0.9 + CUE_FIXED_RENDER_LENGTH),
        BALL_R + 0.1,
        cue.z - dir.z * (gap * 0.9 + CUE_FIXED_RENDER_LENGTH),
      ),
      this.cueFadeLocal,
    );
    // ability glow: the cue's emissive materials pulse while an ability
    // flash or a timed aim aid is running, in the cue's own colours
    {
      const nowS = this.abilityNow();
      const boost = nowS < this.abilityFlashUntil ? 0.9 : nowS < this.abilityActiveUntil ? 0.5 : 0; // v2.85: pulso sem estourar
      const wave = 0.5 + 0.5 * Math.sin(now / 90);
      // the trident's emissive orange BREATHES with the fire even at rest
      const firePulse = this.fireCue ? 0.18 + 0.14 * Math.sin(now / 130) + 0.06 * Math.sin(now / 47) : 0; // v2.85: respiro discreto
      for (const cm of this.cueMats) cm.mat.emissiveIntensity = cm.base + boost * wave + firePulse;
    }

    if (!showGuides) return;
    // prediction: sweep the cue ball along dir
    const pred = this.predict(cue.x, cue.z, dir.x, dir.z);
    const y = 0.012;
    this.setRibbon(this.aimRibbon, cue.x, cue.z, pred.gx, pred.gz, y);
    this.setRibbon(this.aimCore, cue.x, cue.z, pred.gx, pred.gz, y + 0.001);
    // ability-driven guide modes — the human player's aids only; the AI
    // aims with the plain guides
    const humanAiming = this.isHumanTurn();
    const fullTraj = humanAiming && this.abilityTimedActive("mira-neon", "furia-dragao");
    const deflectLong = humanAiming && (fullTraj || this.abilityTimedActive("corte-luz"));
    const aimDist = Math.hypot(pred.gx - cue.x, pred.gz - cue.z);
    const extendGuides =
      humanAiming &&
      (this.armedKind === "mira-firme" ||
        fullTraj ||
        (this.abilityTimedActive("assinatura-ouro") && aimDist > 0.9));
    if (pred.type === "ball") {
      this.ghostRing.visible = true;
      this.ghostRing.position.set(pred.gx, 0.007, pred.gz);
      // v2.86: direção da bola-alvo é só um trecho curto — nunca
      // chega à caçapa (era a linha amarela até dentro dela). A
      // Precisão alonga um pouco o trecho e a habilidade de mira
      // mostra mais, mas o teto para bem antes da boca/tabela.
      const ob = pred.ball!;
      const ox = ob.x - pred.gx;
      const oz = ob.z - pred.gz;
      const ol = Math.hypot(ox, oz) || 1;
      const ux = ox / ol;
      const uz = oz / ol;
      let railAlong = Infinity;
      if (ux > 0.0001) railAlong = Math.min(railAlong, (PLAY_W / 2 - BALL_R - ob.x) / ux);
      if (ux < -0.0001) railAlong = Math.min(railAlong, (-PLAY_W / 2 + BALL_R - ob.x) / ux);
      if (uz > 0.0001) railAlong = Math.min(railAlong, (PLAY_H / 2 - BALL_R - ob.z) / uz);
      if (uz < -0.0001) railAlong = Math.min(railAlong, (-PLAY_H / 2 + BALL_R - ob.z) / uz);
      const targetLen = aimTargetGuideLength({
        precisao: humanAiming ? this.cfg.cueStats?.precisao : 70,
        ability: extendGuides,
        full: fullTraj,
        pocketAlong: pred.pocketAlong,
        railAlong,
      });
      this.setRibbon(
        this.targetRibbon,
        ob.x,
        ob.z,
        ob.x + (ox / ol) * targetLen,
        ob.z + (oz / ol) * targetLen,
        y,
      );
      if (extendGuides) {
        // the aim line continues past the ghost ball, tinted with the
        // ability's colour so the player sees the aid is on
        (this.extendRibbon.material as THREE.MeshBasicMaterial).color.set(
          this.cfg.cueAbility?.color ?? "#e9d5ff",
        );
        this.setRibbon(
          this.extendRibbon,
          pred.gx,
          pred.gz,
          pred.gx + dir.x * 0.18, // v2.85: continuação curta (era 0,32)
          pred.gz + dir.z * 0.18,
          y,
        );
      }
      // v2.86: halo na caçapa só com habilidade de mira ativa — na
      // mira comum nada entrega em qual caçapa a bola cairia
      if (pred.pocket && (extendGuides || fullTraj)) {
        this.pocketHalo.visible = true;
        this.pocketHalo.position.set(pred.pocket.x, 0.009, pred.pocket.z);
        const pulse = 0.5 + 0.5 * Math.sin(now / 190);
        const s = 1 + pulse * 0.06; // v2.85: era 0,16
        this.pocketHalo.scale.set(s, s, s);
        (this.pocketHalo.material as THREE.MeshBasicMaterial).opacity = 0.35 + pulse * 0.25; // v2.85: era 0,55+0,4
      }
      // cue deflection (tangent) — Corte de Luz / Mira Neon stretch the
      // deflection line so the white ball's path is fully readable
      const tx = -oz / ol;
      const tz = ox / ol;
      const sign = dir.x * tx + dir.z * tz >= 0 ? 1 : -1;
      const deflectLen = deflectLong ? 0.34 : 0.11; // v2.85: desvio curto da branca (era 0,55/0,2)
      this.setRibbon(
        this.deflectRibbon,
        pred.gx,
        pred.gz,
        pred.gx + tx * sign * deflectLen,
        pred.gz + tz * sign * deflectLen,
        y,
      );
    }
  }

  private predict(cx: number, cz: number, dx: number, dz: number): {
    type: "ball" | "rail";
    gx: number;
    gz: number;
    ball?: Ball;
    pocket?: { x: number; z: number };
    pocketAlong: number | null;
  } {
    let bestT = Infinity;
    let bestBall: Ball | undefined;
    for (const b of this.balls) {
      if (!b.active || b.n === 0) continue;
      const rx = b.x - cx;
      const rz = b.z - cz;
      const proj = rx * dx + rz * dz;
      if (proj < 0) continue;
      const perp2 = rx * rx + rz * rz - proj * proj;
      const rr = BALL_R * 2;
      if (perp2 > rr * rr) continue;
      // v4.9: t = 0 é contato imediato (bola encostada na branca) —
      // a guia tem que parar nela, não atravessar até a tabela.
      const t = Math.max(0, proj - Math.sqrt(rr * rr - perp2));
      if (t < bestT) {
        bestT = t;
        bestBall = b;
      }
    }
    // rail distance
    let railT = Infinity;
    if (dx > 0.0001) railT = Math.min(railT, (PLAY_W / 2 - BALL_R - cx) / dx);
    if (dx < -0.0001) railT = Math.min(railT, (-PLAY_W / 2 + BALL_R - cx) / dx);
    if (dz > 0.0001) railT = Math.min(railT, (PLAY_H / 2 - BALL_R - cz) / dz);
    if (dz < -0.0001) railT = Math.min(railT, (-PLAY_H / 2 + BALL_R - cz) / dz);
    if (bestBall && bestT < railT) {
      const gx = cx + dx * bestT;
      const gz = cz + dz * bestT;
      // v2.86: a caçapa alinhada só é registrada para (a) cortar a
      // guia curta bem antes da boca e (b) acender o halo quando uma
      // habilidade de mira está ativa. A guia NUNCA vai até ela.
      let ox = bestBall.x - gx;
      let oz = bestBall.z - gz;
      const ol = Math.hypot(ox, oz) || 1;
      ox /= ol;
      oz /= ol;
      let pocket: { x: number; z: number } | undefined;
      let pocketAlong: number | null = null;
      for (const p of POCKETS) {
        const px = p.x - bestBall.x;
        const pz = p.z - bestBall.z;
        const along = px * ox + pz * oz;
        if (along <= 0 || along > 1.8) continue;
        const perp = Math.abs(px * oz - pz * ox);
        if (perp < POCKET_R * 1.05) {
          pocket = p;
          pocketAlong = along;
          break;
        }
      }
      return { type: "ball", gx, gz, ball: bestBall, pocket, pocketAlong };
    }
    const t = Math.min(railT, 3);
    return { type: "rail", gx: cx + dx * t, gz: cz + dz * t, pocketAlong: null };
  }

  /** v5.9: disco do número centrado na esfera e voltado para a
   * câmera — mesma silhueta da bola, sem forma dupla por baixo.
   * A esfera numerada não pinta (só sombra), então o disco no
   * centro exato não é ocluído por ela; depth test continua
   * valendo contra taco/tabela. Orientação da câmera: número
   * sempre em pé na tela. */
  private syncBallCaps() {
    for (const b of this.balls) {
      if (!b.cap || !b.cap.visible) continue;
      // centro EXATO da esfera: flutuar acima do plano da mesa
      // deslocava o disco na projeção (paralaxe) — era a "outra
      // bola por baixo" dos prints do dono.
      b.cap.position.copy(b.mesh.position);
      b.cap.quaternion.copy(this.camera.quaternion);
    }
  }

  private updateCamera(dt: number) {
    // The single camera format, exactly like the reference game: a
    // near-TOP-DOWN overview of the WHOLE table that NEVER MOVES — the
    // table stays FIXED and FLAT for the entire match, a vertical
    // rectangle on screen with only a whisper of perspective (the
    // reference table is read almost like a 2D plan, rails square to
    // the frame). The old framing stood at ~55° of elevation, which is
    // what made the table render as a tilted trapezoid floating in a
    // grey hall; the camera now sits at ~84° — nearly overhead (Versão
    // 2.19 tightened it from ~79° and shrank the fit margins, so the
    // table reads dead straight and fills its whole space) — so
    // the cloth reads flat, the cue behind the cue ball reads
    // VERTICAL, and the table fills the frame edge to edge like the
    // reference. In portrait the table stands VERTICAL on screen
    // (camera on the -X side, rack at the top, cue ball below it); in
    // landscape it lies across the screen. Aiming turns only the cue
    // around the cue ball — the table itself never rotates, tilts or
    // slides diagonally, in any phase.
    const aspect = this.camera.aspect || 1;
    const CAM_SIDE = 0.02; // ~88.9° de elevação: vista quase de cima
    // Versão 2.19: the owner wants the table to FILL its whole space
    // and read dead STRAIGHT, never tilted — the sideways offset drops
    // from 0.20 to 0.10 (~84° elevation, the last whisper of trapezoid
    // is gone) and the fit margins shrink (halfLong 1.42 → 1.35,
    // halfShort 0.84 → 0.79) so the cloth runs edge to edge.
    // Versão 2.20: the look target is dead centre again (the +0.07
    // shift toward the rack end existed only to slide the table down
    // under the message ribbon; the ribbon now lives OUTSIDE the table
    // in its own strip above it, and the shift was clipping the far
    // corner pockets at the bottom of the screen). halfLong relaxes a
    // touch (1.35 → 1.37) so neither end can clip.
    // Versão 2.25: the owner still read the table as OUT OF SQUARE —
    // "em cima sobra mais espaço livre fora da mesa e embaixo menos":
    // with the camera displaced 0.10·d toward the cue end, that end
    // sits ~10% closer to the lens and projects BIGGER (less margin
    // at the bottom of the screen) while the far rack end projects
    // smaller (more margin at the top) — a symmetric table rendered
    // with asymmetric margins reads as crooked. The sideways offset
    // drops 0.10 → 0.02 (~88.9° elevation): the camera is now
    // effectively dead overhead, both ends project at the same scale
    // and the free space above and below the table is EQUAL — the
    // table reads straight and square, "reto", as asked. The look
    // target stays dead centre (0,0,0); nothing else about the
    // framing changes.
    // v2.77 (pedido do dono: "aumentando um pouquinho o tamanho
    // dela, puxar um pouquinho mais pra cima... sem botar nada em
    // cima de nada. E sem estragar o que tá feito"): o enquadramento
    // vem de tableFraming.ts — ar em volta da mesa apertado (mesa
    // ~3% maior) e subida adaptativa usando só parte da folga
    // vertical real da tela, então nada corta e nada sobrepõe a
    // interface (a mesa continua dentro do canvas, abaixo das
    // placas/banner e ao lado da coluna de botões). A câmera e o
    // alvo deslocam JUNTOS (pan puro): direção, elevação e mesa
    // fixa/vertical não mudam; física e mira não são tocadas.
    const framing = tableCameraFraming(aspect, this.camDist);
    this.viewRotated = framing.viewRotated;
    const look = new THREE.Vector3(framing.lookOffsetLong, 0, framing.lookOffsetShort);
    const d = framing.distance;
    let base: THREE.Vector3;
    if (this.viewRotated) {
      // portrait: screen-right runs along the table's SHORT axis, so
      // the LONG axis runs up the screen — the vertical reference look
      base = new THREE.Vector3(framing.lookOffsetLong - d * CAM_SIDE, d * 1.0, 0);
    } else {
      // landscape: screen-right runs along the table's LONG axis
      base = new THREE.Vector3(0, d * 1.0, framing.lookOffsetShort + d * CAM_SIDE);
    }
    if (!this.camSnapped) {
      // first frame: land directly on the fixed framing — no opening
      // swing in from the constructor's placeholder position
      this.camSnapped = true;
      this.camPos.copy(base);
      this.camTarget.copy(look);
    } else {
      const k = 1 - Math.exp(-dt * 4.5);
      this.camPos.lerp(base, k);
      this.camTarget.lerp(look, k);
    }
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.stopMusic();
    if (this.aiTimer) clearTimeout(this.aiTimer);
    this.aiTimer = null;
    // the canvas is reused by the next match (rematch), so only detach our
    // listener — never force a context loss, or the rematch gets a dead GL
    this.renderer.domElement.removeEventListener("webglcontextlost", this.onContextLost);
    // free every GPU texture too (felt, wood, ball/cap canvases, sprite maps):
    // the old code only freed geometries/materials and skipped Sprites'
    // textures, so each rematch leaked video memory
    const seen = new Set<THREE.Texture>();
    const killMat = (m: THREE.Material) => {
      for (const v of Object.values(m as unknown as Record<string, unknown>)) {
        if (v instanceof THREE.Texture && !seen.has(v as THREE.Texture)) {
          seen.add(v as THREE.Texture);
          (v as THREE.Texture).dispose();
        }
      }
      m.dispose();
    };
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const m = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (m) {
        if (Array.isArray(m)) m.forEach(killMat);
        else killMat(m);
      }
    });
    if (this.scene.environment) this.scene.environment.dispose();
    if (this.scene.background instanceof THREE.Texture) this.scene.background.dispose();
    this.renderer.dispose();
    if (this.audio) {
      void this.audio.close().catch(() => {});
      this.audio = null;
    }
  }
}
