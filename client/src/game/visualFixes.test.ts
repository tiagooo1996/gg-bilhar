// Pente fino 2026-12-13 (frente visual): regressões dos achados
// B-A3/B-A4/B-A5/B-A7/B-V3/B-V6 — base do taco visível na mira,
// molduras/mesas/efeitos distinguíveis, "Sem Efeito" sem rastro.
import { describe, expect, test } from "bun:test";
import { SHOP_ITEMS, feltPatternOf, itemById } from "./catalog";
import { cueAimScaleZ, cueNaturalLength, fxTrailKind } from "./engine";
import { effectiveCueDesign } from "./cueArt";
import { fxKindOf } from "./ShopArt";

describe("base do taco visível na mira (B-A3)", () => {
  const aspect390 = 390 / 844;
  test("saída (branca embaixo, mirando para cima): base cabe na tela", () => {
    for (const shape of ["broom", "rocketship", "katana", "reindeer", "blackanime", "christmas-art"]) {
      const scale = cueAimScaleZ(-0.6, 0, 0, 0.078, shape, aspect390);
      const buttX = -0.6 - 0.078 * 0.9 - cueNaturalLength(shape) * 0.9 * scale;
      // área visível em pé vai até ~-1,66 no eixo longo
      expect(buttX).toBeGreaterThan(-1.62);
      expect(scale).toBeGreaterThanOrEqual(0.38);
      expect(scale).toBeLessThan(1);
    }
  });
  test("branca no centro mirando para o fundo: taco quase inteiro", () => {
    const scale = cueAimScaleZ(0.6, 0, 0, 0.078, "broom", aspect390);
    expect(scale).toBeGreaterThan(0.85);
  });
  test("mira de lado perto da tabela: encurta mais, sem sumir", () => {
    const scale = cueAimScaleZ(0, 0.5, Math.PI / 2, 0.078, "rocketship", aspect390);
    expect(scale).toBeGreaterThanOrEqual(0.38);
    expect(scale).toBeLessThan(0.6);
  });
  test("360px também cabe", () => {
    const scale = cueAimScaleZ(-0.6, 0, 0, 0.078, "rocketship", 360 / 800);
    const buttX = -0.6 - 0.078 * 0.9 - cueNaturalLength("rocketship") * 0.9 * scale;
    expect(buttX).toBeGreaterThan(-1.66);
  });
});

describe("Sem Efeito desliga o rastro (B-A7)", () => {
  test("fxColor vazio = nenhum rastro, mesmo com glow", () => {
    expect(fxTrailKind("")).toBe("none");
    expect(fxKindOf(itemById("fx-none"))).toBe("none");
  });
  test("gelo, neve e diamante têm forma e cor distintas", () => {
    const ice = itemById("fx-ice");
    const snow = itemById("fx-neve");
    const diamond = itemById("fx-diamond");
    expect(new Set([ice.fxColor, snow.fxColor, diamond.fxColor]).size).toBe(3);
    expect(fxTrailKind(ice.fxColor!)).toBe("ice");
    expect(fxTrailKind(snow.fxColor!)).toBe("snow");
    expect(fxTrailKind(diamond.fxColor!)).toBe("diamond");
    expect(fxKindOf(ice)).toBe("ice");
    expect(fxKindOf(snow)).toBe("snow");
    expect(fxKindOf(diamond)).toBe("diamond");
  });
});

describe("molduras distinguíveis com arte própria (B-A5)", () => {
  test("Neon != Elite e Dourada != Dragon na cor da borda", () => {
    expect(itemById("frame-neon").frameCss).not.toBe(itemById("frame-elite").frameCss);
    expect(itemById("frame-gold").frameCss).not.toBe(itemById("frame-dragon").frameCss);
  });
  test("toda moldura tem frameArt e Dragon/Medalha têm arte própria", () => {
    for (const item of SHOP_ITEMS.filter((i) => i.category === "molduras")) {
      expect(item.frameArt).toBeTruthy();
    }
    expect(itemById("frame-dragon").frameArt).toBe("gems");
    expect(itemById("medal-dragon").frameArt).toBe("medal");
  });
});

describe("itens parecidos diferenciados (B-V6)", () => {
  test("mesas gêmeas têm feltro/trilho diferentes", () => {
    const a = itemById("table-neon");
    const b = itemById("table-neon-roxa");
    expect(a.felt).not.toBe(b.felt);
    expect(a.rail).not.toBe(b.rail);
    expect(itemById("table-diamond").felt).not.toBe(itemById("table-blue").felt);
    expect(feltPatternOf(itemById("table-diamond"))).toBe("diamante");
    expect(itemById("table-green").felt).not.toBe(itemById("table-madeira-clara").felt);
  });
  test("Prisma e Cristal: design e brilho diferentes", () => {
    expect(itemById("cue-prisma").cueDesign).toBe("prism-art");
    expect(itemById("cue-crystal").cueDesign).toBe("crystal");
    expect(itemById("cue-prisma").cueGlow).not.toBe(itemById("cue-crystal").cueGlow);
  });
  test("Rena não usa o design do Noel; Black Anime não reusa red-flames", () => {
    expect(effectiveCueDesign("christmas-art", "reindeer")).toBe("reindeer-art");
    expect(effectiveCueDesign("christmas-art", undefined)).toBe("christmas-art");
    expect(effectiveCueDesign("red-flames", "blackanime")).toBe("black-anime-art");
    expect(effectiveCueDesign("red-flames", undefined)).toBe("red-flames");
  });
  test("Mesa Preta promete o logo GG, não coroa", () => {
    expect(itemById("table-black").blurb).toContain("logo GG");
    expect(itemById("table-black").blurb).not.toContain("coroa");
  });
});

describe("bolas (B-A4)", () => {
  test("Douradas sem disco da cor da bola (não viram moeda)", () => {
    const douradas = itemById("balls-douradas");
    expect(douradas.ballDisc).not.toBe(douradas.ballColors![1]);
  });
  test("Neon com cores vivas e distintas entre lisas", () => {
    const neon = itemById("balls-neon");
    const solids = [1, 2, 3, 4, 5, 6, 7].map((n) => neon.ballColors![n]);
    expect(new Set(solids).size).toBe(7);
    expect(neon.ballGlow).toBe(true);
  });
});
