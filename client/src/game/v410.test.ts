// GG Bilhar v4.1 — pacotes do dono: 14 tacos GLB com textura +
// VFX individual/mesclado (sprite sheets 4x4, partículas seguindo
// o taco) nos 14 e nos demais tacos/skins da loja.
import { describe, expect, test } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { GLB_CUES } from "./glbCue";
import { CUE_VFX, CUE_VFX_DEFS } from "./cueVfx";
import { SHOP_ITEMS } from "./catalog";

const HERE = import.meta.dir;
const read = (f: string) => readFileSync(join(HERE, f), "utf8");
const app = readFileSync(join(HERE, "..", "App.tsx"), "utf8");

describe("v4.1 GLB + VFX do dono", () => {
  test("rodapé v4.1", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
  });

  test("14 GLB mapeados, arquivos presentes, Noel/Vassoura dele", () => {
    expect(Object.keys(GLB_CUES)).toHaveLength(14);
    expect(GLB_CUES["cue-noel"]!.file).toBe("13_natal.glb");
    expect(GLB_CUES["cue-vassoura"]!.file).toBe("14_vassoura_magica.glb");
    for (const def of Object.values(GLB_CUES)) {
      expect(existsSync(join(HERE, "..", "assets", `cue-glb-${def.file.slice(3)}`))).toBe(true);
    }
  });

  test("efeitos pedidos: fogo/raio/gelo/dourado/mágico, neve no Noel, mágico+dourado na Vassoura", () => {
    expect(CUE_VFX["cue-dragao-de-fogo"]!.kinds).toContain("fogo");
    expect(CUE_VFX["cue-raio-cosmico"]!.kinds).toContain("raio");
    expect(CUE_VFX["cue-dragao-de-gelo"]!.kinds).toContain("gelo");
    expect(CUE_VFX["cue-rei-de-ouro"]!.kinds).toContain("dourado");
    expect(CUE_VFX["cue-noel"]!.kinds).toEqual(["neve", "dourado"]);
    expect(CUE_VFX["cue-vassoura"]!.kinds).toEqual(["magico", "dourado"]);
  });

  test("todo taco/skin da loja tem efeito (comum discreto), mesclagem máx. 2", () => {
    const cues = SHOP_ITEMS.filter((i) => i.category === "tacos" || i.category === "peles");
    expect(cues.length).toBeGreaterThan(50);
    for (const item of cues) {
      const vfx = CUE_VFX[item.id];
      expect(vfx, item.id).toBeDefined();
      expect(vfx!.kinds.length).toBeGreaterThanOrEqual(1);
      expect(vfx!.kinds.length).toBeLessThanOrEqual(2);
      if (item.rarity === "comum") expect(vfx!.intensity).toBeLessThanOrEqual(0.4);
      if (item.rarity === "lendario") expect(vfx!.intensity).toBeGreaterThanOrEqual(0.8);
    }
    // mesclagens existem de verdade
    expect(Object.values(CUE_VFX).filter((v) => v.kinds.length === 2).length).toBeGreaterThan(30);
  });

  test("sprite sheets 4x4 animados + partículas seguindo o taco + reduced-motion", () => {
    const vfx = read("./cueVfx.ts");
    expect(vfx).toContain("repeat.set(0.25, 0.25)");
    expect(vfx).toContain("Math.floor(tMs / 90) % 16");
    expect(vfx).toContain("prefers-reduced-motion");
    expect(vfx).toContain("AdditiveBlending");
    expect(Object.keys(CUE_VFX_DEFS)).toHaveLength(22);
  });

  test("GLB normalizado e fallback v4.0; física/sensibilidade intactas", () => {
    const glb = read("./glbCue.ts");
    expect(glb).toContain("1.92 : 1.72");
    expect(glb).toContain("fallback");
    const engine = read("./engine.ts");
    expect(engine).toContain("attachVfx()");
    expect(engine).toContain("cueVfxUpdates");
    const aim = read("./aimDrag.ts");
    expect(aim).toContain("baixa: 0.1");
  });
});
