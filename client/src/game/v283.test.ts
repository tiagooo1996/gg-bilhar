import { describe, expect, test } from "bun:test";
import { cueThicknessScale } from "./engine";

// v2.83 (prints do dono no celular): taco proporcional na partida.
describe("v2.83 taco proporcional", () => {
  test("espessura menor que a antiga ampliação de 1,12", () => {
    expect(cueThicknessScale(undefined)).toBeLessThan(0.85);
    expect(cueThicknessScale("gohanstaff")).toBeLessThan(0.85);
    expect(cueThicknessScale("blackanime")).toBeLessThan(0.8);
  });
});
