// Small live 3D preview used by the shop: a rotating cue stick or a mini
// table, rendered with the item's real colors — no static placeholder images.

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import type { CueShape, ShopItem } from "./catalog";
import { cueSurface } from "./cueArt";
import { loadModel } from "./models";
import { makeFeltTexture, makeFlameTexture, makeWoodTexture } from "./engine";
import { tr } from "../i18n";

/** Simplified butt-end silhouette for every cue skin, in the match cue's
 * local coordinates (tip at z = 0, butt toward -z) — the same shapes the
 * 3D match builds (engine buildCue), sized so the shop preview shows the
 * skin's real form instead of a plain coloured stick. */
function buildPreviewShape(shape: CueShape, glow?: string): THREE.Group {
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

/** Pré-visualização de um conjunto de bolas (categoria "bolas"): as 15
 * bolas numeradas nas cores do conjunto, em triângulo como no rack,
 * mais a bola branca. Render DOM (não WebGL): mostra cada número com
 * nitidez e usa exatamente as cores que o engine usa na mesa.
 *
 * O triângulo TEM que caber na altura do card: antes, com size=26, o
 * conteúdo media ~208px dentro de um container de 140px e as bolas
 * 11–15 invadiam o nome do item (bug reportado pelo dono). Agora o
 * tamanho da bola é derivado da altura disponível — `height` é a altura
 * do container e o triângulo é dimensionado para caber inteiro nela
 * (6 bolas de altura + 5 gaps + padding). Sem `height`, usa `size`
 * como antes (o painel de detalhes cresce livre, sem sobreposição).
 * Conjuntos neon (`ballGlow`) ganham brilho com a própria cor, para o
 * Neon ser visivelmente diferente do Clássico. */
export function BallSetDots({ item, size = 30, height }: { item: ShopItem; size?: number; height?: number }) {
  const colors = item.ballColors ?? {};
  const disc = item.ballDisc ?? "#f8f7f2";
  const glow = item.ballGlow === true;
  // espaçamento interno do triângulo: gap-1 (4px) entre as 6 fileiras e
  // py-1 (8px) no total — a altura do conteúdo é 6*size + 28.
  const fitSize = height === undefined ? size : Math.max(12, Math.floor((height - 28) / 6));
  const rows = [[1], [2, 3], [4, 5, 6], [7, 8, 9, 10], [11, 12, 13, 14, 15]];
  const dot = (n: number) => {
    const color = colors[n] ?? "#888";
    const striped = n >= 9;
    return (
      <span
        key={n}
        className="inline-flex shrink-0 items-center justify-center rounded-full font-black"
        style={{
          width: fitSize,
          height: fitSize,
          // v2.73: número maior também na prévia da loja
          fontSize: fitSize * 0.52,
          letterSpacing: n >= 10 ? "-0.06em" : undefined,
          color: "#0a0a10",
          background: striped
            ? `linear-gradient(180deg, #f8f7f2 29%, ${color} 29%, ${color} 71%, #f8f7f2 71%)`
            : `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.55), rgba(255,255,255,0) 55%), ${color}`,
          border: "1px solid rgba(0,0,0,0.5)",
          boxShadow: glow
            ? `inset -2px -3px 4px rgba(0,0,0,0.35), inset 2px 3px 4px rgba(255,255,255,0.3), 0 0 10px ${color}, 0 0 4px ${color}`
            : "inset -2px -3px 4px rgba(0,0,0,0.35), inset 2px 3px 4px rgba(255,255,255,0.3), 0 1px 3px rgba(0,0,0,0.5)",
        }}
        role="img"
        aria-label={`Bola ${n}`}
      >
        <span
          className="flex items-center justify-center rounded-full"
          style={{ width: fitSize * 0.68, height: fitSize * 0.68, background: disc, lineHeight: 1, border: "1px solid rgba(10,10,16,0.45)" }}
        >
          {n}
        </span>
      </span>
    );
  };
  return (
    <div className="flex w-full flex-col items-center justify-center gap-1 py-1" role="img" aria-label={`Conjunto de bolas ${item.name}`}>
      <span
        className="inline-flex shrink-0 items-center justify-center rounded-full"
        style={{
          width: fitSize,
          height: fitSize,
          background: "radial-gradient(circle at 32% 28%, #ffffff, #d8d8de 70%)",
          border: "1px solid rgba(0,0,0,0.5)",
          boxShadow: "inset -2px -3px 4px rgba(0,0,0,0.25), 0 1px 3px rgba(0,0,0,0.5)",
        }}
        aria-label="Bola branca"
      />
      {rows.map((row, i) => (
        <div key={i} className="flex items-center justify-center gap-1">
          {row.map(dot)}
        </div>
      ))}
    </div>
  );
}

export function ItemPreview({ item, height = 150, spin = true }: { item: ShopItem; height?: number; spin?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  // Versão 2.31: if WebGL cannot start (or the context is lost — the
  // failure the owner screenshotted as blank/broken cue images in the
  // shop), the preview degrades to a clean styled still in the item's
  // own colours instead of an empty white box.
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || failed) return;
    let raf = 0;
    let disposed = false;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      setFailed(true);
      return;
    }
    const onContextLost = (e: Event) => {
      e.preventDefault();
      renderer.dispose();
      setFailed(true);
    };
    canvas.addEventListener("webglcontextlost", onContextLost);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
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
    const previewFlames: Array<{ s: THREE.Sprite; base: number; phase: number; speed: number }> = [];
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
        const shaftSurf = item.cueDesign ? cueSurface(item.cueDesign, "shaft", cueColors, item.cueGlow) : null;
        const buttSurf = item.cueDesign ? cueSurface(item.cueDesign, "butt", cueColors, item.cueGlow) : null;
        const shaftMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.062, 0.09, 2.5, 16),
          new THREE.MeshPhysicalMaterial({
            color: shaftSurf ? 0xffffff : shaft,
            map: shaftSurf?.map,
            emissiveMap: shaftSurf?.emissiveMap ?? undefined,
            emissive: new THREE.Color(shaftSurf ? shaftSurf.emissiveColor : (item.cueGlow ?? shaft)),
            emissiveIntensity: shaftSurf ? shaftSurf.finish.emissiveIntensity : item.cueGlow ? 0.45 : 0.08,
            metalness: shaftSurf ? shaftSurf.finish.metalness : 0,
            transparent: shaftSurf ? (shaftSurf.finish.transparent ?? false) : false,
            opacity: shaftSurf ? (shaftSurf.finish.opacity ?? 1) : 1,
            roughness: shaftSurf ? shaftSurf.finish.roughness : 0.3,
            clearcoat: 0.7,
          }),
        );
        shaftMesh.position.y = 0.55;
        const buttMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.09, 0.12, 1.5, 16),
          new THREE.MeshPhysicalMaterial({
            color: buttSurf ? 0xffffff : wrap,
            map: buttSurf?.map,
            emissiveMap: buttSurf?.emissiveMap ?? undefined,
            emissive: new THREE.Color(buttSurf ? buttSurf.emissiveColor : (item.cueGlow ?? wrap)),
            emissiveIntensity: buttSurf ? buttSurf.finish.emissiveIntensity * 0.85 : item.cueGlow ? 0.3 : 0.06,
            metalness: buttSurf ? buttSurf.finish.metalness : 0,
            transparent: buttSurf ? (buttSurf.finish.transparent ?? false) : false,
            opacity: buttSurf ? (buttSurf.finish.opacity ?? 1) : 1,
            roughness: buttSurf ? buttSurf.finish.roughness : 0.45,
            clearcoat: 0.4,
          }),
        );
        buttMesh.position.y = -1.45;
        const tipMesh = new THREE.Mesh(
          new THREE.CylinderGeometry(0.062, 0.062, 0.07, 12),
          new THREE.MeshStandardMaterial({ color: tip, roughness: 0.7 }),
        );
        tipMesh.position.y = 1.83;
        const ring = new THREE.Mesh(
          new THREE.CylinderGeometry(0.093, 0.093, 0.08, 16),
          new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.25, metalness: 1 }),
        );
        ring.position.y = -0.72;
        g.add(shaftMesh, buttMesh, tipMesh, ring);
        if (item.cueShape && item.cueShape !== "skullbat" && item.cueShape !== "gohanstaff" && item.cueShape !== "blackanime") {
          // skins with a 3D silhouette get it in the preview too, rebuilt
          // in the match cue's local frame (tip at the origin, butt
          // toward -z) and mapped onto this vertical cue: rotated so -z
          // points down and scaled by the length ratio between the builds
          const holder = new THREE.Group();
          holder.add(buildPreviewShape(item.cueShape, item.cueGlow));
          holder.rotation.x = -Math.PI / 2;
          holder.scale.setScalar(2.36);
          holder.position.y = 1.83;
          g.add(holder);
        }
        return g;
      };
      if (item.cueShape === "skullbat" || item.cueShape === "gohanstaff" || item.cueShape === "blackanime") {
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
        const fallback = buildProceduralCue();
        group.add(fallback);
        const holder = new THREE.Group();
        holder.rotation.x = Math.PI / 2; // butt up, emblem toward the camera
        // Black Anime (v2.74): butt/asa para CIMA na loja também, como
        // o dono pediu — a asa de morcego fica no topo do card, de
        // frente para a câmera, girando com o taco (aba Tacos gira)
        holder.scale.setScalar(item.cueShape === "skullbat" ? 1.8 : item.cueShape === "blackanime" ? 1.62 : 1.46);
        holder.position.y = -1.95;
        group.add(holder);
        if (item.cueShape === "blackanime") {
          // fogo na asa também na prévia da loja: os mesmos sprites de
          // chama da partida, no quadro local do modelo (asa para +Y,
          // z ≈ -1.35..-2.0 no modelo de 2.4), tremulando no loop
          const tex = makeFlameTexture();
          const tints = ["#ffffff", "#ffd23e", "#ff8c2a", "#ff5a00", "#ffb37a"];
          const wing: Array<[number, number, number, number]> = [
            [0, 0.32, -1.38, 0.24], [0, 0.38, -1.54, 0.28], [0, 0.36, -1.7, 0.27],
            [0, 0.31, -1.86, 0.24], [0, 0.24, -2.0, 0.21],
            [-0.06, 0.22, -1.46, 0.19], [0.06, 0.22, -1.62, 0.19],
            [-0.06, 0.19, -1.8, 0.18], [0.06, 0.16, -1.94, 0.17],
          ];
          wing.forEach(([x, y, z, size], i) => {
            const mat = new THREE.SpriteMaterial({
              map: tex, color: new THREE.Color(tints[i % tints.length]!),
              transparent: true, opacity: 0.92, depthWrite: false,
              blending: THREE.AdditiveBlending,
            });
            const spr = new THREE.Sprite(mat);
            spr.position.set(x, y, z);
            spr.scale.set(size * 0.66, size, 1);
            spr.renderOrder = 9;
            holder.add(spr);
            previewFlames.push({ s: spr, base: size, phase: Math.random() * Math.PI * 2, speed: 1.1 + Math.random() * 0.8 });
          });
          const warm = new THREE.PointLight(0xff5a00, 6, 6, 1.8);
          warm.position.set(0, 1.2, 1.2);
          group.add(warm);
        }
        void loadModel(item.cueShape).then((root) => {
          if (disposed || !root) return;
          group.remove(fallback);
          holder.add(root);
        });
      } else {
        group.add(buildProceduralCue());
      }
      // the full cue is ~3.9 units tall; scale + camera distance are tuned
      // so the whole stick fills the card's preview instead of reading as
      // a tiny diagonal sliver in the middle (the framing the player
      // flagged on the Taco Clássico card)
      group.scale.setScalar(0.78);
      // Versão 2.74: os três tacos novos têm o destaque na ponta do
      // cabo (cerdas, foguete, lâmina) — no enquadramento padrão ela
      // ficava cortada embaixo do card. Para eles o taco encolhe um
      // pouco e sobe, para o modelo inteiro caber na prévia girando.
      if (item.cueShape === "broom" || item.cueShape === "rocketship" || item.cueShape === "katana") {
        group.scale.setScalar(0.60);
        group.position.y = 0.30;
      }
      group.rotation.z = 0.35;
      camera.position.set(0, 0.1, 4.9);
    } else if (item.modelKey) {
      // Passe Dragon display models: the owner's medal and gem-frame
      // GLBs as real 3D stills — flat pieces facing the camera, with
      // the loop's slight three-quarter turn every still gets
      const holder = new THREE.Group();
      group.add(holder);
      const modelKey = item.modelKey;
      void loadModel(modelKey).then((root) => {
        if (!disposed && root) holder.add(root);
      });
      camera.position.set(0, 0, 3.4);
    } else if (item.category === "mesas" && item.felt) {
      // same materials as the real table: woven felt with the GG watermark
      // and grained, lacquered wood rails
      const feltMat = new THREE.MeshStandardMaterial({ map: makeFeltTexture(item.felt, item.feltPattern), roughness: 0.95 });
      const railMat = new THREE.MeshPhysicalMaterial({
        map: makeWoodTexture(item.rail ?? "#7a4a21"),
        roughness: 0.35,
        clearcoat: 0.7,
      });
      const cushionMat = new THREE.MeshStandardMaterial({
        color: new THREE.Color(item.felt).multiplyScalar(0.8),
        roughness: 0.95,
      });
      const chromeMat = new THREE.MeshStandardMaterial({ color: 0xd7dbe0, roughness: 0.2, metalness: 1 });
      const goldMat = new THREE.MeshStandardMaterial({ color: 0xf5c542, roughness: 0.28, metalness: 1 });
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
        const hole = new THREE.Mesh(new THREE.CircleGeometry(0.085, 24), holeMat);
        hole.rotation.x = -Math.PI / 2;
        hole.position.set(px, 0.047, pz);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.088, 0.01, 8, 24), chromeMat);
        rim.rotation.x = Math.PI / 2;
        rim.position.set(px, 0.052, pz);
        group.add(hole, rim);
      }
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(2.6, 0.3, 1.5),
        new THREE.MeshStandardMaterial({ color: 0x1a0f2e, roughness: 0.6 }),
      );
      body.position.y = -0.22;
      group.add(body);
      group.rotation.x = 0.5;
      camera.position.set(0, 1.7, 3.1);
      camera.lookAt(0, 0, 0);
    }
    scene.add(group);

    const parent = canvas.parentElement;
    const resize = () => {
      const w = parent?.clientWidth || 300;
      renderer.setSize(w, height, false);
      camera.aspect = w / height;
      camera.updateProjectionMatrix();
    };
    resize();
    const loop = (t: number) => {
      if (disposed) return;
      raf = requestAnimationFrame(loop);
      // spin=false renders a STATIC still (fixed three-quarter angle):
      // skins use their still art in the shop and never rotate — only
      // the cues in the Tacos tab spin (owner correction, Versão 2.11)
      group.rotation.y = spin ? t / 1600 : 0.7;
      for (const f of previewFlames) {
        const w1 = Math.sin(t / 90 * f.speed + f.phase);
        const w2 = Math.sin(t / 53 * f.speed + f.phase * 1.7);
        f.s.scale.set(f.base * 0.66 * (1 + 0.16 * w2), f.base * (1 + 0.3 * w1 + 0.1 * w2), 1);
        (f.s.material as THREE.SpriteMaterial).opacity = 0.78 + 0.22 * (0.5 + 0.5 * w1);
      }
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      canvas.removeEventListener("webglcontextlost", onContextLost);
      renderer.dispose();
    };
  }, [item, height, spin, failed]);

  if (failed) {
    const c = item.cueColors;
    return (
      <div
        style={{ height, background: "linear-gradient(160deg,#1d1145,#0d0620)" }}
        className="flex w-full items-center justify-center"
        role="img"
        aria-label={tr("Pré-visualização de {name}", { name: item.name })}
      >
        {c ? (
          <div
            aria-hidden
            style={{
              width: "72%",
              height: 13,
              borderRadius: 999,
              transform: "rotate(-22deg)",
              background: `linear-gradient(90deg, ${c.wrap}, ${c.shaft} 55%, ${c.tip})`,
              boxShadow: item.cueGlow ? `0 0 18px ${item.cueGlow}` : "0 4px 14px rgba(0,0,0,0.5)",
            }}
          />
        ) : (
          <div
            aria-hidden
            style={{
              width: "58%",
              height: "58%",
              borderRadius: 12,
              background: item.felt ? `linear-gradient(160deg, ${item.felt}, #0d0620)` : "linear-gradient(160deg,#3b2566,#150b26)",
              border: "1px solid rgba(245,197,66,0.4)",
            }}
          />
        )}
      </div>
    );
  }

  return <canvas ref={ref} style={{ width: "100%", height }} aria-label={tr("Pré-visualização 3D de {name}", { name: item.name })} />;
}

/** Lazy variant (Versão 2.31): mounts the real WebGL preview only
 * while the card is on (or near) the screen and unmounts it when it
 * scrolls far away. A shop grid full of simultaneous WebGL contexts
 * made phones drop contexts and show blank/broken cue images — with
 * lazy mounting only a handful of previews are ever alive at once. */
export function ItemPreviewLazy({ item, height = 150, spin = true }: { item: ShopItem; height?: number; spin?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) setVisible(e.isIntersecting);
      },
      { rootMargin: "260px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} style={{ height }} className="w-full">
      {visible ? (
        <ItemPreview item={item} height={height} spin={spin} />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center"
          style={{ background: "linear-gradient(160deg,#1d1145,#0d0620)" }}
          aria-hidden
        >
          <span
            className="h-9 w-9 rounded-full"
            style={{ background: item.cueGlow ?? item.felt ?? "#7c3aed", opacity: 0.45, filter: "blur(3px)" }}
          />
        </div>
      )}
    </div>
  );
}
