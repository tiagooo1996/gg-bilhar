import { describe, expect, test } from "bun:test";
import { AIM_DRAG_RAD_PER_PX, AIM_SENSITIVITY_FACTORS, AimDragFilter, aimAngleAfterDrag, aimDegPerPx } from "./aimDrag";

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
      expect(Math.abs(angle - start)).toBeGreaterThan(0.4);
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

  test("velocidade v4.0: Baixa bem baixa, Normal e Alta com diferença real", () => {
    // graus por pixel medidos em cada nível
    expect(aimDegPerPx("baixa")).toBeGreaterThan(0.05);
    expect(aimDegPerPx("baixa")).toBeLessThan(0.09);
    expect(aimDegPerPx("normal")).toBeGreaterThan(0.3);
    expect(aimDegPerPx("normal")).toBeLessThan(0.38);
    expect(aimDegPerPx("alta")).toBeGreaterThan(0.7);
    expect(aimDegPerPx("alta")).toBeLessThan(0.82);
    // arraste de 100px: Baixa ~7° (ajuste fino), Normal ~34°, Alta ~76°
    const deg100 = (f: number) =>
      Math.abs(aimAngleAfterDrag(0, 100 * f, 0, true)) * (180 / Math.PI);
    expect(deg100(AIM_SENSITIVITY_FACTORS.baixa)).toBeLessThan(9);
    expect(deg100(AIM_SENSITIVITY_FACTORS.normal)).toBeGreaterThan(30);
    expect(deg100(AIM_SENSITIVITY_FACTORS.normal)).toBeLessThan(38);
    expect(deg100(AIM_SENSITIVITY_FACTORS.alta)).toBeGreaterThan(70);
    // diferença real: Normal gira ~5x a Baixa, Alta ~2,2x a Normal
    expect(AIM_SENSITIVITY_FACTORS.normal / AIM_SENSITIVITY_FACTORS.baixa).toBeGreaterThan(4);
    expect(AIM_SENSITIVITY_FACTORS.alta / AIM_SENSITIVITY_FACTORS.normal).toBeGreaterThan(2);
    expect(AIM_DRAG_RAD_PER_PX).toBe(0.012);
  });

  test("filtro: tremida do dedo parado quase não gira a mira", () => {
    const f = new AimDragFilter();
    f.begin(200, 400, 0);
    let total = 0;
    // dedo "parado" tremendo ±2px a 60Hz por 1 segundo
    for (let i = 1; i <= 60; i++) {
      const x = 200 + (i % 2 === 0 ? 2 : -2);
      const d = f.move(x, 400 + (i % 3 === 0 ? 1 : -1), i * 16.7);
      total += Math.abs(d.dx);
    }
    // sem filtro seriam ~240px de vai-e-vem; com filtro, poucos px
    expect(total).toBeLessThan(14);
  });

  test("filtro: arraste firme acompanha e soltar não dá salto", () => {
    const f = new AimDragFilter();
    f.begin(100, 400, 0);
    let total = 0;
    for (let i = 1; i <= 30; i++) {
      total += f.move(100 + i * 4, 400, i * 16.7).dx; // 120px em 0,5s
    }
    expect(total).toBeGreaterThan(95);
    expect(total).toBeLessThanOrEqual(120);
    f.end();
    // depois de soltar, nenhum delta residual é aplicado
    expect(f.isActive).toBe(false);
  });

  test("filtro: salto de um evento só é limitado (anti-glitch)", () => {
    const f = new AimDragFilter();
    f.begin(100, 400, 0);
    const d = f.move(500, 400, 16.7); // glitch de 400px num evento
    expect(Math.hypot(d.dx, d.dy)).toBeLessThanOrEqual(AimDragFilter.MAX_STEP_PX);
  });

  test("filtro: tocar na tela não gira (begin ancora, move parado = 0)", () => {
    const f = new AimDragFilter();
    f.begin(180, 500, 1000);
    expect(f.move(180, 500, 1016)).toEqual({ dx: 0, dy: 0 });
  });
});
