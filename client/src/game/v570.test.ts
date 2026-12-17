// GG Bilhar v5.8 — Tiago (prints v5.6): "Bolas continua feia, e do
// nada trava o jogo" + "Veja o que tá dando esse borrão na tela do
// nada". Bola ~22px no celular dele: número dominante. Borrão =
// adaptativo baixando pixelRatio no meio da partida.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const engine = readFileSync(join(root, "game/engine.ts"), "utf8");

describe("v5.7 bolas legíveis a 22px + sem borrão/trava", () => {
  test("rodapé v5.7", () => {
    expect(app).toContain("GG Bilhar v6.1</p>");
  });
  test("número dominante: disco 66%, dígito pesado, cap maior que a esfera", () => {
    const cap = engine.slice(engine.indexOf("function makeBallCapTexture"));
    expect(cap).toContain("circle(68)");
    expect(cap).toContain("n >= 10 ? 104 : 132");
    expect(engine).toContain("CircleGeometry(BALL_R * 0.985, 32)");
  });
  test("listrada cor mandando 12–88%, calota branca só nas pontinhas", () => {
    expect(engine).toContain("g.fillRect(0, 82, 512, 92)");
    expect(engine).toContain("g.fillRect(0, 82, 256, 92)");
  });
  test("pixelRatio fixo: adaptativo nunca baixa resolução (sem borrão)", () => {
    const calls = engine.match(/setPixelRatio/g) ?? [];
    expect(calls.length).toBe(1);
    expect(engine).toContain("Math.min(window.devicePixelRatio, 1.5)");
    expect(engine).not.toContain("qualityTier === 1 ? 1.25 : 1.1");
  });
  test("adaptativo corta luz/sombra cedo; sombra só com movimento", () => {
    expect(engine).toContain("this.slowFrames > 18");
    expect(engine).toContain('this.phase === "rolling" || this.phase === "strike") this.renderer.shadowMap.needsUpdate = true');
    expect(engine).toContain("key.shadow.mapSize.set(512, 512)");
  });
});
