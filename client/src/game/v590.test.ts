// GG Bilhar v5.9 — Tiago nos prints v5.8: "algumas bolas ficam num
// formato estranho, parece que tem outra por baixo, e a loja
// continua bugada". Causas: disco do número plano 1,14x flutuando
// no topo (maior que a silhueta da esfera) e arte de reserva 3:2
// em palco retrato virando caixa com faixa vazia + dock translúcido.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const engine = readFileSync(join(root, "game/engine.ts"), "utf8");
const preview = readFileSync(join(root, "game/ItemPreview.tsx"), "utf8");
const theme = readFileSync(join(root, "theme.css"), "utf8");

describe("v5.9 bola única + loja padronizada", () => {
  test("rodapé v6.0 (v5.9 aprovou as bolas, loja refeita na v6.0)", () => {
    expect(app).toContain("GG Bilhar v6.0</p>");
  });
  test("disco do número com raio da esfera, sem forma dupla", () => {
    expect(engine).toContain("CircleGeometry(BALL_R * 0.985, 32)");
    expect(engine).not.toContain("BALL_R * 1.14");
  });
  test("disco centrado na esfera e voltado para a câmera", () => {
    expect(engine).toContain("private syncBallCaps()");
    expect(engine).toContain("b.cap.quaternion.copy(this.camera.quaternion)");
    expect(engine).toContain("b.cap.position.copy(b.mesh.position)");
    expect(engine).toContain("mat.colorWrite = false");
    expect(engine).toContain("this.syncBallCaps();");
  });
  test("lisa x listrada mantido (faixa 32-68%, disco 54%)", () => {
    expect(engine).toContain("g.fillRect(0, 82, 256, 92)");
    expect(engine).toContain("circle(68)");
  });
  test("arte de reserva preenche o palco, sem caixa/faixa vazia", () => {
    expect(preview).toContain("scale-125 object-cover opacity-70");
    expect(preview).toContain("blur(18px)");
    expect(preview).toContain("ellipse 88% 92%");
  });
  test("foto fiel quase imediata (menos arte de reserva)", () => {
    expect(preview).toContain("setTimeout(capture, 50)");
  });
  test("número em pé na tela (billboard sem rotação extra)", () => {
    expect(engine).not.toContain("b.cap.rotateZ");
  });
  test("mesa aguardando foto: mini-mesa nas cores reais, sem palco vazio/retângulo", () => {
    expect(preview).toContain('item.category === "mesas" && item.felt');
    expect(preview).toContain("rotateX(38deg) rotateZ(-14deg)");
  });
  test("dock opaco: texto atrás não vaza", () => {
    expect(theme).toContain("linear-gradient(180deg, rgb(38,20,84), rgb(7,3,26))");
    expect(theme).not.toContain("rgba(38,20,84,0.92)");
  });
  test("sem borrão mantido: pixelRatio fixo único", () => {
    const calls = engine.match(/setPixelRatio/g) ?? [];
    expect(calls.length).toBe(1);
  });
});
