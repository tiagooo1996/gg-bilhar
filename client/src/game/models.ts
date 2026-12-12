// The owner's own 3D models, rendered by him and sent as GLB files —
// loaded lazily, only when an item that uses one is on screen:
//
//   skullbat   — the skull baseball bat: the Venom skin's in-match cue
//                (the shop shows his flat image; the match shows THIS)
//   gohanstaff — the Gohan staff: the Passe Dragon paid cue in-match
//   saiyanicon — the Super Saiyan medal (Passe Dragon), preview still
//   gemframe   — the gemstone frame (Passe Dragon), preview still
//
// The assets are build-time optimized rebuilds of his files (Draco
// decoded, simplified from ~1M to ~80-100k triangles, textures resized,
// meshopt-compressed: ~13-18 MB in, ~2 MB out each). The two cue models
// are reoriented into the match cue's local frame at build time — the
// striking end at the origin, body toward -Z, the emblem (skull /
// Gohan crest) facing +Y/up so the match camera sees it. The two
// display models are centered and normalized, and the preview frames
// them by their bounding sphere.
//
// The cue models get their glow treatment ONCE here, on the cached
// master: the model's own albedo becomes its emissive map, so the
// bright colours of his render glow in the cue's signature colour and
// the dark parts do not, and metalness drops from the files' 1.0 to
// 0.45 so the surfaces read under the match lights instead of turning
// to chrome. Clones share the treated materials.

import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import batUrl from "../assets/skull-bat.glb";
import staffUrl from "../assets/gohan-staff.glb";
import iconUrl from "../assets/saiyan-icon.glb";
import frameUrl from "../assets/gem-frame.glb";
import blackAnimeUrl from "../assets/black-anime.glb";

export type ModelKey = "skullbat" | "gohanstaff" | "saiyanicon" | "gemframe" | "blackanime";

const MODELS: Record<ModelKey, { url: string; emissive?: string; intensity?: number }> = {
  skullbat: { url: batUrl, emissive: "#39ff14", intensity: 0.55 },
  gohanstaff: { url: staffUrl, emissive: "#38bdf8", intensity: 0.5 },
  saiyanicon: { url: iconUrl },
  gemframe: { url: frameUrl },
  // Versão 2.74: a alabarda black anime que o dono mandou — asa para
  // cima (o modelo foi reorientado no build: ponta na origem, cabo
  // para -Z, asa para +Y), runas vermelhas brilhando pelo albedo
  blackanime: { url: blackAnimeUrl, emissive: "#ff3b1f", intensity: 0.55 },
};

const caches = new Map<ModelKey, Promise<THREE.Group | null>>();

/** A fresh clone of one of the owner's models (shared geometry and
 * materials), or null if the file failed to load — callers fall back
 * gracefully (a plain cue in the match, no preview in the shop). */
export async function loadModel(key: ModelKey): Promise<THREE.Group | null> {
  let cache = caches.get(key);
  if (!cache) {
    const def = MODELS[key];
    cache = (async () => {
      try {
        const loader = new GLTFLoader();
        loader.setMeshoptDecoder(MeshoptDecoder);
        const gltf = await loader.loadAsync(def.url);
        const root = gltf.scene;
        root.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          if (!def.emissive) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const m of mats) {
            const std = m as THREE.MeshStandardMaterial;
            if (!std || !("emissive" in std)) continue;
            std.emissive = new THREE.Color(def.emissive);
            std.emissiveMap = std.map ?? null;
            std.emissiveIntensity = def.intensity ?? 0.5;
            std.metalness = 0.45;
            std.needsUpdate = true;
          }
        });
        return root;
      } catch {
        return null;
      }
    })();
    caches.set(key, cache);
  }
  const master = await cache;
  return master ? master.clone(true) : null;
}
