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
