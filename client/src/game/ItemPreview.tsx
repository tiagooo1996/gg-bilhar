// Small live 3D preview used by the shop: a rotating cue stick or a mini
// table, rendered with the item's real colors — no static placeholder images.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { feltPatternOf, type CueShape, type ShopItem } from "./catalog";
import { cueSurface, effectiveCueDesign } from "./cueArt";
import { loadModel } from "./models";
import { buildBlackAnimeCue } from "./blackAnimeCue";
import { buildFragmentCue } from "./fragmentCue";
import { buildCueVfx } from "./cueVfx";
import { CUE_SPIN_PERIOD_MS, FLAT_ART_SPIN_AMPLITUDE_RAD } from "./cueSpin";
import { preloadGlbCues, whenGlbCueReady } from "./glbCue";
import {
  acquirePreviewRenderSlot,
  getPreviewSnapshot,
  previewVisualKey,
  setPreviewSnapshot,
  snapshotKey,
} from "./previewSnapshot";
import {
  createSpinPhase,
  disposePreviewResources,
  FLAT_ART_CUE_FIT,
  isShopScrolling,
  markSharedResources,
  PREVIEW_MAX_PIXEL_RATIO,
  PREVIEW_MOUNT_MARGIN_PX,
  PREVIEW_UNMOUNT_MARGIN_PX,
  previewShouldAnimate,
  SHOP_CUE_ANGLE_RAD,
  subscribeShopScrolling,
} from "./previewLifecycle";
import { ITEM_IMAGES } from "./itemImages";
import { makeFeltTexture, makeFlameTexture, makeWoodTexture, TABLE_ACCENT } from "./engine";
import { tr } from "../i18n";

/** Simplified butt-end silhouette for every cue skin, in the match cue's
 * local coordinates (tip at z = 0, butt toward -z) — the same shapes the
 * 3D match builds (engine buildCue), sized so the shop preview shows the
 * skin's real form instead of a plain coloured stick. */
function buildPreviewShape(shape: CueShape, glow?: string, design?: string): THREE.Group {
  const g = new THREE.Group();
  const glowColor = glow ?? "#ffffff";
  const std = (color: string, extra: THREE.MeshPhysicalMaterialParameters = {}) =>
    new THREE.MeshPhysicalMaterial({
      color,
      roughness: 0.35,
      clearcoat: 0.6,
      emissive: new THREE.Color(glowColor),
      emissiveIntensity: 0.25,
      ...extra,
    });
  const seg = (r: number, len: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.08, len, 14), mat);
    m.rotation.x = Math.PI / 2;
    m.position.z = z;
    return m;
  };
  const backCone = (r: number, len: number, z: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(r, len, 14), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.z = z;
    return m;
  };
  switch (shape) {
    case "trident": {
      // golden trident head, as in the reference render (not dark iron)
      const iron = std("#d9a441", { metalness: 1, roughness: 0.24, emissive: new THREE.Color("#f97316"), emissiveIntensity: 1.0 });
      g.add(seg(0.035, 0.04, -1.72, iron));
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.21, 10), iron);
      bar.rotation.z = Math.PI / 2;
      bar.position.z = -1.78;
      g.add(bar);
      for (const [x, len] of [[-0.085, 0.19], [0, 0.27], [0.085, 0.19]] as const) {
        const barSeg = seg(0.013, len, -1.78 - len / 2, iron);
        barSeg.position.x = x;
        const point = backCone(0.013, 0.07, -1.78 - len - 0.03, iron);
        point.position.x = x;
        g.add(barSeg, point);
      }
      break;
    }
    case "glove": {
      const leather = std("#d92323", { emissive: new THREE.Color("#d92323"), emissiveIntensity: 0.15 });
      // deep-red cuff with gold trim, as in the reference render
      const cuff = std("#8f1d1d", { roughness: 0.5 });
      g.add(seg(0.039, 0.08, -1.75, cuff));
      g.add(seg(0.041, 0.016, -1.715, std("#f5c542", { metalness: 1, roughness: 0.25 })));
      const fist = new THREE.Mesh(new THREE.SphereGeometry(0.088, 18, 14), leather);
      fist.scale.set(1, 0.94, 1.3);
      fist.position.z = -1.89;
      const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), leather);
      thumb.scale.set(1, 0.8, 1.5);
      thumb.position.set(0.072, -0.018, -1.83);
      g.add(fist, thumb);
      break;
    }
    case "umbrella": {
      // purple-black canopy with gold trim, as in the reference render
      const canopyMat = std("#2a1445", { side: THREE.DoubleSide, emissive: new THREE.Color("#a855f7"), emissiveIntensity: 0.16 });
      const gold = std("#f5c542", { metalness: 1, roughness: 0.25, emissive: new THREE.Color("#000000") });
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.155, 0.085, 20, 1, true), canopyMat);
      canopy.rotation.x = Math.PI / 2;
      canopy.position.z = -1.80;
      const spike = backCone(0.011, 0.055, -1.93, gold);
      const hook = new THREE.Mesh(new THREE.TorusGeometry(0.042, 0.0115, 8, 16, Math.PI), gold);
      hook.rotation.z = Math.PI / 2;
      hook.position.set(0, -0.042, -1.9);
      g.add(canopy, spike, hook);
      break;
    }
    case "rocket": {
      const body = std("#facc15", { emissive: new THREE.Color("#f97316"), emissiveIntensity: 0.25 });
      const red = std("#dc2626");
      g.add(seg(0.054, 0.3, -1.88, body));
      g.add(backCone(0.052, 0.13, -2.1, red));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.075, 0.13), red);
        fin.position.set(Math.cos(a) * 0.068, Math.sin(a) * 0.068, -1.78);
        fin.rotation.z = a;
        g.add(fin);
      }
      break;
    }
    case "racket": {
      // black carbon frame with purple neon rim, as in the reference render
      const frame = std("#121216", { metalness: 0.5, emissive: new THREE.Color("#a855f7"), emissiveIntensity: 0.55 });
      g.add(seg(0.021, 0.17, -1.78, std("#14151a", { roughness: 0.7 })));
      const head = new THREE.Mesh(new THREE.TorusGeometry(0.105, 0.0135, 8, 28), frame);
      head.scale.set(1, 1.28, 1);
      head.position.z = -2.03;
      g.add(head);
      break;
    }
    case "celery": {
      const stalk = std("#86efac", { emissive: new THREE.Color("#4ade80"), emissiveIntensity: 0.35 });
      const leafM = std("#22c55e", { emissive: new THREE.Color("#4ade80"), emissiveIntensity: 0.3, side: THREE.DoubleSide });
      g.add(seg(0.031, 0.37, -1.9, stalk));
      const leafGeo = new THREE.SphereGeometry(0.055, 10, 8);
      for (let i = 0; i < 6; i++) {
        const grp = new THREE.Group();
        grp.position.z = -2.06;
        grp.rotation.z = (i / 6) * Math.PI * 2 + 0.3;
        const leaf = new THREE.Mesh(leafGeo, leafM);
        leaf.scale.set(0.5, 0.14, 1.55);
        leaf.position.set(0, 0.045, -0.055);
        leaf.rotation.x = -0.62;
        grp.add(leaf);
        g.add(grp);
      }
      break;
    }
    case "saber": {
      // gold crown guard + cyan-white energy blade, as in the current
      // reference render (the pink pixel heart / green blade were from
      // an older art sheet)
      const guard = std("#f5c542", { metalness: 1, roughness: 0.22, emissive: new THREE.Color("#f5c542"), emissiveIntensity: 0.35 });
      const blade = std("#e0faff", { emissive: new THREE.Color("#22d3ee"), emissiveIntensity: 2.0, roughness: 0.2 });
      g.add(seg(0.035, 0.08, -1.75, std("#22122e", { metalness: 0.85 })));
      g.add(seg(0.041, 0.02, -1.8, guard));
      for (const [gx, gh] of [[-0.033, 0.055], [0, 0.085], [0.033, 0.055]] as const) {
        const prong = backCone(0.009, gh, -1.81 - gh / 2, guard);
        prong.position.x = gx;
        g.add(prong);
      }
      g.add(seg(0.018, 0.34, -1.99, blade), backCone(0.017, 0.07, -2.19, blade));
      break;
    }
    case "pen": {
      const gold = std("#f5c542", { metalness: 1, roughness: 0.18, emissive: new THREE.Color("#f5c542"), emissiveIntensity: 0.35 });
      // all-gold pen, section ring included, as in the reference render
      g.add(seg(0.034, 0.05, -1.74, gold));
      const nib = backCone(0.042, 0.17, -1.85, gold);
      // thin in world Y (the cone's local Z after its -90° X rotation)
      nib.scale.set(1, 1, 0.38);
      g.add(nib);
      break;
    }
    case "dragon": {
      const goldD = std("#d97706", { metalness: 0.65, emissive: new THREE.Color("#fb4d1a"), emissiveIntensity: 0.4 });
      g.add(seg(0.039, 0.07, -1.75, goldD));
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 12), goldD);
      head.scale.set(0.92, 0.82, 1.35);
      head.position.z = -1.85;
      g.add(head, backCone(0.042, 0.11, -1.96, goldD));
      for (const sx of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.11, 8), goldD);
        horn.position.set(sx * 0.036, 0.045, -1.83);
        horn.rotation.set(-0.9, 0, sx * -0.5);
        g.add(horn);
      }
      break;
    }
    case "ice": {
      const ice = std("#bae6fd", {
        roughness: 0.12,
        transparent: true,
        opacity: 0.88,
        emissive: new THREE.Color("#7dd3fc"),
        emissiveIntensity: 0.75,
      });
      g.add(seg(0.037, 0.04, -1.73, ice));
      const shardAt = (x: number, y: number, len: number, dx: number, dy: number) => {
        const grp = new THREE.Group();
        grp.position.set(x, y, -1.75);
        grp.rotation.set(dy, 0, dx);
        const s = backCone(0.019, len, -len / 2, ice);
        grp.add(s);
        g.add(grp);
      };
      shardAt(0, 0, 0.3, 0, 0);
      shardAt(0.035, 0.02, 0.2, -0.4, 0.25);
      shardAt(-0.035, 0.02, 0.2, 0.4, 0.25);
      shardAt(0.02, -0.035, 0.16, -0.25, -0.4);
      shardAt(-0.02, -0.035, 0.16, 0.25, -0.4);
      break;
    }
    case "reindeer": {
      // Rena do Noel (Versão 2.72): cabeça de rena na ponta do cabo —
      // chifres ramificados, orelhas, focinho claro, nariz vermelho
      // brilhando e sino dourado (mesmas peças da partida).
      const antler = std("#8a5a33", { emissive: new THREE.Color("#000000"), roughness: 0.55 });
      const fur = std("#9a6a3d", { emissive: new THREE.Color("#000000"), roughness: 0.6 });
      const muzzleMat = std("#d9b98a", { emissive: new THREE.Color("#000000"), roughness: 0.6 });
      const noseMat = std("#dc2626", { emissive: new THREE.Color("#dc2626"), emissiveIntensity: 1.15, roughness: 0.18 });
      const bellMat = std("#f5c542", { emissive: new THREE.Color("#f5c542"), emissiveIntensity: 0.35, metalness: 0.9, roughness: 0.2 });
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.052, 18, 14), fur);
      head.scale.set(0.92, 0.92, 1.25);
      head.position.z = -1.79;
      g.add(head);
      const muzzle = new THREE.Mesh(new THREE.SphereGeometry(0.034, 16, 12), muzzleMat);
      muzzle.scale.set(0.9, 0.82, 1.15);
      muzzle.position.set(0, -0.012, -1.855);
      g.add(muzzle);
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.02, 16, 12), noseMat);
      nose.position.set(0, -0.004, -1.895);
      g.add(nose);
      const eyeMat = std("#14100c", { emissive: new THREE.Color("#000000"), roughness: 0.25 });
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), eyeMat);
        eye.position.set(sx * 0.032, 0.02, -1.825);
        g.add(eye);
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.026, 12, 9), fur);
        ear.scale.set(1.25, 0.45, 0.7);
        ear.position.set(sx * 0.062, 0.018, -1.755);
        ear.rotation.z = sx * -0.5;
        g.add(ear);
        const antlerGrp = new THREE.Group();
        antlerGrp.position.set(sx * 0.03, 0.042, -1.765);
        const main = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.009, 0.17, 8), antler);
        main.position.y = 0.085;
        antlerGrp.add(main);
        const tine = (y: number, len: number, tilt: number, dir: number) => {
          const t = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.006, len, 7), antler);
          t.position.set(dir * Math.sin(tilt) * len * 0.5, y + Math.cos(tilt) * len * 0.5, 0);
          t.rotation.z = -dir * tilt;
          antlerGrp.add(t);
        };
        tine(0.045, 0.07, 0.8, sx);
        tine(0.1, 0.075, 0.65, sx);
        tine(0.145, 0.06, 0.45, -sx);
        antlerGrp.rotation.z = sx * -0.42;
        antlerGrp.rotation.x = 0.28;
        g.add(antlerGrp);
      }
      const bell = new THREE.Mesh(new THREE.SphereGeometry(0.019, 14, 11), bellMat);
      bell.scale.set(1, 0.92, 1);
      bell.position.set(0, -0.062, -1.815);
      g.add(bell);
      // a cabeça é o destaque da skin: na prévia ela cresce e sobe um
      // pouco para caber inteira no quadro (no tamanho da partida ela
      // ficava cortada embaixo do card)
      for (const child of g.children) {
        child.position.x *= 1.5;
        child.position.y *= 1.5;
        child.position.z = -1.6 + (child.position.z + 1.79) * 1.5;
        child.scale.multiplyScalar(1.5);
      }
      break;
    }

    case "broom": {
      // Taco Vassoura (Versão 2.74): feixe de palha em leque amarrado
      // com corda e faixa vermelha — as mesmas peças da partida.
      const straws = ["#d9a441", "#c98f2e", "#e8bc5a", "#b97f2a"].map((c) =>
        std(c, { emissive: new THREE.Color("#fbbf24"), emissiveIntensity: 0.12, roughness: 0.72 }),
      );
      const core = new THREE.Mesh(new THREE.ConeGeometry(0.105, 0.36, 14), straws[1]);
      core.scale.set(1.35, 1, 0.62);
      core.rotation.x = Math.PI / 2;
      core.position.z = -1.90;
      g.add(core);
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
        b.position.set(0, spread * 0.5, -len / 2);
        b.rotation.x = Math.PI / 2 - Math.atan2(spread, len);
        grp.add(b);
        g.add(grp);
      };
      for (let i = 0; i < 26; i++) bristle((i / 26) * Math.PI * 2 + rnd() * 0.2, 0.145 + rnd() * 0.06, 0.34 + rnd() * 0.07, straws[i % 4]!);
      for (let i = 0; i < 16; i++) bristle((i / 16) * Math.PI * 2 + 0.19 + rnd() * 0.2, 0.085 + rnd() * 0.04, 0.33 + rnd() * 0.06, straws[(i + 1) % 4]!);
      for (let i = 0; i < 8; i++) bristle((i / 8) * Math.PI * 2 + rnd() * 0.3, 0.035 + rnd() * 0.02, 0.31 + rnd() * 0.05, straws[(i + 2) % 4]!);
      g.add(seg(0.043, 0.075, -1.745, std("#8a5a33", { emissive: new THREE.Color("#000000"), roughness: 0.8 })));
      g.add(seg(0.047, 0.03, -1.79, std("#dc2626", { emissive: new THREE.Color("#dc2626"), emissiveIntensity: 0.22 })));
      g.add(seg(0.044, 0.016, -1.715, std("#f5c542", { metalness: 1, roughness: 0.25, emissive: new THREE.Color("#000000") })));
      break;
    }
    case "rocketship": {
      // Taco Foguete Espacial (Versão 2.74): corpo branco, nariz
      // vermelho, janelinha dourada, aletas azuis e chama na cauda.
      const hull = std("#f8fafc", { emissive: new THREE.Color("#38bdf8"), emissiveIntensity: 0.14, roughness: 0.22 });
      const red = std("#dc2626", { emissive: new THREE.Color("#dc2626"), emissiveIntensity: 0.2 });
      const blue = std("#2563eb", { emissive: new THREE.Color("#38bdf8"), emissiveIntensity: 0.3 });
      g.add(seg(0.071, 0.30, -1.94, hull));
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.068, 0.15, 20), red);
      nose.rotation.x = Math.PI / 2;
      nose.position.z = -1.715;
      g.add(nose);
      g.add(seg(0.075, 0.045, -1.83, red), seg(0.076, 0.03, -2.05, blue));
      const glass = std("#7dd3fc", { emissive: new THREE.Color("#38bdf8"), emissiveIntensity: 1.15, roughness: 0.08 });
      for (const sy of [1, -1]) {
        const frame = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.008, 8, 20), std("#f5c542", { metalness: 1, roughness: 0.25, emissive: new THREE.Color("#000000") }));
        frame.position.set(0, sy * 0.066, -1.90);
        frame.rotation.x = Math.PI / 2;
        const win = new THREE.Mesh(new THREE.CircleGeometry(0.031, 20), glass);
        win.position.set(0, sy * 0.067, -1.90);
        win.rotation.x = sy > 0 ? -Math.PI / 2 : Math.PI / 2;
        g.add(frame, win);
      }
      for (let i = 0; i < 4; i++) {
        const grp = new THREE.Group();
        grp.rotation.z = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const fin = new THREE.Mesh(new THREE.BoxGeometry(0.011, 0.13, 0.18), blue);
        fin.position.set(0, 0.115, -2.03);
        fin.rotation.x = 0.32;
        const finTip = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.055, 0.07), red);
        finTip.position.set(0, 0.168, -2.08);
        finTip.rotation.x = 0.32;
        grp.add(fin, finTip);
        g.add(grp);
      }
      g.add(seg(0.049, 0.07, -2.115, std("#9aa7b4", { metalness: 0.95, roughness: 0.28, emissive: new THREE.Color("#000000") })));
      const flameOuter = new THREE.Mesh(
        new THREE.ConeGeometry(0.05, 0.19, 14),
        std("#ff8c2a", { emissive: new THREE.Color("#ff8c2a"), emissiveIntensity: 1.6, transparent: true, opacity: 0.9 }),
      );
      flameOuter.rotation.x = -Math.PI / 2;
      flameOuter.position.z = -2.235;
      const flameCore = new THREE.Mesh(
        new THREE.ConeGeometry(0.026, 0.12, 12),
        std("#ffffff", { emissive: new THREE.Color("#ffffff"), emissiveIntensity: 1.8, transparent: true, opacity: 0.95 }),
      );
      flameCore.rotation.x = -Math.PI / 2;
      flameCore.position.z = -2.21;
      g.add(flameOuter, flameCore);
      break;
    }
    case "katana": {
      // Taco Katana (Versão 2.74): lâmina de aço com fio brilhante,
      // tsuba dourada, cabo enrolado em vermelho e borla dourada.
      const steel = std("#e8eef4", { metalness: 0.95, roughness: 0.12, emissive: new THREE.Color("#e2e8f0"), emissiveIntensity: 0.32 });
      const gold = std("#f5c542", { metalness: 1, roughness: 0.22, emissive: new THREE.Color("#f5c542"), emissiveIntensity: 0.3 });
      const wrapRed = std("#991b1b", { emissive: new THREE.Color("#000000"), roughness: 0.62 });
      g.add(seg(0.0415, 0.13, -1.705, wrapRed));
      for (let i = 0; i < 4; i++) {
        const dia = new THREE.Mesh(new THREE.OctahedronGeometry(0.011), gold);
        dia.scale.set(1, 0.45, 1.4);
        dia.position.set(0, 0.041, -1.67 - i * 0.028);
        g.add(dia);
      }
      g.add(seg(0.088, 0.016, -1.785, gold));
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.008, 8, 28), gold);
      ring.position.z = -1.785;
      g.add(ring);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const boss = new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), gold);
        boss.position.set(Math.cos(a) * 0.064, Math.sin(a) * 0.064, -1.796);
        g.add(boss);
      }
      const blade = new THREE.Mesh(new THREE.ConeGeometry(0.043, 0.42, 4), steel);
      blade.scale.set(1, 1, 0.16);
      blade.rotation.x = -Math.PI / 2;
      blade.rotation.y = Math.PI / 4;
      blade.position.z = -2.003;
      g.add(blade);
      const edge = new THREE.Mesh(
        new THREE.BoxGeometry(0.005, 0.004, 0.38),
        std("#ffffff", { metalness: 0.9, roughness: 0.08, emissive: new THREE.Color("#ffffff"), emissiveIntensity: 0.85 }),
      );
      edge.position.set(0.034, 0, -1.993);
      edge.rotation.y = 0.055;
      g.add(edge);
      const tassel = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.07, 12), gold);
      tassel.rotation.x = Math.PI;
      tassel.position.set(0.043, -0.115, -1.68);
      g.add(tassel);
      break;
    }

    case "prism": {
      // o cristal facetado da ponta usa o brilho do próprio item: ciano
      // no Taco de Cristal, violeta no Taco Prisma — a cor era fixa em
      // ciano aqui, e os dois tacos ficavam idênticos no preview
      const tint = new THREE.Color(glowColor).lerp(new THREE.Color("#ffffff"), 0.45);
      const prism = std("#" + tint.getHexString(), {
        roughness: 0.08,
        transparent: true,
        opacity: 0.92,
        emissive: new THREE.Color(glowColor),
        emissiveIntensity: 0.8,
      });
      g.add(seg(0.037, 0.035, -1.72, std("#f5c542", { metalness: 1, roughness: 0.25, emissive: new THREE.Color("#000000") })));
      if (design === "prism-art") {
        // Taco Prisma: prisma triangular longo (formato próprio,
        // diferente do octaedro do Cristal — pente fino B-V6)
        const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.3, 3), prism);
        bar.rotation.x = Math.PI / 2;
        bar.rotation.y = Math.PI / 6;
        bar.position.z = -1.89;
        const capEnd = new THREE.Mesh(new THREE.ConeGeometry(0.052, 0.09, 3), prism);
        capEnd.rotation.x = -Math.PI / 2;
        capEnd.rotation.y = Math.PI / 6;
        capEnd.position.z = -2.085;
        g.add(bar, capEnd);
        for (const [sx, tint] of [[-1, "#22d3ee"], [1, "#f472b6"]] as const) {
          const shard = new THREE.Mesh(
            new THREE.OctahedronGeometry(0.024),
            std(tint, { emissive: new THREE.Color(tint), emissiveIntensity: 0.9, transparent: true, opacity: 0.92 }),
          );
          shard.scale.set(0.8, 0.8, 1.6);
          shard.position.set(sx * 0.062, sx * 0.02, -1.8);
          g.add(shard);
        }
        break;
      }
      const big = new THREE.Mesh(new THREE.OctahedronGeometry(0.062), prism);
      big.scale.set(0.85, 0.85, 1.6);
      big.position.z = -1.85;
      g.add(big);
      for (const sx of [-1, 1]) {
        const small = new THREE.Mesh(new THREE.OctahedronGeometry(0.026), prism);
        small.scale.set(0.8, 0.8, 1.5);
        small.position.set(sx * 0.055, sx * 0.018, -1.78);
        g.add(small);
      }
      break;
    }
    // ---- Coleção Elemental: one butt-end emblem per element, in the
    // skin's own glow colour (the same emblems the match builds) ----
    case "inferno": {
      const lava = std("#ff5a00", { emissive: new THREE.Color("#ff5a00"), emissiveIntensity: 1.5, roughness: 0.25 });
      g.add(seg(0.036, 0.05, -1.74, std("#1c0a05", { metalness: 0.6 })));
      for (const [x, len] of [[-0.045, 0.2], [0, 0.3], [0.045, 0.2]] as const) {
        const f = backCone(0.026, len, -1.78 - len / 2, lava);
        f.position.x = x;
        g.add(f);
      }
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.032), std("#ef4444", { emissive: new THREE.Color("#ef4444"), emissiveIntensity: 1.4 }));
      gem.scale.set(0.8, 0.8, 1.4);
      gem.position.z = -1.8;
      g.add(gem);
      break;
    }
    case "frostbite": {
      const iceB = std("#7dd3fc", { roughness: 0.1, transparent: true, opacity: 0.9, emissive: new THREE.Color("#38bdf8"), emissiveIntensity: 1.0 });
      g.add(seg(0.037, 0.04, -1.73, iceB));
      const shard = (x: number, y: number, len: number, dx: number, dy: number) => {
        const grp = new THREE.Group();
        grp.position.set(x, y, -1.75);
        grp.rotation.set(dy, 0, dx);
        grp.add(backCone(0.02, len, -len / 2, iceB));
        g.add(grp);
      };
      shard(0, 0, 0.34, 0, 0);
      shard(0.04, 0.02, 0.24, -0.45, 0.3);
      shard(-0.04, 0.02, 0.24, 0.45, 0.3);
      shard(0.02, -0.04, 0.18, -0.3, -0.45);
      shard(-0.02, -0.04, 0.18, 0.3, -0.45);
      break;
    }
    case "thunder": {
      const bolt = std("#facc15", { emissive: new THREE.Color("#facc15"), emissiveIntensity: 1.6, metalness: 0.4, roughness: 0.25 });
      g.add(seg(0.036, 0.05, -1.74, std("#111827", { metalness: 0.7 })));
      // zig-zag lightning bolt built from tilted boxes running back
      let bx = 0.028;
      for (let i = 0; i < 4; i++) {
        const segB = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, 0.11), bolt);
        segB.position.set(bx, 0, -1.82 - i * 0.095);
        segB.rotation.y = i % 2 === 0 ? 0.65 : -0.65;
        bx = i % 2 === 0 ? -0.028 : 0.028;
        g.add(segB);
      }
      const tipB = backCone(0.016, 0.09, -2.24, bolt);
      g.add(tipB);
      break;
    }
    case "phantom": {
      const ghost = std("#c084fc", { emissive: new THREE.Color("#a855f7"), emissiveIntensity: 1.5, roughness: 0.2, transparent: true, opacity: 0.94 });
      g.add(seg(0.035, 0.05, -1.74, std("#17082e", { metalness: 0.6 })));
      const orb = new THREE.Mesh(new THREE.OctahedronGeometry(0.05), ghost);
      orb.scale.set(0.85, 0.85, 1.5);
      orb.position.z = -1.93;
      const ringP = new THREE.Mesh(new THREE.TorusGeometry(0.075, 0.009, 8, 24), ghost);
      ringP.position.z = -1.93;
      ringP.rotation.x = 0.7;
      g.add(orb, ringP);
      break;
    }
    case "dragonking": {
      const emer = std("#d97706", { metalness: 0.65, emissive: new THREE.Color("#10b981"), emissiveIntensity: 0.55 });
      g.add(seg(0.039, 0.07, -1.75, emer));
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.062, 16, 12), emer);
      head.scale.set(0.92, 0.82, 1.35);
      head.position.z = -1.85;
      g.add(head, backCone(0.042, 0.11, -1.96, emer));
      for (const sx of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.013, 0.11, 8), emer);
        horn.position.set(sx * 0.036, 0.045, -1.83);
        horn.rotation.set(-0.9, 0, sx * -0.5);
        g.add(horn);
      }
      break;
    }
    case "phoenix": {
      const feather = std("#ef4444", { emissive: new THREE.Color("#f59e0b"), emissiveIntensity: 0.9, roughness: 0.3 });
      const goldF = std("#f59e0b", { metalness: 0.7, emissive: new THREE.Color("#ef4444"), emissiveIntensity: 0.6 });
      g.add(seg(0.037, 0.05, -1.74, goldF));
      for (const [x, tilt, len] of [[-0.055, 0.55, 0.24], [0, 0, 0.32], [0.055, -0.55, 0.24]] as const) {
        const grp = new THREE.Group();
        grp.position.set(x, 0, -1.76);
        grp.rotation.z = tilt;
        const f = backCone(0.024, len, -len / 2, feather);
        f.scale.set(0.55, 1, 1);
        grp.add(f);
        g.add(grp);
      }
      break;
    }
    case "divine": {
      const holy = std("#fefce8", { emissive: new THREE.Color("#fde68a"), emissiveIntensity: 1.1, roughness: 0.2 });
      const goldH = std("#f5c542", { metalness: 1, roughness: 0.2, emissive: new THREE.Color("#fde68a"), emissiveIntensity: 0.5 });
      g.add(seg(0.036, 0.05, -1.74, goldH));
      const halo = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.01, 8, 28), goldH);
      halo.position.z = -1.86;
      const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.042), holy);
      star.scale.set(0.7, 0.7, 1.5);
      star.position.z = -1.98;
      g.add(halo, star);
      break;
    }
    case "venom": {
      const tox = std("#84cc16", { emissive: new THREE.Color("#84cc16"), emissiveIntensity: 1.0, roughness: 0.3 });
      g.add(seg(0.037, 0.05, -1.74, std("#052e16", { metalness: 0.4 })));
      const skull = new THREE.Mesh(new THREE.SphereGeometry(0.055, 16, 12), tox);
      skull.scale.set(0.95, 1, 1.15);
      skull.position.z = -1.86;
      g.add(skull);
      for (const sx of [-1, 1]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), std("#052e16", { emissive: new THREE.Color("#052e16"), emissiveIntensity: 0 }));
        eye.position.set(sx * 0.024, 0.012, -1.905);
        const fang = backCone(0.008, 0.045, -1.93, std("#f8fafc", {}));
        fang.position.x = sx * 0.02;
        fang.position.y = -0.032;
        g.add(eye, fang);
      }
      break;
    }
    case "bloodmoon": {
      const moon = std("#dc2626", { emissive: new THREE.Color("#dc2626"), emissiveIntensity: 1.3, roughness: 0.25 });
      g.add(seg(0.036, 0.05, -1.74, std("#1c0505", { metalness: 0.6 })));
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.058, 18, 14), moon);
      ball.position.z = -1.9;
      const cres = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.009, 8, 24, Math.PI * 1.35), std("#450a0a", { metalness: 0.5 }));
      cres.position.z = -1.9;
      cres.rotation.z = 0.8;
      g.add(ball, cres);
      break;
    }
    case "arcane": {
      const arc = std("#c084fc", { emissive: new THREE.Color("#a855f7"), emissiveIntensity: 1.4, roughness: 0.2 });
      g.add(seg(0.035, 0.05, -1.74, std("#2e1065", { metalness: 0.6 })));
      const gemA = new THREE.Mesh(new THREE.OctahedronGeometry(0.048), arc);
      gemA.scale.set(0.85, 0.85, 1.45);
      gemA.position.z = -1.94;
      const r1 = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.008, 8, 26), arc);
      r1.position.z = -1.94;
      r1.rotation.x = 0.9;
      const r2 = new THREE.Mesh(new THREE.TorusGeometry(0.078, 0.008, 8, 26), arc);
      r2.position.z = -1.94;
      r2.rotation.y = 0.9;
      g.add(gemA, r1, r2);
      break;
    }
    case "ocean": {
      const sea = std("#38bdf8", { emissive: new THREE.Color("#0ea5e9"), emissiveIntensity: 1.0, roughness: 0.15, transparent: true, opacity: 0.94 });
      g.add(seg(0.036, 0.05, -1.74, std("#082f49", { metalness: 0.5 })));
      const drop = backCone(0.045, 0.24, -1.92, sea);
      const wave = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.01, 8, 26), sea);
      wave.position.z = -1.84;
      wave.rotation.x = 0.5;
      g.add(drop, wave);
      break;
    }
    case "diamond": {
      const dia = std("#e0f2fe", { roughness: 0.06, transparent: true, opacity: 0.95, emissive: new THREE.Color("#67e8f9"), emissiveIntensity: 1.0 });
      g.add(seg(0.037, 0.035, -1.72, std("#f5c542", { metalness: 1, roughness: 0.25, emissive: new THREE.Color("#000000") })));
      const bigD = new THREE.Mesh(new THREE.OctahedronGeometry(0.066), dia);
      bigD.scale.set(0.85, 0.85, 1.7);
      bigD.position.z = -1.87;
      g.add(bigD);
      for (const sx of [-1, 1]) {
        const small = new THREE.Mesh(new THREE.OctahedronGeometry(0.028), dia);
        small.scale.set(0.8, 0.8, 1.5);
        small.position.set(sx * 0.058, sx * 0.02, -1.79);
        g.add(small);
      }
      break;
    }
  }
  return g;
}

export { BallSetDots } from "./BallSetDots";

/** Reserva enquanto a foto fiel da prévia não existe (v4.4): a arte
 * real do item quando existe — nunca retângulo chapado, silhueta
 * desenhada ou outro item (era o "bugando" que o dono fotografou:
 * Mesa Azul como retângulo azul ao lado de mesas 3D inclinadas).
 * Sem arte, só o gradiente do cartão por um instante, até a foto
 * do próprio modelo ficar pronta. */
export function PreviewPlaceholder({ item }: { item: ShopItem }) {
  // v5.9: mesa aguardando a foto fiel mostra a PRÓPRIA mesa nas
  // cores reais (feltro/tabela), inclinada como a foto 3D — antes
  // mesa sem arte ficava palco vazio e mesa com arte virava
  // retângulo chapado ao lado das vizinhas 3D (print do dono).
  if (item.category === "mesas" && item.felt) {
    const pocket = "absolute h-[13%] w-[9%] rounded-full bg-black shadow-[inset_0_0_0_2px_rgba(255,255,255,0.25)]";
    return (
      <span aria-hidden className="relative flex h-full w-full items-center justify-center overflow-hidden">
        <span
          className="relative block h-[62%] w-[88%] rounded-[10px]"
          style={{
            background: item.felt,
            border: `7px solid ${item.rail ?? "#3b2a1a"}`,
            boxShadow: "0 14px 24px rgba(0,0,0,0.55), inset 0 0 0 2px rgba(255,233,168,0.35)",
            transform: "perspective(420px) rotateX(38deg) rotateZ(-14deg)",
          }}
        >
          <span className={pocket} style={{ left: "1%", top: "2%" }} />
          <span className={pocket} style={{ right: "1%", top: "2%" }} />
          <span className={pocket} style={{ left: "1%", bottom: "2%" }} />
          <span className={pocket} style={{ right: "1%", bottom: "2%" }} />
          <span className={pocket} style={{ left: "45.5%", top: "-3%" }} />
          <span className={pocket} style={{ left: "45.5%", bottom: "-3%" }} />
        </span>
      </span>
    );
  }
  const img = ITEM_IMAGES[item.id];
  if (img) {
    // v4.10: arte de reserva com borda esmaecida no gradiente do
    // cartão — sem a caixa preta retangular que aparecia rolando
    // (parecia um segundo taco fantasma atrás do 3D).
    // v5.9 (dono nos prints v5.8: "a loja continua bugada"): a arte
    // de reserva é 3:2 e o palco do cartão é retrato — com
    // object-contain ela virava uma CAIXA retangular com faixa
    // vazia em cima/embaixo, diferente dos vizinhos já fotografados.
    // Agora a mesma arte preenche o palco inteiro borrada atrás
    // (sem borda de caixa, sem segundo taco reconhecível) e a arte
    // nítida entra por cima esmaecida nas bordas: mesmo palco,
    // mesmo enquadramento dos cartões com foto fiel.
    return (
      <span aria-hidden className="relative block h-full w-full overflow-hidden">
        <img src={img} alt="" draggable={false} className="absolute inset-0 h-full w-full scale-125 object-cover opacity-70" style={{ filter: "blur(18px) saturate(1.3) brightness(0.75)" }} />
        <img src={img} alt="" loading="lazy" draggable={false} className="absolute inset-0 h-full w-full object-contain" style={{ mixBlendMode: "screen", maskImage: "radial-gradient(ellipse 88% 92% at 50% 50%, black 62%, transparent 98%)", WebkitMaskImage: "radial-gradient(ellipse 88% 92% at 50% 50%, black 62%, transparent 98%)" }} />
      </span>
    );
  }
  return <span aria-hidden className="block h-full w-full" />;
}

export function ItemPreview({
  item,
  height = 150,
  spin = true,
  onSnapshot,
  onFailed,
  onReady,
}: {
  item: ShopItem;
  height?: number;
  spin?: boolean;
  /** v4.4: recebe a foto fiel do quadro renderizado (grade da loja) */
  onSnapshot?: (dataUrl: string) => void;
  onFailed?: () => void;
  onReady?: () => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Versão 2.31: if WebGL cannot start (or the context is lost — the
  // failure the owner screenshotted as blank/broken cue images in the
  // shop), the preview degrades to a clean styled still in the item's
  // own colours instead of an empty white box.
  const [failed, setFailed] = useState(false);
  // v4.9 (auditoria): o efeito 3D depende só do VISUAL estável, não
  // do objeto item inteiro — digitar nome/descrição no Admin criava
  // objeto novo a cada tecla, o cleanup forçava perda de contexto e
  // o preview reconstruía no MESMO canvas (contexto morto = preto).
  // Visual mudou de verdade → a key do canvas muda junto (elemento
  // novo, nunca o canvas que sofreu forceContextLoss) e o estado
  // failed zera para o item novo ter chance de renderizar.
  const visualKey = previewVisualKey(item);
  const [prevVisualKey, setPrevVisualKey] = useState(visualKey);
  if (prevVisualKey !== visualKey) {
    setPrevVisualKey(visualKey);
    setFailed(false);
  }

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || failed) return;
    let raf = 0;
    let disposed = false;
    let stopLoop: () => void = () => undefined;
    let requestPreviewFrame: () => void = () => undefined;
    let previewResize: () => void = () => undefined;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        // v4.4: só quem fotografa o quadro segura o buffer
        preserveDrawingBuffer: !!onSnapshot,
      });
    } catch {
      setFailed(true);
      return;
    }
    const onContextLost = (e: Event) => {
      e.preventDefault();
      stopLoop();
      renderer.dispose();
      setFailed(true);
      onFailed?.(); // v4.4: a grade tenta de novo / usa a foto
    };
    canvas.addEventListener("webglcontextlost", onContextLost);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, PREVIEW_MAX_PIXEL_RATIO));
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 30);
    scene.add(new THREE.HemisphereLight(0xb9a7ff, 0x0a0618, 1.1));
    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(1.5, 2.5, 2);
    scene.add(key);
    const rim = new THREE.PointLight(0x8b5cf6, 8, 10, 1.8);
    rim.position.set(-2, 1, -1.5);
    scene.add(rim);

    const group = new THREE.Group();
    // enquadramento do taco (B-V1) e grupo que gira no eixo dele
    let cueFit: { sizeX: number; sizeY: number; blackanime: boolean } | null = null;
    let tableFit = false;
    let cueSpinGroup: THREE.Group | null = null;
    // Eixo longitudinal do taco (linha ponta→base) quando ele não é o
    // Y local — caso do Black Anime, montado na diagonal da arte dele.
    // O giro de vitrine é em torno DESSE eixo, com a ponta ancorada
    // (pedido do dono: "girando pela ponta pra girar certo").
    let cueSpinAxis: THREE.Vector3 | null = null;
    const previewFlames: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }> = [];
    const previewVfxUpdates: Array<(tMs: number) => void> = []; // v4.1
    // v4.4: modelos assíncronos que precisam chegar antes da foto
    let modelArrived = false;
      const asyncReady: Array<Promise<unknown>> = [whenGlbCueReady(item.id)];
    if ((item.category === "tacos" || item.category === "peles") && item.cueColors) {
      const { shaft, wrap, tip } = item.cueColors;
      const cueColors = item.cueColors;
      // sem disco de halo atrás do taco: o círculo roxo aparecia no
      // preview 3D (sempre visível nas skins estáticas, piscando nos
      // tacos que giram) e sumia nos cards de arte estática — com o
      // mesmo fundo em gradiente em todos os cards, o halo só quebrava
      // o padrão da moldura
      // Procedural cue from the item's own colours (shaft/butt/tip +
      // gold ring + 3D silhouette), the same build the non-model cues
      // use — the SAME painted surface the match cue wears (cueArt.ts),
      // so the shop preview and the in-match cue are the same object
      // (Versão 2.26).
      const buildProceduralCue = (): THREE.Group => {
        const g = new THREE.Group();
        // the SAME painted surface the match cue wears (cueArt.ts), so the
        // shop preview and the in-match cue are the same object — engraved
        // gold, flames, circuits, facets and all (Versão 2.26)
        const effDesign = effectiveCueDesign(item.cueDesign, item.cueShape);
        const shaftSurf = effDesign ? cueSurface(effDesign, "shaft", cueColors, item.cueGlow) : null;
        const buttSurf = effDesign ? cueSurface(effDesign, "butt", cueColors, item.cueGlow) : null;
        // texturas de superfície vêm de cache compartilhado: o cleanup
        // deste preview não pode descartá-las (previewLifecycle)
        for (const surf of [shaftSurf, buttSurf]) {
          if (surf?.map) surf.map.userData.ggShared = true;
          if (surf?.emissiveMap) surf.emissiveMap.userData.ggShared = true;
        }
        const shaftMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.085, 0.115, 2.5, 16),
          new THREE.MeshPhysicalMaterial({
            color: shaftSurf ? 0xffffff : shaft,
            map: shaftSurf?.map,
            emissiveMap: shaftSurf?.emissiveMap ?? undefined,
            emissive: new THREE.Color(shaftSurf ? shaftSurf.emissiveColor : (item.cueGlow ?? shaft)),
            emissiveIntensity: shaftSurf ? shaftSurf.finish.emissiveIntensity * 1.4 : item.cueGlow ? 0.6 : 0.1,
            metalness: shaftSurf ? shaftSurf.finish.metalness : 0,
            transparent: shaftSurf ? (shaftSurf.finish.transparent ?? false) : false,
            opacity: shaftSurf ? (shaftSurf.finish.opacity ?? 1) : 1,
            roughness: shaftSurf ? shaftSurf.finish.roughness : 0.3,
            clearcoat: 0.7,
          }),
        );
        shaftMesh.position.y = 0.55;
        const buttMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.115, 0.15, 1.5, 16),
          new THREE.MeshPhysicalMaterial({
            color: buttSurf ? 0xffffff : wrap,
            map: buttSurf?.map,
            emissiveMap: buttSurf?.emissiveMap ?? undefined,
            emissive: new THREE.Color(buttSurf ? buttSurf.emissiveColor : (item.cueGlow ?? wrap)),
            emissiveIntensity: buttSurf ? buttSurf.finish.emissiveIntensity * 1.15 : item.cueGlow ? 0.4 : 0.08,
            metalness: buttSurf ? buttSurf.finish.metalness : 0,
            transparent: buttSurf ? (buttSurf.finish.transparent ?? false) : false,
            opacity: buttSurf ? (buttSurf.finish.opacity ?? 1) : 1,
            roughness: buttSurf ? buttSurf.finish.roughness : 0.45,
            clearcoat: 0.4,
          }),
        );
        buttMesh.position.y = -1.45;
        const tipMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.085, 0.085, 0.07, 12),
          new THREE.MeshStandardMaterial({ color: tip, roughness: 0.7 }),
        );
        tipMesh.position.y = 1.83;
        const ring = new THREE.Mesh(
          new THREE.CylinderGeometry(0.118, 0.118, 0.08, 16),
          new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.25, metalness: 1 }),
        );
        ring.position.y = -0.72;
        g.add(shaftMesh, buttMesh, tipMesh, ring);
        if (item.cueShape && item.cueShape !== "skullbat" && item.cueShape !== "gohanstaff" && item.cueShape !== "blackanime" && item.cueShape !== "fragmento") {
          // skins with a 3D silhouette get it in the preview too, rebuilt
          // in the match cue's local frame (tip at the origin, butt
          // toward -z) and mapped onto this vertical cue: rotated so -z
          // points down and scaled by the length ratio between the builds
          const holder = new THREE.Group();
          holder.add(buildPreviewShape(item.cueShape, item.cueGlow, effDesign));
          holder.rotation.x = -Math.PI / 2;
          holder.scale.setScalar(2.36);
          holder.position.y = 1.83;
          g.add(holder);
        }
        if (!item.cueShape && effDesign === "christmas-art") {
          // Taco Noel: gorro na base também no preview (B-A3/B-V6)
          const holder = new THREE.Group();
          const hat = new THREE.Group();
          const red = new THREE.MeshPhysicalMaterial({
            color: 0xdc2626, roughness: 0.45, clearcoat: 0.5,
            emissive: new THREE.Color(0xdc2626), emissiveIntensity: 0.25,
          });
          const fur = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.85 });
          const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.058, 0.045, 16), fur);
          brim.rotation.x = Math.PI / 2;
          brim.position.z = -1.745;
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.056, 0.24, 18), red);
          cone.rotation.x = -Math.PI / 2 + 0.38;
          cone.position.set(0.035, 0.02, -1.87);
          const pompom = new THREE.Mesh(new THREE.SphereGeometry(0.033, 14, 11), fur);
          pompom.position.set(0.085, 0.055, -1.96);
          hat.add(brim, cone, pompom);
          holder.add(hat);
          holder.rotation.x = -Math.PI / 2;
          holder.scale.setScalar(2.36);
          holder.position.y = 1.83;
          g.add(holder);
        }
        return g;
      };
      // Pente fino B-V1/B-V3: conteúdo num grupo próprio para girar
      // no EIXO do taco (a diagonal fica, ponta+base sempre no
      // quadro) — só taco da aba Tacos gira; skin/mesa/modelo parados.
      const spinGroup = new THREE.Group();
      cueSpinGroup = spinGroup;
      group.add(spinGroup);
      if (item.cueShape === "fragmento") {
        // v3.2: taco de fragmentos — arte aprovada girando na
        // diagonal (ponta no alto à direita), mesmo padrão do
        // Black Anime, giro de 2,6s no eixo do taco.
        const built = buildFragmentCue(item.id, makeFlameTexture(), { preview: true });
        if (built) {
          const holder = new THREE.Group();
          const wingDir = new THREE.Vector3(-Math.cos(SHOP_CUE_ANGLE_RAD), Math.sin(SHOP_CUE_ANGLE_RAD), 0).normalize();
          const tipDir = new THREE.Vector3(Math.sin(SHOP_CUE_ANGLE_RAD), Math.cos(SHOP_CUE_ANGLE_RAD), 0).normalize();
          cueSpinAxis = tipDir.clone();
          const normal = new THREE.Vector3().crossVectors(tipDir, wingDir).normalize();
          if (normal.z < 0) normal.negate();
          const basis = new THREE.Matrix4().makeBasis(wingDir, normal, tipDir);
          holder.quaternion.setFromRotationMatrix(basis);
          holder.scale.setScalar(2.5);
          holder.position.copy(tipDir.clone().multiplyScalar(0.92 * 2.5));
          holder.add(built.group);
          spinGroup.add(holder);
          previewFlames.push(...built.flames);
          if (built.update) previewVfxUpdates.push(built.update);
        } else {
          spinGroup.add(buildProceduralCue());
        }
      } else if (item.cueShape === "blackanime") {
        // Versão 2.75: o Black Anime usa a TEXTURA que o dono mandou
        // (blackAnimeCue.ts) — o mesmo taco da partida, na diagonal da
        // arte dele (ponta no alto à direita, asa para cima, trevo da
        // ponteira embaixo), girando como todo taco da aba Tacos.
        // Fogo discreto, só um toque na asa e na ponteira.
        const built = buildBlackAnimeCue(makeFlameTexture(), { preview: true });
        const holder = new THREE.Group();
        const wingDir = new THREE.Vector3(-Math.cos(SHOP_CUE_ANGLE_RAD), Math.sin(SHOP_CUE_ANGLE_RAD), 0).normalize();
        const tipDir = new THREE.Vector3(Math.sin(SHOP_CUE_ANGLE_RAD), Math.cos(SHOP_CUE_ANGLE_RAD), 0).normalize();
        // o giro é em torno da linha ponta→base (tipDir), não do eixo
        // vertical da tela — a ponta fica no lugar e a asa gira em
        // volta do taco, igual aos outros tacos da aba
        cueSpinAxis = tipDir.clone();
        const normal = new THREE.Vector3().crossVectors(tipDir, wingDir).normalize();
        // normal deve apontar para a câmera (+Z); se inverter, espelha
        if (normal.z < 0) normal.negate();
        const basis = new THREE.Matrix4().makeBasis(wingDir, normal, tipDir);
        holder.quaternion.setFromRotationMatrix(basis);
        holder.scale.setScalar(2.5);
        // centro do taco (z local -0,92) no centro do card
        holder.position.copy(tipDir.clone().multiplyScalar(0.92 * 2.5));
        holder.add(built.group);
        spinGroup.add(holder);
        previewFlames.push(...built.flames);
        const baVfx = buildCueVfx(item.id, true);
        if (baVfx) { built.group.add(baVfx.group); previewFlames.push(...baVfx.flames); previewVfxUpdates.push(baVfx.update); }
        const warm = new THREE.PointLight(0xff5a00, 1.6, 5, 1.8);
        warm.position.set(0, 0.6, 1.4);
        group.add(warm);
      } else if (item.cueShape === "skullbat" || item.cueShape === "gohanstaff") {
        // Model cues (Versão 2.29/2.30): the preview shows the owner's
        // REAL 3D model, the same skull baseball bat / Gohan staff that
        // enters the match, standing upright with the emblem facing the
        // camera. Static, like every skin: skins never spin (the shop
        // cards show his flat image; this 3D still is only the fallback
        // preview and the Admin's). The staff is longer than the bat,
        // so it scales down to the same span.
        // Versão 2.56: the procedural cue below is the IMMEDIATE
        // stand-in — before, the holder started empty and the canvas
        // stayed blank until (or unless) the GLB arrived, which is the
        // empty "Taco Usado" the owner screenshotted. The GLB load
        // could never even start: the CSP blocked the Meshopt WASM
        // decoder (fixed in client/index.html with 'wasm-unsafe-eval').
        // When the model arrives it replaces the stand-in; if it fails,
        // the stand-in stays — the preview is never blank.
        // v4.11: na GRADE (onSnapshot) nada de taco procedural de
        // reserva — ele aparecia fino/azul e depois "trocava" para o
        // cajado do Gohan quando o GLB chegava (taco bugado do dono).
        // A arte do item fica atrás até o modelo real entrar.
        const fallback = onSnapshot ? null : buildProceduralCue();
        if (fallback) spinGroup.add(fallback);
        const holder = new THREE.Group();
        // v3.4 (pente fino da loja): o modelo entra no MESMO quadro
        // dos outros tacos — eixo longitudinal no Y local (base
        // embaixo, ponta em cima, emblema para a câmera), para o
        // giro no eixo e a diagonal padrão valerem igual. Antes a
        // ordem de Euler deixava a base para cima (Gohan virado ao
        // contrário dos demais) e o modelo, com comprimento natural
        // ~1,8 contra ~4,0 do procedural, aparecia com metade do
        // tamanho no cartão.
        holder.quaternion
          .setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI)
          .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
        spinGroup.add(holder);
        asyncReady.push(loadModel(item.cueShape).then((root) => {
          if (disposed || !root) return;
          markSharedResources(root); // GLB em cache: não descartar
          const box = new THREE.Box3().setFromObject(root);
          const size = box.getSize(new THREE.Vector3());
          const center = box.getCenter(new THREE.Vector3());
          const length = Math.max(size.z, size.y, size.x, 0.001);
          const width = Math.max(Math.min(size.x, size.y), 0.001);
          // v4.11: teto de largura — o cajado do Gohan tem base larga
          // e, escalando só pelo comprimento, virava um tronco com a
          // ponta cortada no cartão. Comprimento um pouco menor e
          // largura máxima padronizada com os demais tacos.
          const scale = Math.min(3.3 / length, 0.42 / width);
          root.scale.setScalar(scale);
          // centro do modelo no centro do cartão: o deslocamento é
          // aplicado no espaço do holder (eixo já orientado acima)
          const offset = center.clone().multiplyScalar(scale).applyQuaternion(holder.quaternion);
          holder.position.copy(offset.negate());
          if (fallback) spinGroup.remove(fallback);
          holder.add(root);
          modelArrived = true;
          // v4.11: o centro/enquadramento vinham do taco de reserva;
          // com o modelo real no lugar, recentra no zero e reenquadra
          // pela caixa real (ponta e base inteiras no cartão).
          spinGroup.position.set(0, 0, 0);
          cueFit = { sizeX: Math.max(width * scale, 0.3), sizeY: Math.max(length * scale, 0.3), blackanime: false };
          previewResize();
          requestPreviewFrame();
        })); 
      } else {
        spinGroup.add(buildProceduralCue());
      }
      // v4.1: VFX do dono nos demais tacos/skins da loja (quadro
      // vertical do procedural: -Z local vira para baixo)
      if (item.cueShape !== "fragmento" && item.cueShape !== "blackanime") {
        const vfx = buildCueVfx(item.id, true);
        if (vfx) {
          const holder = new THREE.Group();
          holder.add(vfx.group);
          holder.rotation.x = -Math.PI / 2;
          holder.scale.setScalar(2.36);
          holder.position.y = 1.83;
          spinGroup.add(holder);
          previewFlames.push(...vfx.flames);
          previewVfxUpdates.push(vfx.update);
        }
      }
      // Pente fino B-V1: taco MAIOR e em diagonal ocupando o card
      // largo, ponta+base dentro do quadro. O enquadramento vem da
      // bounding box real do taco montado e do aspecto do card
      // (fitCue no resize) — nada de palito fino no centro com a
      // base cortada. Brilho suave atrás para Aurora/Gelo/Prisma
      // não sumirem no fundo escuro.
      if (item.cueGlow) {
        const glowCanvas = document.createElement("canvas");
        glowCanvas.width = 128;
        glowCanvas.height = 128;
        const gg = glowCanvas.getContext("2d")!;
        const grad = gg.createRadialGradient(64, 64, 4, 64, 64, 64);
        grad.addColorStop(0, "rgba(255,255,255,0.85)");
        grad.addColorStop(0.5, "rgba(255,255,255,0.28)");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        gg.fillStyle = grad;
        gg.fillRect(0, 0, 128, 128);
        const glowTex = new THREE.CanvasTexture(glowCanvas);
        const glowSprite = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowTex,
            color: new THREE.Color(item.cueGlow),
            transparent: true,
            opacity: 0.32,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
        );
        glowSprite.scale.set(4.6, 2.4, 1);
        glowSprite.position.z = -0.7;
        scene.add(glowSprite);
      }
      const bbox = new THREE.Box3().setFromObject(spinGroup);
      const center = bbox.getCenter(new THREE.Vector3());
      const size = bbox.getSize(new THREE.Vector3());
      // centra o taco no quadro (o giro no eixo continua no centro)
      spinGroup.position.set(-center.x, -center.y, -center.z);
      // v3.4: arte plana enquadra pelo padrão (sem a aura encolher
      // o taco); os demais pela bounding box real.
      const flatArt = item.cueShape === "blackanime" || item.cueShape === "fragmento";
      cueFit = flatArt
        ? { sizeX: FLAT_ART_CUE_FIT.sizeX, sizeY: FLAT_ART_CUE_FIT.sizeY, blackanime: true }
        : { sizeX: Math.max(size.x, 0.3), sizeY: Math.max(size.y, 0.3), blackanime: false };
      camera.position.set(0, 0, 4.9);
    } else if (item.modelKey) {
      // Moldura Dragon de Diamantes / Medalha Super Saiyajin (pente fino
      // B-A5): arte própria IMEDIATA (anel de gemas / medalha
      // desenhados em 3D) e o GLB do dono por cima quando carrega,
      // enquadrado pela bounding box — antes o modelo nunca aparecia
      // e o detalhe era só texto. Parado, como skin (B-V3).
      const fallback = new THREE.Group();
      if (item.modelKey === "gemframe") {
        const gold = new THREE.MeshPhysicalMaterial({
          color: 0xf5c542, metalness: 1, roughness: 0.25,
          emissive: new THREE.Color(0xf5c542), emissiveIntensity: 0.25,
        });
        const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.11, 14, 48), gold);
        fallback.add(ringMesh);
        const gemColors = [0x38bdf8, 0x2563eb, 0x7dd3fc, 0x1d4ed8];
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const big = i % 3 === 0;
          const gem = new THREE.Mesh(
            new THREE.OctahedronGeometry(big ? 0.19 : 0.14),
            new THREE.MeshPhysicalMaterial({
              color: gemColors[i % gemColors.length],
              roughness: 0.1, metalness: 0.2, clearcoat: 1,
              emissive: new THREE.Color(gemColors[i % gemColors.length]),
              emissiveIntensity: 0.85,
            }),
          );
          gem.scale.set(0.8, 1.25, 0.55);
          gem.position.set(Math.cos(a) * 1.05, Math.sin(a) * 1.05, 0.1);
          gem.rotation.z = a + Math.PI / 2;
          fallback.add(gem);
        }
      } else {
        const gold = new THREE.MeshPhysicalMaterial({
          color: 0xf5c542, metalness: 1, roughness: 0.22,
          emissive: new THREE.Color(0xf5c542), emissiveIntensity: 0.3,
        });
        const blue = new THREE.MeshPhysicalMaterial({
          color: 0x2563eb, roughness: 0.35, clearcoat: 0.7,
          emissive: new THREE.Color(0x38bdf8), emissiveIntensity: 0.35,
        });
        const ribbonL = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.85, 0.06), blue);
        ribbonL.position.set(-0.3, 1.15, -0.05);
        ribbonL.rotation.z = 0.32;
        const ribbonR = ribbonL.clone();
        ribbonR.position.x = 0.3;
        ribbonR.rotation.z = -0.32;
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.95, 0.14, 40), gold);
        disc.rotation.x = Math.PI / 2;
        const inner = new THREE.Mesh(
          new THREE.CylinderGeometry(0.78, 0.78, 0.16, 40),
          new THREE.MeshPhysicalMaterial({
            color: 0x1e3a8a, roughness: 0.3, clearcoat: 0.8,
            emissive: new THREE.Color(0x38bdf8), emissiveIntensity: 0.3,
          }),
        );
        inner.rotation.x = Math.PI / 2;
        inner.position.z = 0.02;
        fallback.add(ribbonL, ribbonR, disc, inner);
        // cabelo espetado dourado do Super Saiyajin
        const hair = new THREE.MeshPhysicalMaterial({
          color: 0xfacc15, roughness: 0.35,
          emissive: new THREE.Color(0xfacc15), emissiveIntensity: 0.55,
        });
        for (const [hx, hh, tilt] of [[-0.42, 0.55, -0.5], [-0.2, 0.78, -0.22], [0.02, 0.9, 0], [0.24, 0.78, 0.22], [0.44, 0.55, 0.5]] as const) {
          const spike = new THREE.Mesh(new THREE.ConeGeometry(0.16, hh, 10), hair);
          spike.position.set(hx, 0.28 + hh / 2, 0.16);
          spike.rotation.z = tilt;
          fallback.add(spike);
        }
        const face = new THREE.Mesh(
          new THREE.SphereGeometry(0.34, 20, 16),
          new THREE.MeshStandardMaterial({ color: 0xf2c49b, roughness: 0.6 }),
        );
        face.scale.set(0.92, 1.05, 0.55);
        face.position.set(0, -0.08, 0.14);
        fallback.add(face);
      }
      group.add(fallback);
      const holder = new THREE.Group();
      group.add(holder);
      const modelKey = item.modelKey;
      asyncReady.push(loadModel(modelKey).then((root) => {
        if (disposed || !root) return;
        // enquadra o GLB pela bounding box (peça chata de frente)
        const box = new THREE.Box3().setFromObject(root);
        const size = box.getSize(new THREE.Vector3());
        const center = box.getCenter(new THREE.Vector3());
        const scale = 2.5 / Math.max(size.x, size.y, 0.001);
        root.scale.setScalar(scale);
        root.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
        markSharedResources(root); // GLB em cache: não descartar
        holder.add(root);
        group.remove(fallback);
        requestPreviewFrame();
      }));
      group.rotation.y = 0.28;
      camera.position.set(0, 0, 3.6);
    } else if (item.category === "mesas" && item.felt) {
      // same materials as the real table: woven felt with the GG watermark
      // and grained, lacquered wood rails
      const feltMat = new THREE.MeshStandardMaterial({ map: makeFeltTexture(item.felt, feltPatternOf(item)), roughness: 0.95 });
      const railMat = new THREE.MeshPhysicalMaterial({
        map: makeWoodTexture(item.rail ?? "#7a4a21"),
        roughness: 0.35,
        clearcoat: 0.7,
      });
      const cushionMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(item.felt).multiplyScalar(0.8),
        roughness: 0.95,
      });
      const chromeMat = new THREE.MeshStandardMaterial({ color: 0x7d848c, roughness: 0.5, metalness: 0.55 });
      const accent = TABLE_ACCENT[feltPatternOf(item) as keyof typeof TABLE_ACCENT];
      const goldMat = accent
        ? new THREE.MeshStandardMaterial({ color: new THREE.Color(accent), emissive: new THREE.Color(accent), emissiveIntensity: 0.85, roughness: 0.3 })
        : new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.28, metalness: 1 });
      const bed = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.09, 1.36), feltMat);
      const railT = new THREE.Mesh(new THREE.BoxGeometry(2.78, 0.13, 0.14), railMat);
      railT.position.set(0, 0.02, -0.75);
      const railB = railT.clone();
      railB.position.z = 0.75;
      const railL = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.13, 1.36), railMat);
      railL.position.set(-1.32, 0.02, 0);
      const railR = railL.clone();
      railR.position.x = 1.32;
      // cushion strips along the inner edges of the rails
      const cushT = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.05, 0.05), cushionMat);
      cushT.position.set(0, 0.01, -0.655);
      const cushB = cushT.clone();
      cushB.position.z = 0.655;
      const cushL = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.26), cushionMat);
      cushL.position.set(-1.225, 0.01, 0);
      const cushR = cushL.clone();
      cushR.position.x = 1.225;
      // gold pinstripe on the long rails
      const trimT = new THREE.Mesh(new THREE.BoxGeometry(2.78, 0.012, 0.02), goldMat);
      trimT.position.set(0, 0.088, -0.81);
      const trimB = trimT.clone();
      trimB.position.z = 0.81;
      group.add(railT, railB, railL, railR, cushT, cushB, cushL, cushR, trimT, trimB, bed);
      // six pockets with chrome rims
      const holeMat = new THREE.MeshBasicMaterial({ color: 0x020204 });
      for (const [px, pz] of [[-1.25, -0.68], [1.25, -0.68], [-1.25, 0.68], [1.25, 0.68], [0, -0.68], [0, 0.68]] as const) {
        const hole = new THREE.Mesh(new THREE.CircleGeometry(0.082, 28), holeMat);
        hole.rotation.x = -Math.PI / 2;
        hole.position.set(px, 0.03, pz);
        const wall = new THREE.Mesh(
          new THREE.CylinderGeometry(0.082, 0.068, 0.04, 28, 1, true),
          new THREE.MeshStandardMaterial({ color: 0x120b06, roughness: 0.95, side: THREE.BackSide }),
        );
        wall.position.set(px, 0.045, pz);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.084, 0.005, 10, 32), chromeMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(px, 0.066, pz);
        group.add(hole, wall, rim);
      }
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.3, 1.5),
        new THREE.MeshStandardMaterial({ color: 0x1a0f2e, roughness: 0.6 }),
      );
      body.position.y = -0.22;
      group.add(body);
      // Pente fino B-V3: mesa PARADA (só taco da aba Tacos gira) em
      // ângulo de três quartos, INTEIRA no quadro — antes girava e o
      // preview cortava a parte de baixo.
      group.rotation.set(0.42, -0.38, 0);
      tableFit = true; // escala pelo aspecto do card no resize (inteira, sem sobrar)
      camera.position.set(0, 2.35, 3.65);
      camera.lookAt(0, -0.05, 0);
    }
    scene.add(group);

    const parent = canvas.parentElement;
    const resize = () => {
      const w = parent?.clientWidth || 300;
      renderer.setSize(w, height, false);
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
      if (cueFit) {
        // diagonal conforme o formato do card: card largo = taco
        // deitado em diagonal ocupando a largura; card estreito =
        // mais em pé. Ponta+base sempre dentro (bbox real).
        const aspect = camera.aspect;
        // v3.1: diagonal padronizada — ponta no alto à DIREITA e
        // base embaixo à esquerda para todo taco/skin 3D, igual às
        // artes estáticas das skins (antes o procedural apontava
        // para a esquerda e o Black Anime para a direita).
        // v3.4: mesmo ângulo em todo cartão/tela (a arte plana já
        // nasce nesse ângulo no holder; o procedural gira até ele).
        const theta = cueFit.blackanime ? 0 : SHOP_CUE_ANGLE_RAD;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);
        const projW = cueFit.sizeX * cos + cueFit.sizeY * sin;
        const projH = cueFit.sizeY * cos + cueFit.sizeX * sin;
        const visibleH = 2 * 4.9 * Math.tan((19 * Math.PI) / 180);
        const visibleW = visibleH * aspect;
        const scale = Math.min(visibleW / projW, visibleH / projH) * 0.98;
        group.scale.setScalar(scale);
        group.rotation.z = -theta;
      }
      if (tableFit) {
        // mesa inteira no quadro em qualquer card (2 colunas ou
        // detalhe largo), parada em três quartos (B-V3)
        const visibleH = 2 * 4.35 * Math.tan((19 * Math.PI) / 180);
        const visibleW = visibleH * camera.aspect;
        group.scale.setScalar(Math.min(visibleW / 3.19, visibleH / 1.95) * 0.96);
      }
    };
    previewResize = resize;
    resize();
    // v3.0 ciclo de vida: RAF só quando o card está na tela, a aba
    // está visível E há o que animar (taco da aba Tacos girando ou
    // chamas). Skin/mesa/modelo estáticos renderizam UM quadro e
    // param — antes todo card da loja rodava RAF infinito e rolar a
    // loja criava/destruía contextos WebGL até aparecer preview branco.
    let visible = true;
    let running = false;
    const shouldAnimate = () =>
      previewShouldAnimate({
        visible,
        documentHidden: document.hidden,
        spin,
        category: item.category,
        hasFlames: previewFlames.length > 0,
        scrolling: isShopScrolling(),
      });
    // v4.2: fase acumulada (sem salto de ângulo ao pausar na
    // rolagem/retomar — era o taco "mudando" ao parar de rolar)
    const spinPhase = createSpinPhase(CUE_SPIN_PERIOD_MS);
    const flatPhase = createSpinPhase(CUE_SPIN_PERIOD_MS, FLAT_ART_SPIN_AMPLITUDE_RAD);
    let lastFrameT: number | null = null;
    const frame = (t: number) => {
      const dt = lastFrameT === null ? 0 : t - lastFrameT;
      lastFrameT = t;
      // Só taco da aba Tacos gira (regra do dono) — e gira no EIXO
      // dele, mantendo a diagonal e ponta+base no quadro (B-V1).
      // Skin, mesa e modelo de moldura ficam parados em três quartos
      // (B-V3), mesmo se a UI passar spin=true.
      const effectiveSpin = spin && item.category === "tacos";
      if (cueSpinGroup) {
        if (effectiveSpin) {
          const angle = cueSpinAxis ? flatPhase.advance(dt) : spinPhase.advance(dt);
          if (cueSpinAxis) {
            cueSpinGroup.quaternion.setFromAxisAngle(cueSpinAxis, angle);
          } else {
            cueSpinGroup.rotation.set(0, angle, 0);
          }
        } else if (cueSpinAxis) {
          cueSpinGroup.quaternion.identity();
        } else {
          cueSpinGroup.rotation.set(0, 0.55, 0);
        }
      }
      for (const u of previewVfxUpdates) u(t);
      for (const f of previewFlames) {
        const w1 = Math.sin(t / 90 * f.speed + f.phase);
        const w2 = Math.sin(t / 53 * f.speed + f.phase * 1.7);
        f.s.scale.set(f.base * 0.66 * (1 + 0.16 * w2), f.base * (1 + 0.3 * w1 + 0.1 * w2), 1);
        const fm = f.s.material as THREE.SpriteMaterial;
        fm.opacity = ((fm.userData.baseOpacity as number | undefined) ?? 0.92) * (0.82 + 0.18 * (0.5 + 0.5 * w1));
      }
      renderer.render(scene, camera);
      canvas.dataset.ggReady = "1"; // v4.10: quadro real já desenhado
      // v4.11: arte de espera só sai quando o modelo real já entrou
      // (Gohan/Venom: primeiro quadro vazio não esconde a arte)
      if (modelArrived || (item.cueShape !== "gohanstaff" && item.cueShape !== "skullbat")) onReady?.();
    };
    const loop = (t: number) => {
      if (disposed || !shouldAnimate()) {
        running = false;
        return;
      }
      raf = requestAnimationFrame(loop);
      frame(t);
    };
    const start = () => {
      if (disposed || running) return;
      if (shouldAnimate()) {
        running = true;
        raf = requestAnimationFrame(loop);
      } else if (visible && !document.hidden) {
        frame(performance.now()); // estático: um quadro e para
      }
    };
    stopLoop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };
    requestPreviewFrame = start;
    const io =
      typeof IntersectionObserver !== "undefined"
        ? new IntersectionObserver(
            (entries) => {
              for (const e of entries) visible = e.isIntersecting;
              if (visible) start();
              else stopLoop();
            },
            { rootMargin: "160px" },
          )
        : null;
    io?.observe(canvas);
    const onVisibility = () => {
      if (document.hidden) stopLoop();
      else start();
    };
    document.addEventListener("visibilitychange", onVisibility);
    // v3.4 anti-fantasma: durante a rolagem o giro pausa (quadro
    // parado rola com o cartão); retoma quando a rolagem para.
    const unsubScroll = subscribeShopScrolling((scrolling) => {
      if (scrolling) stopLoop();
      else start();
    });
    const ro =
      parent && typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            resize();
            if (visible && !shouldAnimate()) frame(performance.now());
          })
        : null;
    if (parent) ro?.observe(parent);
    start();
    // v4.4: fotografa o quadro fiel depois que modelo GLB e
    // texturas chegam — a grade mostra essa imagem e libera o
    // contexto (só taco girando mantém 3D vivo, perto da tela).
    let captureTimer: ReturnType<typeof setTimeout> | null = null;
    if (onSnapshot) {
      void Promise.allSettled(asyncReady).then(() => {
        if (disposed) return;
        const capture = () => {
          if (disposed) return;
          if (isShopScrolling()) { captureTimer = setTimeout(capture, 300); return; }
          try {
            spinPhase.reset();
            flatPhase.reset();
            lastFrameT = null;
            resize();
            frame(performance.now());
            let url = canvas.toDataURL("image/webp", 0.88);
            if (!url.startsWith("data:image/webp")) url = canvas.toDataURL("image/png");
            if (url.length > 2000) onSnapshot(url);
          } catch {
            /* foto é otimização: sem ela o 3D vivo continua */
          }
        };
        captureTimer = setTimeout(capture, 50); // v5.9: foto fiel quase imediata — menos tempo de arte de reserva na grade
      });
    }
    return () => {
      disposed = true;
      if (captureTimer) clearTimeout(captureTimer);
      stopLoop();
      io?.disconnect();
      ro?.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      unsubScroll();
      canvas.removeEventListener("webglcontextlost", onContextLost);
      // cleanup completo: geometria/material/textura próprios +
      // contexto WebGL liberado na hora (compartilhados são pulados).
      // O canvas tem key por visual/altura/spin (v4.9), então forçar
      // a perda aqui nunca envenena o próximo preview no mesmo
      // elemento — reconstrução sempre nasce em canvas novo.
      disposePreviewResources(scene);
      renderer.dispose();
      try {
        renderer.forceContextLoss();
      } catch {
        /* contexto já perdido — nada a liberar */
      }
    };
    // visualKey resume os campos visuais de item (ver acima)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visualKey, height, spin, failed]);

  if (failed) {
    return (
      <div
        style={{ height, background: "linear-gradient(160deg,#1d1145,#0d0620)" }}
        className="flex w-full items-center justify-center overflow-hidden"
        role="img"
        aria-label={tr("Pré-visualização de {name}", { name: item.name })}
      >
        <PreviewPlaceholder item={item} />
      </div>
    );
  }

  return (
    <canvas
      key={`${visualKey}-${height}-${spin ? "spin" : "still"}`}
      ref={ref}
      data-gg-live="1"
      style={{ width: "100%", height, display: "block" }}
      aria-label={tr("Pré-visualização 3D de {name}", { name: item.name })}
    />
  );
}

/** Prévia da GRADE (v4.4 — foto fiel + 3D vivo só girando):
 * o cartão mostra a FOTO do próprio modelo renderizado (mesmo
 * ângulo/enquadramento) e só taco da aba Tacos, perto da tela,
 * mantém o 3D vivo girando sobre a foto, na mesma pose inicial.
 * Antes cada cartão segurava um contexto WebGL (mesmo estático);
 * rolando, o WebView matava o mais antigo e o cartão virava
 * placeholder chapado ao lado de vizinhos 3D — o bug fotografado
 * pelo dono na v4.3. Agora contextos simultâneos são poucos
 * (semáforo + só girando visível) e nenhum cartão troca de
 * identidade ao rolar, parar ou voltar. */
export function ItemPreviewLazy({ item, height = 150, spin = true, liveSpin = false }: { item: ShopItem; height?: number; spin?: boolean; liveSpin?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [snapshot, setSnapshot] = useState<string | undefined>(undefined);
  const [retry, setRetry] = useState(0);
  const nearRef = useRef(false);
  const snapshotRef = useRef<string | undefined>(undefined);
  const slotReleaseRef = useRef<(() => void) | null>(null);
  const [hasSlot, setHasSlot] = useState(false);
  const [liveReady, setLiveReady] = useState(false);
  const [scrolling, setScrolling] = useState(isShopScrolling());
  // v4.10 (tacos fantasmas na rolagem): o canvas WebGL vivo é uma
  // camada composta à parte no WebView Android — rolando, ele atrasa
  // em relação à página e o taco aparece duplicado/deslocado sobre a
  // foto fiel do cartão. Correção: ao começar a rolar, congela o
  // quadro EXATO do taco num canvas 2D (que rola junto com a página,
  // como a foto) e esconde o WebGL; ao parar, o 3D volta na mesma
  // pose/fase do giro — sem fantasma e sem salto de ângulo.
  // v5.1 (fantasma definitivo): na GRADE não existe mais 3D vivo —
  // só a foto fiel do próprio modelo. O giro vivo fica no detalhe
  // do item (liveSpin), uma prévia só, fora da rolagem da grade.
  const spinning = liveSpin && spin && item.category === "tacos";
  const visualKey = previewVisualKey(item);
  // v4.7 (lag ao rolar): montar canvas WebGL + fotografar no meio da
  // rolagem engasgava a página. O 3D vivo só monta com a rolagem
  // parada; rolando, o cartão mostra a foto fiel (ou a arte) e rola
  // leve pelo compositor.
  useEffect(() => subscribeShopScrolling(setScrolling), []);

  // foto em cache (mesmo item/formato/visual) entra de imediato;
  // v4.9: visual mudou no catálogo → foto antiga sai e o 3D vivo
  // fotografa o desenho novo (preço/nome não mexem na foto).
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const key = snapshotKey(item.id, el.clientWidth || 170, height, visualKey);
    const cached = getPreviewSnapshot(key);
    snapshotRef.current = cached;
    setSnapshot(cached);
  }, [item.id, height, visualKey]);

  useEffect(() => {
    preloadGlbCues(); // GLB prontos antes de rolar até eles
    const el = ref.current;
    if (!el) return;
    let farAway = false;
    const set = (v: boolean) => {
      if (nearRef.current !== v) {
        nearRef.current = v;
        setNear(v);
      }
    };
    const nearObs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) if (e.isIntersecting) { farAway = false; set(true); }
      },
      { rootMargin: `${PREVIEW_MOUNT_MARGIN_PX}px` },
    );
    const farObs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          farAway = !e.isIntersecting;
          if (farAway && !isShopScrolling()) set(false);
        }
      },
      { rootMargin: `${PREVIEW_UNMOUNT_MARGIN_PX}px` },
    );
    nearObs.observe(el);
    farObs.observe(el);
    const unsub = subscribeShopScrolling((scrolling) => {
      if (!scrolling && farAway) set(false);
    });
    return () => {
      nearObs.disconnect();
      farObs.disconnect();
      unsub();
    };
  }, []);

  // 3D vivo só quando: perto da tela E (taco girando OU ainda sem
  // foto). Com foto pronta, cartão estático não segura contexto.
  // já montado continua montado (giro pausado); montagem NOVA espera
  // a rolagem parar — sem desmontar/remontar a cada arrasto.
  // v5.1: foto nasce escondida com a rolagem parada, bem antes de o
  // cartão entrar na tela (margem de montagem larga); rolando, nenhuma
  // montagem nova — sem camada viva e sem engasgo de geração.
  const wantLive = near && (spinning || !snapshot) && (!scrolling || hasSlot);
  useEffect(() => {
    if (!wantLive) {
      slotReleaseRef.current?.();
      slotReleaseRef.current = null;
      setHasSlot(false);
      return;
    }
    let cancelled = false;
    void acquirePreviewRenderSlot(() => cancelled).then((release) => {
      if (cancelled) {
        release();
        return;
      }
      slotReleaseRef.current = release;
      setHasSlot(true);
    });
    return () => {
      cancelled = true;
      slotReleaseRef.current?.();
      slotReleaseRef.current = null;
      setHasSlot(false);
    };
  }, [wantLive, retry]);

  const handleSnapshot = useRef((url: string) => {
    const el = ref.current;
    const key = snapshotKey(item.id, el?.clientWidth || 170, height, visualKey);
    setPreviewSnapshot(key, url);
    snapshotRef.current = url;
    setSnapshot(url);
  });
  handleSnapshot.current = (url: string) => {
    const el = ref.current;
    const key = snapshotKey(item.id, el?.clientWidth || 170, height, visualKey);
    setPreviewSnapshot(key, url);
    snapshotRef.current = url;
    setSnapshot(url);
  };
  const onSnapshot = useRef((url: string) => handleSnapshot.current(url)).current;
  const onFailed = useRef(() => {
    // contexto perdido: se já há foto, ela fica; sem foto, tenta
    // remontar poucas vezes em vez de placeholder permanente
    if (!snapshotRef.current) {
      setTimeout(() => setRetry((r) => (r < 3 ? r + 1 : r)), 1200);
    }
  }).current;

  return (
    <div ref={ref} style={{ height }} className="relative w-full overflow-hidden">
      <div
        className="absolute inset-0 flex items-center justify-center overflow-hidden"
        style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}
        aria-hidden={!snapshot}
      >
        {snapshot && !(spinning && wantLive && hasSlot && liveReady && !scrolling) ? (
          // v5.1: foto fiel é a única camada da grade; no detalhe
          // (liveSpin) ela sai de trás quando o 3D vivo está visível
          <img
            src={snapshot}
            alt=""
            draggable={false}
            className="h-full w-full object-contain"
            data-preview-snapshot={item.id}
          />
        ) : spinning && wantLive && hasSlot && liveReady ? null : (
          // v4.11: Gohan/Venom mostram a arte do item até o GLB real
          // entrar — cartão nunca vazio nem com taco de reserva
          <PreviewPlaceholder item={item} />
        )}
      </div>
      {wantLive && hasSlot ? (
        <div className="absolute inset-0" style={{ visibility: scrolling || !spinning ? "hidden" : "visible" }}>
          <ItemPreview
            key={`${item.id}-${visualKey}-${retry}`}
            item={item}
            height={height}
            spin={spinning}
            onSnapshot={onSnapshot}
            onFailed={onFailed}
            onReady={() => setLiveReady(true)}
          />
        </div>
      ) : null}
    </div>
  );
}
