import { describe, expect, test } from "bun:test";
import { CUE_SPIN_PERIOD_MS, cueSpinAngle } from "./cueSpin";

// Giro de vitrine pedido pelo dono: mais rápido que o antigo
// (t/1100 = volta em ~6,9s), sentido invertido (horário visto da
// ponta) e contínuo, sem salto entre frames.
describe("cueSpinAngle", () => {
  test("volta completa em 3,6s (antes ~6,9s)", () => {
    expect(CUE_SPIN_PERIOD_MS).toBe(2600);
    expect(Math.abs(cueSpinAngle(CUE_SPIN_PERIOD_MS))).toBeCloseTo(Math.PI * 2, 10);
    // em 1s já passou de um quarto de volta — o giro antigo levava
    // ~1,7s para isso
    expect(Math.abs(cueSpinAngle(1000))).toBeGreaterThan(Math.PI / 2);
  });

  test("sentido horário visto da ponta (ângulo negativo e decrescente)", () => {
    expect(cueSpinAngle(0)).toBeCloseTo(0, 10);
    expect(cueSpinAngle(100)).toBeLessThan(0);
    expect(cueSpinAngle(200)).toBeLessThan(cueSpinAngle(100));
    expect(cueSpinAngle(5000)).toBeLessThan(cueSpinAngle(4000));
  });

  test("contínuo: meia volta em metade do período", () => {
    expect(cueSpinAngle(CUE_SPIN_PERIOD_MS / 2)).toBeCloseTo(-Math.PI, 10);
    expect(cueSpinAngle(CUE_SPIN_PERIOD_MS / 4)).toBeCloseTo(-Math.PI / 2, 10);
  });
});
