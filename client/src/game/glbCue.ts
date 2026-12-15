// v4.1 — os 14 tacos GLB do dono (GG_Bilhar_Tacos_3D_GLB_Com_
// Texturas): modelo dele com textura embutida, normalizado para o
// quadro local do jogo (ponta na origem, corpo para -Z, comprimento
// 1,72 e espessura de taco comum). Enquanto o GLB carrega (ou se
// falhar), o modelo v4.0 daquele taco fica no lugar — nunca vazio.
// Os nomes do pacote não batem 1:1 com os 12 personalizados da
// v4.0; o mapa abaixo casa por tema, preservando catálogo, preços,
// habilidades e stats. Noel e Vassoura são os GLB dele mesmo.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import reiDeOuro from "../assets/cue-glb-rei_de_ouro.glb";
import dragaoDeFogo from "../assets/cue-glb-dragao_de_fogo.glb";
import raioCosmico from "../assets/cue-glb-raio_cosmico.glb";
import cristalRoxo from "../assets/cue-glb-cristal_roxo.glb";
import geloEterno from "../assets/cue-glb-gelo_eterno.glb";
import panteraNegra from "../assets/cue-glb-pantera_negra.glb";
import venenoEsmeralda from "../assets/cue-glb-veneno_esmeralda.glb";
import diamante from "../assets/cue-glb-diamante.glb";
import caveiraSombria from "../assets/cue-glb-caveira_sombria.glb";
import neonCyber from "../assets/cue-glb-neon_cyber.glb";
import tribalAncestral from "../assets/cue-glb-tribal_ancestral.glb";
import carbonoPremium from "../assets/cue-glb-carbono_premium.glb";
import natal from "../assets/cue-glb-natal.glb";
import vassouraMagica from "../assets/cue-glb-vassoura_magica.glb";
import { buildCueVfx } from "./cueVfx";
import type { FragmentCue } from "./fragmentCue";

/** item do jogo → GLB do pacote (tema) + cor de brilho/anel */
export const GLB_CUES: Record<string, { url: string; file: string; glow: string; ring: string }> = {
  "cue-rei-de-ouro": { url: reiDeOuro, file: "01_rei_de_ouro.glb", glow: "#f5aa1e", ring: "#c9a24b" },
  "cue-dragao-de-fogo": { url: dragaoDeFogo, file: "02_dragao_de_fogo.glb", glow: "#ef4444", ring: "#b91c1c" },
  "cue-raio-cosmico": { url: raioCosmico, file: "03_raio_cosmico.glb", glow: "#3b82f6", ring: "#60a5fa" },
  "cue-galaxia-estelar": { url: cristalRoxo, file: "04_cristal_roxo.glb", glow: "#c026ff", ring: "#a855f7" },
  "cue-lobo-de-gelo": { url: geloEterno, file: "05_gelo_eterno.glb", glow: "#38bdf8", ring: "#7dd3fc" },
  "cue-pantera-roxa": { url: panteraNegra, file: "06_pantera_negra.glb", glow: "#c026ff", ring: "#7c3aed" },
  "cue-alien-venom": { url: venenoEsmeralda, file: "07_veneno_esmeralda.glb", glow: "#39ff14", ring: "#10b981" },
  "cue-dragao-de-gelo": { url: diamante, file: "08_diamante.glb", glow: "#7dd3fc", ring: "#bae6fd" },
  "cue-escorpiao-rubro": { url: caveiraSombria, file: "09_caveira_sombria.glb", glow: "#dc2626", ring: "#991b1b" },
  "cue-sakura-dourada": { url: neonCyber, file: "10_neon_cyber.glb", glow: "#f472b6", ring: "#ec4899" },
  "cue-serpente-dourada": { url: tribalAncestral, file: "11_tribal_ancestral.glb", glow: "#f5c542", ring: "#b45309" },
  "cue-bola-8-royal": { url: carbonoPremium, file: "12_carbono_premium.glb", glow: "#e2e8f0", ring: "#94a3b8" },
  "cue-noel": { url: natal, file: "13_natal.glb", glow: "#f5c542", ring: "#dc2626" },
  "cue-vassoura": { url: vassouraMagica, file: "14_vassoura_magica.glb", glow: "#f5c542", ring: "#a855f7" },
};

const cache = new Map<string, Promise<THREE.Group | null>>();
const resolved = new Map<string, THREE.Group>();

/** v4.2: pré-carrega os 14 GLB quando a loja abre, para nenhum
 * cartão trocar de modelo na frente do jogador ao rolar. */
export function preloadGlbCues(): void {
  // v4.11: só Noel/Vassoura usam GLB; os 12 personalizados voltaram
  // ao modelo com emblema — não baixar os outros 12 à toa.
  for (const id of ["cue-noel", "cue-vassoura"]) void loadGlb(GLB_CUES[id]!.url);
}

/** v4.4: resolve quando o GLB do taco terminou de carregar (ou
 * falhou) — a foto da prévia da loja espera isso para nunca
 * fotografar o modelo de reserva e depois "trocar" de taco. */
export function whenGlbCueReady(cueId: string): Promise<void> {
  if (cueId !== "cue-noel" && cueId !== "cue-vassoura") return Promise.resolve();
  const def = GLB_CUES[cueId];
  if (!def) return Promise.resolve();
  return loadGlb(def.url).then(() => undefined);
}

function loadGlb(url: string): Promise<THREE.Group | null> {
  let p = cache.get(url);
  if (!p) {
    p = new GLTFLoader()
      .loadAsync(url)
      .then((g) => {
        g.scene.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.isMesh) {
            mesh.castShadow = true;
            // geometria/textura do cache: cleanup de preview não descarta
            (mesh.geometry.userData ??= {}).ggShared = true;
            const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of mats) {
              const std = m as THREE.MeshStandardMaterial;
              if (std?.map) (std.map.userData ??= {}).ggShared = true;
            }
          }
        });
        resolved.set(url, g.scene);
        return g.scene;
      })
      .catch(() => null);
    cache.set(url, p);
  }
  return p;
}

/** Taco GLB do dono + VFX dele. `fallback` é o modelo v4.0 do mesmo
 * taco, exibido até o GLB chegar (e mantido se o GLB falhar). */
export function buildGlbCue(cueId: string, preview: boolean, fallback: FragmentCue): FragmentCue {
  const def = GLB_CUES[cueId]!;
  const group = new THREE.Group();
  const mats: FragmentCue["mats"] = [...fallback.mats];
  const flames: FragmentCue["flames"] = [];
  const modelHolder = new THREE.Group();
  modelHolder.add(fallback.group);
  group.add(modelHolder);

  const vfx = buildCueVfx(cueId, preview);
  if (vfx) {
    group.add(vfx.group);
    flames.push(...vfx.flames);
  }
  flames.push(...fallback.flames);

  // materiais próprios (pulso da habilidade + fade funcionam já,
  // antes mesmo de o GLB terminar de carregar)
  const mainMat = new THREE.MeshPhysicalMaterial({
    roughness: 0.3, metalness: 0.18, clearcoat: 0.85, clearcoatRoughness: 0.22,
    emissive: new THREE.Color(def.glow), emissiveIntensity: 0.65,
  });
  const ringMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(def.ring), roughness: 0.28, metalness: 0.85, clearcoat: 0.5,
    emissive: new THREE.Color(def.glow), emissiveIntensity: 0.3,
  });
  const ferruleMat = new THREE.MeshStandardMaterial({ color: 0xf5f2e8, roughness: 0.35 });
  mats.push({ mat: mainMat, base: mainMat.emissiveIntensity }, { mat: ringMat, base: ringMat.emissiveIntensity });

  const applyGlb = (master: THREE.Group | null) => {
    if (!master) return; // fallback v4.0 permanece
    const root = master.clone(true);
    // quadro do pacote: ponta z=0, base z=1,45 (vassoura 1,77 com
    // cerdas). Normaliza: comprimento 1,72 para -Z, raio de taco
    // comum (base do GLB 0,019 → ~0,029 na partida, mais presença
    // na vitrine, igual aos demais tacos).
    const box = new THREE.Box3().setFromObject(root);
    const length = Math.max(box.max.z - box.min.z, 0.001);
    // v4.11: os 12 personalizados apareciam como palitos lisos na
    // grade (textura padrão sem emblema, fino demais ao lado dos
    // tacos de fragmentos). Corpo mais grosso na vitrine e na
    // partida; Noel/Vassoura (aprovados) mantêm a espessura.
    const slim = cueId === "cue-noel" || cueId === "cue-vassoura";
    const radial = preview ? (slim ? 3.0 : 3.8) : (slim ? 1.9 : 2.15);
    root.scale.set(radial, radial, (preview ? 1.92 : 1.72) / length);
    const inner = new THREE.Group();
    inner.rotation.y = Math.PI; // +Z do pacote → -Z do jogo
    inner.add(root);
    let meshIdx = 0;
    root.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const idx = meshIdx++;
      const orig = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial;
      if (orig?.map) {
        // textura embutida do dono no corpo; brilho discreto por cima
        const m = mainMat.clone();
        m.map = orig.map;
        m.emissiveMap = orig.map;
        mesh.material = m;
        mats.push({ mat: m, base: m.emissiveIntensity });
      } else if (idx === 1) {
        mesh.material = ferruleMat; // virola
      } else {
        mesh.material = ringMat; // anéis/base/cerdas
      }
    });
    modelHolder.clear();
    modelHolder.add(inner);
  };
  // v4.2: GLB já em cache entra SÍNCRONO, sem flash do fallback
  const ready = resolved.get(def.url);
  if (ready) applyGlb(ready);
  else void loadGlb(def.url).then(applyGlb);

  return { group, mats, flames, update: vfx?.update };
}
