import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { aimTargetGuideLength, cueFrameFadeTarget } from "./engine";

const engine = readFileSync(new URL("./engine.ts", import.meta.url), "utf8");
const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");

// v2.86 (print do dono): "a linha não pode chegar até a caçapa se
// não fica muito fácil" + taco fantasma perto da tabela.
describe("v2.86 guia da bola-alvo nunca chega à caçapa", () => {
  test("guia comum é trecho curto, Precisão alonga só um pouco", () => {
    const fraca = aimTargetGuideLength({ precisao: 40, pocketAlong: 1.2 });
    const forte = aimTargetGuideLength({ precisao: 100, pocketAlong: 1.2 });
    expect(fraca).toBeGreaterThan(0.15);
    expect(forte).toBeGreaterThan(fraca);
    expect(forte).toBeLessThan(0.3); // longe da caçapa a 1,2 de distância
  });

  test("bola colada na caçapa: guia para bem antes da boca", () => {
    for (const along of [0.18, 0.25, 0.4, 0.8]) {
      const len = aimTargetGuideLength({ precisao: 100, pocketAlong: along });
      // ponta da linha fica ≥0,13 do centro da caçapa (boca ~0,066)
      expect(along - len).toBeGreaterThanOrEqual(0.13);
    }
  });

  test("habilidade mostra mais, mas também não encosta na caçapa", () => {
    const comum = aimTargetGuideLength({ precisao: 70, pocketAlong: 1.0 });
    const hab = aimTargetGuideLength({ precisao: 70, ability: true, pocketAlong: 1.0 });
    const full = aimTargetGuideLength({ precisao: 70, full: true, pocketAlong: 1.0 });
    expect(hab).toBeGreaterThan(comum);
    expect(full).toBeGreaterThan(hab);
    const perto = aimTargetGuideLength({ precisao: 100, full: true, pocketAlong: 0.35 });
    expect(0.35 - perto).toBeGreaterThanOrEqual(0.13);
  });

  test("guia também para antes da tabela", () => {
    const len = aimTargetGuideLength({ precisao: 100, full: true, railAlong: 0.3 });
    expect(len).toBeLessThanOrEqual(0.27);
  });

  test("predict não estende mais a guia até a caçapa e halo é só de habilidade", () => {
    expect(engine).not.toContain("targetLen = along");
    expect(engine).toContain("pred.pocket && (extendGuides || fullTraj)");
  });
});

describe("v2.86 taco sempre legível perto da tabela", () => {
  test("fade mínimo 0,82 e só depois de passar da borda", () => {
    expect(cueFrameFadeTarget(0.5)).toBe(1);
    expect(cueFrameFadeTarget(1)).toBe(1);
    expect(cueFrameFadeTarget(1.2)).toBeGreaterThanOrEqual(0.82);
    expect(cueFrameFadeTarget(2)).toBe(0.82);
    expect(engine).not.toContain("Math.max(0.32, 1 - (m - 0.9)");
  });

  test("branca limpa: sem ponto vermelho pintado na bola da mesa", () => {
    expect(engine).not.toContain('rgba(220,38,38,0.85)');
  });
});

describe("v2.86 casinhas × mesa no estado do print (1–1)", () => {
  test("placa mostra exatamente as restantes do grupo", () => {
    // print: lisas restantes 2–7 na mesa e na placa; listradas
    // restantes 10,11,12,13,15 na mesa e na placa (caíram 1, 9, 14)
    const downed = [1, 9, 14];
    const solids = [1, 2, 3, 4, 5, 6, 7].filter((n) => !downed.includes(n));
    const stripes = [9, 10, 11, 12, 13, 14, 15].filter((n) => !downed.includes(n));
    expect(solids).toEqual([2, 3, 4, 5, 6, 7]);
    expect(stripes).toEqual([10, 11, 12, 13, 15]);
    // a placa deriva de hud.downed (mesma fonte da mesa), sem lista paralela
    expect(app).toContain("group.filter((n) => !hud.downed.includes(n))");
  });

  test("rodapé v2.86", () => {
    expect(app).toContain("GG Bilhar v2.86</p>");
  });
});
