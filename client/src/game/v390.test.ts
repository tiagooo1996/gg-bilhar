// GG Bilhar v3.9 — dono testou a v3.8: "Dá uma caprichadinha um
// pouco mais, tá quase bom, e o de Natal tem que arrumar, tá
// achatado". Fragmentos ganham acabamento premium (verniz, emblema
// mais presente, peças maiores) e o Taco Noel ganha modelo 3D
// próprio com volume (gorro de veludo, pele, pompom), igual à
// Vassoura/fragmentos — sem plano achatado. Preços/stats intactos.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const app = read("../App.tsx");
const fragmentCue = read("./fragmentCue.ts");
const catalog = read("./catalog.ts");

describe("v3.9 capricho nos fragmentos + Noel com volume", () => {
  test("rodapé v4.0", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
  });
  test("Noel tem builder próprio e desvia do plano achatado", () => {
    expect(fragmentCue).toContain("function buildNoelCue");
    expect(fragmentCue).toContain('"cue-noel": buildNoelCue');
    // v4.0: design novo do dono substituiu o gorro (espiral/árvore/laço)
    expect(fragmentCue).toContain("ÁRVORE de Natal");
    expect(fragmentCue).toContain("LAÇO vermelho grande");
  });
  test("acabamento premium nos fragmentos", () => {
    expect(fragmentCue).toContain("clearcoat: 0.95");
    expect(fragmentCue).toContain("const E = preview ? 1.68 : 1.42;");
  });
  test("Vassoura aprovada intacta e Noel preço/stats intactos", () => {
    expect(fragmentCue).toContain("function buildBroomCue");
    const line = catalog.split("\n").find((l) => l.includes('"cue-noel"'))!;
    expect(line).toContain("price: 6500");
  });
});
