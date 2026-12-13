import { describe, expect, test } from "bun:test";
import { AIM_DRAG_RAD_PER_PX, aimAngleAfterDrag } from "./aimDrag";

// Direção da mira na tela (x direita, y baixo) para um aimAngle.
function screenDir(angle: number, viewRotated: boolean) {
  const s = Math.sin(angle);
  const c = Math.cos(angle);
  return viewRotated ? { x: s, y: -c } : { x: c, y: s };
}
// Direção do CORPO do taco na tela: oposta à mira (base atrás da branca).
function cueBodyDir(angle: number, viewRotated: boolean) {
  const d = screenDir(angle, viewRotated);
  return { x: -d.x, y: -d.y };
}

describe("aimAngleAfterDrag — corpo do taco segue o dedo, pivô na ponta", () => {
  test("em pé, mira para cima: arrastar p/ direita leva a BASE p/ direita", () => {
    const before = cueBodyDir(0, true); // base para baixo (0, 1)
    const angle = aimAngleAfterDrag(0, 50, 0, true);
    const after = cueBodyDir(angle, true);
    expect(before.x).toBeCloseTo(0, 10);
    expect(after.x).toBeGreaterThan(0.5); // base foi para a direita
    // e a linha de mira girou para a esquerda (pivô na ponta)
    expect(screenDir(angle, true).x).toBeLessThan(-0.5);
  });

  test("em pé, mira para cima: arrastar p/ esquerda leva a base p/ esquerda", () => {
    const angle = aimAngleAfterDrag(0, -50, 0, true);
    expect(cueBodyDir(angle, true).x).toBeLessThan(-0.5);
    expect(screenDir(angle, true).x).toBeGreaterThan(0.5);
  });

  test("todos os quadrantes em pé: arraste tangencial move a base junto", () => {
    // mira para cima/direita/baixo/esquerda na tela (em pé)
    for (const start of [0, Math.PI / 2, Math.PI, (3 * Math.PI) / 2]) {
      const body = cueBodyDir(start, true);
      // arraste perpendicular à mira, no sentido de empurrar a base
      // para o lado: tangente horária da base = (-body.y, body.x)
      const dx = -body.y * 40;
      const dy = body.x * 40;
      const angle = aimAngleAfterDrag(start, dx, dy, true);
      const after = cueBodyDir(angle, true);
      // a base girou no mesmo sentido do arraste (produto com a
      // tangente do arraste positivo) e girou de verdade
      const moved = (after.x - body.x) * dx + (after.y - body.y) * dy;
      expect(moved).toBeGreaterThan(0);
      expect(Math.abs(angle - start)).toBeGreaterThan(0.5);
    }
  });

  test("deitado: mesmo comportamento (base segue o dedo)", () => {
    // mira para a direita na tela, base para a esquerda; arrastar
    // para cima empurra a base para cima
    const angle = aimAngleAfterDrag(0, 0, -50, false);
    expect(cueBodyDir(angle, false).y).toBeLessThan(-0.5);
    const angle2 = aimAngleAfterDrag(0, 0, 50, false);
    expect(cueBodyDir(angle2, false).y).toBeGreaterThan(0.5);
  });

  test("arraste ao longo da mira não gira o taco", () => {
    // em pé mirando para cima: arrastar para cima/baixo não gira
    expect(aimAngleAfterDrag(0, 0, -80, true)).toBeCloseTo(0, 10);
    expect(aimAngleAfterDrag(0, 0, 80, true)).toBeCloseTo(0, 10);
  });

  test("velocidade: Normal (0,7) gira ~64° num arraste de 100px", () => {
    const angle = aimAngleAfterDrag(0, 100 * 0.7, 0, true);
    const deg = Math.abs(angle) * (180 / Math.PI);
    expect(deg).toBeGreaterThan(60);
    expect(deg).toBeLessThan(68);
    // Baixa (0,45) ~41° e Alta (1,0) ~92° no mesmo arraste
    const baixa = Math.abs(aimAngleAfterDrag(0, 100 * 0.45, 0, true)) * (180 / Math.PI);
    const alta = Math.abs(aimAngleAfterDrag(0, 100, 0, true)) * (180 / Math.PI);
    expect(baixa).toBeGreaterThan(38);
    expect(baixa).toBeLessThan(45);
    expect(alta).toBeGreaterThan(88);
    expect(alta).toBeLessThan(96);
    expect(AIM_DRAG_RAD_PER_PX).toBe(0.016);
  });
});
