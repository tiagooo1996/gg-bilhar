// GG Bilhar v4.3 — pacote GLB de mesas avaliado: o modelo cru é pior
// (caçapas do meio nas pontas, tabelas chapadas, borracha dentro da
// área jogável); aproveita-se o feltro realista + cores dele na mesa
// detalhada atual, com logo GG discreto. Física/caçapas intactas.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { SHOP_ITEMS } from "./catalog";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const engine = readFileSync(new URL("./engine.ts", import.meta.url), "utf8");

describe("v4.3 mesas GLB avaliadas", () => {
  test("rodapé v4.3", () => { expect(app).toContain("GG Bilhar v4.11</p>"); });
  test("cores do pacote GLB nas 3 mesas, preços intactos", () => {
    const verde = SHOP_ITEMS.find((i) => i.id === "table-verde-ouro")!;
    const azul = SHOP_ITEMS.find((i) => i.id === "table-azul-diamante")!;
    const vermelha = SHOP_ITEMS.find((i) => i.id === "table-vermelha-fogo")!;
    expect(verde.felt).toBe("#0c753d"); expect(verde.rail).toBe("#69351c"); expect(verde.price).toBe(6000);
    expect(azul.felt).toBe("#0f4191"); expect(azul.rail).toBe("#1d2948"); expect(azul.price).toBe(900);
    expect(vermelha.felt).toBe("#81151c"); expect(vermelha.rail).toBe("#311819"); expect(vermelha.price).toBe(6500);
  });
  test("feltros do pacote otimizados (leves p/ celular)", () => {
    for (const f of ["mesa-verde-ouro-feltro.webp", "mesa-azul-diamante-feltro.webp", "mesa-vermelha-fogo-feltro.webp"]) {
      const url = new URL(`../assets/${f}`, import.meta.url);
      expect(existsSync(url)).toBe(true);
      expect(statSync(url).size).toBeLessThan(20000);
    }
  });
  test("logo GG discreto sobre o feltro do dono", () => {
    expect(engine).toContain("feltAssetUrl ? 0.34 : 0.5");
    expect(engine).toContain("g.scale(0.19, 0.32)");
  });
  test("sem GLB de mesa e física/caçapas intactas", () => {
    expect(engine).not.toContain("mesa-glb");
    expect(engine).toContain("export const PLAY_W = 2.4;");
    expect(engine).toContain("export const PLAY_H = 1.2;");
    expect(engine).toContain("const CORNER_POCKET_R = 0.082;");
    expect(engine).toContain("{ x: 0, z: -PLAY_H / 2 - 0.03, r: MID_POCKET_R, vis: 0.064 }");
  });
});
