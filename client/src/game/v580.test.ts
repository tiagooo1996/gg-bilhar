// GG Bilhar v5.8 — Tiago nos prints v5.7: "Não gostei, agora não
// dá pra saber qual é lisa e qual é a outra". Equilíbrio de sinuca
// de verdade: lisa = cor cheia; listrada = branco nas calotas
// (32% cima/baixo) + faixa da cor no meio (32–68%); disco 54%.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const engine = readFileSync(join(root, "game/engine.ts"), "utf8");
const dots = readFileSync(join(root, "game/BallSetDots.tsx"), "utf8");

describe("v5.8 lisa x listrada inconfundível", () => {
  test("rodapé v5.8", () => {
    expect(app).toContain("GG Bilhar v6.1</p>");
  });
  test("cap: lisa cor cheia, listrada branco com faixa 32–68%", () => {
    const cap = engine.slice(engine.indexOf("function makeBallCapTexture"));
    expect(cap).toContain('g.fillStyle = striped ? "#ffffff" : color;');
    expect(cap).toContain("g.fillRect(0, 82, 256, 92)");
    expect(cap).not.toContain("g.fillRect(0, 226, 256, 30)");
  });
  test("esfera: faixa da listrada 32–68% (calotas brancas)", () => {
    expect(engine).toContain("g.fillRect(0, 82, 512, 92)");
    expect(engine).not.toContain("g.fillRect(0, 31, 512, 194)");
  });
  test("disco 54% legível sem apagar o grupo", () => {
    const cap = engine.slice(engine.indexOf("function makeBallCapTexture"));
    expect(cap).toContain("circle(68)");
    expect(cap).toContain("n >= 10 ? 104 : 132");
    expect(engine).toContain("CircleGeometry(BALL_R * 0.985, 32)");
  });
  test("casinhas/loja alinhadas: branco 32%, faixa 32–68%, disco 56%", () => {
    expect(dots).toContain("#ffffff 32%");
    expect(dots).toContain("${color} 68%");
    expect(dots).toContain("fitSize * 0.56");
    expect(app).toContain("#ffffff 32%");
    expect(app).toContain("size * 0.56");
  });
  test("sem borrão mantido: pixelRatio fixo único", () => {
    const calls = engine.match(/setPixelRatio/g) ?? [];
    expect(calls.length).toBe(1);
    expect(engine).toContain("Math.min(window.devicePixelRatio, 1.5)");
  });
});
