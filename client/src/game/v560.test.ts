// GG Bilhar v5.6 — Tiago (print v5.5): "Meu Deus, arrume a textura
// dessas bolas, não dá pra ver" — listradas lavadas/quase brancas,
// número ilegível no feltro vermelho.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const engine = readFileSync(join(root, "game/engine.ts"), "utf8");
const dots = readFileSync(join(root, "game/BallSetDots.tsx"), "utf8");

describe("v5.6 textura das bolas legível de cima", () => {
  test("rodapé v5.6", () => {
    expect(app).toContain("GG Bilhar v5.6</p>");
  });
  test("listrada: faixa larga e viva 20–80% no cap e na esfera", () => {
    expect(engine).toContain("g.fillRect(0, 51, 256, 154)");
    expect(engine).toContain("g.fillRect(0, 51, 512, 154)");
    expect(engine).not.toContain("fillRect(0, 84,");
  });
  test("cor saturada e cap sem tone mapping lavando", () => {
    expect(engine).toContain('vividCss(colors[n] ?? "#888", 0.4)');
    expect(engine).toContain("toneMapped: false");
    expect(engine).toContain("envMapIntensity: neon ? 0.4 : 0.38");
  });
  test("número único, grande e pesado em disco branco com anel preto", () => {
    const cap = engine.slice(engine.indexOf("function makeBallCapTexture"));
    expect(cap).toContain("circle(65)");
    expect(cap).toContain("n >= 10 ? 122 : 148");
    expect(cap).toContain("g.strokeText(String(n), 128, 134, 116)");
    expect(cap).toContain("g.fillText(String(n), 128, 134, 116)");
    const sphere = engine.slice(
      engine.indexOf("function makeBallTexture"),
      engine.indexOf("function makeBallCapTexture"),
    );
    expect(sphere).not.toContain("fillText");
  });
  test("borda definida em qualquer feltro e loja alinhada", () => {
    expect(engine).toContain('g.strokeStyle = "rgba(255,255,255,0.55)"');
    expect(engine).toContain('g.strokeStyle = "rgba(5,5,10,0.85)"');
    expect(dots).toContain("#ffffff 18%");
    expect(dots).toContain("${color} 82%");
  });
});
