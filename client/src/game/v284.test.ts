import { describe, expect, test } from "bun:test";
import { CUE_FIXED_RENDER_LENGTH, cueFixedScaleZ, cueNaturalLength, vividCss } from "./engine";

// v2.84 (print do dono): taco encolhendo/esticando + cores pálidas.
describe("v2.84 taco sem elástico", () => {
  test("todo taco renderiza com o mesmo comprimento fixo", () => {
    for (const shape of [undefined, "gohanstaff", "blackanime", "broom", "rocketship", "katana"]) {
      expect(cueNaturalLength(shape) * 0.9 * cueFixedScaleZ(shape)).toBeCloseTo(CUE_FIXED_RENDER_LENGTH, 6);
    }
  });
});

describe("v2.84 cores vivas", () => {
  test("vividCss satura sem trocar o matiz e preserva preto/branco", () => {
    expect(vividCss("#000000")).toBe("#000000");
    expect(vividCss("#ffffff")).toBe("#ffffff");
    const felt = vividCss("#1a7a4a", 0.26);
    expect(felt).not.toBe("#1a7a4a");
    // verde continua verde (canal G dominante)
    const g = parseInt(felt.slice(3, 5), 16);
    const r = parseInt(felt.slice(1, 3), 16);
    expect(g).toBeGreaterThan(r);
  });
});
