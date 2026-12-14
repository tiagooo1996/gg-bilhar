// GG Bilhar — procedural cue surface art.
//
// The complaint this module answers: in a match every cue was a plain
// coloured cylinder, while its reference render is an ENGRAVED gold cue,
// a black cue with red flames, a crystal cue, a neon-circuit cue… This
// painter draws each design's real surface artwork — filigree, scales,
// flames, circuits, hex grips, lava cracks, lightning spirals, facets,
// runes, waves — onto canvas textures for the shaft and the butt, plus a
// matching emissive map so the glowing details (circuits, cracks, runes,
// flames) genuinely emit light on the table. The engine (match) and
// ItemPreview (shop) both consume it, so preview and match can no longer
// drift apart. Designs are keyed from the catalog (ShopItem.cueDesign)
// and painted from the item's own colours, so Painel Admin colour edits
// still flow through.

import * as THREE from "three";
import type { CueDesign } from "./catalog";

export interface CueFinish {
  metalness: number;
  roughness: number;
  transparent?: boolean;
  opacity?: number;
  emissiveIntensity: number;
}

export interface CueSurfaceResult {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture | null;
  emissiveColor: string;
  finish: CueFinish;
}

type Role = "base" | "alt" | "gold" | "silver" | "dark" | "glow" | "white" | string;

interface Layer {
  k: string;
  c?: Role;
  a?: number; // alpha 0..1
  g?: boolean; // also draw into the emissive map
  s?: number; // scale / position parameter
}

interface DesignDef {
  finish: Partial<CueFinish>;
  glowDefault: string;
  shaft: Layer[];
  butt: Layer[];
}

const GOLD = "#e9c860";
const SILVER = "#d7dbe0";
const DARK = "#0a0a10";

/** Designs internos de superfície (pente fino B-V6): Rena não usa
 * mais o christmas-art do Noel e Black Anime não reusa o red-flames
 * do Taco Vermelho. Não entram no CueDesign do catálogo/servidor —
 * engine/preview mapeiam pela forma ao pintar. */
export type InternalCueDesign = CueDesign | "reindeer-art" | "black-anime-art";

const DESIGNS: Record<InternalCueDesign, DesignDef> = {
  wood: {
    // v3.6 (dono: "só melhore os tacos muito simples sem efeito"):
    // Clássico ganha veios ricos, enrolamento de linho, anéis
    // dourados e brilho quente discreto — clássico, não neon.
    finish: { metalness: 0.18, roughness: 0.34, emissiveIntensity: 0.32 },
    glowDefault: "#f5c542",
    shaft: [
      { k: "grain", c: "#8a5a2b", a: 0.55 },
      { k: "grain", c: "#e8c188", a: 0.4 },
      { k: "ringbands", c: GOLD, a: 0.85, s: 0.1 },
      { k: "stars", c: "glow", a: 0.28, g: true },
    ],
    butt: [
      { k: "grain", c: "#2e1c0d", a: 0.55 },
      { k: "lattice", c: GOLD, a: 0.55 },
      { k: "filigree", c: GOLD, a: 0.5 },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.12 },
    ],
  },
  "carbon-pro": {
    // v3.6: carbono com trama marcada, filete azul elétrico aceso e
    // detalhes cromados — profissional premium, com efeito.
    finish: { metalness: 0.65, roughness: 0.3, emissiveIntensity: 0.55 },
    glowDefault: "#38bdf8",
    shaft: [
      { k: "carbon", a: 0.75 },
      { k: "circuit", c: "glow", a: 0.5, g: true },
      { k: "ringbands", c: SILVER, a: 0.9, s: 0.12 },
      { k: "ringbands", c: "glow", a: 0.85, s: 0.3, g: true },
    ],
    butt: [
      { k: "carbon", a: 0.8 },
      { k: "hexgrid", c: "glow", a: 0.45, g: true },
      { k: "filigree", c: SILVER, a: 0.6 },
      { k: "ringbands", c: SILVER, a: 0.9, s: 0.14 },
    ],
  },
  "gold-engraved": {
    finish: { metalness: 0.95, roughness: 0.3, emissiveIntensity: 0.55 },
    glowDefault: "#a855f7",
    shaft: [
      { k: "filigree", c: "#8a5f10", a: 0.85 },
      { k: "lattice", c: "#8a5f10", a: 0.5 },
      { k: "stars", c: "glow", a: 0.5, g: true },
    ],
    butt: [
      { k: "knurl", c: "#8a5f10", a: 0.55 },
      { k: "filigree", c: "#8a5f10", a: 0.8 },
      { k: "ringbands", c: "#8a5f10", a: 0.9, s: 0.1 },
    ],
  },
  "silver-engraved": {
    finish: { metalness: 0.95, roughness: 0.28, emissiveIntensity: 0.5 },
    glowDefault: "#a855f7",
    shaft: [
      // v3.6: prata polida de verdade (painéis negros só como
      // detalhe, sem apagar o cabo prateado)
      { k: "panels", c: DARK, a: 0.38 },
      { k: "inlay", c: "#3f4652", a: 0.75 },
      { k: "filigree", c: "#8a5f10", a: 0.35 },
      { k: "smoke", c: "glow", a: 0.35, g: true },
    ],
    butt: [
      { k: "carbon", a: 0.5 },
      { k: "filigree", c: SILVER, a: 0.95 },
      { k: "ringbands", c: SILVER, a: 0.9, s: 0.12 },
    ],
  },
  "red-flames": {
    finish: { metalness: 0.3, roughness: 0.34, emissiveIntensity: 1.0 },
    glowDefault: "#ef4444",
    shaft: [
      { k: "flames", c: "#dc2626", a: 0.95, g: true },
      { k: "flames", c: "#f97316", a: 0.7, s: 0.6, g: true },
    ],
    butt: [
      { k: "lattice", c: "#dc2626", a: 0.4 },
      { k: "flames", c: "#dc2626", a: 0.95, g: true },
      { k: "flames", c: "#fbbf24", a: 0.55, s: 0.5, g: true },
    ],
  },
  "neon-circuit": {
    finish: { metalness: 0.6, roughness: 0.3, emissiveIntensity: 1.25 },
    glowDefault: "#a855f7",
    shaft: [
      { k: "circuit", c: "glow", a: 0.95, g: true },
      { k: "ringbands", c: "glow", a: 0.9, s: 0.08, g: true },
    ],
    butt: [
      { k: "carbon", a: 0.55 },
      { k: "hexgrid", c: "glow", a: 0.95, g: true },
      { k: "ringbands", c: "glow", a: 0.9, s: 0.9, g: true },
    ],
  },
  crystal: {
    finish: { metalness: 0.05, roughness: 0.07, transparent: true, opacity: 0.93, emissiveIntensity: 1.0 },
    glowDefault: "#38bdf8",
    shaft: [
      { k: "facets", a: 0.9 },
      { k: "bolt", c: "glow", a: 0.55, g: true },
      { k: "stars", c: "white", a: 0.8, g: true },
    ],
    butt: [
      { k: "facets", a: 1 },
      { k: "bolt", c: "glow", a: 0.5, g: true },
      { k: "stars", c: "glow", a: 0.7, g: true },
    ],
  },
  legend: {
    // v3.6: Lendário GG imponente — ouro gravado, gemas roxas
    // acesas e aura dourada.
    finish: { metalness: 0.8, roughness: 0.24, emissiveIntensity: 0.9 },
    glowDefault: "#f5c542",
    shaft: [
      { k: "filigree", c: GOLD, a: 0.95 },
      { k: "inlay", c: "#a855f7", a: 0.85, g: true },
      { k: "stars", c: "glow", a: 0.45, g: true },
      { k: "ringbands", c: GOLD, a: 0.95, s: 0.1 },
    ],
    butt: [
      { k: "lattice", c: GOLD, a: 0.75 },
      { k: "filigree", c: GOLD, a: 1 },
      { k: "knurl", c: "#8a5f10", a: 0.5 },
      { k: "ringbands", c: GOLD, a: 0.95, s: 0.14 },
    ],
  },
  elite: {
    // v3.6: Elite GG com identidade de verdade — circuito roxo
    // aceso, filigrana dourada e gemas roxas na base.
    finish: { metalness: 0.7, roughness: 0.26, emissiveIntensity: 1.05 },
    glowDefault: "#a855f7",
    shaft: [
      { k: "circuit", c: "glow", a: 0.9, g: true },
      { k: "filigree", c: GOLD, a: 0.75 },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.1 },
      { k: "stars", c: "glow", a: 0.4, g: true },
    ],
    butt: [
      { k: "hexgrid", c: "glow", a: 0.8, g: true },
      { k: "filigree", c: GOLD, a: 0.9 },
      { k: "inlay", c: "glow", a: 0.85, g: true },
      { k: "ringbands", c: GOLD, a: 0.95, s: 0.14 },
    ],
  },
  "trident-regal": {
    finish: { metalness: 0.45, roughness: 0.3, emissiveIntensity: 0.8 },
    glowDefault: "#f97316",
    shaft: [
      { k: "inlay", c: GOLD, a: 0.95 },
      { k: "inlay", c: "glow", a: 0.0, s: 0 },
      { k: "gem", c: "#a855f7", a: 0.9, s: 0.52 },
    ],
    butt: [
      { k: "lattice", c: GOLD, a: 0.85 },
      { k: "hexgrid", c: "#a855f7", a: 0.65, g: true },
      { k: "filigree", c: GOLD, a: 0.8 },
      { k: "flames", c: "glow", a: 0.5, s: 0.55, g: true },
    ],
  },
  "dragon-scales": {
    finish: { metalness: 0.55, roughness: 0.32, emissiveIntensity: 0.85 },
    glowDefault: "#fb4d1a",
    shaft: [{ k: "carbon", a: 0.65 }, { k: "smoke", c: "#a855f7", a: 0.3, g: true }],
    butt: [
      { k: "scales", c: "#5e3c08", a: 0.95 },
      { k: "scales", c: GOLD, a: 0.45 },
      { k: "flames", c: "#dc2626", a: 0.75, s: 0.62, g: true },
      { k: "filigree", c: GOLD, a: 0.7 },
    ],
  },
  "pen-gold": {
    finish: { metalness: 0.95, roughness: 0.24, emissiveIntensity: 0.5 },
    glowDefault: "#f5c542",
    shaft: [{ k: "ringbands", c: "#8a5f10", a: 0.85, s: 0.3 }],
    butt: [
      { k: "knurl", c: "#8a5f10", a: 0.5, s: 0.3 },
      { k: "hexgrid", c: "#8a5f10", a: 0.65, s: 0 },
      { k: "ringbands", c: "#8a5f10", a: 0.9, s: 0.55 },
    ],
  },
  "saber-energy": {
    finish: { metalness: 0.3, roughness: 0.25, emissiveIntensity: 1.5 },
    glowDefault: "#22d3ee",
    shaft: [
      { k: "energycore", c: "glow", a: 1, g: true },
      { k: "bolt", c: "#a855f7", a: 0.65, g: true },
      { k: "stars", c: "white", a: 0.7, g: true },
    ],
    butt: [
      { k: "rope", c: GOLD, a: 0.95 },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.15 },
      { k: "gem", c: "glow", a: 0.85, s: 0.62, g: true },
    ],
  },
  "rocket-art": {
    finish: { metalness: 0.35, roughness: 0.36, emissiveIntensity: 0.4 },
    glowDefault: "#f97316",
    shaft: [{ k: "grain", c: "#c8a86a", a: 0.3 }],
    butt: [
      { k: "panels", c: "#dc2626", a: 0.9 },
      { k: "ringbands", c: "#8a5f10", a: 0.85, s: 0.2 },
    ],
  },
  "glove-art": {
    finish: { metalness: 0.5, roughness: 0.32, emissiveIntensity: 0.8 },
    glowDefault: "#a855f7",
    shaft: [
      { k: "filigree", c: GOLD, a: 0.85 },
      { k: "circuit", c: "glow", a: 0.6, g: true },
    ],
    butt: [{ k: "filigree", c: GOLD, a: 0.9 }, { k: "inlay", c: "glow", a: 0.6, g: true }],
  },
  "umbrella-art": {
    finish: { metalness: 0.5, roughness: 0.32, emissiveIntensity: 0.8 },
    glowDefault: "#a855f7",
    shaft: [
      { k: "carbon", a: 0.5 },
      { k: "spiral", c: "glow", a: 0.55, g: true },
      { k: "filigree", c: GOLD, a: 0.6 },
    ],
    butt: [
      { k: "quilt", c: GOLD, a: 0.55 },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.12 },
    ],
  },
  "racket-art": {
    finish: { metalness: 0.55, roughness: 0.32, emissiveIntensity: 0.85 },
    glowDefault: "#a855f7",
    shaft: [
      { k: "carbon", a: 0.6 },
      { k: "filigree", c: GOLD, a: 0.8 },
      { k: "circuit", c: "glow", a: 0.55, g: true },
    ],
    butt: [{ k: "carbon", a: 0.6 }, { k: "inlay", c: GOLD, a: 0.8 }],
  },
  "celery-art": {
    finish: { metalness: 0.1, roughness: 0.42, emissiveIntensity: 0.4 },
    glowDefault: "#4ade80",
    shaft: [{ k: "ribs", c: "#5da244", a: 0.65 }, { k: "ringbands", c: GOLD, a: 0.95, s: 0.25 }],
    butt: [{ k: "ribs", c: "#5da244", a: 0.6 }, { k: "ringbands", c: GOLD, a: 0.95, s: 0.4 }],
  },
  lava: {
    finish: { metalness: 0.3, roughness: 0.36, emissiveIntensity: 1.2 },
    glowDefault: "#ff5a00",
    shaft: [{ k: "cracks", c: "glow", a: 1, g: true }],
    butt: [{ k: "cracks", c: "glow", a: 1, g: true }, { k: "gem", c: "#ef4444", a: 0.95, s: 0.5, g: true }],
  },
  "ice-crystal": {
    finish: { metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0.95, emissiveIntensity: 1.0 },
    glowDefault: "#38bdf8",
    shaft: [{ k: "facets", a: 0.85 }, { k: "stars", c: "white", a: 0.7, g: true }],
    butt: [{ k: "facets", a: 0.95 }, { k: "snowflake", c: "white", a: 0.95, s: 0.5, g: true }],
  },
  lightning: {
    finish: { metalness: 0.4, roughness: 0.3, emissiveIntensity: 1.25 },
    glowDefault: "#facc15",
    shaft: [{ k: "boltspiral", c: "glow", a: 0.95, g: true }],
    butt: [{ k: "boltspiral", c: "glow", a: 0.95, g: true }, { k: "ringbands", c: GOLD, a: 0.8, s: 0.1 }],
  },
  "phantom-art": {
    finish: { metalness: 0.4, roughness: 0.3, emissiveIntensity: 1.1 },
    glowDefault: "#a855f7",
    shaft: [{ k: "spiral", c: "#4c1d95", a: 0.8 }, { k: "smoke", c: "glow", a: 0.5, g: true }],
    butt: [{ k: "spiral", c: "#4c1d95", a: 0.8 }, { k: "gem", c: "glow", a: 0.95, s: 0.5, g: true }],
  },
  "dragonking-art": {
    finish: { metalness: 0.5, roughness: 0.32, emissiveIntensity: 0.9 },
    glowDefault: "#10b981",
    shaft: [{ k: "scales", c: "#04382a", a: 0.9 }, { k: "spiral", c: GOLD, a: 0.85 }],
    butt: [{ k: "scales", c: "#04382a", a: 0.95 }, { k: "spiral", c: GOLD, a: 0.9 }, { k: "smoke", c: "glow", a: 0.35, g: true }],
  },
  "phoenix-art": {
    finish: { metalness: 0.45, roughness: 0.32, emissiveIntensity: 1.0 },
    glowDefault: "#ef4444",
    shaft: [{ k: "feathers", c: GOLD, a: 0.85 }, { k: "flames", c: "#f59e0b", a: 0.5, s: 0.6, g: true }],
    butt: [{ k: "feathers", c: GOLD, a: 0.95 }, { k: "gem", c: "#f59e0b", a: 0.9, s: 0.5, g: true }],
  },
  "divine-art": {
    finish: { metalness: 0.5, roughness: 0.28, emissiveIntensity: 0.95 },
    glowDefault: "#fde68a",
    shaft: [{ k: "filigree", c: GOLD, a: 0.8 }, { k: "stars", c: GOLD, a: 0.9, g: true }],
    butt: [{ k: "feathers", c: GOLD, a: 0.7 }, { k: "stars", c: "glow", a: 0.95, g: true }, { k: "ringbands", c: GOLD, a: 0.9, s: 0.12 }],
  },
  "venom-art": {
    // Versão 2.28: matched to the owner's own render of the Venom cue —
    // a BLACK cue with a green skull on the wrap and toxic-green flames
    // climbing the shaft. The base comes from the item's cueColors
    // (near-black now), the skull stays painted on the butt and the
    // shaft carries flames instead of waves, all in the toxic green.
    finish: { metalness: 0.35, roughness: 0.34, emissiveIntensity: 1.05 },
    glowDefault: "#39ff14",
    shaft: [{ k: "flames", c: "glow", a: 0.8, s: 0.75, g: true }, { k: "smoke", c: "glow", a: 0.4, g: true }],
    butt: [{ k: "skull", c: "glow", a: 0.95, s: 0.48, g: true }, { k: "flames", c: "glow", a: 0.6, g: true }],
  },
  "dragon-stars": {
    // Passe Dragon (Versão 2.30): matched to the owner's render of the
    // free-track cue — light wood shaft, dark-teal butt covered in
    // orange stars with gold bands, and cyan runes glowing around it.
    // The base comes from the item's cueColors (wood / teal); the stars
    // stay orange and unlit, the runes carry the cyan emissive.
    finish: { metalness: 0.25, roughness: 0.42, emissiveIntensity: 0.7 },
    glowDefault: "#22d3ee",
    shaft: [{ k: "grain", c: "#a4712f", a: 0.3 }, { k: "grain", c: "#f3d9a4", a: 0.22 }, { k: "ringbands", c: GOLD, a: 0.85, s: 0.1 }],
    butt: [
      { k: "stars", c: "#f97316", a: 0.95 },
      { k: "runes", c: "glow", a: 0.55, s: 0.8, g: true },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.1 },
    ],
  },
  "bloodmoon-art": {
    finish: { metalness: 0.5, roughness: 0.32, emissiveIntensity: 1.05 },
    glowDefault: "#dc2626",
    shaft: [{ k: "filigree", c: SILVER, a: 0.7 }, { k: "smoke", c: "glow", a: 0.45, g: true }],
    butt: [{ k: "moon", c: "glow", a: 0.95, s: 0.48, g: true }, { k: "runes", c: "#a855f7", a: 0.7, s: 0.78, g: true }],
  },
  "arcane-art": {
    finish: { metalness: 0.45, roughness: 0.3, emissiveIntensity: 1.15 },
    glowDefault: "#c084fc",
    shaft: [{ k: "spiral", c: "#7c3aed", a: 0.75 }, { k: "runes", c: "glow", a: 0.85, g: true }],
    butt: [{ k: "gem", c: "#e879f9", a: 0.95, s: 0.46, g: true }, { k: "runes", c: "glow", a: 0.9, s: 0.75, g: true }],
  },
  "ocean-art": {
    finish: { metalness: 0.35, roughness: 0.28, emissiveIntensity: 0.95 },
    glowDefault: "#0ea5e9",
    shaft: [{ k: "waves", c: SILVER, a: 0.85 }, { k: "spiral", c: "#7dd3fc", a: 0.5, g: true }],
    butt: [{ k: "waves", c: SILVER, a: 0.9 }, { k: "stars", c: "glow", a: 0.6, g: true }],
  },
  "diamond-art": {
    finish: { metalness: 0.1, roughness: 0.06, transparent: true, opacity: 0.94, emissiveIntensity: 1.1 },
    glowDefault: "#67e8f9",
    shaft: [{ k: "facets", a: 0.95 }, { k: "lattice", c: GOLD, a: 0.55 }, { k: "stars", c: "white", a: 0.8, g: true }],
    butt: [{ k: "facets", a: 1 }, { k: "lattice", c: GOLD, a: 0.6 }, { k: "gem", c: "glow", a: 0.8, s: 0.5, g: true }],
  },
  "ice-eternal": {
    finish: { metalness: 0.1, roughness: 0.1, transparent: true, opacity: 0.93, emissiveIntensity: 0.9 },
    glowDefault: "#7dd3fc",
    shaft: [{ k: "facets", a: 0.85 }, { k: "snowflake", c: "white", a: 0.7, s: 0.4, g: true }],
    butt: [{ k: "facets", a: 0.95 }, { k: "stars", c: "glow", a: 0.7, g: true }],
  },
  "aurora-art": {
    // Lote 2026-12-08 (Taco Aurora Boreal): ondas verde-azuladas e
    // violetas como o céu do norte, com estrelas e um raio de luz
    // correndo pelo cabo — tudo em pintores já existentes.
    finish: { metalness: 0.35, roughness: 0.28, emissiveIntensity: 1.05 },
    glowDefault: "#2dd4bf",
    shaft: [
      { k: "waves", c: "glow", a: 0.9, g: true },
      { k: "waves", c: "#a78bfa", a: 0.55, g: true },
      { k: "stars", c: "white", a: 0.7, g: true },
    ],
    butt: [
      { k: "boltspiral", c: "glow", a: 0.85, g: true },
      { k: "ringbands", c: GOLD, a: 0.8, s: 0.12 },
      { k: "stars", c: "#a78bfa", a: 0.8, g: true },
    ],
  },
  "eclipse-art": {
    // Lote 2026-12-08 (Taco Eclipse Dourado): preto profundo com
    // filigranas de ouro e a lua do eclipse dourada na ponta.
    finish: { metalness: 0.6, roughness: 0.3, emissiveIntensity: 0.8 },
    glowDefault: "#f5c542",
    shaft: [
      { k: "filigree", c: GOLD, a: 0.85 },
      { k: "moon", c: "glow", a: 0.5, s: 0.55, g: true },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.1 },
    ],
    butt: [
      { k: "filigree", c: GOLD, a: 0.9 },
      { k: "gem", c: "glow", a: 0.95, s: 0.5, g: true },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.12 },
    ],
  },
  "christmas-art": {
    // Evento de Natal (Versão 2.72): espiral verde sobre o vermelho
    // Noel (e o inverso no cabo verde), flocos de neve brancos e
    // estrelas douradas brilhando — Taco Noel e Rena do Noel.
    finish: { metalness: 0.3, roughness: 0.3, emissiveIntensity: 0.85 },
    glowDefault: "#f5c542",
    shaft: [
      { k: "spiral", c: "#22c55e", a: 0.85 },
      { k: "snowflake", c: "white", a: 0.85, s: 0.45, g: true },
      { k: "stars", c: GOLD, a: 0.8, g: true },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.1 },
    ],
    butt: [
      { k: "spiral", c: "#ef4444", a: 0.85 },
      { k: "snowflake", c: "white", a: 0.85, s: 0.5, g: true },
      { k: "stars", c: GOLD, a: 0.85, g: true },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.12 },
    ],
  },
  "prism-art": {
    // Taco Prisma: cristal prismático que refrata a luz em ciano e
    // violeta — facetas com ondas violetas e estrelas, brilho violeta.
    // O Taco de Cristal fica com o "crystal" azul-elétrico: os dois
    // não podem compartilhar design e cores, senão ficam idênticos.
    finish: { metalness: 0.1, roughness: 0.07, transparent: true, opacity: 0.93, emissiveIntensity: 1.1 },
    glowDefault: "#a855f7",
    shaft: [
      { k: "facets", a: 0.9 },
      { k: "waves", c: "#a855f7", a: 0.7, g: true },
      { k: "stars", c: "white", a: 0.8, g: true },
    ],
    butt: [
      { k: "facets", a: 1 },
      { k: "waves", c: "glow", a: 0.7, g: true },
      { k: "gem", c: "glow", a: 0.8, s: 0.5, g: true },
    ],
  },
  "broom-art": {
    // Versão 2.74 (Taco Vassoura): veios de madeira no cabo, faixa
    // vermelha e corda dourada onde as cerdas são amarradas.
    finish: { metalness: 0.05, roughness: 0.52, emissiveIntensity: 0.35 },
    glowDefault: "#fbbf24",
    shaft: [
      { k: "grain", c: "#7c4a21", a: 0.5 },
      { k: "grain", c: "#e8c188", a: 0.35 },
      { k: "ringbands", c: "#dc2626", a: 0.9, s: 0.12 },
    ],
    butt: [
      { k: "grain", c: "#4a2c12", a: 0.55 },
      { k: "rope", c: GOLD, a: 0.95 },
      { k: "ringbands", c: "#dc2626", a: 0.9, s: 0.12 },
    ],
  },
  "rocketship-art": {
    // Versão 2.74 (Taco Foguete Espacial): corpo branco com painéis
    // vermelhos e azuis, estrelas e anéis de metal — diferente da
    // skin Foguete amarela.
    finish: { metalness: 0.45, roughness: 0.26, emissiveIntensity: 0.65 },
    glowDefault: "#38bdf8",
    shaft: [
      { k: "panels", c: "#dc2626", a: 0.9 },
      { k: "panels", c: "#2563eb", a: 0.55 },
      { k: "stars", c: "glow", a: 0.75, g: true },
      { k: "ringbands", c: SILVER, a: 0.9, s: 0.1 },
    ],
    butt: [
      { k: "panels", c: "#f8fafc", a: 0.85 },
      { k: "stars", c: "white", a: 0.85, g: true },
      { k: "ringbands", c: "#dc2626", a: 0.9, s: 0.12 },
    ],
  },
  "reindeer-art": {
    // Rena do Noel (pente fino B-V6): pelo marrom com veios, faixa
    // vermelha da coleira, sino dourado e nariz vermelho — nada da
    // espiral verde/flocos do Taco Noel.
    finish: { metalness: 0.15, roughness: 0.5, emissiveIntensity: 0.55 },
    glowDefault: "#f87171",
    shaft: [
      { k: "grain", c: "#6b4423", a: 0.55 },
      { k: "grain", c: "#d9b98a", a: 0.4 },
      { k: "ringbands", c: "#dc2626", a: 0.95, s: 0.12 },
      { k: "stars", c: GOLD, a: 0.75, g: true },
    ],
    butt: [
      { k: "grain", c: "#4a2c12", a: 0.5 },
      { k: "ringbands", c: GOLD, a: 0.95, s: 0.1 },
      { k: "gem", c: "#dc2626", a: 0.95, s: 0.5, g: true },
      { k: "stars", c: GOLD, a: 0.8, g: true },
    ],
  },
  "black-anime-art": {
    // Black Anime (pente fino B-V6): preto profundo com runas
    // vermelhas e trevo — sem as chamas do red-flames do Vermelho.
    // (Na partida/loja quem manda é a textura do dono; este design é
    // o fundo procedural coerente com ela.)
    finish: { metalness: 0.35, roughness: 0.32, emissiveIntensity: 0.85 },
    glowDefault: "#ff3b30",
    shaft: [
      { k: "runes", c: "#dc2626", a: 0.95, g: true },
      { k: "lattice", c: "#450a0a", a: 0.5 },
    ],
    butt: [
      { k: "runes", c: "#ef4444", a: 0.9, s: 0.8, g: true },
      { k: "gem", c: "#c1121f", a: 0.95, s: 0.5, g: true },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.1 },
    ],
  },
  "coroa-gg-art": {
    // v3.0 (Taco Coroa GG, vitrine): preto profundo com filigrana
    // dourada, espiral de neon roxo e gema violeta — a mesma arte
    // do render da loja, pintada no taco da partida/preview.
    finish: { metalness: 0.7, roughness: 0.26, emissiveIntensity: 0.95 },
    glowDefault: "#a855f7",
    shaft: [
      { k: "filigree", c: GOLD, a: 0.9 },
      { k: "spiral", c: "glow", a: 0.85, g: true },
      { k: "stars", c: "#e9d5ff", a: 0.6, g: true },
      { k: "ringbands", c: GOLD, a: 0.95, s: 0.1 },
    ],
    butt: [
      { k: "filigree", c: GOLD, a: 0.95 },
      { k: "spiral", c: "glow", a: 0.8, g: true },
      { k: "gem", c: "#a855f7", a: 0.95, s: 0.55, g: true },
      { k: "ringbands", c: GOLD, a: 0.95, s: 0.12 },
    ],
  },
  "madeira-nobre-art": {
    // v3.0 (Taco Madeira Nobre): madeira escura nobre com veios e
    // filete dourado — o primeiro upgrade, sem brilho neon.
    finish: { metalness: 0.22, roughness: 0.32, emissiveIntensity: 0.4 },
    glowDefault: "#f5c542",
    shaft: [
      { k: "grain", c: "#3a2412", a: 0.65 },
      { k: "grain", c: "#d9b98a", a: 0.35 },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.08 },
    ],
    butt: [
      { k: "grain", c: "#241407", a: 0.6 },
      { k: "lattice", c: GOLD, a: 0.6 },
      { k: "inlay", c: "#e8dcc3", a: 0.8 },
      { k: "filigree", c: GOLD, a: 0.55 },
      { k: "ringbands", c: GOLD, a: 0.95, s: 0.1 },
    ],
  },
  "carnaval-art": {
    // v3.0 (Carnaval GG): roxo profundo com penas verde/rosa,
    // confete dourado e máscara — festa sem sair da identidade GG.
    finish: { metalness: 0.45, roughness: 0.3, emissiveIntensity: 0.85 },
    glowDefault: "#e879f9",
    shaft: [
      { k: "feathers", c: "#22c55e", a: 0.7 },
      { k: "feathers", c: "#ec4899", a: 0.6, s: 0.6 },
      { k: "stars", c: GOLD, a: 0.85, g: true },
      { k: "ringbands", c: GOLD, a: 0.95, s: 0.1 },
    ],
    butt: [
      { k: "feathers", c: "#ec4899", a: 0.8 },
      { k: "feathers", c: "#22c55e", a: 0.7, s: 0.6 },
      { k: "gem", c: GOLD, a: 0.95, s: 0.5, g: true },
      { k: "stars", c: "glow", a: 0.8, g: true },
      { k: "ringbands", c: GOLD, a: 0.95, s: 0.12 },
    ],
  },
  "katana-art": {
    // Versão 2.74 (Taco Katana): ondas de aço prateado sobre azul
    // profundo e cabo enrolado em vermelho com corda dourada.
    finish: { metalness: 0.75, roughness: 0.24, emissiveIntensity: 0.55 },
    glowDefault: "#e2e8f0",
    shaft: [
      { k: "waves", c: SILVER, a: 0.9 },
      { k: "waves", c: "#38bdf8", a: 0.45, g: true },
      { k: "gem", c: "#dc2626", a: 0.9, s: 0.5, g: true },
    ],
    butt: [
      { k: "rope", c: "#dc2626", a: 0.95 },
      { k: "rope", c: GOLD, a: 0.55 },
      { k: "ringbands", c: GOLD, a: 0.9, s: 0.1 },
    ],
  },
};

// ------------------------------------------------------------ colour utils --
function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, Math.max(0, Math.round(((n >> 16) & 255) * f)));
  const g = Math.min(255, Math.max(0, Math.round(((n >> 8) & 255) * f)));
  const b = Math.min(255, Math.max(0, Math.round((n & 255) * f)));
  return `rgb(${r},${g},${b})`;
}

function mulberry(seed: number) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

// ------------------------------------------------------------- painters -----
type Ctx = CanvasRenderingContext2D;

function wrap3(fn: (dx: number) => void, W: number) {
  fn(-W);
  fn(0);
  fn(W);
}

const PAINTERS: Record<string, (x: Ctx, W: number, H: number, col: string, layer: Layer, rnd: () => number) => void> = {
  grain(x, W, H, col, layer, rnd) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.3;
    for (let i = 0; i < 42; i++) {
      const gx = rnd() * W;
      x.lineWidth = 0.8 + rnd() * 2.2;
      x.beginPath();
      x.moveTo(gx, -10);
      x.bezierCurveTo(gx + (rnd() - 0.5) * 14, H * 0.33, gx + (rnd() - 0.5) * 14, H * 0.66, gx + (rnd() - 0.5) * 8, H + 10);
      x.stroke();
    }
    x.globalAlpha = 1;
  },
  filigree(x, W, H, col, layer, rnd) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.8;
    x.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const cx = rnd() * W;
      const cy = rnd() * H;
      const r0 = 12 + rnd() * 20;
      wrap3((dx) => {
        for (let s = 0; s < 3; s++) {
          x.beginPath();
          x.arc(cx + dx + s * 7, cy + s * 5, Math.max(3, r0 - s * 6), rnd() * 2, rnd() * 2 + 3.6);
          x.stroke();
        }
        x.beginPath();
        x.moveTo(cx + dx - r0, cy + r0 + 8);
        x.quadraticCurveTo(cx + dx, cy - r0 * 0.4, cx + dx + r0, cy + r0 + 8);
        x.stroke();
      }, W);
    }
    x.globalAlpha = 1;
  },
  lattice(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.5;
    x.lineWidth = 2;
    const step = 30;
    x.beginPath();
    for (let d = -H; d < W + H; d += step) {
      x.moveTo(d, 0);
      x.lineTo(d + H, H);
      x.moveTo(d, 0);
      x.lineTo(d - H, H);
    }
    x.stroke();
    x.globalAlpha = 1;
  },
  scales(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.9;
    x.lineWidth = 2;
    const r = 16;
    const rowH = 15;
    for (let row = 0; row * rowH < H + rowH; row++) {
      const off = row % 2 === 0 ? 0 : r;
      for (let cx = -r; cx < W + r; cx += r * 2) {
        x.beginPath();
        x.arc(cx + off, row * rowH, r, 0.15 * Math.PI, 0.85 * Math.PI);
        x.stroke();
      }
    }
    x.globalAlpha = 1;
  },
  flames(x, W, H, col, layer, rnd) {
    const shrink = layer.s ?? 1;
    for (let i = 0; i < 7; i++) {
      const bx = (i / 7) * W + rnd() * 18;
      const wdt = 15 + rnd() * 13;
      const hgt = H * (0.3 + rnd() * 0.4) * shrink;
      const baseY = H + 6;
      wrap3((dx) => {
        const g = x.createLinearGradient(0, baseY, 0, baseY - hgt);
        g.addColorStop(0, col);
        g.addColorStop(1, "rgba(255,255,255,0.06)");
        x.fillStyle = g;
        x.globalAlpha = (layer.a ?? 0.9) * (0.75 + rnd() * 0.25);
        x.beginPath();
        x.moveTo(bx + dx - wdt, baseY);
        x.bezierCurveTo(bx + dx - wdt * 0.9, baseY - hgt * 0.45, bx + dx - wdt * 0.15, baseY - hgt * 0.55, bx + dx + (rnd() - 0.5) * 8, baseY - hgt);
        x.bezierCurveTo(bx + dx + wdt * 0.2, baseY - hgt * 0.5, bx + dx + wdt * 0.95, baseY - hgt * 0.42, bx + dx + wdt, baseY);
        x.closePath();
        x.fill();
      }, W);
    }
    x.globalAlpha = 1;
  },
  circuit(x, W, H, col, layer, rnd) {
    x.strokeStyle = col;
    x.fillStyle = col;
    x.globalAlpha = layer.a ?? 0.9;
    x.lineWidth = 3;
    for (let i = 0; i < 9; i++) {
      let px = rnd() * W;
      let py = rnd() * H;
      wrap3((dx) => {
        x.beginPath();
        x.moveTo(px + dx, py);
        let cxp = px;
        let cyp = py;
        for (let sgm = 0; sgm < 3; sgm++) {
          if (sgm % 2 === 0) cxp += (rnd() - 0.5) * 90;
          else cyp += (rnd() - 0.5) * 130;
          x.lineTo(cxp + dx, cyp);
        }
        x.stroke();
        x.beginPath();
        x.arc(cxp + dx, cyp, 4, 0, Math.PI * 2);
        x.fill();
      }, W);
      px = 0;
      py = 0;
    }
    x.globalAlpha = 1;
  },
  hexgrid(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.9;
    x.lineWidth = 2;
    const r = 17;
    const dx = r * 1.74;
    const dy = r * 1.5;
    for (let row = 0; row * dy < H + dy; row++) {
      for (let colI = -1; colI * dx < W + dx; colI++) {
        const cx = colI * dx + (row % 2 ? dx / 2 : 0);
        const cy = row * dy;
        x.beginPath();
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + Math.PI / 6;
          const vx = cx + Math.cos(a) * r;
          const vy = cy + Math.sin(a) * r;
          if (k === 0) x.moveTo(vx, vy);
          else x.lineTo(vx, vy);
        }
        x.closePath();
        x.stroke();
      }
    }
    x.globalAlpha = 1;
  },
  carbon(x, W, H, _col, layer) {
    const s = 10;
    x.globalAlpha = layer.a ?? 0.5;
    for (let yy = 0; yy < H / s; yy++) {
      for (let xx = 0; xx < W / s; xx++) {
        x.fillStyle = (xx + yy) % 2 === 0 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.28)";
        x.fillRect(xx * s, yy * s, s, s);
      }
    }
    x.globalAlpha = 1;
  },
  facets(x, W, H, col, layer, rnd) {
    // jittered triangle tessellation over the base colour
    const cols = 6;
    const rows = 12;
    const pts: { x: number; y: number }[][] = [];
    for (let r = 0; r <= rows; r++) {
      pts.push([]);
      for (let c = 0; c <= cols; c++) {
        pts[r]!.push({
          x: (c / cols) * W + (r === 0 || r === rows || c === 0 || c === cols ? 0 : (rnd() - 0.5) * 22),
          y: (r / rows) * H,
        });
      }
    }
    x.globalAlpha = layer.a ?? 0.9;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p1 = pts[r]![c]!;
        const p2 = pts[r]![c + 1]!;
        const p3 = pts[r + 1]![c]!;
        const p4 = pts[r + 1]![c + 1]!;
        for (const tri of [[p1, p2, p3], [p2, p4, p3]] as const) {
          x.fillStyle = shade(col, 0.78 + rnd() * 0.5);
          x.beginPath();
          x.moveTo(tri[0].x, tri[0].y);
          x.lineTo(tri[1].x, tri[1].y);
          x.lineTo(tri[2].x, tri[2].y);
          x.closePath();
          x.fill();
        }
      }
    }
    x.strokeStyle = "rgba(255,255,255,0.28)";
    x.lineWidth = 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const p1 = pts[r]![c]!;
        const p2 = pts[r]![c + 1]!;
        const p3 = pts[r + 1]![c]!;
        x.beginPath();
        x.moveTo(p1.x, p1.y);
        x.lineTo(p2.x, p2.y);
        x.lineTo(p3.x, p3.y);
        x.stroke();
      }
    }
    x.globalAlpha = 1;
  },
  cracks(x, W, H, col, layer, rnd) {
    for (let i = 0; i < 10; i++) {
      let px = rnd() * W;
      let py = rnd() * H;
      const pts: [number, number][] = [[px, py]];
      const segs = 5 + Math.floor(rnd() * 5);
      for (let sgm = 0; sgm < segs; sgm++) {
        px += (rnd() - 0.5) * 60;
        py += (rnd() - 0.5) * 90;
        pts.push([px, py]);
      }
      wrap3((dx) => {
        x.strokeStyle = "rgba(0,0,0,0.85)";
        x.lineWidth = 6;
        x.globalAlpha = 0.9;
        x.beginPath();
        pts.forEach(([vx, vy], idx) => (idx === 0 ? x.moveTo(vx + dx, vy) : x.lineTo(vx + dx, vy)));
        x.stroke();
        x.strokeStyle = col;
        x.lineWidth = 2.4;
        x.globalAlpha = layer.a ?? 1;
        x.beginPath();
        pts.forEach(([vx, vy], idx) => (idx === 0 ? x.moveTo(vx + dx, vy) : x.lineTo(vx + dx, vy)));
        x.stroke();
      }, W);
    }
    x.globalAlpha = 1;
  },
  bolt(x, W, H, col, layer, rnd) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.7;
    x.lineWidth = 2.4;
    for (let i = 0; i < 5; i++) {
      let px = rnd() * W;
      let py = -10;
      x.beginPath();
      x.moveTo(px, py);
      while (py < H + 10) {
        px += (rnd() - 0.5) * 44;
        py += 26 + rnd() * 30;
        x.lineTo(px, py);
      }
      x.stroke();
    }
    x.globalAlpha = 1;
  },
  boltspiral(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.95;
    x.lineWidth = 5;
    x.lineJoin = "round";
    for (let band = 0; band < 3; band++) {
      const off = (band / 3) * W;
      x.beginPath();
      const steps = 14;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const px = ((off + t * W * 1.6 + (i % 2 === 0 ? 0 : 14)) % (W + 28)) - 14;
        const py = t * H;
        if (i === 0) x.moveTo(px, py);
        else x.lineTo(px, py);
      }
      x.stroke();
    }
    x.globalAlpha = 1;
  },
  spiral(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.8;
    x.lineWidth = 9;
    const step = 52;
    x.beginPath();
    for (let d = -H; d < W + H; d += step) {
      x.moveTo(d, H);
      x.lineTo(d + H * 0.55, 0);
    }
    x.stroke();
    x.globalAlpha = 1;
  },
  waves(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.8;
    x.lineWidth = 3;
    for (let yy = 16; yy < H; yy += 30) {
      x.beginPath();
      for (let px = -8; px <= W + 8; px += 8) {
        const py = yy + Math.sin((px / W) * Math.PI * 4 + yy) * 7;
        if (px === -8) x.moveTo(px, py);
        else x.lineTo(px, py);
      }
      x.stroke();
    }
    x.globalAlpha = 1;
  },
  runes(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.fillStyle = col;
    x.globalAlpha = layer.a ?? 0.9;
    x.lineWidth = 2.4;
    const startY = (layer.s ?? 0) * H;
    const cx = W / 2;
    for (let i = 0; i < 4; i++) {
      const cy = startY + i * 52 + 20;
      if (cy > H - 14) break;
      const kind = i % 4;
      x.beginPath();
      if (kind === 0) {
        x.moveTo(cx, cy - 13);
        x.lineTo(cx + 10, cy);
        x.lineTo(cx, cy + 13);
        x.lineTo(cx - 10, cy);
        x.closePath();
        x.stroke();
      } else if (kind === 1) {
        x.arc(cx, cy, 10, 0, Math.PI * 2);
        x.stroke();
        x.beginPath();
        x.arc(cx, cy, 3.4, 0, Math.PI * 2);
        x.fill();
      } else if (kind === 2) {
        x.moveTo(cx, cy - 12);
        x.lineTo(cx + 11, cy + 10);
        x.lineTo(cx - 11, cy + 10);
        x.closePath();
        x.stroke();
      } else {
        x.moveTo(cx - 10, cy - 10);
        x.lineTo(cx + 10, cy + 10);
        x.moveTo(cx + 10, cy - 10);
        x.lineTo(cx - 10, cy + 10);
        x.stroke();
      }
    }
    x.globalAlpha = 1;
  },
  feathers(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.9;
    x.lineWidth = 3;
    for (let yy = 8; yy < H; yy += 34) {
      for (let cx = 0; cx <= W; cx += 42) {
        for (let s = 0; s < 3; s++) {
          x.beginPath();
          x.arc(cx, yy + s * 6, 17 - s * 4, Math.PI * 1.12, Math.PI * 1.88);
          x.stroke();
        }
      }
    }
    x.globalAlpha = 1;
  },
  quilt(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.55;
    x.lineWidth = 1.6;
    const step = 30;
    x.beginPath();
    for (let d = -H; d < W + H; d += step) {
      x.moveTo(d, 0);
      x.lineTo(d + H, H);
      x.moveTo(d, 0);
      x.lineTo(d - H, H);
    }
    x.stroke();
    x.fillStyle = col;
    for (let yy = step / 2; yy < H; yy += step) {
      for (let xx = step / 2; xx < W; xx += step) {
        x.beginPath();
        x.arc(xx, yy, 1.8, 0, Math.PI * 2);
        x.fill();
      }
    }
    x.globalAlpha = 1;
  },
  knurl(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.5;
    x.lineWidth = 1.2;
    const step = 10;
    x.beginPath();
    for (let d = -H; d < W + H; d += step) {
      x.moveTo(d, 0);
      x.lineTo(d + H * 0.4, H);
      x.moveTo(d, 0);
      x.lineTo(d - H * 0.4, H);
    }
    x.stroke();
    x.globalAlpha = 1;
  },
  stars(x, W, H, col, layer, rnd) {
    x.fillStyle = col;
    for (let i = 0; i < 13; i++) {
      const cx = rnd() * W;
      const cy = rnd() * H;
      const r = 4 + rnd() * 7;
      x.globalAlpha = (layer.a ?? 0.8) * (0.5 + rnd() * 0.5);
      x.beginPath();
      x.moveTo(cx, cy - r);
      x.quadraticCurveTo(cx, cy, cx + r, cy);
      x.quadraticCurveTo(cx, cy, cx, cy + r);
      x.quadraticCurveTo(cx, cy, cx - r, cy);
      x.quadraticCurveTo(cx, cy, cx, cy - r);
      x.fill();
    }
    x.globalAlpha = 1;
  },
  inlay(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.9;
    x.lineWidth = 2.6;
    const cx = W / 2;
    for (let i = 0; i < 3; i++) {
      const cy = H * (0.2 + i * 0.3);
      const len = H * 0.2;
      const wid = 15;
      x.beginPath();
      x.moveTo(cx, cy - len / 2);
      x.lineTo(cx + wid, cy);
      x.lineTo(cx, cy + len / 2);
      x.lineTo(cx - wid, cy);
      x.closePath();
      x.stroke();
      x.beginPath();
      x.moveTo(cx, cy - len * 0.28);
      x.lineTo(cx, cy + len * 0.28);
      x.stroke();
    }
    x.globalAlpha = 1;
  },
  panels(x, W, H, col, layer) {
    x.fillStyle = col;
    x.globalAlpha = layer.a ?? 0.9;
    const n = 4;
    for (let i = 0; i < n; i++) {
      const px = (i / n) * W + 7;
      const pw = W / n - 14;
      x.beginPath();
      x.rect(px, H * 0.08, pw, H * 0.84);
      x.fill();
    }
    x.globalAlpha = 1;
  },
  rope(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.9;
    x.lineWidth = 7;
    const step = 34;
    x.beginPath();
    for (let d = -H; d < W + H; d += step) {
      x.moveTo(d, 0);
      x.lineTo(d + H * 0.5, H);
    }
    x.stroke();
    x.globalAlpha = (layer.a ?? 0.9) * 0.75;
    x.beginPath();
    for (let d = -H; d < W + H; d += step) {
      x.moveTo(d, 0);
      x.lineTo(d - H * 0.5, H);
    }
    x.stroke();
    x.globalAlpha = 1;
  },
  ribs(x, W, H, col, layer) {
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.6;
    x.lineWidth = 5;
    x.beginPath();
    for (let px = 9; px < W; px += 19) {
      x.moveTo(px, 0);
      x.lineTo(px, H);
    }
    x.stroke();
    x.strokeStyle = "rgba(255,255,255,0.35)";
    x.lineWidth = 1.6;
    x.beginPath();
    for (let px = 16; px < W; px += 19) {
      x.moveTo(px, 0);
      x.lineTo(px, H);
    }
    x.stroke();
    x.globalAlpha = 1;
  },
  smoke(x, W, H, col, layer, rnd) {
    for (let i = 0; i < 9; i++) {
      const cx = rnd() * W;
      const cy = rnd() * H;
      const r = 34 + rnd() * 55;
      const g = x.createRadialGradient(cx, cy, 2, cx, cy, r);
      g.addColorStop(0, col);
      g.addColorStop(1, "rgba(0,0,0,0)");
      x.fillStyle = g;
      x.globalAlpha = (layer.a ?? 0.3) * 0.5;
      x.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    x.globalAlpha = 1;
  },
  gem(x, W, H, col, layer) {
    const cx = W / 2;
    const cy = (layer.s ?? 0.5) * H;
    const r = 30;
    const g = x.createRadialGradient(cx, cy, 2, cx, cy, r);
    g.addColorStop(0, "#ffffff");
    g.addColorStop(0.45, col);
    g.addColorStop(1, shade(col.startsWith("#") ? col : "#888888", 0.5));
    x.fillStyle = g;
    x.globalAlpha = layer.a ?? 0.95;
    x.beginPath();
    x.moveTo(cx, cy - r);
    x.lineTo(cx + r * 0.72, cy);
    x.lineTo(cx, cy + r);
    x.lineTo(cx - r * 0.72, cy);
    x.closePath();
    x.fill();
    x.strokeStyle = GOLD;
    x.lineWidth = 2.4;
    x.stroke();
    x.globalAlpha = 1;
  },
  snowflake(x, W, H, col, layer) {
    const cx = W / 2;
    const cy = (layer.s ?? 0.5) * H;
    x.strokeStyle = col;
    x.globalAlpha = layer.a ?? 0.95;
    x.lineWidth = 3;
    for (let arm = 0; arm < 6; arm++) {
      const a = (arm / 6) * Math.PI * 2;
      const ex = cx + Math.cos(a) * 30;
      const ey = cy + Math.sin(a) * 30;
      x.beginPath();
      x.moveTo(cx, cy);
      x.lineTo(ex, ey);
      for (const f of [0.45, 0.7]) {
        const bx = cx + Math.cos(a) * 30 * f;
        const by = cy + Math.sin(a) * 30 * f;
        for (const sgn of [-1, 1]) {
          x.moveTo(bx, by);
          x.lineTo(bx + Math.cos(a + sgn * 0.7) * 11, by + Math.sin(a + sgn * 0.7) * 11);
        }
      }
      x.stroke();
    }
    x.globalAlpha = 1;
  },
  skull(x, W, H, col, layer) {
    const cx = W / 2;
    const cy = (layer.s ?? 0.48) * H;
    x.fillStyle = col;
    x.globalAlpha = layer.a ?? 0.95;
    x.beginPath();
    x.ellipse(cx, cy - 6, 27, 31, 0, 0, Math.PI * 2);
    x.fill();
    x.fillRect(cx - 15, cy + 14, 30, 20);
    // eyes + nose are cut out in the surface's dark tone
    x.fillStyle = "rgba(2,10,2,0.92)";
    x.beginPath();
    x.ellipse(cx - 11, cy - 4, 6.4, 8, 0, 0, Math.PI * 2);
    x.ellipse(cx + 11, cy - 4, 6.4, 8, 0, 0, Math.PI * 2);
    x.fill();
    x.beginPath();
    x.moveTo(cx, cy + 6);
    x.lineTo(cx + 5, cy + 15);
    x.lineTo(cx - 5, cy + 15);
    x.closePath();
    x.fill();
    x.globalAlpha = 1;
  },
  moon(x, W, H, col, layer) {
    const cx = W / 2;
    const cy = (layer.s ?? 0.48) * H;
    const g = x.createRadialGradient(cx - 8, cy - 8, 4, cx, cy, 34);
    g.addColorStop(0, "#fecaca");
    g.addColorStop(0.5, col);
    g.addColorStop(1, "rgba(60,0,0,0.9)");
    x.fillStyle = g;
    x.globalAlpha = layer.a ?? 0.95;
    x.beginPath();
    x.arc(cx, cy, 33, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = SILVER;
    x.lineWidth = 2;
    x.beginPath();
    x.arc(cx, cy, 40, 0, Math.PI * 2);
    x.stroke();
    x.globalAlpha = 1;
  },
  ringbands(x, W, H, col, layer) {
    const cy = (layer.s ?? 0.15) * H;
    x.fillStyle = col;
    x.globalAlpha = layer.a ?? 0.9;
    x.fillRect(0, cy - 13, W, 26);
    x.fillStyle = "rgba(0,0,0,0.35)";
    x.fillRect(0, cy - 2, W, 4);
    x.globalAlpha = 1;
  },
  energycore(x, W, H, col, layer) {
    // the sabre's shaft IS the blade: a bright core fading to the edges
    const g = x.createLinearGradient(0, 0, W, 0);
    g.addColorStop(0, shade(col.startsWith("#") ? col : "#22d3ee", 0.55));
    g.addColorStop(0.5, "#ffffff");
    g.addColorStop(1, shade(col.startsWith("#") ? col : "#22d3ee", 0.55));
    x.fillStyle = g;
    x.globalAlpha = layer.a ?? 1;
    x.fillRect(0, 0, W, H);
    x.globalAlpha = 1;
  },
};

// ------------------------------------------------------------- main entry ---
const cache = new Map<string, CueSurfaceResult>();

export function cueSurface(
  design: InternalCueDesign,
  part: "shaft" | "butt",
  colors: { shaft: string; wrap: string; tip: string },
  glow?: string,
): CueSurfaceResult {
  const key = `${design}|${part}|${colors.shaft}|${colors.wrap}|${glow ?? ""}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const def = DESIGNS[design];
  const glowHex = glow ?? def.glowDefault;
  const base = part === "shaft" ? colors.shaft : colors.wrap;
  const alt = part === "shaft" ? colors.wrap : colors.shaft;
  const resolve = (role: Role): string => {
    switch (role) {
      case "base": return base;
      case "alt": return alt;
      case "gold": return GOLD;
      case "silver": return SILVER;
      case "dark": return DARK;
      case "glow": return glowHex;
      case "white": return "#f8fafc";
      default: return role;
    }
  };

  const W = 256;
  const H = 512;
  const colorCanvas = document.createElement("canvas");
  colorCanvas.width = W;
  colorCanvas.height = H;
  const cx = colorCanvas.getContext("2d")!;
  const grad = cx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, shade(base, 1.12));
  grad.addColorStop(0.5, base);
  grad.addColorStop(1, shade(base, 0.74));
  cx.fillStyle = grad;
  cx.fillRect(0, 0, W, H);
  // soft cylindrical shading so the tube never reads flat
  const side = cx.createLinearGradient(0, 0, W, 0);
  side.addColorStop(0, "rgba(0,0,0,0.34)");
  side.addColorStop(0.28, "rgba(255,255,255,0.13)");
  side.addColorStop(0.55, "rgba(0,0,0,0)");
  side.addColorStop(1, "rgba(0,0,0,0.38)");
  cx.fillStyle = side;
  cx.fillRect(0, 0, W, H);

  const glowCanvas = document.createElement("canvas");
  glowCanvas.width = W;
  glowCanvas.height = H;
  const gx = glowCanvas.getContext("2d")!;
  gx.fillStyle = "#000000";
  gx.fillRect(0, 0, W, H);
  let hasGlow = false;

  const layers = part === "shaft" ? def.shaft : def.butt;
  layers.forEach((layer, li) => {
    const painter = PAINTERS[layer.k];
    if (!painter) return;
    const col = resolve(layer.c ?? "base");
    const seed = design.length * 131 + li * 977 + (part === "butt" ? 51 : 7);
    painter(cx, W, H, col.startsWith("#") ? col : base, layer, mulberry(seed));
    if (layer.g) {
      hasGlow = true;
      painter(gx, W, H, "#ffffff", layer, mulberry(seed));
    }
  });

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.anisotropy = 4;
  // v3.6 (auditoria item por item): emissiveMap SEMPRE existe
  // (preto onde nada brilha). Sem ele, o material aplicava a cor de
  // brilho na superfície inteira — base do Dourado/Prata lia roxa
  // chapada, Madeira Nobre lia amarela, nada a ver com a foto.
  void hasGlow;
  const emissiveMap = new THREE.CanvasTexture(glowCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.anisotropy = 4;
  const finish: CueFinish = {
    metalness: 0.18,
    roughness: 0.34,
    emissiveIntensity: 0.9,
    ...def.finish,
  };
  const result: CueSurfaceResult = { map, emissiveMap, emissiveColor: glowHex, finish };
  cache.set(key, result);
  return result;
}

/** Design de superfície efetivo de um taco/skin: a forma manda nos
 * casos em que o design do catálogo era compartilhado com outro item
 * (Rena x Noel, Black Anime x Vermelho — pente fino B-V6). */
export function effectiveCueDesign(
  design: CueDesign | undefined,
  shape: string | undefined,
): InternalCueDesign | undefined {
  if (shape === "reindeer") return "reindeer-art";
  if (shape === "blackanime") return "black-anime-art";
  return design;
}
