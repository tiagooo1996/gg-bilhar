// GG Bilhar v3.8 — dono aprovou a Vassoura da v3.7 ("Aí sim, a
// vassoura ficou bom") e pediu: "agora do mesmo jeito vai arrumar os
// tacos novos dos fragmentos". Os 9 tacos de fragmentos ganham
// modelo 3D próprio (peça a peça, no material de cada um), sem o
// plano de arte genérico sobre núcleo. Preços/fragmentos/habilidades/
// stats intactos; a arte aprovada continua a foto do detalhe.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const app = read("../App.tsx");
const fragmentCue = read("./fragmentCue.ts");
const catalog = read("./catalog.ts");

const BUILDERS: Array<[string, string]> = [
  ["cue-frag-bambu", "buildBambuCue"],
  ["cue-frag-retro", "buildRetroCue"],
  ["cue-frag-tsunami", "buildTsunamiCue"],
  ["cue-frag-vulcao", "buildVulcaoCue"],
  ["cue-frag-fenix", "buildFenixCue"],
  ["cue-frag-tempestade", "buildTempestadeCue"],
  ["cue-frag-samurai", "buildSamuraiCue"],
  ["cue-frag-dragao-celestial", "buildDragaoCue"],
  ["cue-frag-rei-gg", "buildReiGgCue"],
];

describe("v3.8 fragmentos: modelo 3D próprio, igual à Vassoura", () => {
  test("rodapé v3.8", () => {
    expect(app).toContain("GG Bilhar v3.8</p>");
  });
  test("cada fragmento tem builder próprio e desvia do genérico", () => {
    for (const [id, fn] of BUILDERS) {
      expect(fragmentCue).toContain(`function ${fn}`);
      expect(fragmentCue).toContain(`"${id}": ${fn}`);
    }
    expect(fragmentCue).toContain("const builder = FRAGMENT_BUILDERS[cueId];");
    expect(fragmentCue).toContain("if (builder) return builder(flameTexture, opts?.preview);");
  });
  test("identidade construída peça a peça", () => {
    // bambu com nós e folhas; retrô com marfim; tsunami com onda enrolada
    expect(fragmentCue).toContain("nós do bambu");
    expect(fragmentCue).toContain("anéis de marfim da arte");
    expect(fragmentCue).toContain("crista enrolada em espiral");
    // vulcão: lava só nas rachaduras (emissiveMap)
    expect(fragmentCue).toContain("emissiveMap: lavaTex");
    // fênix: penas em leque + cabeça; tempestade: raio em relevo + nuvens
    expect(fragmentCue).toContain("penas em leque ao longo da base");
    expect(fragmentCue).toContain("raio roxo em relevo");
    // samurai: tsuba + cordão trançado; dragão enrolado; coroa do Rei GG
    expect(fragmentCue).toContain("tsuba: guarda dourada larga");
    expect(fragmentCue).toContain("corpo do dragão enrolado no cabo");
    expect(fragmentCue).toContain("A COROA na base");
  });
  test("corpo de taco de verdade (mesmo raio da Vassoura aprovada, reforçado)", () => {
    expect(fragmentCue).toContain("const R = preview ? 3.0 : 1.3;");
  });
  test("fragmentos, preços e habilidades intactos", () => {
    for (const [id] of BUILDERS) {
      const line = catalog.split("\n").find((l) => l.includes(`"${id}"`))!;
      expect(line).toContain("fragmentOnly: true");
      expect(line).toContain("price: 0");
    }
    expect(catalog).toContain("fragmentCost: 5");
    expect(catalog).toContain("fragmentCost: 12");
    expect(catalog).toContain("fragmentCost: 40");
    expect(catalog).toContain("fragmentCost: 100");
  });
});
