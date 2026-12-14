// GG Bilhar v3.7 — dono testou a v3.6 e mandou print da Vassoura
// na partida ("Que coisa mais horrorosa"): lápis gigante com palha
// enrolada no meio. Causas: núcleo com coreScale 2,4 (base com 94%
// do diâmetro da bola), plano da arte deslocado ao lado do cabo e
// cone de palha afunilando para trás (inverso de vassoura). Agora a
// Vassoura é modelo 3D próprio e o núcleo dos demais tacos de arte
// volta à espessura de taco de verdade.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const app = read("../App.tsx");
const fragmentCue = read("./fragmentCue.ts");
const catalog = read("./catalog.ts");

describe("v3.7 Vassoura: modelo 3D próprio, sem lápis gigante", () => {
  test("rodapé v3.7", () => {
    expect(app).toContain("GG Bilhar v3.7</p>");
  });
  test("vassoura desvia do caminho genérico (sem plano de arte)", () => {
    expect(fragmentCue).toContain('if (cueId === "cue-vassoura") return buildBroomCue(flameTexture, opts?.preview);');
    expect(fragmentCue).toContain("function buildBroomCue");
  });
  test("feixe de palha abre da amarração para a extremidade (lathe + cerdas)", () => {
    expect(fragmentCue).toContain("LatheGeometry");
    expect(fragmentCue).toContain("InstancedMesh");
    // perfil: raio máximo perto da extremidade, pescoço estreito na amarração
    expect(fragmentCue).toContain("[0.094, 0.11]");
    expect(fragmentCue).toContain("[0.03, 0.42]");
    // o cone invertido antigo não volta
    expect(fragmentCue).not.toContain("coneBack(0.052, 0.3, -1.86, straw)");
  });
  test("amarração com corda e faixa vermelha, cabo com veios de madeira", () => {
    expect(fragmentCue).toContain("ropeMat");
    expect(fragmentCue).toContain("redMat");
    expect(fragmentCue).toContain("woodTex");
    expect(fragmentCue).toContain("strawTex");
  });
  test("descrição diz palha na base, não na ponta", () => {
    expect(catalog).toContain("cerdas de palha amarradas na base");
    expect(catalog).not.toContain("cerdas de palha amarradas na ponta");
  });
});

describe("v3.7 espessura dos tacos de arte na partida", () => {
  test("núcleo sem o coreScale 2,4 do lápis gigante", () => {
    expect(fragmentCue).toContain("opts?.preview ? 1.35 : 1.25");
    expect(fragmentCue).not.toContain("opts?.preview ? 1.35 : 2.4");
  });
  test("preço, stats e habilidade da Vassoura intactos", () => {
    const line = catalog.split("\n").find((l) => l.includes('"cue-vassoura"'))!;
    expect(line).toContain("price: 5500");
    expect(catalog).toContain("stats: { precisao: 84, forca: 88, efeito: 95, controle: 82 }");
    expect(catalog).toContain('"Varredura Mágica"');
  });
});
