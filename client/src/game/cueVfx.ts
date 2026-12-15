// v4.1 — VFX dos pacotes do dono (GG_Bilhar_Efeitos_Tacos_VFX +
// GG_Bilhar_15_Efeitos_Extras): efeito individual por taco/skin,
// com mesclagem de até dois efeitos onde combina com a identidade.
// Sprite sheets 4x4 animados (offset por quadro), sprites com
// transparência/blending aditivo e partículas que seguem o taco
// (filhas do grupo do taco: giram/miram junto, sem cobrir a mira —
// nascem do meio para a base, longe da ponta e da bola branca).
// Performance: no máximo 2 sistemas de partículas de 18 pontos e
// 3 sprites por taco; reduced-motion congela a animação.

import * as THREE from "three";
import chamaLaranja from "../assets/vfx-chama_laranja.webp";
import chamaGelo from "../assets/vfx-chama_gelo.webp";
import raioAzul from "../assets/vfx-raio_azul.webp";
import raioRoxo from "../assets/vfx-raio_roxo.webp";
import flocoNeve from "../assets/vfx-floco_de_neve.webp";
import estrelaDourada from "../assets/vfx-estrela_dourada.webp";
import particulaMagica from "../assets/vfx-particula_magica.webp";
import glowFogo from "../assets/vfx-glow_fogo.webp";
import glowEletrico from "../assets/vfx-glow_eletrico.webp";
import glowGelo from "../assets/vfx-glow_gelo.webp";
import glowMagico from "../assets/vfx-glow_magico.webp";
import glowDourado from "../assets/vfx-glow_dourado.webp";
import partFogo from "../assets/vfx-particula_fogo.webp";
import partGelo from "../assets/vfx-particula_gelo.webp";
import partDourada from "../assets/vfx-particula_dourada.webp";
import partRoxa from "../assets/vfx-particula_roxa.webp";
import sheetGlowDourado from "../assets/vfx-anim_glow_dourado_4x4.webp";
import sheetNeve from "../assets/vfx-anim_particulas_neve_4x4.webp";
import sheetAtlas from "../assets/vfx-atlas_efeitos_4x4.webp";
import sheetAnel from "../assets/vfx-x-anim_anel_expandindo_4x4.webp";
import sheetPulso from "../assets/vfx-x-anim_energia_pulsante_4x4.webp";
import sheetFlutuantes from "../assets/vfx-x-anim_particulas_flutuantes_4x4.webp";
import xCosmico from "../assets/vfx-x-01_cosmico.webp";
import xCosmicoP from "../assets/vfx-x-01_cosmico_particula.webp";
import xPlasma from "../assets/vfx-x-02_plasma.webp";
import xPlasmaP from "../assets/vfx-x-02_plasma_particula.webp";
import xVeneno from "../assets/vfx-x-03_veneno.webp";
import xVenenoP from "../assets/vfx-x-03_veneno_particula.webp";
import xSombra from "../assets/vfx-x-04_sombra.webp";
import xSombraP from "../assets/vfx-x-04_sombra_particula.webp";
import xSolar from "../assets/vfx-x-05_solar.webp";
import xSolarP from "../assets/vfx-x-05_solar_particula.webp";
import xAgua from "../assets/vfx-x-06_agua.webp";
import xAguaP from "../assets/vfx-x-06_agua_particula.webp";
import xSonico from "../assets/vfx-x-07_sonico.webp";
import xSonicoP from "../assets/vfx-x-07_sonico_particula.webp";
import xGlitch from "../assets/vfx-x-08_glitch.webp";
import xGlitchP from "../assets/vfx-x-08_glitch_particula.webp";
import xVento from "../assets/vfx-x-09_vento.webp";
import xVentoP from "../assets/vfx-x-09_vento_particula.webp";
import xEspirito from "../assets/vfx-x-10_espirito.webp";
import xEspiritoP from "../assets/vfx-x-10_espirito_particula.webp";
import xLava from "../assets/vfx-x-11_lava.webp";
import xLavaP from "../assets/vfx-x-11_lava_particula.webp";
import xGalaxia from "../assets/vfx-x-12_galaxia.webp";
import xGalaxiaP from "../assets/vfx-x-12_galaxia_particula.webp";
import xEsmeralda from "../assets/vfx-x-13_esmeralda.webp";
import xEsmeraldaP from "../assets/vfx-x-13_esmeralda_particula.webp";
import xDiamante from "../assets/vfx-x-14_diamante.webp";
import xDiamanteP from "../assets/vfx-x-14_diamante_particula.webp";
import xFantasma from "../assets/vfx-x-15_fantasma.webp";
import xFantasmaP from "../assets/vfx-x-15_fantasma_particula.webp";

export type CueVfxKind =
  | "fogo" | "raio" | "raio-roxo" | "gelo" | "dourado" | "magico" | "neve"
  | "cosmico" | "plasma" | "veneno" | "sombra" | "solar" | "agua"
  | "sonico" | "glitch" | "vento" | "espirito" | "lava" | "galaxia"
  | "esmeralda" | "diamante" | "fantasma";

interface VfxDef { sprite: string; particle: string; glow: string; sheet: string; color: string; alpha?: boolean }

const SHEETS = { pulso: sheetPulso, anel: sheetAnel, flutuantes: sheetFlutuantes, atlas: sheetAtlas, dourado: sheetGlowDourado, neve: sheetNeve };

export const CUE_VFX_DEFS: Record<CueVfxKind, VfxDef> = {
  fogo: { sprite: chamaLaranja, particle: partFogo, glow: glowFogo, sheet: SHEETS.pulso, color: "#ff7a1a" },
  raio: { sprite: raioAzul, particle: partGelo, glow: glowEletrico, sheet: SHEETS.pulso, color: "#38bdf8" },
  "raio-roxo": { sprite: raioRoxo, particle: partRoxa, glow: glowMagico, sheet: SHEETS.pulso, color: "#c026ff" },
  gelo: { sprite: chamaGelo, particle: partGelo, glow: glowGelo, sheet: SHEETS.flutuantes, color: "#7dd3fc" },
  dourado: { sprite: estrelaDourada, particle: partDourada, glow: glowDourado, sheet: SHEETS.dourado, color: "#f5c542" },
  magico: { sprite: particulaMagica, particle: partRoxa, glow: glowMagico, sheet: SHEETS.flutuantes, color: "#c026ff" },
  neve: { sprite: flocoNeve, particle: partGelo, glow: glowGelo, sheet: SHEETS.neve, color: "#e0f2fe" },
  cosmico: { sprite: xCosmico, particle: xCosmicoP, glow: glowMagico, sheet: SHEETS.atlas, color: "#8b5cf6" },
  plasma: { sprite: xPlasma, particle: xPlasmaP, glow: glowMagico, sheet: SHEETS.pulso, color: "#ec4899" },
  veneno: { sprite: xVeneno, particle: xVenenoP, glow: glowMagico, sheet: SHEETS.flutuantes, color: "#39ff14" },
  sombra: { sprite: xSombra, particle: xSombraP, glow: glowMagico, sheet: SHEETS.flutuantes, color: "#6d28d9", alpha: true },
  solar: { sprite: xSolar, particle: xSolarP, glow: glowDourado, sheet: SHEETS.dourado, color: "#fbbf24" },
  agua: { sprite: xAgua, particle: xAguaP, glow: glowEletrico, sheet: SHEETS.anel, color: "#38bdf8" },
  sonico: { sprite: xSonico, particle: xSonicoP, glow: glowEletrico, sheet: SHEETS.anel, color: "#22d3ee" },
  glitch: { sprite: xGlitch, particle: xGlitchP, glow: glowFogo, sheet: SHEETS.pulso, color: "#f43f5e" },
  vento: { sprite: xVento, particle: xVentoP, glow: glowGelo, sheet: SHEETS.flutuantes, color: "#e2e8f0" },
  espirito: { sprite: xEspirito, particle: xEspiritoP, glow: glowGelo, sheet: SHEETS.flutuantes, color: "#5eead4" },
  lava: { sprite: xLava, particle: xLavaP, glow: glowFogo, sheet: SHEETS.pulso, color: "#ff6a00" },
  galaxia: { sprite: xGalaxia, particle: xGalaxiaP, glow: glowMagico, sheet: SHEETS.atlas, color: "#a855f7" },
  esmeralda: { sprite: xEsmeralda, particle: xEsmeraldaP, glow: glowMagico, sheet: SHEETS.flutuantes, color: "#10b981" },
  diamante: { sprite: xDiamante, particle: xDiamanteP, glow: glowGelo, sheet: SHEETS.anel, color: "#bae6fd" },
  fantasma: { sprite: xFantasma, particle: xFantasmaP, glow: glowMagico, sheet: SHEETS.flutuantes, color: "#c4b5fd" },
};

/** Taco/skin → efeito(s) mesclado(s) + intensidade (hierarquia:
 * lendário 1, épico 0,85, raro 0,6, comum 0,35 ou nenhum). */
export const CUE_VFX: Record<string, { kinds: CueVfxKind[]; intensity: number }> = {
  // 14 GLB do dono
  "cue-rei-de-ouro": { kinds: ["dourado", "solar"], intensity: 1 },
  "cue-dragao-de-fogo": { kinds: ["fogo", "lava"], intensity: 1 },
  "cue-lobo-de-gelo": { kinds: ["gelo", "vento"], intensity: 0.85 },
  "cue-pantera-roxa": { kinds: ["sombra", "magico"], intensity: 0.85 },
  "cue-alien-venom": { kinds: ["veneno", "esmeralda"], intensity: 0.85 },
  "cue-bola-8-royal": { kinds: ["diamante", "dourado"], intensity: 0.6 },
  "cue-sakura-dourada": { kinds: ["plasma", "dourado"], intensity: 0.6 },
  "cue-escorpiao-rubro": { kinds: ["lava", "sombra"], intensity: 0.85 },
  "cue-raio-cosmico": { kinds: ["raio", "plasma"], intensity: 0.9 },
  "cue-galaxia-estelar": { kinds: ["galaxia", "cosmico"], intensity: 1 },
  "cue-serpente-dourada": { kinds: ["dourado", "esmeralda"], intensity: 1 },
  "cue-dragao-de-gelo": { kinds: ["gelo", "diamante"], intensity: 1 },
  "cue-noel": { kinds: ["neve", "dourado"], intensity: 0.9 },
  "cue-vassoura": { kinds: ["magico", "dourado"], intensity: 0.9 },
  // demais tacos da loja (teste do dono, com mesclagem)
  "cue-classic": { kinds: ["solar"], intensity: 0.32 },
  "cue-pro-black": { kinds: ["sombra"], intensity: 0.5 },
  "cue-neon": { kinds: ["plasma", "glitch"], intensity: 0.85 },
  "cue-gold": { kinds: ["dourado", "solar"], intensity: 0.9 },
  "cue-crystal": { kinds: ["diamante", "gelo"], intensity: 1 },
  "cue-legend": { kinds: ["dourado", "cosmico"], intensity: 1 },
  "cue-silver": { kinds: ["diamante"], intensity: 0.6 },
  "cue-red": { kinds: ["fogo", "lava"], intensity: 0.85 },
  "cue-aurora": { kinds: ["agua", "galaxia"], intensity: 0.85 },
  "cue-eclipse": { kinds: ["solar", "sombra"], intensity: 1 },
  "cue-prisma": { kinds: ["galaxia", "diamante"], intensity: 1 },
  "cue-elite": { kinds: ["dourado", "plasma"], intensity: 1 },
  "cue-dragon-free": { kinds: ["esmeralda", "espirito"], intensity: 0.6 },
  "cue-dragon-elite": { kinds: ["galaxia", "raio"], intensity: 1 },
  "cue-foguete-espacial": { kinds: ["cosmico", "sonico"], intensity: 1 },
  "cue-katana": { kinds: ["vento", "espirito"], intensity: 1 },
  "cue-black-anime": { kinds: ["fogo", "sombra"], intensity: 0.8 },
  "cue-coroa-gg": { kinds: ["dourado", "diamante"], intensity: 1 },
  "cue-madeira-nobre": { kinds: ["solar"], intensity: 0.5 },
  // fragmentos
  "cue-frag-bambu": { kinds: ["esmeralda"], intensity: 0.4 },
  "cue-frag-retro": { kinds: ["solar"], intensity: 0.4 },
  "cue-frag-tsunami": { kinds: ["agua", "sonico"], intensity: 0.65 },
  "cue-frag-vulcao": { kinds: ["lava", "fogo"], intensity: 0.65 },
  "cue-frag-fenix": { kinds: ["fogo", "solar"], intensity: 0.85 },
  "cue-frag-tempestade": { kinds: ["raio-roxo", "cosmico"], intensity: 0.85 },
  "cue-frag-samurai": { kinds: ["espirito", "vento"], intensity: 0.85 },
  "cue-frag-dragao-celestial": { kinds: ["agua", "dourado"], intensity: 1 },
  "cue-frag-rei-gg": { kinds: ["dourado", "galaxia"], intensity: 1 },
  // skins
  "skin-sabre-pixel": { kinds: ["plasma", "sonico"], intensity: 1 },
  "skin-caneta-dourada": { kinds: ["dourado"], intensity: 0.7 },
  "skin-dragao-fogo": { kinds: ["fogo", "lava"], intensity: 1 },
  "skin-tridente": { kinds: ["fogo"], intensity: 0.65 },
  "skin-foguete": { kinds: ["sonico", "plasma"], intensity: 0.6 },
  "skin-luva-boxe": { kinds: ["sonico"], intensity: 0.35 },
  "skin-guarda-chuva": { kinds: ["agua"], intensity: 0.4 },
  "skin-raquete": { kinds: ["vento"], intensity: 0.4 },
  "skin-aipo": { kinds: ["esmeralda"], intensity: 0.35 },
  "skin-inferno": { kinds: ["lava", "fogo"], intensity: 1 },
  "skin-frostbite": { kinds: ["gelo", "vento"], intensity: 0.85 },
  "skin-thunder": { kinds: ["raio", "plasma"], intensity: 0.85 },
  "skin-phantom": { kinds: ["fantasma", "sombra"], intensity: 0.85 },
  "skin-dragon-king": { kinds: ["fogo", "dourado"], intensity: 1 },
  "skin-phoenix": { kinds: ["fogo", "solar"], intensity: 1 },
  "skin-divine": { kinds: ["solar", "espirito"], intensity: 1 },
  "skin-venom": { kinds: ["veneno", "esmeralda"], intensity: 0.85 },
  "skin-blood-moon": { kinds: ["lava", "sombra"], intensity: 0.85 },
  "skin-arcane": { kinds: ["cosmico", "magico"], intensity: 0.85 },
  "skin-ocean-soul": { kinds: ["agua", "espirito"], intensity: 0.85 },
  "skin-diamond": { kinds: ["diamante", "gelo"], intensity: 1 },
  "skin-gelo-eterno": { kinds: ["gelo", "diamante"], intensity: 0.85 },
  "skin-rena-noel": { kinds: ["neve", "dourado"], intensity: 0.8 },
  "skin-carnaval": { kinds: ["plasma", "galaxia"], intensity: 0.85 },
};

export interface CueVfx {
  group: THREE.Group;
  flames: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }>;
  update: (tMs: number) => void;
}

const texCache = new Map<string, THREE.Texture>();
function loadTex(url: string): THREE.Texture {
  let tex = texCache.get(url);
  if (!tex) {
    tex = new THREE.TextureLoader().load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.userData.ggShared = true; // cache compartilhado: cleanup não descarta
    texCache.set(url, tex);
  }
  return tex;
}

const reducedMotion = () =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;

function seeded(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

/** Monta o VFX de um taco no quadro local (ponta na origem, corpo
 * para -Z). Efeito concentrado do meio (-0,55) à base (-1,7):
 * nunca sobre a ponta/mira/bola branca. */
export function buildCueVfx(cueId: string, preview = false): CueVfx | null {
  const cfg = CUE_VFX[cueId];
  if (!cfg) return null;
  const group = new THREE.Group();
  const flames: CueVfx["flames"] = [];
  const sheets: THREE.Texture[] = [];
  const systems: Array<{ pts: THREE.Points; base: Float32Array; phase: Float32Array }> = [];
  const reduced = reducedMotion();
  const I = cfg.intensity;

  cfg.kinds.forEach((kind, ki) => {
    const def = CUE_VFX_DEFS[kind];
    const blending = def.alpha ? THREE.NormalBlending : THREE.AdditiveBlending;
    // sprite principal do efeito, no meio/base do cabo
    const coreMat = new THREE.SpriteMaterial({
      map: loadTex(def.sprite), transparent: true, depthWrite: false, blending,
      opacity: 0.55 * I,
    });
    coreMat.userData.baseOpacity = 0.55 * I;
    const core = new THREE.Sprite(coreMat);
    const coreSize = (preview ? 0.23 : 0.19) * (0.7 + 0.3 * I);
    core.position.set(ki === 0 ? 0.02 : -0.03, 0.045, ki === 0 ? -1.18 : -1.5);
    core.scale.set(coreSize, coreSize, 1);
    core.renderOrder = 10;
    group.add(core);
    flames.push({ s: core, base: coreSize, phase: ki * 2.1, speed: 0.9 });

    // brilho suave atrás do cabo
    const glowMat = new THREE.SpriteMaterial({
      map: loadTex(def.glow), color: new THREE.Color(def.color), transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.3 * I,
    });
    glowMat.userData.baseOpacity = 0.3 * I;
    const glow = new THREE.Sprite(glowMat);
    glow.position.set(0, 0.03, ki === 0 ? -0.95 : -1.42);
    glow.scale.set(0.3, 0.3, 1);
    glow.renderOrder = 9;
    group.add(glow);
    flames.push({ s: glow, base: 0.3, phase: ki * 1.3 + 0.7, speed: 0.7 });

    // partículas seguindo o taco (deriva para a base + giro ao redor)
    const N = reduced ? 8 : 18;
    const rnd = seeded(4100 + ki * 977 + cueId.length * 131);
    const pos = new Float32Array(N * 3);
    const base = new Float32Array(N * 3);
    const phase = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      const z = -0.55 - rnd() * 1.1;
      const a = rnd() * Math.PI * 2;
      const r = 0.035 + rnd() * 0.045;
      base[i * 3] = Math.cos(a) * r;
      base[i * 3 + 1] = Math.sin(a) * r + 0.02;
      base[i * 3 + 2] = z;
      phase[i] = rnd() * Math.PI * 2;
      pos.set([base[i * 3]!, base[i * 3 + 1]!, z], i * 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    const pMat = new THREE.PointsMaterial({
      map: loadTex(def.particle), size: preview ? 0.065 : 0.055, transparent: true,
      depthWrite: false, blending, opacity: 0.95 * I, sizeAttenuation: true,
      color: new THREE.Color(def.color),
    });
    const pts = new THREE.Points(geo, pMat);
    pts.renderOrder = 10;
    pts.frustumCulled = false;
    group.add(pts);
    systems.push({ pts, base, phase });
  });

  // sprite sheet 4x4 animado do efeito principal, na base
  const main = CUE_VFX_DEFS[cfg.kinds[0]!];
  const sheetTex = loadTex(main.sheet).clone();
  sheetTex.needsUpdate = true;
  sheetTex.repeat.set(0.25, 0.25);
  sheets.push(sheetTex);
  const sheetMat = new THREE.SpriteMaterial({
    map: sheetTex, transparent: true, depthWrite: false,
    blending: main.alpha ? THREE.NormalBlending : THREE.AdditiveBlending,
    opacity: 0.55 * I,
  });
  sheetMat.userData.baseOpacity = 0.55 * I;
  const sheet = new THREE.Sprite(sheetMat);
  sheet.position.set(0, 0.05, -1.58);
  sheet.scale.set(0.34, 0.34, 1);
  sheet.renderOrder = 10;
  group.add(sheet);
  flames.push({ s: sheet, base: 0.34, phase: 0.4, speed: 0.6 });

  const update = (tMs: number) => {
    if (reduced) return;
    const frame = Math.floor(tMs / 90) % 16;
    for (const tex of sheets) {
      tex.offset.set((frame % 4) / 4, 1 - (Math.floor(frame / 4) + 1) / 4);
    }
    for (const sys of systems) {
      const attr = sys.pts.geometry.getAttribute("position") as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      for (let i = 0; i < sys.phase.length; i++) {
        const ph = sys.phase[i]!;
        const drift = ((tMs / 2600 + ph / (Math.PI * 2)) % 1) * 0.22;
        arr[i * 3] = sys.base[i * 3]! + Math.sin(tMs / 420 + ph) * 0.012;
        arr[i * 3 + 1] = sys.base[i * 3 + 1]! + Math.cos(tMs / 360 + ph) * 0.012 + drift * 0.25;
        arr[i * 3 + 2] = sys.base[i * 3 + 2]! - drift;
      }
      attr.needsUpdate = true;
    }
  };
  update(0);
  return { group, flames, update };
}
