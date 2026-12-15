// GG Bilhar v5.3 — partida travando/piscando, bolas ruins de
// enxergar e frase longa mudando o tamanho da mesa (vídeo do Tiago).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const theme = readFileSync(join(root, "theme.css"), "utf8");
const engine = readFileSync(join(root, "game/engine.ts"), "utf8");

describe("v5.3 partida fluida, mesa fixa, bolas legíveis", () => {
  test("rodapé v5.3", () => {
    expect(app).toContain("GG Bilhar v5.3</p>");
  });
  test("faixa de aviso com altura fixa e texto em até 2 linhas", () => {
    expect(app).toContain('style={{ height: 50 }}');
    expect(app).not.toContain("minHeight: 46");
    expect(theme).toContain(".gg-match-notice-text");
    expect(theme).toContain("-webkit-line-clamp: 2");
    // aposta/torneio: espaço reservado, mesa não muda no fim
    expect(app).toContain('style={{ height: 34 }}');
    expect(app).toContain('visibility: gameOver ? "hidden" : "visible"');
  });
  test("sem animação de box-shadow nas placas (repintura por frame)", () => {
    const v53 = theme.slice(theme.indexOf("v5.3 — partida travando"));
    expect(v53).toContain(".gg-match-plate-active");
    expect(v53).toContain("animation: gg-match-glow-pulse");
    expect(v53).toContain("@keyframes gg-match-glow-pulse { 0%, 100% { opacity:");
    expect(v53).not.toContain("box-shadow: inset 0 0 0 1px rgba(255,217,100,0.55), inset 0 1px 0 rgba(255,240,190,0.7), 0 0 14px");
    expect(v53).toContain(".gg-match-plate-waiting { filter: none;");
    // barra do timer em transform (compositor), não width
    expect(app).toContain("scaleX(${Math.max(0, Math.min(1, timeLeft / 45))})");
    expect(theme).toContain("transform-origin: left center");
  });
  test("timer local não recria intervalo a cada hud", () => {
    expect(app).toContain("const hud = hudRef.current;");
    expect(app).toContain("}, [isLive, gameKey, paused, tutorialOpen]);");
  });
  test("engine leve: pixel ratio, sombra alternada, resize guardado", () => {
    expect(engine).toContain("weakDevice ? 1.25 : 1.5");
    expect(engine).toContain("this.renderer.shadowMap.autoUpdate = false;");
    expect(engine).toContain("if (this.frameCount % 2 === 0) this.renderer.shadowMap.needsUpdate = true;");
    expect(engine).toContain("Math.abs(w - this.lastResizeW) <= 1");
    expect(engine).toContain("slowFrames > 30");
    // bolas sem material físico/clearcoat
    expect(engine).toContain("const mat = new THREE.MeshStandardMaterial({");
    expect(engine).not.toContain("clearcoat: neon ? 0.65 : 0.9");
  });
  test("bolas legíveis: número em pé, listrada branca, aro claro", () => {
    expect(engine).toContain("cap.rotation.set(-Math.PI / 2, 0, -Math.PI / 2)");
    expect(engine).toContain("g.fillRect(0, 84, 256, 88)");
    expect(engine).toContain("g.fillRect(0, 84, 512, 88)");
    expect(engine).toContain("n >= 10 ? 98 : 124");
    expect(engine).toContain('rgba(255,255,255,0.92)');
    // feltro vermelho escurecido depois da textura
    expect(engine).toContain('pattern === "vermelha-fogo" ? "rgba(46,2,10,0.42)"');
    expect(engine).toContain("emissiveIntensity: 0.32");
  });
  test("frases longas encurtadas", () => {
    expect(engine).toContain("Falta: sem tabela após o toque");
    expect(engine).not.toContain("nenhuma bola tocou a tabela depois do toque");
    expect(engine).toContain("Bola 8 voltou à mesa");
  });
});
