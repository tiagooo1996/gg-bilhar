// Tacos de Fragmentos (v3.2): a arte aprovada de cada taco vira a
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

export interface FragmentCueArt {
  url: string;
  /** altura/largura do recorte */
  aspect: number;
  shaft: string;
  wrap: string;
  tip: string;
  glow: string;
}

export const FRAGMENT_CUE_ART: Record<string, FragmentCueArt> = {
  "cue-frag-bambu": { url: bambuCut, aspect: 239 / 1024, shaft: "#d9b878", wrap: "#8a6a2f", tip: "#f5c542", glow: "#a3e635" },
  "cue-frag-retro": { url: retroCut, aspect: 244 / 1024, shaft: "#8a5a33", wrap: "#5b3a1e", tip: "#e8dcc3", glow: "#f59e0b" },
  "cue-frag-tsunami": { url: tsunamiCut, aspect: 582 / 1024, shaft: "#0e4d7a", wrap: "#082f4d", tip: "#38bdf8", glow: "#38bdf8" },
  "cue-frag-vulcao": { url: vulcaoCut, aspect: 396 / 1024, shaft: "#2b2118", wrap: "#17110d", tip: "#ff6a00", glow: "#ff6a00" },
  "cue-frag-fenix": { url: fenixCut, aspect: 538 / 1024, shaft: "#7c2d12", wrap: "#431407", tip: "#ffb020", glow: "#ff8c2a" },
  "cue-frag-tempestade": { url: tempestadeCut, aspect: 533 / 1024, shaft: "#241a3d", wrap: "#120a26", tip: "#c084fc", glow: "#a855f7" },
  "cue-frag-samurai": { url: samuraiCut, aspect: 335 / 1024, shaft: "#d8c49a", wrap: "#1c1a22", tip: "#38bdf8", glow: "#e879f9" },
  "cue-frag-dragao-celestial": { url: dragaoCut, aspect: 551 / 1024, shaft: "#3b2a6b", wrap: "#1d1440", tip: "#f5c542", glow: "#38bdf8" },
  "cue-frag-rei-gg": { url: reiCut, aspect: 388 / 1024, shaft: "#241536", wrap: "#120826", tip: "#a855f7", glow: "#f5c542" },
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

/** Constrói o taco de fragmentos no quadro local (ponta na origem,
 * corpo para -Z, arte para +Y). `flameTexture` é a textura de chama
 * compartilhada; sem ela, sem sprites de brilho. */
export function buildFragmentCue(
  cueId: string,
  flameTexture?: THREE.Texture,
): FragmentCue | null {
  const art = FRAGMENT_CUE_ART[cueId];
  if (!art) return null;
  const group = new THREE.Group();
  const mats: FragmentCue["mats"] = [];
  const flames: FragmentCue["flames"] = [];

  const shaftMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(art.shaft),
    roughness: 0.32,
    metalness: 0.25,
    clearcoat: 0.7,
    emissive: new THREE.Color(art.glow),
    emissiveIntensity: 0.12,
  });
  const wrapMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(art.wrap),
    roughness: 0.45,
    metalness: 0.2,
    clearcoat: 0.5,
    emissive: new THREE.Color(art.glow),
    emissiveIntensity: 0.18,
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

  const seg = (rTip: number, rButt: number, len: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rTip, rButt, len, 18), mat);
    m.rotation.x = Math.PI / 2;
    m.position.z = z;
    m.castShadow = true;
    return m;
  };
  // núcleo 3D discreto por baixo da arte
  group.add(seg(0.011, 0.013, 0.05, -0.025, tipMat));
  group.add(seg(0.013, 0.02, 0.95, -0.525, shaftMat));
  group.add(seg(0.021, 0.021, 0.03, -1.0, goldMat));
  group.add(seg(0.021, 0.03, 0.72, -1.375, wrapMat));
  group.add(seg(0.031, 0.031, 0.025, -1.72, goldMat));
  group.add(seg(0.03, 0.028, 0.04, -1.75, wrapMat));

  // a arte aprovada como textura (o destaque), mesmo caminho do
  // Black Anime: plano com recorte alfa, ponta na origem.
  {
    const L = 1.86;
    const W = Math.min(0.66, Math.max(0.34, L * art.aspect));
    const geo = new THREE.PlaneGeometry(W, L, 1, 1);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, pos.getY(i) / L + 0.5, 0.5 - pos.getX(i) / W);
    }
    geo.rotateX(Math.PI / 2);
    geo.rotateZ(Math.PI);
    const artMat = new THREE.MeshBasicMaterial({
      map: loadTexture(cueId, art.url),
      transparent: true,
      alphaTest: 0.05,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(geo, artMat);
    mesh.position.set(0, 0.021, -0.92);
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
