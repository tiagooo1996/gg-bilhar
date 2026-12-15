// Tacos de Fragmentos (v3.2; artes padronizadas v3.3): a arte aprovada de cada taco vira a
// textura do taco 3D, no mesmo padrão do Black Anime (v2.75): plano
// com recorte alfa sobre um núcleo 3D discreto nas cores do taco,
// para ter corpo girando na loja e não virar papel na partida. O
// recorte foi feito da arte original (fundo escuro removido, taco
// alinhado na horizontal, ponta à direita); o brilho/fumaça da arte
// fica como aura discreta em volta do cabo, sem cobrir a mira.
//
// Quadro local igual ao dos outros tacos: ponta fina na origem,
// corpo para -Z, arte virada para +Y.

import * as THREE from "three";
import bambuCut from "../assets/taco-frag-bambu-cut.webp";
import retroCut from "../assets/taco-frag-retro-cut.webp";
import tsunamiCut from "../assets/taco-frag-tsunami-cut.webp";
import vulcaoCut from "../assets/taco-frag-vulcao-cut.webp";
import fenixCut from "../assets/taco-frag-fenix-cut.webp";
import tempestadeCut from "../assets/taco-frag-tempestade-cut.webp";
import samuraiCut from "../assets/taco-frag-samurai-cut.webp";
import dragaoCut from "../assets/taco-frag-dragao-celestial-cut.webp";
import reiCut from "../assets/taco-frag-rei-gg-cut.webp";
// v3.5: Noel e Vassoura refeitos realistas (dono: "tá muito feio,
// tem que ser mais realista") — mesmo caminho de arte dos fragmentos.
import noelCut from "../assets/taco-noel-cut.webp";
import vassouraCut from "../assets/taco-vassoura-cut.webp";
// v4.0: recortes dos 12 tacos personalizados do dono
import reiDeOuroCut from "../assets/taco-rei-de-ouro-cut.webp";
import dragaoDeFogoCut from "../assets/taco-dragao-de-fogo-cut.webp";
import loboDeGeloCut from "../assets/taco-lobo-de-gelo-cut.webp";
import panteraRoxaCut from "../assets/taco-pantera-roxa-cut.webp";
import alienVenomCut from "../assets/taco-alien-venom-cut.webp";
import bola8RoyalCut from "../assets/taco-bola-8-royal-cut.webp";
import sakuraDouradaCut from "../assets/taco-sakura-dourada-cut.webp";
import escorpiaoRubroCut from "../assets/taco-escorpiao-rubro-cut.webp";
import raioCosmicoCut from "../assets/taco-raio-cosmico-cut.webp";
import galaxiaEstelarCut from "../assets/taco-galaxia-estelar-cut.webp";
import serpenteDouradaCut from "../assets/taco-serpente-dourada-cut.webp";
import dragaoDeGeloCut from "../assets/taco-dragao-de-gelo-cut.webp";
import { buildGlbCue } from "./glbCue";
import { buildCueVfx } from "./cueVfx";

export interface FragmentCueArt {
  url: string;
  /** altura/largura do recorte */
  aspect: number;
  shaft: string;
  wrap: string;
  tip: string;
  glow: string;
  /** eixo do taco no recorte (px de 384; centro = 192). A arte do
   * Bambu nasce ~47px acima do centro: sem compensar, o plano fica
   * ao lado do núcleo 3D e parece DOIS tacos na partida. */
  axisY: number;
}

export const FRAGMENT_CUE_ART: Record<string, FragmentCueArt> = {
  "cue-frag-bambu": { url: bambuCut, aspect: 384 / 1024, shaft: "#a97f42", wrap: "#8a6a2f", tip: "#f5c542", glow: "#a3e635", axisY: 145 },
  "cue-frag-retro": { url: retroCut, aspect: 384 / 1024, shaft: "#8a5a33", wrap: "#5b3a1e", tip: "#e8dcc3", glow: "#f59e0b", axisY: 188 },
  "cue-frag-tsunami": { url: tsunamiCut, aspect: 384 / 1024, shaft: "#0e4d7a", wrap: "#082f4d", tip: "#38bdf8", glow: "#38bdf8", axisY: 186 },
  "cue-frag-vulcao": { url: vulcaoCut, aspect: 384 / 1024, shaft: "#2b2118", wrap: "#17110d", tip: "#ff6a00", glow: "#ff6a00", axisY: 182 },
  "cue-frag-fenix": { url: fenixCut, aspect: 384 / 1024, shaft: "#7c2d12", wrap: "#431407", tip: "#ffb020", glow: "#ff8c2a", axisY: 190 },
  "cue-frag-tempestade": { url: tempestadeCut, aspect: 384 / 1024, shaft: "#241a3d", wrap: "#120a26", tip: "#c084fc", glow: "#a855f7", axisY: 190 },
  "cue-frag-samurai": { url: samuraiCut, aspect: 384 / 1024, shaft: "#d8c49a", wrap: "#1c1a22", tip: "#38bdf8", glow: "#e879f9", axisY: 178 },
  "cue-frag-dragao-celestial": { url: dragaoCut, aspect: 384 / 1024, shaft: "#3b2a6b", wrap: "#1d1440", tip: "#f5c542", glow: "#38bdf8", axisY: 190 },
  "cue-frag-rei-gg": { url: reiCut, aspect: 384 / 1024, shaft: "#241536", wrap: "#120826", tip: "#a855f7", glow: "#f5c542", axisY: 200 },
  "cue-noel": { url: noelCut, aspect: 384 / 1024, shaft: "#b91c1c", wrap: "#166534", tip: "#38bdf8", glow: "#f5c542", axisY: 192 },
  "cue-vassoura": { url: vassouraCut, aspect: 384 / 1024, shaft: "#b07a3f", wrap: "#7c4a21", tip: "#e9d5ff", glow: "#a855f7", axisY: 192 },
  // v4.0: 12 personalizados (arte do dono; modelo próprio abaixo)
  "cue-rei-de-ouro": { url: reiDeOuroCut, aspect: 384 / 1024, shaft: "#17130a", wrap: "#0d0b06", tip: "#f5c542", glow: "#f5aa1e", axisY: 192 },
  "cue-dragao-de-fogo": { url: dragaoDeFogoCut, aspect: 384 / 1024, shaft: "#2a0a06", wrap: "#170604", tip: "#ff3b30", glow: "#ef4444", axisY: 192 },
  "cue-lobo-de-gelo": { url: loboDeGeloCut, aspect: 384 / 1024, shaft: "#0b2c52", wrap: "#071a33", tip: "#7dd3fc", glow: "#38bdf8", axisY: 192 },
  "cue-pantera-roxa": { url: panteraRoxaCut, aspect: 384 / 1024, shaft: "#1c0b2e", wrap: "#0d0618", tip: "#e879f9", glow: "#c026ff", axisY: 192 },
  "cue-alien-venom": { url: alienVenomCut, aspect: 384 / 1024, shaft: "#0a1f0a", wrap: "#051205", tip: "#4ade80", glow: "#39ff14", axisY: 192 },
  "cue-bola-8-royal": { url: bola8RoyalCut, aspect: 384 / 1024, shaft: "#e5e7eb", wrap: "#111114", tip: "#38bdf8", glow: "#e2e8f0", axisY: 192 },
  "cue-sakura-dourada": { url: sakuraDouradaCut, aspect: 384 / 1024, shaft: "#f9a8d4", wrap: "#831843", tip: "#f472b6", glow: "#f472b6", axisY: 192 },
  "cue-escorpiao-rubro": { url: escorpiaoRubroCut, aspect: 384 / 1024, shaft: "#2a0606", wrap: "#170303", tip: "#ff3b30", glow: "#dc2626", axisY: 192 },
  "cue-raio-cosmico": { url: raioCosmicoCut, aspect: 384 / 1024, shaft: "#0a1e4a", wrap: "#050f2a", tip: "#60a5fa", glow: "#3b82f6", axisY: 192 },
  "cue-galaxia-estelar": { url: galaxiaEstelarCut, aspect: 384 / 1024, shaft: "#2e1065", wrap: "#17082e", tip: "#e879f9", glow: "#c026ff", axisY: 192 },
  "cue-serpente-dourada": { url: serpenteDouradaCut, aspect: 384 / 1024, shaft: "#17130a", wrap: "#0d0b06", tip: "#f5c542", glow: "#f5c542", axisY: 192 },
  "cue-dragao-de-gelo": { url: dragaoDeGeloCut, aspect: 384 / 1024, shaft: "#7dd3fc", wrap: "#0b3d66", tip: "#e0f2fe", glow: "#7dd3fc", axisY: 192 },
};

export interface FragmentCue {
  group: THREE.Group;
  mats: Array<{ mat: THREE.MeshStandardMaterial; base: number }>;
  flames: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }>;
  /** v4.1: anima sprite sheets 4x4 + partículas do VFX do dono */
  update?: (tMs: number) => void;
}

const textures = new Map<string, THREE.Texture>();
function loadTexture(cueId: string, url: string): THREE.Texture {
  let tex = textures.get(cueId);
  if (!tex) {
    tex = new THREE.TextureLoader().load(url);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    textures.set(cueId, tex);
  }
  return tex;
}

// ------------------------------------------------------------------
// v3.7 (print do dono: "Que coisa mais horrorosa"): a Vassoura NÃO
// usa mais o caminho genérico (núcleo grosso + plano da arte +
// emblema cônico). Aquele caminho produzia um "lápis gigante com
// palha enrolada no meio": o núcleo tinha coreScale 2,4 (base com
// 94% do diâmetro da bola!), o plano da arte ficava deslocado ao
// lado do cabo e o cone da palha apontava para trás, afunilando
// até uma ponta — o inverso de uma vassoura, cujo feixe ABRE da
// amarração para a extremidade. Agora é um modelo 3D próprio:
// cabo de madeira com veios e espessura de taco, empunhadura de
// couro, feixe de palha em leque (lathe com textura de cerdas +
// cerdas individuais), corda torcida e faixa vermelha na
// amarração — como a arte aprovada, proporcional na mesa e na loja.
// ------------------------------------------------------------------

function canvasTexture(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w = 256, h = 256): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** Pseudo-aleatório determinístico (mesma vassoura em todo aparelho). */
function seeded(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

let woodTex: THREE.Texture | null = null;
let strawTex: THREE.Texture | null = null;

function buildBroomCue(flameTexture?: THREE.Texture, preview = false): FragmentCue {
  const group = new THREE.Group();
  const mats: FragmentCue["mats"] = [];
  const flames: FragmentCue["flames"] = [];
  // Raio local pensado para a partida (fator de tela 0,62×0,9):
  // base do cabo ≈33% do diâmetro da bola, igual ao taco comum.
  // Na vitrine o holder escala uniforme, então o raio ganha ×2,05
  // para manter a mesma proporção visual dos tacos procedurais.
  const R = preview ? 2.35 : 1.12;

  if (!woodTex) {
    woodTex = canvasTexture((g, w, h) => {
      const rnd = seeded(12345);
      const grad = g.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, "#8a5a2e"); grad.addColorStop(0.5, "#b07a3f"); grad.addColorStop(1, "#7c4a21");
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
      // veios longitudinais da madeira (V = comprimento do cabo)
      for (let i = 0; i < 90; i++) {
        const x = rnd() * w;
        g.strokeStyle = rnd() > 0.5 ? "rgba(70,40,14,0.35)" : "rgba(232,190,130,0.28)";
        g.lineWidth = 0.6 + rnd() * 1.8;
        g.beginPath(); g.moveTo(x, 0);
        g.bezierCurveTo(x + (rnd() - 0.5) * 14, h * 0.33, x + (rnd() - 0.5) * 14, h * 0.66, x + (rnd() - 0.5) * 8, h);
        g.stroke();
      }
      for (let i = 0; i < 5; i++) { // nós da madeira
        const x = rnd() * w, y = rnd() * h;
        g.strokeStyle = "rgba(60,32,10,0.55)"; g.lineWidth = 1.4;
        g.beginPath(); g.ellipse(x, y, 3 + rnd() * 3, 7 + rnd() * 7, 0, 0, Math.PI * 2); g.stroke();
      }
    });
    woodTex.repeat.set(2, 1);
  }
  if (!strawTex) {
    strawTex = canvasTexture((g, w, h) => {
      const rnd = seeded(67890);
      g.fillStyle = "#7d5216"; g.fillRect(0, 0, w, h);
      const tones = ["#d9a441", "#c68f33", "#e8bc62", "#8f5f1e", "#f0d08a", "#b97f2a"];
      // cerdas longitudinais (V = direção da palha, da amarração à ponta do feixe)
      for (let i = 0; i < 420; i++) {
        const x = rnd() * w;
        g.strokeStyle = tones[Math.floor(rnd() * tones.length)]!;
        g.globalAlpha = 0.55 + rnd() * 0.45;
        g.lineWidth = 0.7 + rnd() * 1.6;
        g.beginPath(); g.moveTo(x, -6);
        g.quadraticCurveTo(x + (rnd() - 0.5) * 10, h * 0.5, x + (rnd() - 0.5) * 16, h + 6);
        g.stroke();
      }
      g.globalAlpha = 1;
    });
    strawTex.repeat.set(5, 1);
  }

  const woodMat = new THREE.MeshPhysicalMaterial({
    map: woodTex, color: 0xc79a6b, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.35,
    emissive: new THREE.Color(0xfbbf24), emissiveIntensity: 0.03,
  });
  const leatherMat = new THREE.MeshPhysicalMaterial({
    color: 0x5b3a1e, roughness: 0.62, clearcoat: 0.25,
    emissive: new THREE.Color(0xfbbf24), emissiveIntensity: 0.03,
  });
  const strawMat = new THREE.MeshStandardMaterial({
    map: strawTex, roughness: 0.92,
    emissive: new THREE.Color(0xd9a441), emissiveIntensity: 0.05,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    // v4.0 design do dono: ponta branca com brilho roxo
    color: 0xf5f0ff, roughness: 0.45,
    emissive: new THREE.Color(0xa855f7), emissiveIntensity: 0.45,
  });
  mats.push(
    { mat: woodMat, base: woodMat.emissiveIntensity },
    { mat: leatherMat, base: leatherMat.emissiveIntensity },
    { mat: tipMat, base: tipMat.emissiveIntensity },
  );

  const seg = (rTip: number, rButt: number, len: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTip * R, rButt * R, len, 24), mat);
    m.rotation.x = Math.PI / 2;
    m.position.z = z;
    m.castShadow = true;
    group.add(m);
    return m;
  };
  const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xf5f2e8, roughness: 0.35 });
  const brassMat = new THREE.MeshPhysicalMaterial({ color: 0xc9a24b, roughness: 0.3, metalness: 1, clearcoat: 0.4 });
  // ponta de taco de verdade na bola branca: couro azul + virola
  seg(0.0125, 0.013, 0.028, -0.014, tipMat);
  seg(0.0132, 0.0138, 0.038, -0.047, ferruleMat);
  // cabo de madeira afunilando da ponta à empunhadura
  seg(0.0138, 0.021, 0.95, -0.54, woodMat);
  seg(0.0215, 0.0215, 0.03, -1.03, brassMat);
  // empunhadura de couro escuro com sulcos
  seg(0.021, 0.026, 0.42, -1.255, leatherMat);
  for (let i = 0; i < 6; i++) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry((0.0225 + i * 0.0008) * R, 0.0018 * R, 8, 28), brassMat);
    ring.position.z = -1.09 - i * 0.065;
    group.add(ring);
  }
  // pescoço de madeira onde a palha é amarrada
  seg(0.026, 0.028, 0.1, -1.51, woodMat);

  // Feixe de palha: ABRE da amarração (z=-1,54) para a extremidade
  // (z=-1,95), como vassoura de verdade — nunca cone afunilando.
  const profile: Array<[number, number]> = [
    [0.012, 0.0], [0.068, 0.012], [0.088, 0.05], [0.094, 0.11],
    [0.086, 0.19], [0.07, 0.27], [0.05, 0.34], [0.036, 0.395], [0.03, 0.42],
  ];
  const lathe = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r * R, y)), 36);
  const bundle = new THREE.Mesh(lathe, strawMat);
  bundle.rotation.x = Math.PI / 2; // +Y do lathe → +Z (amarração perto do cabo)
  bundle.position.z = -1.96;
  const bundleScale = preview ? 1.32 : 1.06;
  bundle.scale.set(bundleScale, 0.92 * bundleScale, 1);
  bundle.castShadow = true;
  group.add(bundle);

  // Cerdas individuais saindo da amarração e abrindo em leque —
  // é o que faz ler "palha" e não "cone liso" na mesa.
  const rnd = seeded(24680);
  const bristleGeo = new THREE.CylinderGeometry(0.28, 1, 1, 5);
  bristleGeo.translate(0, 0.5, 0);
  const bristleMat = new THREE.MeshStandardMaterial({ roughness: 0.95, vertexColors: false });
  const COUNT = 130;
  const bristles = new THREE.InstancedMesh(bristleGeo, bristleMat, COUNT);
  const m4 = new THREE.Matrix4();
  const quat = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const tones = [0xd9a441, 0xc68f33, 0xe8bc62, 0x8f5f1e, 0xf0d08a];
  for (let i = 0; i < COUNT; i++) {
    const a = rnd() * Math.PI * 2;
    const startR = (0.012 + rnd() * 0.016) * R * (preview ? 1.32 : 1.06);
    const endR = (0.056 + rnd() * 0.042) * R * (preview ? 1.32 : 1.06);
    const start = new THREE.Vector3(Math.cos(a) * startR, Math.sin(a) * startR * 0.92, -1.56 - rnd() * 0.05);
    const end = new THREE.Vector3(
      Math.cos(a + (rnd() - 0.5) * 0.16) * endR,
      Math.sin(a + (rnd() - 0.5) * 0.16) * endR * 0.92,
      -1.9 - rnd() * 0.075,
    );
    const dir = end.clone().sub(start);
    const len = dir.length();
    quat.setFromUnitVectors(up, dir.clone().normalize());
    const thick = (0.0022 + rnd() * 0.0018) * R;
    m4.compose(start, quat, new THREE.Vector3(thick, len, thick));
    bristles.setMatrixAt(i, m4);
    bristles.setColorAt(i, new THREE.Color(tones[Math.floor(rnd() * tones.length)]));
  }
  bristles.castShadow = true;
  group.add(bristles);

  // Amarração: corda torcida (3 voltas) + faixa vermelha + couro,
  // como na arte aprovada.
  const ropeMat = new THREE.MeshStandardMaterial({ color: 0xa97f42, roughness: 0.85 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0x7c3aed, roughness: 0.55, emissive: new THREE.Color(0x6d28d9), emissiveIntensity: 0.45 }); // v4.0: faixa roxa do laço
  const bind = (r: number, tube: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r * R, tube * R, 10, 36), mat);
    m.position.z = z; m.scale.set(1, 0.92, 1); m.castShadow = true;
    group.add(m);
  };
  bind(0.031, 0.0075, -1.545, ropeMat);
  bind(0.033, 0.0075, -1.575, ropeMat);
  bind(0.036, 0.008, -1.605, leatherMat);
  bind(0.04, 0.0085, -1.64, redMat);
  bind(0.044, 0.007, -1.675, ropeMat);

  // ---- v4.0: design novo do dono --------------------------------
  // Cabo de madeira TORCIDA: cordão de madeira escura enrolado em
  // espiral no cabo, como na arte.
  const helixTube = (z0: number, z1: number, radius: number, turns: number, tubeR: number, mat: THREE.Material, phase = 0) => {
    const pts: THREE.Vector3[] = [];
    const N = 110;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const a = phase + t * turns * Math.PI * 2;
      const rr = radius * R * (0.82 + 0.36 * t);
      pts.push(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, z0 + (z1 - z0) * t));
    }
    const m = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, tubeR * R, 8), mat);
    m.castShadow = true;
    group.add(m);
    return m;
  };
  const twistMat = new THREE.MeshPhysicalMaterial({
    color: 0x6b4423, roughness: 0.5, clearcoat: 0.4,
    emissive: new THREE.Color(0x3a2410), emissiveIntensity: 0.25,
  });
  helixTube(-0.09, -1.48, 0.0165, 5.2, 0.0042, twistMat, 0.4);
  helixTube(-0.09, -1.48, 0.0165, 5.2, 0.0034, woodMat, 0.4 + Math.PI);
  // Espiral roxa discreta de energia em volta do cabo e do feixe
  const spiralMat = new THREE.MeshStandardMaterial({
    color: 0xc084fc, roughness: 0.3,
    emissive: new THREE.Color(0xa855f7), emissiveIntensity: 1.15,
  });
  mats.push({ mat: spiralMat, base: spiralMat.emissiveIntensity });
  helixTube(-0.07, -1.52, 0.03, 3.4, 0.0028, spiralMat, 1.7);
  helixTube(-1.52, -1.94, 0.062, 1.15, 0.0028, spiralMat, 1.7 + 3.4 * Math.PI * 2);
  // LAÇO roxo grande + ABÓBORA na amarração (assinatura da arte)
  const bowMat = new THREE.MeshPhysicalMaterial({
    color: 0x7c3aed, roughness: 0.42, clearcoat: 0.5,
    sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xc084fc),
    emissive: new THREE.Color(0x6d28d9), emissiveIntensity: 0.5,
  });
  for (const sx of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.SphereGeometry(0.034 * R, 18, 14), bowMat);
    loop.scale.set(1.4, 0.62, 0.9);
    loop.position.set(sx * 0.05 * R, 0.055 * R, -1.6);
    loop.rotation.z = sx * 0.45;
    loop.castShadow = true;
    group.add(loop);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.02 * R, 0.11, 12), bowMat);
    tail.scale.set(1, 1, 0.45);
    tail.rotation.x = -Math.PI / 2 + 0.2;
    tail.rotation.z = sx * 0.5;
    tail.position.set(sx * 0.04 * R, 0.008 * R, -1.7);
    tail.castShadow = true;
    group.add(tail);
  }
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.018 * R, 16, 12), bowMat);
  knot.position.set(0, 0.06 * R, -1.6);
  group.add(knot);
  // abóbora laranja com carinha, no centro do laço
  const pumpkinMat = new THREE.MeshPhysicalMaterial({
    color: 0xf97316, roughness: 0.42, clearcoat: 0.6,
    emissive: new THREE.Color(0xea580c), emissiveIntensity: 0.45,
  });
  const pumpkin = new THREE.Mesh(new THREE.SphereGeometry(0.037 * R, 20, 16), pumpkinMat);
  pumpkin.scale.set(1, 0.92, 0.82);
  pumpkin.position.set(0, 0.062 * R, -1.625);
  pumpkin.castShadow = true;
  group.add(pumpkin);
  for (let i = -2; i <= 2; i++) { // gomos da abóbora
    const groove = new THREE.Mesh(new THREE.TorusGeometry(0.035 * R, 0.0016 * R, 6, 28),
      new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.6 }));
    groove.position.copy(pumpkin.position);
    groove.rotation.y = i * 0.42;
    groove.scale.set(1, 0.92, 1);
    group.add(groove);
  }
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.005 * R, 0.007 * R, 0.024, 10),
    new THREE.MeshStandardMaterial({ color: 0x3f6212, roughness: 0.7 }));
  stem.position.set(0.004 * R, 0.098 * R, -1.625);
  stem.rotation.z = -0.3;
  group.add(stem);
  const faceMat = new THREE.MeshStandardMaterial({ color: 0x1c0a00, roughness: 0.6 });
  for (const sx of [-1, 1]) { // olhos triangulares
    const eye = new THREE.Mesh(new THREE.ConeGeometry(0.006 * R, 0.012, 3), faceMat);
    eye.position.set(sx * 0.014 * R, 0.07 * R, -1.625 - 0.03 * R);
    eye.rotation.x = -Math.PI / 2;
    group.add(eye);
  }
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(0.013 * R, 0.0032 * R, 6, 18, Math.PI), faceMat);
  mouth.position.set(0, 0.052 * R, -1.625 - 0.031 * R);
  mouth.rotation.z = Math.PI;
  group.add(mouth);
  // ponteira dourada depois do feixe, como na arte
  seg(0.028, 0.03, 0.045, -1.978, brassMat);
  seg(0.03, 0.026, 0.03, -2.012, leatherMat);

  if (flameTexture) {
    const mat = new THREE.SpriteMaterial({
      map: flameTexture, color: new THREE.Color(0xa855f7), transparent: true,
      opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    mat.userData.baseOpacity = 0.16;
    const s = new THREE.Sprite(mat);
    s.position.set(0.03, 0.05, -1.78);
    s.scale.set(0.05, 0.08, 1);
    s.renderOrder = 9;
    group.add(s);
    flames.push({ s, base: 0.08, phase: 0, speed: 1 });
  }
  return { group, mats, flames };
}


// ------------------------------------------------------------------
// v3.8 (dono aprovou a Vassoura da v3.7: "Aí sim, a vassoura ficou
// bom — agora do mesmo jeito vai arrumar os tacos novos dos
// fragmentos"): os 9 tacos de fragmentos ganham MODELO 3D PRÓPRIO,
// igual à Vassoura — sem plano de arte genérico sobre núcleo, sem
// emblema cônico colado. Cada um é construído peça a peça no seu
// material (bambu com nós, madeira antiga, onda enrolada, rocha com
// lava, penas, raio, tsuba/cordão, dragão enrolado, coroa), com
// corpo de taco de verdade na partida e presença igual na vitrine.
// A arte aprovada continua sendo a foto do detalhe/loja (itemImages);
// o modelo é a tradução 3D fiel dela, reconhecível de relance.
// ------------------------------------------------------------------

const texCache = new Map<string, THREE.Texture>();
function cachedTex(key: string, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, rx = 2, ry = 1): THREE.Texture {
  let t = texCache.get(key);
  if (!t) { t = canvasTexture(draw); t.repeat.set(rx, ry); texCache.set(key, t); }
  return t;
}

/** Madeira procedural (veios longitudinais + nós), tons por taco. */
function woodTextureOf(key: string, base: string, mid: string, dark: string, light: string, seedN: number, knots = 4): THREE.Texture {
  return cachedTex(key, (g, w, h) => {
    const rnd = seeded(seedN);
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, base); grad.addColorStop(0.5, mid); grad.addColorStop(1, base);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 100; i++) {
      const x = rnd() * w;
      g.strokeStyle = rnd() > 0.5 ? dark : light;
      g.globalAlpha = 0.16 + rnd() * 0.3;
      g.lineWidth = 0.6 + rnd() * 1.9;
      g.beginPath(); g.moveTo(x, 0);
      g.bezierCurveTo(x + (rnd() - 0.5) * 14, h * 0.33, x + (rnd() - 0.5) * 14, h * 0.66, x + (rnd() - 0.5) * 8, h);
      g.stroke();
    }
    g.globalAlpha = 1;
    for (let i = 0; i < knots; i++) {
      const x = rnd() * w, y = rnd() * h;
      g.strokeStyle = dark; g.globalAlpha = 0.5; g.lineWidth = 1.4;
      g.beginPath(); g.ellipse(x, y, 3 + rnd() * 3, 7 + rnd() * 7, 0, 0, Math.PI * 2); g.stroke();
      g.globalAlpha = 1;
    }
  });
}

interface CueCtx {
  group: THREE.Group;
  mats: FragmentCue["mats"];
  flames: FragmentCue["flames"];
  R: number;
  E: number;
  preview: boolean;
  phys: (color: string, extra?: THREE.MeshPhysicalMaterialParameters) => THREE.MeshPhysicalMaterial;
  seg: (rTip: number, rButt: number, len: number, z: number, mat: THREE.Material, x?: number, y?: number) => THREE.Mesh;
  ring: (r: number, tube: number, z: number, mat: THREE.Material, tilt?: number) => THREE.Mesh;
  ball: (r: number, x: number, y: number, z: number, mat: THREE.Material) => THREE.Mesh;
  coneBack: (r: number, len: number, z: number, mat: THREE.Material, x?: number, y?: number) => THREE.Mesh;
  tube: (pts: THREE.Vector3[], r: number, mat: THREE.Material, closed?: boolean) => THREE.Mesh;
  helix: (z0: number, z1: number, around: number, turns: number, tubeR: number, mat: THREE.Material, phase?: number) => THREE.Mesh;
  glow: (color: string, z: number, size?: number) => void;
  /** ponta + virola + cabo + junta + base, nos materiais do taco */
  body: (o: {
    tip: string; shaftMat: THREE.Material; buttMat: THREE.Material;
    jointMat?: THREE.Material; capMat?: THREE.Material; ferruleMat?: THREE.Material;
    shaftEnd?: number; buttR?: number;
  }) => void;
}

function makeCtx(flameTexture: THREE.Texture | undefined, preview: boolean, glowColor: string): CueCtx {
  const group = new THREE.Group();
  const mats: FragmentCue["mats"] = [];
  const flames: FragmentCue["flames"] = [];
  // Mesmo raio da Vassoura aprovada: base ≈ espessura de taco comum
  // na partida, presença igual à dos vizinhos na vitrine.
  const R = preview ? 3.0 : 1.3;
  const E = preview ? 1.68 : 1.42; // v3.9: emblema mais presente (dono: "caprichadinha um pouco mais")
  const phys = (color: string, extra: THREE.MeshPhysicalMaterialParameters = {}) => {
    const m = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(color), roughness: 0.27, clearcoat: 0.95, clearcoatRoughness: 0.16,
      specularIntensity: 1.25, envMapIntensity: 1.15,
      emissive: new THREE.Color(glowColor), emissiveIntensity: 0.04, ...extra,
    });
    mats.push({ mat: m, base: m.emissiveIntensity });
    return m;
  };
  const seg: CueCtx["seg"] = (rTip, rButt, len, z, mat, x = 0, y = 0) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTip * R, rButt * R, len, 24), mat);
    m.rotation.x = Math.PI / 2;
    m.position.set(x * R, y * R, z);
    m.castShadow = true;
    group.add(m);
    return m;
  };
  const ring: CueCtx["ring"] = (r, tube, z, mat, tilt = 0) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r * R, tube * E * R, 10, 32), mat);
    m.position.z = z; m.rotation.x = tilt; m.castShadow = true;
    group.add(m);
    return m;
  };
  const ball: CueCtx["ball"] = (r, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r * E * R, 18, 14), mat);
    m.position.set(x * E * R, y * E * R, z); m.castShadow = true;
    group.add(m);
    return m;
  };
  const coneBack: CueCtx["coneBack"] = (r, len, z, mat, x = 0, y = 0) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r * E * R, len, 16), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x * E * R, y * E * R, z); m.castShadow = true;
    group.add(m);
    return m;
  };
  const tube: CueCtx["tube"] = (pts, r, mat, closed = false) => {
    const curve = new THREE.CatmullRomCurve3(pts, closed);
    const m = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, pts.length * 4), r * E * R, 10, closed), mat);
    m.castShadow = true;
    group.add(m);
    return m;
  };
  const helix: CueCtx["helix"] = (z0, z1, around, turns, tubeR, mat, phase = 0) => {
    const pts: THREE.Vector3[] = [];
    const N = 90;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const a = phase + t * turns * Math.PI * 2;
      const rr = around * (preview ? 1.18 : 1.08) * R;
      pts.push(new THREE.Vector3(Math.cos(a) * rr, Math.sin(a) * rr, z0 + (z1 - z0) * t));
    }
    return tube(pts, tubeR, mat);
  };
  const glow = (color: string, z: number, size = 0.055) => {
    if (!flameTexture) return;
    const mat = new THREE.SpriteMaterial({
      map: flameTexture, color: new THREE.Color(color), transparent: true,
      opacity: 0.24, depthWrite: false, blending: THREE.AdditiveBlending,
    });
    mat.userData.baseOpacity = 0.24;
    const s = new THREE.Sprite(mat);
    s.position.set(0.025, 0.045, z);
    s.scale.set(size * 0.62, size, 1);
    s.renderOrder = 9;
    group.add(s);
    flames.push({ s, base: size, phase: z * 7, speed: 1 });
  };
  const body: CueCtx["body"] = (o) => {
    const shaftEnd = o.shaftEnd ?? -1.04;
    const buttR = o.buttR ?? 0.027;
    const ferrule = o.ferruleMat ?? phys("#f5f2e8", { roughness: 0.35, emissiveIntensity: 0.02 });
    const joint = o.jointMat ?? phys("#c9a24b", { metalness: 1, roughness: 0.28, emissive: new THREE.Color(0x8a5a10), emissiveIntensity: 0.25 });
    const cap = o.capMat ?? phys("#0a0a0e", { roughness: 0.65, emissiveIntensity: 0.02 });
    seg(0.0125, 0.013, 0.028, -0.014, phys(o.tip, { roughness: 0.5, emissive: new THREE.Color(glowColor), emissiveIntensity: 0.3 }));
    seg(0.0132, 0.0138, 0.038, -0.047, ferrule);
    const shaftLen = Math.abs(shaftEnd) - 0.066;
    seg(0.0138, 0.021, shaftLen, -0.066 - shaftLen / 2, o.shaftMat);
    seg(0.0215, 0.0215, 0.032, shaftEnd - 0.016, joint);
    ring(0.0218, 0.0022, shaftEnd - 0.004, joint);
    ring(0.0218, 0.0022, shaftEnd - 0.028, joint);
    const buttStart = shaftEnd - 0.032;
    const buttLen = Math.abs(-1.72 - buttStart);
    seg(0.021, buttR, buttLen, buttStart - buttLen / 2, o.buttMat);
    seg(buttR, buttR * 0.94, 0.045, -1.742, cap);
  };
  return { group, mats, flames, R, E, preview, phys, seg, ring, ball, coneBack, tube, helix, glow, body };
}

const GOLD = (c: CueCtx, tone = "#c9a24b") =>
  c.phys(tone, { metalness: 1, roughness: 0.24, emissive: new THREE.Color(0x8a5a10), emissiveIntensity: 0.3 });

/** Folha/pena achatada com ponta, no plano XZ (face para +Y),
 * nascendo em (x,z) e abrindo para trás (-Z) com inclinação lateral. */
function leaf(c: CueCtx, o: {
  x: number; y?: number; z: number; len: number; wid: number; mat: THREE.Material; tilt?: number; lift?: number;
}): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  const wid = o.wid * c.E * 1.35, len = o.len * (c.preview ? 1.22 : 1.1);
  s.quadraticCurveTo(wid, len * 0.35, 0, len);
  s.quadraticCurveTo(-wid, len * 0.35, 0, 0);
  const geo = new THREE.ShapeGeometry(s, 10);
  const m = new THREE.Mesh(geo, o.mat);
  m.rotation.x = -Math.PI / 2 + (o.lift ?? 0);
  m.rotation.z = o.tilt ?? 0;
  m.position.set(o.x * c.E * c.R, (o.y ?? 0.012) * c.E * c.R, o.z);
  m.castShadow = true;
  c.group.add(m);
  return m;
}

/** Cristal lapidado (octaedro alongado) apontando para trás. */
function crystal(c: CueCtx, r: number, len: number, x: number, y: number, z: number, mat: THREE.Material, tiltZ = 0) {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(r * c.E * c.R, 0), mat);
  m.scale.set(0.72, 0.72, len / (2 * r * c.E));
  m.position.set(x * c.E * c.R, y * c.E * c.R, z);
  m.rotation.z = tiltZ;
  m.castShadow = true;
  c.group.add(m);
  return m;
}

// --- Bambu (comum): colmo de bambu dourado com nós reais ----------
function buildBambuCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#a3e635");
  const bambooTex = cachedTex("bambu", (g, w, h) => {
    const rnd = seeded(4242);
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "#c8a35e"); grad.addColorStop(0.45, "#e8cf96"); grad.addColorStop(1, "#b98f45");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 130; i++) { // fibras longitudinais do colmo
      const x = rnd() * w;
      g.strokeStyle = rnd() > 0.5 ? "rgba(122,84,28,0.4)" : "rgba(255,244,200,0.45)";
      g.lineWidth = 0.6 + rnd() * 1.2;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (rnd() - 0.5) * 6, h); g.stroke();
    }
  }, 3, 1);
  const culm = c.phys("#fff6dd", { map: bambooTex, roughness: 0.38, emissiveIntensity: 0.03 });
  const nodeMat = c.phys("#8a6a2f", { roughness: 0.5, emissiveIntensity: 0.05 });
  const gold = GOLD(c);
  c.body({ tip: "#f5c542", shaftMat: culm, buttMat: culm, jointMat: gold, capMat: gold, buttR: 0.026 });
  // nós do bambu: anel saliente + sulco escuro, espaçados como colmo
  const shaftRAt = (z: number) => 0.0138 + (0.021 - 0.0138) * Math.min(1, Math.abs(z) / 1.04);
  for (const z of [-0.34, -0.6, -0.86]) {
    c.ring(shaftRAt(z) + 0.0012, 0.0032, z, nodeMat);
    c.ring(shaftRAt(z) + 0.0006, 0.0016, z - 0.012, c.phys("#6b4e1e", { roughness: 0.6 }));
  }
  for (const z of [-1.24, -1.48]) {
    c.ring(0.0245, 0.0036, z, nodeMat);
    c.ring(0.024, 0.0018, z - 0.013, c.phys("#6b4e1e", { roughness: 0.6 }));
  }
  c.ring(0.0265, 0.004, -1.68, gold); // anel de ouro da arte
  // folhas de bambu contidas na base
  const leafMat = c.phys("#3f9e4d", { roughness: 0.55, side: THREE.DoubleSide, emissive: new THREE.Color(0x22c55e), emissiveIntensity: 0.22 });
  const leafMat2 = c.phys("#57b368", { roughness: 0.55, side: THREE.DoubleSide, emissive: new THREE.Color(0x22c55e), emissiveIntensity: 0.18 });
  leaf(c, { x: -0.02, z: -1.62, len: 0.32, wid: 0.022, mat: leafMat, tilt: 0.5 });
  leaf(c, { x: 0.02, z: -1.62, len: 0.32, wid: 0.022, mat: leafMat2, tilt: -0.5 });
  leaf(c, { x: -0.008, y: 0.024, z: -1.66, len: 0.27, wid: 0.018, mat: leafMat2, tilt: 0.18, lift: 0.3 });
  leaf(c, { x: 0.01, y: 0.026, z: -1.7, len: 0.24, wid: 0.016, mat: leafMat, tilt: -0.12, lift: 0.42 });
  c.seg(0.0255, 0.026, 0.05, -1.6, c.phys("#2f7d3a", { roughness: 0.5, emissive: new THREE.Color(0x22c55e), emissiveIntensity: 0.18 }));
  c.glow("#a3e635", -1.6, 0.045);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

// --- Retrô (comum): madeira antiga de salão, marfim e latão ------
function buildRetroCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#f59e0b");
  const oldWood = woodTextureOf("retro", "#5b3a1e", "#8a5a33", "rgba(40,20,6,1)", "rgba(230,190,130,1)", 777, 6);
  const shaft = c.phys("#e8d5b8", { map: oldWood, roughness: 0.42, emissiveIntensity: 0.03 });
  const buttWood = c.phys("#cbb08a", { map: oldWood, roughness: 0.48, emissiveIntensity: 0.03 });
  const ivory = c.phys("#e8dcc3", { roughness: 0.32, emissiveIntensity: 0.05 });
  const brass = c.phys("#a87f35", { metalness: 1, roughness: 0.38, emissive: new THREE.Color(0x6b4e10), emissiveIntensity: 0.2 });
  c.body({ tip: "#e8dcc3", shaftMat: shaft, buttMat: buttWood, jointMat: brass, ferruleMat: ivory, capMat: c.phys("#2e1c0e", { roughness: 0.6 }) });
  // anéis de marfim da arte (três, bem marcados) + filetes de latão
  for (const z of [-1.2, -1.275, -1.35]) c.seg(0.0255, 0.026, 0.04, z, ivory);
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; c.ball(0.005, Math.cos(a) * 0.026, Math.sin(a) * 0.026, -1.55, brass); }
  c.ring(0.024, 0.0028, -1.165, brass);
  c.ring(0.0255, 0.0028, -1.375, brass);
  // empunhadura clássica: sulcos torneados na madeira
  for (let i = 0; i < 5; i++) c.ring(0.0262, 0.0018, -1.46 - i * 0.05, c.phys("#3a2410", { roughness: 0.65 }));
  c.ring(0.027, 0.0035, -1.7, brass);
  c.glow("#f59e0b", -1.55, 0.04);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

// --- Tsunami (raro): onda viva enrolada no cabo -------------------
function buildTsunamiCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#38bdf8");
  const seaTex = cachedTex("tsunami", (g, w, h) => {
    const rnd = seeded(31337);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#0b3d66"); grad.addColorStop(0.55, "#0e5a8a"); grad.addColorStop(1, "#082f4d");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { // arcos de espuma
      const x = rnd() * w, y = rnd() * h, r = 12 + rnd() * 42;
      g.strokeStyle = rnd() > 0.45 ? "rgba(186,230,253,0.75)" : "rgba(56,189,248,0.8)";
      g.lineWidth = 1.4 + rnd() * 2.6;
      g.beginPath(); g.arc(x, y, r, rnd() * 3, rnd() * 3 + 2.2); g.stroke();
    }
    for (let i = 0; i < 90; i++) { // bolhas
      g.fillStyle = "rgba(224,242,254,0.8)";
      g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.8 + rnd() * 2.2, 0, Math.PI * 2); g.fill();
    }
  }, 4, 3);
  const shaft = c.phys("#d6f0ff", { map: seaTex, roughness: 0.22, emissive: new THREE.Color(0x0ea5e9), emissiveIntensity: 0.16 });
  const goldWrapTex = cachedTex("tsunami-ouro", (g, w, h) => {
    const rnd = seeded(999);
    g.fillStyle = "#8a6a2f"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(60,40,8,0.85)"; g.lineWidth = 2;
    for (let i = -4; i < 12; i++) { // gravura em losangos do cabo dourado
      g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + h, h); g.stroke();
      g.beginPath(); g.moveTo(i * 32 + h, 0); g.lineTo(i * 32, h); g.stroke();
    }
    for (let i = 0; i < 40; i++) { g.fillStyle = "rgba(245,197,66,0.5)"; g.fillRect(rnd() * w, rnd() * h, 3, 3); }
  }, 3, 1);
  const butt = c.phys("#ffe9b8", { map: goldWrapTex, metalness: 0.75, roughness: 0.34, emissive: new THREE.Color(0x8a5a10), emissiveIntensity: 0.18 });
  c.body({ tip: "#38bdf8", shaftMat: shaft, buttMat: butt, jointMat: GOLD(c) });
  // A onda: crista enrolada em espiral no cabo (tubo de mar + fio de
  // espuma por cima), como na arte — não um anel solto.
  const sea = c.phys("#0ea5e9", { roughness: 0.18, emissive: new THREE.Color(0x0284c7), emissiveIntensity: 0.55 });
  const foam = c.phys("#f0f9ff", { roughness: 0.5, emissive: new THREE.Color(0xbae6fd), emissiveIntensity: 0.4 });
  c.helix(-0.7, -1.6, 0.027, 2.3, 0.015, sea, 0.6);
  c.helix(-0.7, -1.6, 0.036, 2.3, 0.0068, foam, 0.6);
  // crista quebrando perto da base: leque de espuma + gotas
  const rnd = seeded(555);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.4;
    const r = 0.04 + rnd() * 0.012;
    c.ball(0.010 + rnd() * 0.006, Math.cos(a) * r, Math.sin(a) * r, -1.6 - rnd() * 0.07, foam);
  }
  for (let i = 0; i < 7; i++) {
    const a = rnd() * Math.PI * 2;
    c.ball(0.0045 + rnd() * 0.003, Math.cos(a) * 0.052, Math.sin(a) * 0.052, -1.15 - rnd() * 0.5, foam);
  }
  c.ring(0.0275, 0.004, -1.7, GOLD(c));
  c.glow("#38bdf8", -1.45, 0.06);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

// --- Vulcão (raro): rocha rachada com lava viva -------------------
function buildVulcaoCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#ff6a00");
  // mapa da rocha + mapa de emissão com as rachaduras de lava:
  // o brilho sai SÓ das rachaduras, como na arte.
  const cracks: Array<Array<[number, number]>> = [];
  const rndC = seeded(2024);
  for (let i = 0; i < 22; i++) {
    let x = rndC() * 256, y = rndC() * 256;
    const line: Array<[number, number]> = [[x, y]];
    for (let s = 0; s < 6; s++) { x += (rndC() - 0.5) * 70; y += 18 + rndC() * 30; line.push([x, y]); }
    cracks.push(line);
  }
  const rockTex = cachedTex("vulcao-rocha", (g, w, h) => {
    const rnd = seeded(8080);
    g.fillStyle = "#241a12"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = ["#17110d", "#33241a", "#3d2c1e", "#100b08"][Math.floor(rnd() * 4)]!;
      g.globalAlpha = 0.5 + rnd() * 0.5;
      g.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 14, 3 + rnd() * 10);
    }
    g.globalAlpha = 1;
    for (const line of cracks) {
      g.strokeStyle = "#0a0603"; g.lineWidth = 5; g.lineJoin = "round";
      g.beginPath(); line.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y))); g.stroke();
    }
  }, 2, 2);
  const lavaTex = cachedTex("vulcao-lava", (g) => {
    g.fillStyle = "#000000"; g.fillRect(0, 0, 256, 256);
    for (const line of cracks) {
      g.strokeStyle = "#ff6a00"; g.lineWidth = 3.2; g.lineJoin = "round";
      g.shadowColor = "#ff9500"; g.shadowBlur = 7;
      g.beginPath(); line.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y))); g.stroke();
      g.strokeStyle = "#ffd23f"; g.lineWidth = 1.3;
      g.beginPath(); line.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y))); g.stroke();
    }
  }, 2, 2);
  const rock = c.phys("#d8c4ae", {
    map: rockTex, roughness: 0.88, clearcoat: 0.08,
    emissive: new THREE.Color(0xff6a00), emissiveMap: lavaTex, emissiveIntensity: 1.55,
  });
  c.body({ tip: "#ff6a00", shaftMat: rock, buttMat: rock, jointMat: GOLD(c), buttR: 0.028 });
  c.ring(0.024, 0.004, -1.18, GOLD(c));
  c.ring(0.0275, 0.004, -1.56, GOLD(c));
  // cristais roxos brotando da base, contidos
  const crys = c.phys("#a855f7", { roughness: 0.16, emissive: new THREE.Color(0x9333ea), emissiveIntensity: 0.85 });
  const crys2 = c.phys("#c084fc", { roughness: 0.16, emissive: new THREE.Color(0xa855f7), emissiveIntensity: 0.8 });
  crystal(c, 0.02, 0.19, -0.034, 0.03, -1.8, crys, 0.4);
  crystal(c, 0.016, 0.15, 0.036, 0.024, -1.82, crys2, -0.45);
  crystal(c, 0.014, 0.13, 0, 0.046, -1.78, crys, 0.05);
  crystal(c, 0.009, 0.08, -0.042, -0.012, -1.74, crys2, 0.7);
  c.glow("#ff6a00", -1.5, 0.065);
  c.glow("#ff9500", -1.78, 0.05);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

// --- Fênix (épico): cabeça dourada + penas de fogo ----------------
function buildFenixCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#ff8c2a");
  const fireTex = cachedTex("fenix-cabo", (g, w, h) => {
    const rnd = seeded(60606);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#431407"); grad.addColorStop(0.6, "#7c2d12"); grad.addColorStop(1, "#2a0d04");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) { // veios de fogo subindo o cabo
      const x = rnd() * w;
      g.strokeStyle = ["rgba(249,115,22,0.85)", "rgba(251,191,36,0.8)", "rgba(220,38,38,0.7)"][Math.floor(rnd() * 3)]!;
      g.lineWidth = 1 + rnd() * 2.4;
      g.shadowColor = "#f97316"; g.shadowBlur = 6;
      g.beginPath(); g.moveTo(x, h);
      g.bezierCurveTo(x + (rnd() - 0.5) * 36, h * 0.66, x + (rnd() - 0.5) * 36, h * 0.33, x + (rnd() - 0.5) * 20, 0);
      g.stroke();
    }
  }, 3, 2);
  const shaft = c.phys("#ffffff", { map: fireTex, roughness: 0.26, emissive: new THREE.Color(0xffffff), emissiveMap: fireTex, emissiveIntensity: 0.38 });
  const gold = GOLD(c, "#d9a441");
  c.body({ tip: "#ffb020", shaftMat: shaft, buttMat: shaft, jointMat: gold });
  c.ring(0.024, 0.0038, -1.16, gold);
  // penas em leque ao longo da base (douradas e vermelhas, como a arte)
  const featherGold = c.phys("#e8a83e", { roughness: 0.42, side: THREE.DoubleSide, emissive: new THREE.Color(0xf59e0b), emissiveIntensity: 0.42 });
  const featherRed = c.phys("#c2410c", { roughness: 0.45, side: THREE.DoubleSide, emissive: new THREE.Color(0xea580c), emissiveIntensity: 0.5 });
  const fan: Array<[number, number, number, number]> = [
    // x, z, comprimento, inclinação
    [-0.036, -1.3, 0.4, 0.58], [-0.019, -1.26, 0.45, 0.3], [0, -1.24, 0.48, 0],
    [0.019, -1.26, 0.45, -0.3], [0.036, -1.3, 0.4, -0.58],
    [-0.03, -1.48, 0.32, 0.72], [0.03, -1.48, 0.32, -0.72],
    [-0.012, -1.44, 0.36, 0.14], [0.012, -1.44, 0.36, -0.14],
  ];
  fan.forEach(([x, z, len, tilt], i) =>
    leaf(c, { x, y: 0.018, z, len, wid: 0.034, mat: i % 2 === 0 ? featherGold : featherRed, tilt }));
  // cabeça da fênix na base: crânio dourado, bico curvo, crista, olho azul
  const head = c.ball(0.034, 0, 0.016, -1.72, gold);
  head.scale.set(0.82, 0.9, 1.45);
  const cheek = c.ball(0.02, 0, 0.004, -1.76, featherRed);
  cheek.scale.set(1.05, 0.85, 1.3);
  const beak = c.coneBack(0.019, 0.14, -1.86, c.phys("#f5c542", { metalness: 0.85, roughness: 0.26, emissive: new THREE.Color(0xb45309), emissiveIntensity: 0.5 }), 0.028, 0.002);
  beak.rotation.z = 0.85; // bico de perfil, como na arte
  const brow = c.ball(0.02, 0.018, 0.034, -1.73, gold);
  brow.scale.set(1.15, 0.55, 1.3);
  for (let i = 0; i < 3; i++)
    leaf(c, { x: (i - 1) * 0.013, y: 0.03, z: -1.72, len: 0.13 - Math.abs(i - 1) * 0.025, wid: 0.009, mat: i === 1 ? featherRed : featherGold, tilt: (i - 1) * 0.35, lift: 0.55 });
  for (const sx of [-1, 1])
    c.ball(0.0075, sx * 0.024, 0.026, -1.76, c.phys("#38bdf8", { emissive: new THREE.Color(0x0ea5e9), emissiveIntensity: 1.6, roughness: 0.15 }));
  c.glow("#ff8c2a", -1.55, 0.07);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

// --- Tempestade (épico): rocha escura, raios roxos, nuvens --------
function buildTempestadeCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#a855f7");
  const stormTex = cachedTex("tempestade", (g, w, h) => {
    const rnd = seeded(121212);
    g.fillStyle = "#1b1430"; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 700; i++) {
      g.fillStyle = ["#120a26", "#241a3d", "#2e2150", "#0d0720"][Math.floor(rnd() * 4)]!;
      g.globalAlpha = 0.5 + rnd() * 0.5;
      g.fillRect(rnd() * w, rnd() * h, 3 + rnd() * 13, 3 + rnd() * 9);
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 14; i++) { // faíscas roxas na pedra
      let x = rnd() * w, y = rnd() * h;
      g.strokeStyle = "rgba(192,132,252,0.9)"; g.lineWidth = 1.6;
      g.shadowColor = "#a855f7"; g.shadowBlur = 6;
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 4; s++) { x += (rnd() - 0.5) * 46; y += 14 + rnd() * 22; g.lineTo(x, y); }
      g.stroke();
    }
  }, 4, 3);
  const rock = c.phys("#cfc2ff", { map: stormTex, roughness: 0.72, clearcoat: 0.25, emissive: new THREE.Color(0x7c3aed), emissiveIntensity: 0.22 });
  const gold = GOLD(c);
  c.body({ tip: "#c084fc", shaftMat: rock, buttMat: rock, jointMat: gold, buttR: 0.028 });
  c.ring(0.024, 0.004, -1.18, gold);
  c.ring(0.0275, 0.004, -1.62, gold);
  // raio roxo em relevo correndo pela base (zigue-zague de verdade)
  const boltMat = c.phys("#d8b4fe", { roughness: 0.25, emissive: new THREE.Color(0xa855f7), emissiveIntensity: 1.7 });
  const bolt = (x0: number, y0: number, z0: number, scale: number, flip: number) => {
    const pts: THREE.Vector3[] = [];
    const steps: Array<[number, number]> = [[0, 0], [0.02, 0.09], [0.002, 0.1], [0.026, 0.2], [0.006, 0.21], [0.02, 0.3]];
    for (const [dx, dz] of steps)
      pts.push(new THREE.Vector3((x0 + dx * flip * scale) * c.R, y0 * c.R, z0 - dz * scale));
    c.tube(pts, 0.0048 * scale, boltMat);
  };
  bolt(-0.012, 0.026, -1.22, 1.25, 1);
  bolt(0.026, 0.008, -1.3, 0.95, -1);
  bolt(-0.026, 0.006, -1.42, 0.8, 1);
  // nuvens de tempestade abraçando a base + cristal roxo
  const cloud = c.phys("#5a4f82", { roughness: 0.95, clearcoat: 0, emissive: new THREE.Color(0x4c1d95), emissiveIntensity: 0.3 });
  const rnd = seeded(3434);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + rnd() * 0.4;
    const puff = c.ball(0.018 + rnd() * 0.009, Math.cos(a) * 0.034, Math.sin(a) * 0.034, -1.7 - rnd() * 0.06, cloud);
    puff.scale.set(1.15, 0.8, 1.3);
  }
  const crys = c.phys("#a855f7", { roughness: 0.16, emissive: new THREE.Color(0x9333ea), emissiveIntensity: 0.95 });
  crystal(c, 0.014, 0.13, 0.028, 0.03, -1.8, crys, -0.4);
  crystal(c, 0.011, 0.1, -0.03, 0.024, -1.78, crys, 0.45);
  c.glow("#a855f7", -1.5, 0.07);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

// --- Samurai (épico): tsuba dourada, cordão vermelho, cerejeira ---
function buildSamuraiCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#e879f9");
  const maple = woodTextureOf("samurai-maple", "#c9a86a", "#e3cda0", "rgba(120,84,36,1)", "rgba(255,246,220,1)", 2468, 2);
  const shaft = c.phys("#fff3da", { map: maple, roughness: 0.34, emissiveIntensity: 0.03 });
  const lacquerTex = cachedTex("samurai-laca", (g, w, h) => {
    const rnd = seeded(13579);
    g.fillStyle = "#17141f"; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(168,85,247,0.75)"; g.lineWidth = 2;
    for (let i = -4; i < 12; i++) { // losangos roxos da laca
      g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32 + h, h); g.stroke();
      g.beginPath(); g.moveTo(i * 32 + h, 0); g.lineTo(i * 32, h); g.stroke();
    }
    for (let i = 0; i < 16; i++) { // flores de cerejeira
      const x = rnd() * w, y = rnd() * h;
      g.fillStyle = "rgba(249,168,212,0.95)";
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2;
        g.beginPath(); g.ellipse(x + Math.cos(a) * 4.5, y + Math.sin(a) * 4.5, 3.6, 2.4, a, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = "#f5c542"; g.beginPath(); g.arc(x, y, 1.8, 0, Math.PI * 2); g.fill();
    }
  }, 3, 1);
  const butt = c.phys("#e6ddff", { map: lacquerTex, roughness: 0.24, emissive: new THREE.Color(0x7c3aed), emissiveIntensity: 0.2 });
  const gold = GOLD(c, "#d9a441");
  c.body({ tip: "#38bdf8", shaftMat: shaft, buttMat: butt, jointMat: gold, shaftEnd: -1.18 });
  // tsuba: guarda dourada larga de katana, com aro e relevo
  c.seg(0.074, 0.074, 0.02, -1.42, gold);
  c.ring(0.074, 0.006, -1.42, gold);
  c.seg(0.03, 0.03, 0.024, -1.42, c.phys("#8a5a10", { metalness: 1, roughness: 0.35 }));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    c.ball(0.006, Math.cos(a) * 0.045, Math.sin(a) * 0.045, -1.414, c.phys("#7c2d12", { roughness: 0.4 }));
  }
  // cordão vermelho trançado abaixo da guarda + laço com borlas
  const cord = c.phys("#dc2626", { roughness: 0.62, emissive: new THREE.Color(0x991b1b), emissiveIntensity: 0.3 });
  c.helix(-1.46, -1.66, 0.028, 3.2, 0.0054, cord, 0);
  c.helix(-1.46, -1.66, 0.028, -3.2, 0.0054, cord, 1.2);
  for (const sx of [-1, 1]) {
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.02 * c.R, 0.0045 * c.R, 8, 24), cord);
    loop.position.set(sx * 0.034 * c.R, 0.012 * c.R, -1.52);
    loop.rotation.set(0.5, sx * 0.7, sx * 0.4);
    loop.castShadow = true;
    c.group.add(loop);
    c.tube([
      new THREE.Vector3(sx * 0.03 * c.R, 0, -1.56),
      new THREE.Vector3(sx * 0.042 * c.R, -0.008 * c.R, -1.68),
      new THREE.Vector3(sx * 0.038 * c.R, -0.012 * c.R, -1.8),
    ], 0.0038, cord);
    c.coneBack(0.009, 0.05, -1.84, gold, sx * 0.038, -0.012);
  }
  c.ring(0.0275, 0.0038, -1.7, gold);
  c.glow("#e879f9", -1.5, 0.05);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

// --- Dragão Celestial (lendário): dragão dourado enrolado ---------
function buildDragaoCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#38bdf8");
  const celestialTex = cachedTex("dragao-cabo", (g, w, h) => {
    const rnd = seeded(97531);
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#1d1440"); grad.addColorStop(0.55, "#3b2a6b"); grad.addColorStop(1, "#120826");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) { // nuvens azuis
      const x = rnd() * w, y = rnd() * h;
      g.strokeStyle = "rgba(125,211,252,0.65)"; g.lineWidth = 2 + rnd() * 2;
      g.beginPath(); g.arc(x, y, 10 + rnd() * 22, rnd() * 3, rnd() * 3 + 2.4); g.stroke();
    }
    for (let i = 0; i < 70; i++) { g.fillStyle = "rgba(186,230,253,0.9)"; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  }, 4, 3);
  const shaft = c.phys("#d9d2ff", { map: celestialTex, roughness: 0.26, emissive: new THREE.Color(0x2563eb), emissiveIntensity: 0.24 });
  const gold = GOLD(c, "#d9a441");
  c.body({ tip: "#f5c542", shaftMat: shaft, buttMat: shaft, jointMat: gold });
  // corpo do dragão enrolado no cabo: tubo em espiral com escamas
  const scaleTex = cachedTex("dragao-escamas", (g, w, h) => {
    g.fillStyle = "#b9822e"; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 8; row++)
      for (let col = -1; col < 9; col++) {
        const x = col * 32 + (row % 2) * 16, y = row * 32;
        const grad = g.createRadialGradient(x + 16, y + 8, 2, x + 16, y + 16, 20);
        grad.addColorStop(0, "#f5d67b"); grad.addColorStop(0.7, "#d9a441"); grad.addColorStop(1, "#8a5a10");
        g.fillStyle = grad;
        g.beginPath(); g.arc(x + 16, y + 16, 17, 0, Math.PI); g.fill();
        g.strokeStyle = "rgba(90,58,8,0.8)"; g.lineWidth = 1.6; g.stroke();
      }
  }, 6, 2);
  const dragonMat = c.phys("#fff0c4", { map: scaleTex, metalness: 0.55, roughness: 0.34, emissive: new THREE.Color(0x8a5a10), emissiveIntensity: 0.32 });
  const turns = 2.6, z0 = -0.68, z1 = -1.6, around = 0.027;
  c.helix(z0, z1, around, turns, 0.0175, dragonMat, 0.9);
  // espinhos dorsais ao longo do corpo enrolado
  for (let i = 0; i < 16; i++) {
    const t = i / 15;
    const a = 0.9 + t * turns * Math.PI * 2;
    const rr = (around + 0.01) * c.R;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.007 * c.R, 0.034, 8), gold);
    spike.position.set(Math.cos(a) * rr, Math.sin(a) * rr, z0 + (z1 - z0) * t);
    spike.rotation.z = a - Math.PI / 2;
    spike.castShadow = true;
    c.group.add(spike);
  }
  // cabeça do dragão na base: focinho, chifres, bigodes, olhos azuis
  const head = c.ball(0.044, 0, 0.018, -1.71, gold);
  head.scale.set(0.9, 0.88, 1.3);
  const snout = c.seg(0.02, 0.013, 0.07, -1.82, gold, 0, 0.008);
  snout.scale.set(1.15, 1, 0.8);
  c.ball(0.011, 0, 0.02, -1.85, gold); // focinho/pérola no nariz
  for (const sx of [-1, 1]) {
    const horn = c.coneBack(0.007, 0.085, -1.8, gold, sx * 0.024, 0.04);
    horn.rotation.z = sx * -0.5;
    c.ball(0.0075, sx * 0.023, 0.03, -1.75, c.phys("#38bdf8", { emissive: new THREE.Color(0x0ea5e9), emissiveIntensity: 1.7, roughness: 0.15 }));
    // bigode longo curvado
    c.tube([
      new THREE.Vector3(sx * 0.014 * c.R, 0.012 * c.R, -1.84),
      new THREE.Vector3(sx * 0.045 * c.R, 0.02 * c.R, -1.88),
      new THREE.Vector3(sx * 0.058 * c.R, 0.008 * c.R, -1.8),
    ], 0.0026, gold);
    // garra segurando o cabo
    c.ball(0.013, sx * 0.03, -0.012, -1.58, dragonMat);
    for (let k = 0; k < 3; k++)
      c.coneBack(0.004, 0.03, -1.62, gold, sx * (0.036 + k * 0.004), -0.02 + k * 0.008);
  }
  c.ring(0.0275, 0.004, -1.68, gold);
  c.glow("#38bdf8", -1.5, 0.065);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

// --- Rei GG (lendário): coroa dourada, gemas roxas, ouro e negro --
function buildReiGgCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#f5c542");
  const royalTex = cachedTex("rei-gg-cabo", (g, w, h) => {
    const rnd = seeded(112233);
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "#120826"); grad.addColorStop(0.5, "#2a1a4a"); grad.addColorStop(1, "#120826");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(217,164,65,0.9)"; g.lineWidth = 2.2;
    for (let i = 0; i < 4; i++) // filetes dourados longitudinais
      { g.beginPath(); g.moveTo((i * w) / 4 + 8, 0); g.lineTo((i * w) / 4 + 8, h); g.stroke(); }
    for (let i = 0; i < 8; i++) { // losangos reais
      const x = (i % 4) * (w / 4) + w / 8, y = Math.floor(i / 4) * (h / 2) + h / 4;
      g.strokeStyle = "#f5c542"; g.lineWidth = 2.6;
      g.beginPath(); g.moveTo(x, y - 20); g.lineTo(x + 13, y); g.lineTo(x, y + 20); g.lineTo(x - 13, y); g.closePath(); g.stroke();
      g.fillStyle = "#a855f7"; g.beginPath(); g.arc(x, y, 5, 0, Math.PI * 2); g.fill();
    }
    for (let i = 0; i < 40; i++) { g.fillStyle = "rgba(245,197,66,0.55)"; g.fillRect(rnd() * w, rnd() * h, 2.4, 2.4); }
  }, 3, 2);
  const shaft = c.phys("#e9e2ff", { map: royalTex, roughness: 0.24, emissive: new THREE.Color(0x7c3aed), emissiveIntensity: 0.24 });
  const gold = GOLD(c, "#e3b34e");
  c.body({ tip: "#a855f7", shaftMat: shaft, buttMat: shaft, jointMat: gold, capMat: gold });
  c.ring(0.024, 0.004, -1.16, gold);
  c.ring(0.026, 0.0035, -1.34, gold);
  // gemas roxas lapidadas cravadas ao longo da base
  const gem = c.phys("#a855f7", { roughness: 0.12, emissive: new THREE.Color(0x9333ea), emissiveIntensity: 1.05 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.5;
    crystal(c, 0.009, 0.035, Math.cos(a) * 0.026, Math.sin(a) * 0.026, -1.46, gem);
  }
  // A COROA na base: faixa dourada, pontas com esferas, gemas roxas
  c.seg(0.054, 0.058, 0.09, -1.69, gold);
  c.ring(0.056, 0.006, -1.655, gold);
  c.ring(0.058, 0.006, -1.73, gold);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * 0.05, y = Math.sin(a) * 0.05;
    const point = c.coneBack(0.013, 0.1, -1.79, gold, x, y);
    point.rotation.z = a - Math.PI / 2;
    c.ball(0.011, Math.cos(a) * 0.059, Math.sin(a) * 0.059, -1.84, gold);
    crystal(c, 0.0105, 0.04, Math.cos(a + 0.52) * 0.05, Math.sin(a + 0.52) * 0.05, -1.69, gem);
  }
  crystal(c, 0.019, 0.075, 0, 0, -1.85, gem); // gema central do troféu
  c.glow("#f5c542", -1.62, 0.07);
  c.glow("#a855f7", -1.8, 0.05);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

// --- Noel (épico, Natal): design novo do dono (v4.0) --------------
// Arte dele: espiral vermelha/verde/branca/dourada de ponta a
// ponta, flocos de neve, azevinho, árvore de Natal com bolinhas,
// laço vermelho grande com sino dourado, presente verde e base
// dourada. Modelo 3D próprio fiel a isso (sem o gorro da v3.9,
// que não existe no design novo).
function buildNoelCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#f5c542");
  const spiralTex = cachedTex("noel-espiral-v400", (g, w, h) => {
    const rnd = seeded(1225);
    const stripes = ["#b91c1c", "#f8f2e2", "#166534", "#d9a441"];
    g.fillStyle = "#7f1d1d"; g.fillRect(0, 0, w, h);
    // faixas diagonais da espiral (vermelho/branco/verde/ouro)
    for (let i = -4; i < 7; i++) {
      g.fillStyle = stripes[((i % 4) + 4) % 4]!;
      g.beginPath();
      g.moveTo(i * 64, h + 10);
      g.lineTo(i * 64 + 34, h + 10);
      g.lineTo(i * 64 + 34 + h * 0.55, -10);
      g.lineTo(i * 64 + h * 0.55, -10);
      g.closePath(); g.fill();
    }
    // brilho cilíndrico
    const shade = g.createLinearGradient(0, 0, w, 0);
    shade.addColorStop(0, "rgba(0,0,0,0.38)");
    shade.addColorStop(0.3, "rgba(255,255,255,0.16)");
    shade.addColorStop(0.55, "rgba(0,0,0,0)");
    shade.addColorStop(1, "rgba(0,0,0,0.4)");
    g.fillStyle = shade; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 30; i++) { // flocos de neve
      const x = rnd() * w, y = rnd() * h, r = 3 + rnd() * 5;
      g.strokeStyle = "rgba(255,255,255,0.95)"; g.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI;
        g.beginPath();
        g.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
        g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        g.stroke();
      }
    }
    for (let i = 0; i < 10; i++) { // azevinho: folhas + frutinhas
      const x = rnd() * w, y = rnd() * h;
      g.fillStyle = "rgba(22,101,52,0.95)";
      for (const a of [0.5, 2.4, 4.2]) {
        g.beginPath(); g.ellipse(x + Math.cos(a) * 8, y + Math.sin(a) * 8, 9, 4, a, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = "#ef4444";
      for (let bIdx = 0; bIdx < 3; bIdx++) {
        g.beginPath(); g.arc(x + (rnd() - 0.5) * 9, y + (rnd() - 0.5) * 9, 3.4, 0, Math.PI * 2); g.fill();
      }
    }
    for (let i = 0; i < 40; i++) { // luzinhas douradas
      g.fillStyle = "rgba(245,197,66,0.9)";
      g.beginPath(); g.arc(rnd() * w, rnd() * h, 1.6, 0, Math.PI * 2); g.fill();
    }
  }, 2, 3);
  const body = c.phys("#ffffff", {
    map: spiralTex, roughness: 0.22,
    emissive: new THREE.Color(0x991b1b), emissiveMap: spiralTex, emissiveIntensity: 0.3,
  });
  const gold = GOLD(c, "#e3b34e");
  c.body({ tip: "#38bdf8", shaftMat: body, buttMat: body, jointMat: gold, capMat: gold, shaftEnd: -0.98 });
  c.ring(0.0235, 0.0036, -1.14, gold);

  // ÁRVORE de Natal sobre o cabo: 3 andares de pinheiro, bolinhas
  // vermelhas/douradas e estrela no topo (voltada para a ponta)
  const pine = c.phys("#166534", { roughness: 0.55, emissive: new THREE.Color(0x15803d), emissiveIntensity: 0.4 });
  const pine2 = c.phys("#1d7a44", { roughness: 0.55, emissive: new THREE.Color(0x16a34a), emissiveIntensity: 0.4 });
  const tiers: Array<[number, number, number]> = [
    [0.054, 0.18, -1.43], [0.042, 0.16, -1.34], [0.029, 0.13, -1.26],
  ];
  tiers.forEach(([r, len, z], i) => {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(r * c.R, len, 18), i % 2 === 0 ? pine : pine2);
    cone.rotation.x = Math.PI / 2; // ponta da árvore para a ponta do taco
    cone.position.set(0, 0.014 * c.R, z);
    cone.castShadow = true;
    c.group.add(cone);
  });
  const baubleR = c.phys("#dc2626", { roughness: 0.18, emissive: new THREE.Color(0xb91c1c), emissiveIntensity: 0.8 });
  const rnd = seeded(2525);
  for (let i = 0; i < 14; i++) {
    const t = rnd();
    const ang = rnd() * Math.PI * 2;
    const rr = (0.05 - t * 0.026) * (0.75 + rnd() * 0.3);
    c.ball(0.008, Math.cos(ang) * rr, 0.014 + Math.sin(ang) * rr, -1.45 + t * 0.2, i % 2 === 0 ? baubleR : gold);
  }
  // estrela dourada no topo da árvore
  const star = crystal(c, 0.014, 0.05, 0, 0.03, -1.18,
    c.phys("#f5c542", { metalness: 1, roughness: 0.2, emissive: new THREE.Color(0xf59e0b), emissiveIntensity: 1.1 }));
  star.rotation.x = Math.PI / 2;
  // neve na base da árvore
  const snow = c.phys("#ffffff", { roughness: 0.9, emissive: new THREE.Color(0xf8fafc), emissiveIntensity: 0.25 });
  c.seg(0.034, 0.037, 0.025, -1.465, snow);

  // LAÇO vermelho grande com sino dourado (assinatura da arte)
  const ribbon = c.phys("#c81e1e", {
    roughness: 0.42, sheen: 1, sheenRoughness: 0.5,
    sheenColor: new THREE.Color(0xff8a8a),
    emissive: new THREE.Color(0x991b1b), emissiveIntensity: 0.45,
  });
  for (const sx of [-1, 1]) {
    const loop = c.ball(0.019, sx * 0.028, 0.022, -1.53, ribbon);
    loop.scale.set(1.35, 0.62, 0.9);
    loop.rotation.z = sx * 0.45;
    const tail = leaf(c, { x: sx * 0.03, y: 0.01, z: -1.55, len: 0.13, wid: 0.02, mat: ribbon, tilt: sx * 0.55 });
    tail.rotation.x = -Math.PI / 2 + 0.25;
  }
  c.ball(0.011, 0, 0.026, -1.53, ribbon); // nó do laço
  const bell = c.ball(0.013, 0, 0.01, -1.575, gold);
  bell.scale.set(1, 1.12, 1);
  c.ring(0.013, 0.0024, -1.575, c.phys("#7c4a03", { metalness: 1, roughness: 0.4 }));

  // PRESENTE verde com fita vermelha perto da base
  const gift = new THREE.Mesh(
    new THREE.BoxGeometry(0.052 * c.R, 0.052 * c.R, 0.062),
    c.phys("#15803d", { roughness: 0.4, emissive: new THREE.Color(0x166534), emissiveIntensity: 0.45 }),
  );
  gift.position.set(0, 0.03 * c.R, -1.66);
  gift.rotation.y = 0.3;
  gift.castShadow = true;
  c.group.add(gift);
  const giftRibbon = c.phys("#dc2626", { roughness: 0.45, emissive: new THREE.Color(0x991b1b), emissiveIntensity: 0.5 });
  const gr1 = new THREE.Mesh(new THREE.BoxGeometry(0.056 * c.R, 0.014 * c.R, 0.066), giftRibbon);
  gr1.position.copy(gift.position); gr1.rotation.y = 0.3; c.group.add(gr1);
  const gr2 = new THREE.Mesh(new THREE.BoxGeometry(0.014 * c.R, 0.056 * c.R, 0.066), giftRibbon);
  gr2.position.copy(gift.position); gr2.rotation.y = 0.3; c.group.add(gr2);

  c.glow("#f5c542", -1.45, 0.06);
  c.glow("#fca5a5", -1.62, 0.045);
  return { group: c.group, mats: c.mats, flames: c.flames };
}


// ------------------------------------------------------------------
// v4.0: Noel e Vassoura refeitos fiéis ao design novo do dono +
// 12 tacos personalizados (pacote Assets Completos), cada um com
// modelo 3D próprio: corpo de taco comum, textura temática pintada
// (espiral/chamas/raios/escamas/flores/mármore/galáxia) e emblema
// 3D contido na base, reconhecível na loja e na partida.
// ------------------------------------------------------------------

type PatternKind = "spiral" | "flames" | "lightning" | "scales" | "flowers" | "marble" | "galaxy" | "crystal" | "carbon";

function patternTexture(key: string, kind: PatternKind, base: string, a: string, b: string, seedN: number): THREE.Texture {
  return cachedTex(key, (g, w, h) => {
    const rnd = seeded(seedN);
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, base); grad.addColorStop(0.5, b); grad.addColorStop(1, base);
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    if (kind === "carbon" || kind === "spiral" || kind === "scales") {
      // trama de carbono dos designs do dono
      g.globalAlpha = 0.35;
      for (let y = 0; y < h / 10; y++) for (let x = 0; x < w / 10; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? "rgba(255,255,255,0.10)" : "rgba(0,0,0,0.30)";
        g.fillRect(x * 10, y * 10, 10, 10);
      }
      g.globalAlpha = 1;
    }
    if (kind === "spiral") {
      g.strokeStyle = a; g.lineWidth = 17; g.shadowColor = a; g.shadowBlur = 9;
      for (let i = -3; i < 5; i++) {
        g.beginPath(); g.moveTo(i * 86, h + 14); g.lineTo(i * 86 + h * 0.62, -14); g.stroke();
      }
      g.shadowBlur = 0; g.strokeStyle = "rgba(255,255,255,0.55)"; g.lineWidth = 3;
      for (let i = -3; i < 5; i++) {
        g.beginPath(); g.moveTo(i * 86 - 8, h + 14); g.lineTo(i * 86 - 8 + h * 0.62, -14); g.stroke();
      }
    } else if (kind === "flames") {
      for (let i = 0; i < 30; i++) {
        const x = rnd() * w;
        g.strokeStyle = i % 3 === 0 ? a : b; g.globalAlpha = 0.55 + rnd() * 0.45;
        g.lineWidth = 2 + rnd() * 5; g.shadowColor = a; g.shadowBlur = 8;
        g.beginPath(); g.moveTo(x, h);
        g.bezierCurveTo(x + (rnd() - 0.5) * 52, h * 0.66, x + (rnd() - 0.5) * 52, h * 0.33, x + (rnd() - 0.5) * 30, 0);
        g.stroke();
      }
      g.globalAlpha = 1; g.shadowBlur = 0;
    } else if (kind === "lightning" || kind === "crystal") {
      for (let i = 0; i < 16; i++) {
        let x = rnd() * w, y = -8;
        g.strokeStyle = i % 3 === 0 ? "#ffffff" : a; g.globalAlpha = 0.75 + rnd() * 0.25;
        g.lineWidth = 1.6 + rnd() * 2.6; g.shadowColor = a; g.shadowBlur = 9;
        g.beginPath(); g.moveTo(x, y);
        while (y < h + 8) { x += (rnd() - 0.5) * 46; y += 22 + rnd() * 30; g.lineTo(x, y); }
        g.stroke();
      }
      g.globalAlpha = 1; g.shadowBlur = 0;
      if (kind === "crystal") {
        g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 1.4;
        for (let i = 0; i < 26; i++) {
          const x = rnd() * w, y = rnd() * h, r = 12 + rnd() * 30;
          g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r * 0.7, y); g.lineTo(x, y + r); g.lineTo(x - r * 0.7, y); g.closePath(); g.stroke();
        }
      }
    } else if (kind === "scales") {
      for (let row = 0; row < 9; row++) for (let col = -1; col < 9; col++) {
        const x = col * 32 + (row % 2) * 16, y = row * 30;
        const rg = g.createRadialGradient(x + 16, y + 8, 2, x + 16, y + 16, 21);
        rg.addColorStop(0, a); rg.addColorStop(1, base);
        g.fillStyle = rg;
        g.beginPath(); g.arc(x + 16, y + 16, 18, 0, Math.PI); g.fill();
        g.strokeStyle = "rgba(0,0,0,0.55)"; g.lineWidth = 1.6; g.stroke();
      }
    } else if (kind === "flowers") {
      for (let i = 0; i < 22; i++) {
        const x = rnd() * w, y = rnd() * h, r = 9 + rnd() * 13;
        g.strokeStyle = b; g.lineWidth = 2.4;
        g.beginPath(); g.moveTo(x - r * 1.6, y + r * 1.8); g.quadraticCurveTo(x, y, x + r * 1.4, y - r * 1.6); g.stroke();
        for (let p = 0; p < 5; p++) {
          const ang = (p / 5) * Math.PI * 2;
          g.fillStyle = p % 2 === 0 ? a : "#fff1f6";
          g.beginPath();
          g.ellipse(x + Math.cos(ang) * r * 0.62, y + Math.sin(ang) * r * 0.62, r * 0.58, r * 0.4, ang, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = "#f5c542"; g.beginPath(); g.arc(x, y, r * 0.24, 0, Math.PI * 2); g.fill();
      }
    } else if (kind === "marble") {
      for (let i = 0; i < 34; i++) {
        const x = rnd() * w;
        g.strokeStyle = i % 2 === 0 ? a : b; g.globalAlpha = 0.5 + rnd() * 0.5;
        g.lineWidth = 2 + rnd() * 9;
        g.beginPath(); g.moveTo(x, -10);
        g.bezierCurveTo(x + (rnd() - 0.5) * 90, h * 0.33, x + (rnd() - 0.5) * 90, h * 0.66, x + (rnd() - 0.5) * 50, h + 10);
        g.stroke();
      }
      g.globalAlpha = 1;
    } else if (kind === "galaxy") {
      for (let i = 0; i < 18; i++) {
        const x = rnd() * w, y = rnd() * h, r = 22 + rnd() * 58;
        const rg = g.createRadialGradient(x, y, 2, x, y, r);
        rg.addColorStop(0, a); rg.addColorStop(1, "rgba(0,0,0,0)");
        g.globalAlpha = 0.34; g.fillStyle = rg;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
      for (let i = 0; i < 160; i++) {
        g.fillStyle = rnd() > 0.4 ? "#ffffff" : a;
        g.globalAlpha = 0.5 + rnd() * 0.5;
        g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.7 + rnd() * 1.9, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
      g.strokeStyle = a; g.lineWidth = 6; g.shadowColor = a; g.shadowBlur = 10;
      g.beginPath(); g.moveTo(-10, h * 0.82);
      g.bezierCurveTo(w * 0.3, h * 0.55, w * 0.7, h * 0.95, w + 10, h * 0.62); g.stroke();
      g.shadowBlur = 0;
    }
  }, 3, 2);
}

interface CustomCfg {
  glow: string; tip: string; pattern: PatternKind;
  base: string; a: string; b: string; seed: number;
  joint?: string; cap?: string; emissive?: number;
}

/** Corpo temático dos 12: textura do design + anéis + brilho contido. */
function customBody(c: CueCtx, cfg: CustomCfg): { main: THREE.MeshPhysicalMaterial; accent: THREE.MeshPhysicalMaterial } {
  const tex = patternTexture(`v400-${cfg.seed}`, cfg.pattern, cfg.base, cfg.a, cfg.b, cfg.seed);
  const main = c.phys("#ffffff", {
    map: tex, roughness: 0.24,
    emissive: new THREE.Color(cfg.glow), emissiveMap: tex,
    emissiveIntensity: cfg.emissive ?? 0.34,
  });
  const joint = cfg.joint
    ? c.phys(cfg.joint, { metalness: 1, roughness: 0.26, emissive: new THREE.Color(cfg.glow), emissiveIntensity: 0.3 })
    : GOLD(c);
  c.body({
    tip: cfg.tip, shaftMat: main, buttMat: main, jointMat: joint,
    capMat: cfg.cap ? c.phys(cfg.cap, { roughness: 0.4, emissive: new THREE.Color(cfg.glow), emissiveIntensity: 0.3 }) : joint,
    shaftEnd: -0.98,
  });
  c.ring(0.0235, 0.0036, -1.14, joint);
  c.ring(0.026, 0.0036, -1.66, joint);
  const accent = c.phys(cfg.a, {
    roughness: 0.3, emissive: new THREE.Color(cfg.glow), emissiveIntensity: 0.75,
  });
  return { main, accent };
}

/** Cabeça de animal contida na base (leão/lobo/pantera/dragão):
 * crânio, focinho, orelhas/chifres e olhos acesos — de frente para
 * +Y, como o emblema da arte. */
function animalHead(c: CueCtx, o: {
  mat: THREE.Material; dark: THREE.Material; eye: string; z?: number;
  ears?: "point" | "round" | "horn" | "none"; mane?: THREE.Material;
  snout?: number; scale?: number;
}) {
  const z = o.z ?? -1.47;
  const sc = o.scale ?? 1;
  // Rosto de frente para +Y (câmera da vitrine / cima da mesa):
  // olhos e focinho na face +Y, orelhas para a ponta (+Z = "cima"
  // do emblema), juba no plano XZ em volta da cabeça.
  if (o.mane) {
    for (let i = 0; i < 14; i++) {
      const ang = (i / 14) * Math.PI * 2;
      const tuft = c.ball(0.014 * sc, Math.cos(ang) * 0.036 * sc, 0.008, z + Math.sin(ang) * 0.05 * sc, o.mane);
      tuft.scale.set(1, 0.62, 1);
    }
  }
  const head = c.ball(0.033 * sc, 0, 0.014, z, o.mat);
  head.scale.set(0.96, 0.9, 1.12);
  const snoutLen = o.snout ?? 0.055;
  const muzzle = c.ball(0.019 * sc, 0, 0.034, z - 0.02 * sc, o.mat);
  muzzle.scale.set(1.05, 0.72, 1 + snoutLen * 6);
  c.ball(0.008 * sc, 0, 0.046, z - (0.02 + snoutLen * 0.32) * sc, o.dark); // nariz
  for (const sx of [-1, 1]) {
    if (o.ears === "point") {
      const ear = c.coneBack(0.011 * sc, 0.05, z + 0.055, o.mat, sx * 0.027 * sc, 0.02);
      ear.rotation.x = Math.PI / 2 - 0.25; // ponta para +Z
      ear.rotation.z = sx * -0.3;
    } else if (o.ears === "round") {
      const ear = c.ball(0.013 * sc, sx * 0.029 * sc, 0.02, z + 0.04, o.mat);
      ear.scale.set(1, 0.55, 1);
    } else if (o.ears === "horn") {
      const horn = c.coneBack(0.008 * sc, 0.08, z + 0.07, o.dark, sx * 0.025 * sc, 0.018);
      horn.rotation.x = Math.PI / 2 - 0.35;
      horn.rotation.z = sx * -0.45;
    }
    c.ball(0.0072 * sc, sx * 0.017 * sc, 0.04, z + 0.014,
      c.phys(o.eye, { emissive: new THREE.Color(o.eye), emissiveIntensity: 1.9, roughness: 0.15 }));
    const fang = c.coneBack(0.0035 * sc, 0.022, z - 0.045 * sc,
      c.phys("#ffffff", { roughness: 0.35 }), sx * 0.011 * sc, 0.038);
    fang.rotation.x = -Math.PI / 2 - 0.4;
  }
}

/** Coroa dourada em volta do cabo (Rei de Ouro / Bola 8 Royal). */
function crownRing(c: CueCtx, z: number, r: number, mat: THREE.Material, gem?: THREE.Material) {
  c.seg(r, r * 1.04, 0.045, z, mat);
  c.ring(r * 1.01, 0.004, z + 0.022, mat);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const x = Math.cos(ang) * r * 0.96, y = Math.sin(ang) * r * 0.96;
    const point = c.coneBack(0.008, 0.045, z - 0.04, mat, x, y);
    point.rotation.z = ang - Math.PI / 2;
    c.ball(0.006, Math.cos(ang) * r * 1.04, Math.sin(ang) * r * 1.04, z - 0.062, mat);
    if (gem && i % 2 === 0) crystal(c, 0.006, 0.02, Math.cos(ang + 0.39) * r, Math.sin(ang + 0.39) * r, z, gem);
  }
}

function buildReiDeOuroCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#f5aa1e");
  customBody(c, { glow: "#f5aa1e", tip: "#f5c542", pattern: "spiral", base: "#14100a", a: "#d9a441", b: "#2a2012", seed: 4001 });
  const gold = GOLD(c, "#d9a441");
  const mane = c.phys("#b97f2a", { roughness: 0.55, emissive: new THREE.Color(0x8a5a10), emissiveIntensity: 0.4 });
  crownRing(c, -1.3, 0.037, gold, c.phys("#dc2626", { emissive: new THREE.Color(0xb91c1c), emissiveIntensity: 0.9 }));
  animalHead(c, { mat: gold, dark: c.phys("#5e3c08", { roughness: 0.5 }), eye: "#ffb020", ears: "round", mane, snout: 0.04, scale: 1.08 });
  c.glow("#f5aa1e", -1.5, 0.065);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

function dragonEmblem(c: CueCtx, body: THREE.Material, dark: THREE.Material, eye: string, belly?: THREE.Material) {
  // corpo enrolado no cabo + cabeça com chifres e focinho
  c.helix(-1.06, -1.62, 0.028, 2.1, 0.0135, body, 0.7);
  for (let i = 0; i < 12; i++) {
    const t = i / 11;
    const ang = 0.7 + t * 2.1 * Math.PI * 2;
    const spike = new THREE.Mesh(new THREE.ConeGeometry(0.006 * c.R, 0.03, 8), dark);
    spike.position.set(Math.cos(ang) * 0.04 * c.R, Math.sin(ang) * 0.04 * c.R, -1.06 - 0.56 * t);
    spike.rotation.z = ang - Math.PI / 2;
    spike.castShadow = true;
    c.group.add(spike);
  }
  animalHead(c, { mat: body, dark, eye, ears: "horn", snout: 0.075, scale: 1.02, z: -1.52 });
  if (belly) c.ball(0.02, 0, -0.01, -1.56, belly);
}

function buildDragaoDeFogoCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#ef4444");
  customBody(c, { glow: "#ef4444", tip: "#ff3b30", pattern: "flames", base: "#1c0705", a: "#ef4444", b: "#f97316", seed: 4002, joint: "#8a5a10" });
  const red = c.phys("#c81e1e", { roughness: 0.38, emissive: new THREE.Color(0x991b1b), emissiveIntensity: 0.65 });
  const dark = c.phys("#450a0a", { roughness: 0.5, emissive: new THREE.Color(0x7f1d1d), emissiveIntensity: 0.4 });
  dragonEmblem(c, red, dark, "#fbbf24");
  c.glow("#ef4444", -1.5, 0.07);
  c.glow("#f97316", -1.72, 0.05);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

function buildLoboDeGeloCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#38bdf8");
  customBody(c, { glow: "#38bdf8", tip: "#7dd3fc", pattern: "lightning", base: "#071a33", a: "#38bdf8", b: "#0e4d7a", seed: 4003, joint: "#7dd3fc" });
  const fur = c.phys("#9fc7e8", { roughness: 0.6, emissive: new THREE.Color(0x2563eb), emissiveIntensity: 0.4 });
  const dark = c.phys("#1e3a5f", { roughness: 0.55 });
  animalHead(c, { mat: fur, dark, eye: "#38bdf8", ears: "point", snout: 0.07, scale: 1.05 });
  const ice = c.phys("#bae6fd", { roughness: 0.14, emissive: new THREE.Color(0x38bdf8), emissiveIntensity: 0.9 });
  crystal(c, 0.016, 0.13, -0.036, 0.026, -1.76, ice, 0.45);
  crystal(c, 0.013, 0.11, 0.038, 0.02, -1.78, ice, -0.5);
  crystal(c, 0.011, 0.09, 0, 0.045, -1.74, ice, 0.05);
  c.glow("#38bdf8", -1.52, 0.06);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

function buildPanteraRoxaCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#c026ff");
  customBody(c, { glow: "#c026ff", tip: "#e879f9", pattern: "spiral", base: "#12071f", a: "#a855f7", b: "#2e1065", seed: 4004, joint: "#7c3aed" });
  const fur = c.phys("#2a1545", { roughness: 0.5, emissive: new THREE.Color(0x7c3aed), emissiveIntensity: 0.5 });
  const dark = c.phys("#0d0618", { roughness: 0.55 });
  animalHead(c, { mat: fur, dark, eye: "#e879f9", ears: "round", snout: 0.042, scale: 1.05 });
  // garras roxas contidas dos lados da base
  const claw = c.phys("#e879f9", { emissive: new THREE.Color(0xc026ff), emissiveIntensity: 1.1, roughness: 0.25 });
  for (const sx of [-1, 1]) for (let k = 0; k < 3; k++) {
    const cl = c.coneBack(0.0045, 0.045, -1.72, claw, sx * (0.032 + k * 0.007), -0.014 + k * 0.012);
    cl.rotation.z = sx * -0.5;
  }
  c.glow("#c026ff", -1.5, 0.06);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

function buildAlienVenomCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#39ff14");
  customBody(c, { glow: "#39ff14", tip: "#4ade80", pattern: "spiral", base: "#061206", a: "#22c55e", b: "#14532d", seed: 4005, joint: "#16a34a" });
  const skin = c.phys("#4ade80", { roughness: 0.34, emissive: new THREE.Color(0x16a34a), emissiveIntensity: 0.7 });
  const head = c.ball(0.034, 0, 0.016, -1.47, skin);
  head.scale.set(0.9, 0.95, 1.22); // crânio alongado do alien
  const chin = c.coneBack(0.02, 0.07, -1.56, skin, 0, 0.004);
  chin.scale.set(0.8, 0.7, 1);
  for (const sx of [-1, 1]) {
    const eye = c.ball(0.013, sx * 0.02, 0.03, -1.5,
      c.phys("#050505", { roughness: 0.12, emissive: new THREE.Color(0x39ff14), emissiveIntensity: 0.35 }));
    eye.scale.set(1.25, 0.72, 0.6);
    eye.rotation.z = sx * -0.5; // olhos grandes inclinados
    // antena com ponta acesa
    c.tube([
      new THREE.Vector3(sx * 0.014 * c.R, 0.05 * c.R, -1.42),
      new THREE.Vector3(sx * 0.032 * c.R, 0.075 * c.R, -1.46),
    ], 0.0028, skin);
    c.ball(0.007, sx * 0.034, 0.078, -1.465,
      c.phys("#a3e635", { emissive: new THREE.Color(0x65a30d), emissiveIntensity: 1.5 }));
  }
  // gota de veneno brilhante na base
  const drop = c.ball(0.014, 0, -0.032, -1.62,
    c.phys("#39ff14", { emissive: new THREE.Color(0x22c55e), emissiveIntensity: 1.3, roughness: 0.15 }));
  drop.scale.set(0.8, 1.25, 0.8);
  c.glow("#39ff14", -1.5, 0.06);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

function buildBola8RoyalCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#e2e8f0");
  customBody(c, { glow: "#94a3b8", tip: "#38bdf8", pattern: "marble", base: "#101014", a: "#f8fafc", b: "#3f4652", seed: 4006, emissive: 0.2 });
  const gold = GOLD(c, "#d9a441");
  crownRing(c, -1.3, 0.036, gold);
  // a bola 8: esfera preta brilhante com disco branco e o 8
  const ball8 = c.ball(0.038, 0, 0.018, -1.52,
    c.phys("#0a0a0e", { roughness: 0.14, clearcoat: 1, emissive: new THREE.Color(0x1e293b), emissiveIntensity: 0.35 }));
  ball8.scale.set(1, 1, 1);
  const discTex = cachedTex("v400-bola8", (g, w, h) => {
    g.fillStyle = "#ffffff"; g.beginPath(); g.arc(w / 2, h / 2, w * 0.48, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#0a0a0e"; g.font = `900 ${w * 0.62}px Arial, sans-serif`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("8", w / 2, h / 2 + 4);
  }, 1, 1);
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(0.022 * c.E * c.R, 28),
    new THREE.MeshStandardMaterial({ map: discTex, transparent: true, roughness: 0.3 }),
  );
  disc.position.set(0, (0.018 + 0.039) * c.E * c.R, -1.52);
  disc.rotation.x = -Math.PI / 2 + 0.18;
  c.group.add(disc);
  c.glow("#e2e8f0", -1.55, 0.05);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

function buildSakuraDouradaCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#f472b6");
  customBody(c, { glow: "#f472b6", tip: "#f472b6", pattern: "flowers", base: "#831843", a: "#f9a8d4", b: "#b45309", seed: 4007, emissive: 0.3 });
  const gold = GOLD(c, "#d9a441");
  // galho dourado enrolado + flores de cerejeira em relevo
  c.helix(-1.08, -1.64, 0.029, 1.7, 0.006, gold, 0.4);
  const petal = c.phys("#fbcfe8", { roughness: 0.5, side: THREE.DoubleSide, emissive: new THREE.Color(0xec4899), emissiveIntensity: 0.45 });
  const petal2 = c.phys("#f472b6", { roughness: 0.5, side: THREE.DoubleSide, emissive: new THREE.Color(0xdb2777), emissiveIntensity: 0.5 });
  const blossom = (x: number, y: number, z: number, s: number) => {
    for (let p = 0; p < 5; p++) {
      const ang = (p / 5) * Math.PI * 2;
      const pet = c.ball(0.011 * s, x + Math.cos(ang) * 0.013 * s, y + Math.sin(ang) * 0.013 * s, z, p % 2 === 0 ? petal : petal2);
      pet.scale.set(1, 1, 0.45);
    }
    c.ball(0.006 * s, x, y, z - 0.004, gold);
  };
  blossom(0, 0.038, -1.42, 1.25);
  blossom(-0.034, 0.02, -1.56, 1);
  blossom(0.034, 0.024, -1.6, 0.9);
  blossom(0.012, 0.045, -1.68, 0.8);
  c.glow("#f472b6", -1.52, 0.055);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

function buildEscorpiaoRubroCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#dc2626");
  customBody(c, { glow: "#dc2626", tip: "#ff3b30", pattern: "flames", base: "#170303", a: "#dc2626", b: "#7f1d1d", seed: 4008, joint: "#8a5a10" });
  const shell = c.phys("#b91c1c", { roughness: 0.3, emissive: new THREE.Color(0x991b1b), emissiveIntensity: 0.7 });
  const dark = c.phys("#450a0a", { roughness: 0.45 });
  // corpo segmentado sobre o cabo
  for (let i = 0; i < 5; i++) {
    const segBall = c.ball(0.021 - i * 0.002, 0, 0.022, -1.34 - i * 0.045, i % 2 === 0 ? shell : dark);
    segBall.scale.set(0.95, 0.72, 1.15);
  }
  // garras dos lados
  for (const sx of [-1, 1]) {
    c.tube([
      new THREE.Vector3(sx * 0.02 * c.R, 0.02 * c.R, -1.36),
      new THREE.Vector3(sx * 0.048 * c.R, 0.026 * c.R, -1.42),
      new THREE.Vector3(sx * 0.052 * c.R, 0.02 * c.R, -1.5),
    ], 0.007, shell);
    const pincer = c.ball(0.017, sx * 0.052, 0.02, -1.53, shell);
    pincer.scale.set(0.85, 0.7, 1.35);
    const clawTip = c.coneBack(0.007, 0.04, -1.58, dark, sx * 0.046, 0.02);
    clawTip.rotation.z = sx * 0.4;
    // perninhas
    for (let k = 0; k < 3; k++) {
      c.tube([
        new THREE.Vector3(sx * 0.018 * c.R, 0.012 * c.R, -1.42 - k * 0.05),
        new THREE.Vector3(sx * 0.046 * c.R, -0.006 * c.R, -1.46 - k * 0.05),
      ], 0.0032, dark);
    }
  }
  // cauda curvada por cima com ferrão
  c.tube([
    new THREE.Vector3(0, 0.03 * c.R, -1.56),
    new THREE.Vector3(0.012 * c.R, 0.062 * c.R, -1.66),
    new THREE.Vector3(0.004 * c.R, 0.085 * c.R, -1.74),
    new THREE.Vector3(-0.01 * c.R, 0.08 * c.R, -1.8),
  ], 0.0085, shell);
  const sting = c.coneBack(0.007, 0.045, -1.83, dark, -0.014, 0.074);
  sting.rotation.z = 0.5;
  for (const sx of [-1, 1])
    c.ball(0.005, sx * 0.011, 0.04, -1.35,
      c.phys("#fbbf24", { emissive: new THREE.Color(0xf59e0b), emissiveIntensity: 1.6 }));
  c.glow("#dc2626", -1.52, 0.06);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

function buildRaioCosmicoCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#3b82f6");
  customBody(c, { glow: "#3b82f6", tip: "#60a5fa", pattern: "lightning", base: "#050f2a", a: "#3b82f6", b: "#1d4ed8", seed: 4009, joint: "#60a5fa" });
  const boltMat = c.phys("#bfdbfe", { roughness: 0.2, emissive: new THREE.Color(0x3b82f6), emissiveIntensity: 1.8 });
  const bolt = (x0: number, y0: number, z0: number, scale: number, flip: number) => {
    const pts: THREE.Vector3[] = [];
    const steps: Array<[number, number]> = [[0, 0], [0.022, 0.1], [0.002, 0.11], [0.028, 0.22], [0.006, 0.23], [0.022, 0.34]];
    for (const [dx, dz] of steps)
      pts.push(new THREE.Vector3((x0 + dx * flip * scale) * c.R, y0 * c.R, z0 - dz * scale));
    c.tube(pts, 0.0052 * scale, boltMat);
  };
  bolt(-0.014, 0.03, -1.16, 1.35, 1);
  bolt(0.028, 0.01, -1.24, 1.0, -1);
  bolt(-0.028, 0.008, -1.38, 0.85, 1);
  const crys = c.phys("#60a5fa", { roughness: 0.14, emissive: new THREE.Color(0x2563eb), emissiveIntensity: 1.1 });
  crystal(c, 0.017, 0.14, 0, 0.04, -1.72, crys, 0.05);
  crystal(c, 0.011, 0.1, -0.034, 0.024, -1.74, crys, 0.5);
  crystal(c, 0.011, 0.1, 0.034, 0.024, -1.74, crys, -0.5);
  c.glow("#3b82f6", -1.45, 0.065);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

function buildGalaxiaEstelarCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#c026ff");
  customBody(c, { glow: "#c026ff", tip: "#e879f9", pattern: "galaxy", base: "#17082e", a: "#c026ff", b: "#4c1d95", seed: 4010, joint: "#a855f7" });
  // planeta brilhante com anel, como na arte
  const planetTex = cachedTex("v400-planeta", (g, w, h) => {
    const grad = g.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#e879f9"); grad.addColorStop(0.45, "#a855f7");
    grad.addColorStop(0.72, "#6d28d9"); grad.addColorStop(1, "#2e1065");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    const rnd = seeded(777);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = "rgba(255,255,255,0.9)";
      g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.8 + rnd() * 1.8, 0, Math.PI * 2); g.fill();
    }
    g.strokeStyle = "rgba(255,255,255,0.5)"; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, h * 0.62); g.bezierCurveTo(w * 0.3, h * 0.5, w * 0.7, h * 0.74, w, h * 0.58); g.stroke();
  }, 1, 1);
  const planet = c.ball(0.04, 0, 0.022, -1.5,
    c.phys("#ffffff", { map: planetTex, roughness: 0.3, emissive: new THREE.Color(0xa855f7), emissiveMap: planetTex, emissiveIntensity: 0.55 }));
  planet.scale.set(1, 1, 1);
  const ringMat = c.phys("#e879f9", { roughness: 0.25, emissive: new THREE.Color(0xc026ff), emissiveIntensity: 1.0, side: THREE.DoubleSide });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.058 * c.E * c.R, 0.005 * c.E * c.R, 8, 44), ringMat);
  ring.position.set(0, 0.022 * c.E * c.R, -1.5);
  ring.rotation.set(Math.PI / 2 - 0.42, 0.25, 0);
  ring.scale.set(1, 1, 0.55);
  ring.castShadow = true;
  c.group.add(ring);
  const star = c.phys("#ffffff", { emissive: new THREE.Color(0xe879f9), emissiveIntensity: 1.6 });
  for (const [x, y, z] of [[-0.045, 0.05, -1.34], [0.048, 0.042, -1.66], [-0.04, -0.01, -1.7]] as const)
    c.ball(0.006, x, y, z, star);
  c.glow("#c026ff", -1.52, 0.065);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

function buildSerpenteDouradaCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#f5c542");
  customBody(c, { glow: "#f5c542", tip: "#f5c542", pattern: "carbon", base: "#12100c", a: "#d9a441", b: "#241c10", seed: 4011 });
  const gold = GOLD(c, "#d9a441");
  const scaleTex = cachedTex("v400-serpente-escamas", (g, w, h) => {
    g.fillStyle = "#b9822e"; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 8; row++) for (let col = -1; col < 9; col++) {
      const x = col * 32 + (row % 2) * 16, y = row * 32;
      const rg = g.createRadialGradient(x + 16, y + 8, 2, x + 16, y + 16, 20);
      rg.addColorStop(0, "#f5d67b"); rg.addColorStop(0.7, "#d9a441"); rg.addColorStop(1, "#8a5a10");
      g.fillStyle = rg;
      g.beginPath(); g.arc(x + 16, y + 16, 17, 0, Math.PI); g.fill();
      g.strokeStyle = "rgba(90,58,8,0.8)"; g.lineWidth = 1.6; g.stroke();
    }
  }, 6, 2);
  const serpent = c.phys("#fff0c4", { map: scaleTex, metalness: 0.55, roughness: 0.32, emissive: new THREE.Color(0x8a5a10), emissiveIntensity: 0.35 });
  c.helix(-0.72, -1.58, 0.028, 2.7, 0.016, serpent, 0.9);
  animalHead(c, { mat: serpent, dark: gold, eye: "#dc2626", ears: "none", snout: 0.06, scale: 0.95, z: -1.56 });
  // língua bifurcada vermelha
  const tongue = c.phys("#dc2626", { emissive: new THREE.Color(0xb91c1c), emissiveIntensity: 0.9, roughness: 0.4 });
  for (const sx of [-1, 1]) {
    c.tube([
      new THREE.Vector3(0, 0.008 * c.R, -1.66),
      new THREE.Vector3(sx * 0.012 * c.R, 0.01 * c.R, -1.72),
      new THREE.Vector3(sx * 0.02 * c.R, 0.014 * c.R, -1.76),
    ], 0.0026, tongue);
  }
  c.glow("#f5c542", -1.5, 0.06);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

function buildDragaoDeGeloCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#7dd3fc");
  customBody(c, { glow: "#7dd3fc", tip: "#e0f2fe", pattern: "crystal", base: "#0b3d66", a: "#7dd3fc", b: "#38bdf8", seed: 4012, joint: "#bae6fd", emissive: 0.42 });
  const ice = c.phys("#bae6fd", { roughness: 0.16, emissive: new THREE.Color(0x38bdf8), emissiveIntensity: 0.75 });
  const deep = c.phys("#2563eb", { roughness: 0.3, emissive: new THREE.Color(0x1d4ed8), emissiveIntensity: 0.6 });
  dragonEmblem(c, ice, deep, "#e0f2fe");
  crystal(c, 0.018, 0.15, -0.04, 0.03, -1.78, ice, 0.5);
  crystal(c, 0.015, 0.13, 0.042, 0.026, -1.8, ice, -0.55);
  crystal(c, 0.012, 0.1, 0, 0.052, -1.76, ice, 0.05);
  c.glow("#7dd3fc", -1.52, 0.065);
  return { group: c.group, mats: c.mats, flames: c.flames };
}

const FRAGMENT_BUILDERS: Record<string, (flame?: THREE.Texture, preview?: boolean) => FragmentCue> = {
  "cue-frag-bambu": buildBambuCue,
  "cue-frag-retro": buildRetroCue,
  "cue-frag-tsunami": buildTsunamiCue,
  "cue-frag-vulcao": buildVulcaoCue,
  "cue-frag-fenix": buildFenixCue,
  "cue-frag-tempestade": buildTempestadeCue,
  "cue-frag-samurai": buildSamuraiCue,
  "cue-frag-dragao-celestial": buildDragaoCue,
  "cue-frag-rei-gg": buildReiGgCue,
  "cue-noel": buildNoelCue, // v4.0: design novo do dono (espiral/árvore/laço)
  // v4.0: 12 tacos personalizados do dono, modelo próprio cada um
  "cue-rei-de-ouro": buildReiDeOuroCue,
  "cue-dragao-de-fogo": buildDragaoDeFogoCue,
  "cue-lobo-de-gelo": buildLoboDeGeloCue,
  "cue-pantera-roxa": buildPanteraRoxaCue,
  "cue-alien-venom": buildAlienVenomCue,
  "cue-bola-8-royal": buildBola8RoyalCue,
  "cue-sakura-dourada": buildSakuraDouradaCue,
  "cue-escorpiao-rubro": buildEscorpiaoRubroCue,
  "cue-raio-cosmico": buildRaioCosmicoCue,
  "cue-galaxia-estelar": buildGalaxiaEstelarCue,
  "cue-serpente-dourada": buildSerpenteDouradaCue,
  "cue-dragao-de-gelo": buildDragaoDeGeloCue,
};

/** Constrói o taco de fragmentos no quadro local (ponta na origem,
 * corpo para -Z, arte para +Y). `flameTexture` é a textura de chama
 * compartilhada; sem ela, sem sprites de brilho. */
export function buildFragmentCue(
  cueId: string,
  flameTexture?: THREE.Texture,
  opts?: { preview?: boolean },
): FragmentCue | null {
  const art = FRAGMENT_CUE_ART[cueId];
  if (!art) return null;
  // v3.7: a Vassoura tem modelo 3D próprio (ver buildBroomCue) —
  // sem plano de arte, sem núcleo gigante, sem cone invertido.
  const builder = cueId === "cue-vassoura"
    ? (f?: THREE.Texture, p?: boolean) => buildBroomCue(f, p)
    : FRAGMENT_BUILDERS[cueId];
  if (builder) {
    const built = builder(flameTexture, opts?.preview);
    // v4.11 (dono: "tem vários tacos bugados"): os GLB dos 12
    // personalizados são cilindros com textura padrão sem emblema —
    // na grade e na partida viravam palitos lisos, sem a identidade
    // do leão/lobo/alien/escorpião. Eles voltam ao modelo v4.0 com
    // emblema próprio (loja e partida iguais). GLB do dono fica só
    // no Noel e na Vassoura, que têm forma própria e foram aprovados.
    if (cueId === "cue-noel" || cueId === "cue-vassoura") return buildGlbCue(cueId, !!opts?.preview, built);
    const vfx = buildCueVfx(cueId, !!opts?.preview);
    if (vfx) {
      built.group.add(vfx.group);
      built.flames.push(...vfx.flames);
      built.update = vfx.update;
    }
    return built;
  }
  const group = new THREE.Group();
  const mats: FragmentCue["mats"] = [];
  const flames: FragmentCue["flames"] = [];

  // v3.6 (dono reprovou a v3.5: "os tacos nada a ver com as fotos
  // e efeitos, mudou tudo"): volta a arte aprovada como plano sobre
  // o núcleo grosso, na loja E na partida — é a foto do taco que dá
  // a identidade (palha da Vassoura na base, gorro do Noel, penas da
  // Fênix). A faixa pintada no cilindro da v3.5 lia como padrão
  // laranja fino, sem identidade. O plano é contido (largura de
  // taco, crop central, alphaTest alto): sem Vassoura gigante.
  const shaftMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(art.shaft),
    roughness: 0.32,
    metalness: 0.25,
    clearcoat: 0.7,
    emissive: new THREE.Color(art.glow),
    emissiveIntensity: 0.05,
  });
  const wrapMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(art.wrap),
    roughness: 0.45,
    metalness: 0.2,
    clearcoat: 0.5,
    emissive: new THREE.Color(art.glow),
    emissiveIntensity: 0.07,
  });
  const tipMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(art.tip),
    roughness: 0.5,
    emissive: new THREE.Color(art.glow),
    emissiveIntensity: 0.35,
  });
  const goldMat = new THREE.MeshPhysicalMaterial({
    color: 0xc9a24b,
    roughness: 0.28,
    metalness: 1,
    clearcoat: 0.5,
    emissive: new THREE.Color(0x8a5a10),
    emissiveIntensity: 0.3,
  });
  mats.push(
    { mat: shaftMat, base: shaftMat.emissiveIntensity },
    { mat: wrapMat, base: wrapMat.emissiveIntensity },
    { mat: tipMat, base: tipMat.emissiveIntensity },
  );

  // v3.5 (print do dono: "tacos ainda fino, até na partida e são
  // quase todos iguais"): o núcleo da v3.4 era mais fino que o taco
  // procedural comum (base 0,018×1,45 contra 0,0335 do comum, e ainda
  // por cima a escala 0,5 da partida) e as cores escuras sumiam na
  // mesa — o taco lia como uma linha com fumacinha. Agora o núcleo
  // tem as MESMAS medidas do taco procedural da partida (ponta
  // 0,0145, cabo até 0,0215, base 0,0335 com faixas douradas), ou
  // seja: corpo de taco de verdade, igual aos tacos que ele aprova.
  // Na prévia (detalhe) um toque a mais, porque é visto de perto.
  // v3.7: 2,4 na partida era o "lápis gigante" do print do dono —
  // base com 94% do diâmetro da bola (o fator de tela 0,62×0,9 já
  // entra por cima). 1,25 deixa a base em ≈49% da bola e o cabo
  // igual ao taco comum: corpo de taco, sem foguete e sem palito.
  const coreScale = opts?.preview ? 1.35 : 1.25;
  const seg = (rTip: number, rButt: number, len: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTip * coreScale, rButt * coreScale, len, 20), mat);
    m.rotation.x = Math.PI / 2;
    m.position.z = z;
    m.castShadow = true;
    return m;
  };
  const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xf5f2e8, roughness: 0.35 });
  const capMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0e, roughness: 0.7 });
  group.add(seg(0.0145, 0.0145, 0.03, -0.015, tipMat));
  group.add(seg(0.0148, 0.0148, 0.04, -0.05, ferruleMat));
  group.add(seg(0.015, 0.0215, 0.98, -0.56, shaftMat));
  group.add(seg(0.0225, 0.0225, 0.04, -1.07, goldMat));
  group.add(seg(0.0215, 0.0335, 0.62, -1.4, wrapMat));
  group.add(seg(0.0285, 0.0285, 0.05, -1.22, goldMat));
  group.add(seg(0.032, 0.032, 0.05, -1.52, goldMat));
  group.add(seg(0.0335, 0.031, 0.04, -1.73, capMat));

  // v3.5: silhueta própria por taco na base (o "quase todos iguais"
  // do dono): cada fragmento é reconhecível de relance na mesa e no
  // detalhe — nós do bambu, onda do tsunami, lava do vulcão, penas
  // da fênix, raio da tempestade, tsuba/cordão do samurai, dragão
  // enrolado, coroa do Rei GG. Peças 3D de verdade sobre o núcleo,
  // na base (longe da mira, sem cobrir a branca).
  const emblem = (color: string, emissive = 0.55, extra: THREE.MeshPhysicalMaterialParameters = {}) =>
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(color), roughness: 0.3, clearcoat: 0.7,
      emissive: new THREE.Color(color), emissiveIntensity: emissive, ...extra,
    });
  const ringAt = (r: number, tube: number, z: number, mat: THREE.Material, tilt = 0) => {
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, tube, 10, 28), mat);
    m.position.z = z; m.rotation.x = tilt; m.castShadow = true; return m;
  };
  const coneBack = (r: number, len: number, z: number, mat: THREE.Material, x = 0, y = 0) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, len, 14), mat);
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.castShadow = true; return m;
  };
  const ballAt = (r: number, x: number, y: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), mat);
    m.position.set(x, y, z); m.castShadow = true; return m;
  };
  const emblemGroup = new THREE.Group();
  emblemGroup.scale.set(opts?.preview ? 1.15 : 1.5, opts?.preview ? 1.15 : 1.5, 1);
  group.add(emblemGroup);
  switch (cueId) {
    case "cue-frag-bambu": {
      // nós de bambu bem marcados + folhas verdes na base
      const node = emblem("#8a6a2f", 0.12);
      for (const z of [-0.35, -0.62, -0.89, -1.16, -1.43]) emblemGroup.add(ringAt(0.026, 0.007, z, node));
      const leaf = emblem("#4ade80", 0.35);
      for (const sx of [-1, 1]) {
        const l = coneBack(0.02, 0.2, -1.82, leaf, sx * 0.045, 0.03);
        l.scale.set(0.45, 1, 1); l.rotation.z = sx * 0.55; emblemGroup.add(l);
      }
      break;
    }
    case "cue-frag-retro": {
      // anéis de marfim creme + latão envelhecido, salão clássico
      const ivory = emblem("#e8dcc3", 0.08);
      for (const z of [-1.18, -1.3, -1.42, -1.54]) emblemGroup.add(ringAt(0.032, 0.009, z, ivory));
      emblemGroup.add(ballAt(0.042, 0, 0, -1.8, emblem("#8a5a33", 0.1)));
      break;
    }
    case "cue-frag-tsunami": {
      // crista de onda enrolada: arcos azuis + espuma branca
      const sea = emblem("#0ea5e9", 0.7);
      const foam = emblem("#f0f9ff", 0.35);
      for (let i = 0; i < 3; i++) emblemGroup.add(ringAt(0.038 + i * 0.008, 0.009, -1.5 - i * 0.11, sea, 0.5));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        emblemGroup.add(ballAt(0.016, Math.cos(a) * 0.048, Math.sin(a) * 0.048, -1.78, foam));
      }
      emblemGroup.add(ballAt(0.038, 0, 0.02, -1.82, sea));
      break;
    }
    case "cue-frag-vulcao": {
      // pedra negra com veios de lava acesos + cristais roxos
      const lava = emblem("#ff6a00", 1.5);
      for (const z of [-1.2, -1.36, -1.52, -1.66]) emblemGroup.add(ringAt(0.033, 0.006, z, lava, 0.35));
      const rock = emblem("#241a12", 0.05, { roughness: 0.85 });
      emblemGroup.add(coneBack(0.055, 0.18, -1.84, rock));
      const crystal = emblem("#a855f7", 0.9);
      for (const sx of [-1, 1]) emblemGroup.add(coneBack(0.016, 0.13, -1.8, crystal, sx * 0.05, 0.035));
      break;
    }
    case "cue-frag-fenix": {
      // leque de penas de fogo + cabeça dourada com bico
      const feather = emblem("#f97316", 0.95);
      const featherGold = emblem("#fbbf24", 0.8);
      for (const [x, tilt, len] of [[-0.038, 0.5, 0.2], [-0.019, 0.25, 0.24], [0, 0, 0.27], [0.019, -0.25, 0.24], [0.038, -0.5, 0.2]] as const) {
        const f = coneBack(0.02, len, -1.72 - len / 2, x === 0 ? featherGold : feather, x, 0.015);
        f.scale.set(0.5, 1, 1); f.rotation.z = tilt; emblemGroup.add(f);
      }
      emblemGroup.add(ballAt(0.036, 0, 0.01, -1.76, featherGold));
      emblemGroup.add(coneBack(0.016, 0.09, -1.84, emblem("#f5c542", 0.6), 0, 0.005));
      break;
    }
    case "cue-frag-tempestade": {
      // raio roxo em zigue-zague correndo pela base
      const bolt = emblem("#c084fc", 1.5);
      let bx = 0.03;
      for (let i = 0; i < 4; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.014, 0.12), bolt);
        b.position.set(bx, 0.02, -1.34 - i * 0.1);
        b.rotation.y = i % 2 === 0 ? 0.65 : -0.65;
        b.castShadow = true; emblemGroup.add(b);
        bx = i % 2 === 0 ? -0.03 : 0.03;
      }
      emblemGroup.add(coneBack(0.018, 0.1, -1.82, bolt));
      emblemGroup.add(ringAt(0.04, 0.008, -1.26, emblem("#7c3aed", 0.9), 0.4));
      break;
    }
    case "cue-frag-samurai": {
      // tsuba dourada larga + cordão vermelho enrolado + borla
      const gold = emblem("#f5c542", 0.45, { metalness: 1, roughness: 0.22 });
      emblemGroup.add(seg(0.062, 0.062, 0.018, -1.58, gold));
      emblemGroup.add(ringAt(0.062, 0.007, -1.58, gold));
      const cord = emblem("#dc2626", 0.3);
      for (const z of [-1.28, -1.38, -1.48]) emblemGroup.add(ringAt(0.034, 0.009, z, cord, 0.3));
      emblemGroup.add(coneBack(0.022, 0.09, -1.82, gold, 0.04, -0.05));
      break;
    }
    case "cue-frag-dragao-celestial": {
      // dragão dourado enrolado: espirais + cabeça com chifres
      const goldD = emblem("#d97706", 0.55, { metalness: 0.65 });
      for (let i = 0; i < 4; i++) emblemGroup.add(ringAt(0.037, 0.01, -1.24 - i * 0.12, goldD, 0.55));
      const head = ballAt(0.042, 0, 0.01, -1.8, goldD);
      head.scale.set(0.92, 0.85, 1.3); emblemGroup.add(head);
      emblemGroup.add(coneBack(0.036, 0.1, -1.9, goldD, 0, 0.005));
      for (const sx of [-1, 1]) {
        const horn = coneBack(0.011, 0.1, -1.84, goldD, sx * 0.032, 0.045);
        horn.rotation.z = sx * -0.45; emblemGroup.add(horn);
        emblemGroup.add(ballAt(0.011, sx * 0.028, 0.028, -1.845, emblem("#38bdf8", 1.4)));
      }
      break;
    }
    case "cue-frag-rei-gg": {
      // coroa dourada de verdade na base + gemas roxas
      const gold = emblem("#f5c542", 0.55, { metalness: 1, roughness: 0.2 });
      emblemGroup.add(seg(0.046, 0.05, 0.07, -1.78, gold));
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        emblemGroup.add(coneBack(0.012, 0.09, -1.86, gold, Math.cos(a) * 0.04, Math.sin(a) * 0.04));
        emblemGroup.add(ballAt(0.011, Math.cos(a) * 0.047, Math.sin(a) * 0.047, -1.79, emblem("#a855f7", 1.1)));
      }
      emblemGroup.add(ballAt(0.02, 0, 0, -1.9, emblem("#a855f7", 1.2)));
      break;
    }
    case "cue-noel": {
      // gorro de Papai Noel na base: veludo vermelho, pele branca, pompom
      const velvet = emblem("#b91c1c", 0.25, { roughness: 0.65 });
      const fur = emblem("#f8fafc", 0.05, { roughness: 0.9 });
      emblemGroup.add(ringAt(0.045, 0.017, -1.72, fur));
      const hat = coneBack(0.046, 0.17, -1.84, velvet, 0.015, 0.015);
      hat.rotation.z = 0.35; emblemGroup.add(hat);
      emblemGroup.add(ballAt(0.027, 0.06, 0.045, -1.92, fur));
      emblemGroup.add(ringAt(0.034, 0.008, -1.3, emblem("#166534", 0.35)));
      emblemGroup.add(ringAt(0.036, 0.007, -1.44, emblem("#f5c542", 0.6, { metalness: 1 })));
      break;
    }
    default:
      break;
  }

  // Arte aprovada como plano contido sobre o núcleo, na vitrine e
  // na partida (v3.6: identidade = foto do taco).
  {
    const L = 1.86;
    // Correcao pos-print do dono (Vassoura GIGANTE na partida): o
    // plano da arte tinha largura L*aspect*1,134*1,5 = 1,19 local;
    // com a espessura 0,62 da partida isso renderizava 0,74 de
    // largura — 7,7 diametros de bola, 3,2x o plano do Black Anime
    // (0,455). A palha/penas/aura da arte tomavam metade da tela.
    // Agora o plano tem largura de taco (0,27 local na partida,
    // 0,58 no detalhe) e o UV mostra so a faixa central da arte
    // (crop 3,4 / 2,0): o cabo ganha espessura visual, a aura e o
    // emblema da arte sao cortados e quem carrega o detalhe e o
    // emblema 3D contido da base. alphaTest alto corta a fumaca
    // semitransparente que espalhava a silhueta.
    const W = opts?.preview ? 0.58 : 0.32;
    const crop = opts?.preview ? 2.0 : 3.1;
    // plano encurtado: a arte cobre base/meio (82% do comprimento);
    // a ponta fica so o nucleo limpo — a fumaca/aura da arte perto
    // da ponta (mancha roxa do Bambu) nao entra na mesa.
    const geo = new THREE.PlaneGeometry(W, L * 0.82, 1, 1);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getY(i) / (L * 0.82) + 0.5) * 0.82, 0.5 + (0.5 - pos.getX(i) / W - 0.5) / crop);
    }
    geo.rotateX(Math.PI / 2);
    geo.rotateZ(Math.PI);
    const artMat = new THREE.MeshBasicMaterial({
      map: loadTexture(cueId, art.url),
      transparent: true,
      alphaTest: 0.35,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, artMat);
    // compensa o eixo fora do centro no recorte: a arte assenta
    // exatamente sobre o núcleo (sem isso o Bambu parecia 2 tacos).
    mesh.position.set(-((192 - art.axisY) / 384) * W * crop, 0.02, -1.09);
    mesh.renderOrder = 3;
    group.add(mesh);
  }

  // brilho discreto na base — toque de efeito, sem atrapalhar a mira
  if (flameTexture) {
    const addGlow = (x: number, y: number, z: number, size: number) => {
      const mat = new THREE.SpriteMaterial({
        map: flameTexture,
        color: new THREE.Color(art.glow),
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        rotation: (Math.random() - 0.5) * 0.3,
      });
      mat.userData.baseOpacity = 0.22;
      const s = new THREE.Sprite(mat);
      s.position.set(x, y, z);
      s.scale.set(size * 0.62, size, 1);
      s.renderOrder = 9;
      group.add(s);
      flames.push({ s, base: size, phase: Math.random() * Math.PI * 2, speed: 1 + Math.random() * 0.7 });
    };
    addGlow(0.05, 0.07, -1.55, 0.05);
    addGlow(-0.04, 0.06, -1.2, 0.04);
  }

  return { group, mats, flames };
}
