// GG Bilhar v5.4 — Tiago: "Horrível, volta o menu como era, tá
// travando". Cabeçalho da partida de volta ao visual leve pré-v5.2;
// ficam mesa fixa/frases curtas/bolas legíveis/otimizações da v5.3.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const theme = readFileSync(join(root, "theme.css"), "utf8");
const engine = readFileSync(join(root, "game/engine.ts"), "utf8");

describe("v5.4 menu da partida como era, fluidez primeiro", () => {
  test("rodapé v5.4", () => {
    expect(app).toContain("GG Bilhar v6.1</p>");
  });
  test("menu leve: sem pulso/brilho animado na partida", () => {
    expect(theme).not.toContain("@keyframes gg-plate-turn");
    expect(theme).not.toContain(".gg-ability-ready");
    expect(app).not.toContain("gg-ability-ready");
  });
  test("mesa fixa mantida: faixa fixa, aposta reservada, clamp 2 linhas", () => {
    expect(app).toContain('style={{ height: 50 }}');
    expect(app).toContain('style={{ height: 34 }}');
    expect(theme).toContain("-webkit-line-clamp: 2");
  });
  test("otimizações e bolas legíveis da v5.3 mantidas", () => {
    expect(engine).toContain("Math.min(window.devicePixelRatio, 1.5)");
    expect(engine).toContain("b.cap.quaternion.copy(this.camera.quaternion)"); // v5.9: billboard, número em pé
    expect(engine).toContain("Falta: sem tabela após o toque");
    expect(app).toContain("const hud = hudRef.current;");
  });
});
