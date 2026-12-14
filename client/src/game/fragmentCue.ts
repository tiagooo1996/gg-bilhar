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
  "cue-noel": { url: noelCut, aspect: 384 / 1024, shaft: "#b91c1c", wrap: "#166534", tip: "#f5c542", glow: "#f5c542", axisY: 192 },
  "cue-vassoura": { url: vassouraCut, aspect: 384 / 1024, shaft: "#b07a3f", wrap: "#7c4a21", tip: "#38bdf8", glow: "#fbbf24", axisY: 192 },
};

export interface FragmentCue {
  group: THREE.Group;
  mats: Array<{ mat: THREE.MeshStandardMaterial; base: number }>;
  flames: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }>;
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
    color: 0x2563eb, roughness: 0.45,
    emissive: new THREE.Color(0x38bdf8), emissiveIntensity: 0.25,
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
  const redMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 });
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

  if (flameTexture) {
    const mat = new THREE.SpriteMaterial({
      map: flameTexture, color: new THREE.Color(0xfbbf24), transparent: true,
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

// --- Noel (épico, Natal): modelo 3D próprio v3.9 ------------------
// Dono testou a v3.8: "o de Natal tem que arrumar, tá achatado" —
// era o último no caminho genérico (plano da arte sobre núcleo).
// Agora igual à Vassoura/fragmentos: taco de verdade com volume —
// haste de maple, laca vermelha brilhante com azevinho dourado,
// faixa verde-pinheiro, gorro de veludo dobrado com pele branca e
// pompom felpudo na base, sino dourado.
function buildNoelCue(flame?: THREE.Texture, preview = false): FragmentCue {
  const c = makeCtx(flame, preview, "#f5c542");
  const maple = woodTextureOf("noel-maple", "#c9a86a", "#ecd9ae", "rgba(130,92,40,1)", "rgba(255,250,230,1)", 2525, 2);
  const shaft = c.phys("#fff6e0", { map: maple, roughness: 0.3, emissiveIntensity: 0.03 });
  const lacquerTex = cachedTex("noel-laca", (g, w, h) => {
    const rnd = seeded(1225);
    const grad = g.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, "#7f1d1d"); grad.addColorStop(0.5, "#b91c1c"); grad.addColorStop(1, "#7f1d1d");
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.strokeStyle = "rgba(245,197,66,0.85)"; g.lineWidth = 2;
    for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo((i * w) / 4 + 6, 0); g.lineTo((i * w) / 4 + 6, h); g.stroke(); }
    for (let i = 0; i < 14; i++) { // azevinho: folhas verdes + frutinhas
      const x = rnd() * w, y = rnd() * h;
      g.fillStyle = "rgba(22,101,52,0.95)";
      for (const a of [0.5, 2.4, 4.2]) {
        g.beginPath(); g.ellipse(x + Math.cos(a) * 7, y + Math.sin(a) * 7, 8, 3.6, a, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = "#ef4444";
      for (let b = 0; b < 3; b++) { g.beginPath(); g.arc(x + (rnd() - 0.5) * 8, y + (rnd() - 0.5) * 8, 3.2, 0, Math.PI * 2); g.fill(); }
      g.strokeStyle = "rgba(245,197,66,0.7)"; g.lineWidth = 1.2;
      g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.stroke();
    }
    for (let i = 0; i < 36; i++) { // flocos de neve
      const x = rnd() * w, y = rnd() * h, r = 2.5 + rnd() * 3.5;
      g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 1.3;
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI;
        g.beginPath(); g.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
        g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); g.stroke();
      }
    }
  }, 3, 2);
  const butt = c.phys("#ffd9d9", { map: lacquerTex, roughness: 0.2, emissive: new THREE.Color(0x991b1b), emissiveIntensity: 0.22 });
  const gold = GOLD(c, "#e3b34e");
  const pine = c.phys("#166534", { roughness: 0.42, emissive: new THREE.Color(0x15803d), emissiveIntensity: 0.3 });
  c.body({ tip: "#f5c542", shaftMat: shaft, buttMat: butt, jointMat: gold, capMat: gold, shaftEnd: -0.94 });
  // faixa verde-pinheiro com filetes dourados (identidade da arte)
  c.seg(0.0245, 0.0255, 0.11, -1.06, pine);
  c.ring(0.025, 0.0035, -1.005, gold);
  c.ring(0.026, 0.0035, -1.115, gold);
  c.ring(0.0265, 0.0035, -1.42, gold);
  // azevinho 3D contido dos dois lados da base: folhas + frutinhas
  const holly = c.phys("#1d7a44", { roughness: 0.45, side: THREE.DoubleSide, emissive: new THREE.Color(0x16a34a), emissiveIntensity: 0.35 });
  const berry = c.phys("#dc2626", { roughness: 0.18, emissive: new THREE.Color(0xb91c1c), emissiveIntensity: 0.55 });
  for (const sx of [-1, 1]) {
    leaf(c, { x: sx * 0.026, y: 0.014, z: -1.46, len: 0.17, wid: 0.02, mat: holly, tilt: sx * 0.85 });
    leaf(c, { x: sx * 0.02, y: 0.024, z: -1.5, len: 0.14, wid: 0.017, mat: holly, tilt: sx * 0.45, lift: 0.3 });
    c.ball(0.009, sx * 0.032, 0.02, -1.52, berry);
    c.ball(0.0075, sx * 0.026, 0.032, -1.56, berry);
    c.ball(0.007, sx * 0.038, 0.008, -1.57, berry);
  }
  // GORRO com volume: faixa de pele felpuda + veludo dobrado + pompom
  const velvet = c.phys("#c81e1e", {
    roughness: 0.82, clearcoat: 0.12, sheen: 1, sheenRoughness: 0.55,
    sheenColor: new THREE.Color(0xff8a8a), emissive: new THREE.Color(0x991b1b), emissiveIntensity: 0.3,
  });
  const fur = c.phys("#ffffff", {
    roughness: 0.95, clearcoat: 0, sheen: 1, sheenRoughness: 0.8,
    sheenColor: new THREE.Color(0xffffff), emissive: new THREE.Color(0xf8fafc), emissiveIntensity: 0.18,
  });
  c.seg(0.038, 0.041, 0.07, -1.66, fur); // faixa de pele
  const rnd = seeded(7777);
  for (let i = 0; i < 26; i++) { // felpa da faixa (volume, não cilindro liso)
    const a = (i / 26) * Math.PI * 2;
    c.ball(0.010 + rnd() * 0.004, Math.cos(a) * 0.038, Math.sin(a) * 0.038, -1.66 + (rnd() - 0.5) * 0.05, fur);
  }
  // corpo do gorro: esferas decrescentes numa curva dobrada p/ cima
  const hatPts: Array<[number, number, number]> = [
    [0, 0, -1.715], [0, 0.01, -1.78], [0, 0.027, -1.835], [0, 0.048, -1.88], [0, 0.07, -1.905],
  ];
  hatPts.forEach(([x, y, z], i) => {
    const r = 0.04 - i * 0.006;
    const m = c.ball(r / c.E, x / c.E, y / c.E, z, velvet);
    m.scale.set(1, 1, 1.25);
  });
  // pompom felpudo na ponta dobrada
  c.ball(0.02, 0, 0.052, -1.92, fur);
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, b = rnd() * Math.PI - Math.PI / 2;
    c.ball(0.0085 + rnd() * 0.004, Math.cos(a) * Math.cos(b) * 0.019, 0.052 + Math.sin(b) * 0.019, -1.92 + Math.sin(a) * Math.cos(b) * 0.019, fur);
  }
  // sino dourado pendurado na faixa
  const bell = c.ball(0.016, 0, -0.043, -1.68, gold);
  bell.scale.set(1, 1.1, 1);
  c.ring(0.016, 0.0028, -1.68, c.phys("#7c4a03", { metalness: 1, roughness: 0.4 }));
  c.glow("#f5c542", -1.6, 0.06);
  c.glow("#fca5a5", -1.9, 0.05);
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
  "cue-noel": buildNoelCue, // v3.9: Noel com volume, sem plano achatado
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
  if (cueId === "cue-vassoura") return buildBroomCue(flameTexture, opts?.preview);
  // v3.8: os 9 fragmentos têm modelo 3D próprio (ver builders acima)
  // — sem plano de arte genérico, igual à Vassoura aprovada.
  const builder = FRAGMENT_BUILDERS[cueId];
  if (builder) return builder(flameTexture, opts?.preview);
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
