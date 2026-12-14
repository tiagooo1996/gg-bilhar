// GG Bilhar v3.5 — print do dono na v3.4: "os tacos ainda fino, até
// na partida e são quase todos iguais e ainda tá bugando a página de
// rolagem os taco" + Noel/Vassoura refeitos realistas. Regra dele:
// só entregar quando estiver bom e realista.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const app = read("../App.tsx");
const preview = read("./ItemPreview.tsx");
const fragmentCue = read("./fragmentCue.ts");
const catalog = read("./catalog.ts");
const itemImages = read("./itemImages.ts");
const theme = read("../theme.css");

describe("v3.5 rolagem da loja sem WebGL na grade", () => {
  test("ItemPreviewLazy é arte/CSS, sem canvas nem IntersectionObserver", () => {
    const lazy = preview.slice(preview.indexOf("export function ItemPreviewLazy"));
    expect(lazy).not.toContain("<canvas");
    expect(lazy).not.toContain("IntersectionObserver");
    expect(lazy).not.toContain("WebGLRenderer");
    expect(lazy).toContain("CUE_CUT_IMAGES");
    expect(lazy).toContain("gg-cue-sway");
  });
  test("balanço só em transform e respeita reduced-motion", () => {
    expect(theme).toContain("@keyframes gg-cue-sway");
    expect(theme).toContain("prefers-reduced-motion");
  });
  test("só tacos da aba Tacos balançam; skins estáticas", () => {
    expect(preview).toContain('const sway = spin && item.category === "tacos"');
  });
});

describe("v3.5 tacos com corpo e silhueta própria", () => {
  test("núcleo dos fragmentos com medidas do taco procedural", () => {
    expect(fragmentCue).toContain("seg(0.0215, 0.0335, 0.62, -1.4, wrapMat)");
    expect(fragmentCue).toContain("opts?.preview ? 1.35 : 2.4");
    expect(fragmentCue).not.toContain("2.15 : 1.45");
  });
  test("cada taco de fragmentos tem emblema 3D próprio na base", () => {
    for (const id of [
      "cue-frag-bambu", "cue-frag-retro", "cue-frag-tsunami", "cue-frag-vulcao",
      "cue-frag-fenix", "cue-frag-tempestade", "cue-frag-samurai",
      "cue-frag-dragao-celestial", "cue-frag-rei-gg",
    ]) {
      expect(fragmentCue).toContain(`case "${id}"`);
    }
  });
  test("sem plano de arte na partida (Vassoura gigante nunca mais)", () => {
    // print do dono: plano de 1,19 local renderizava 0,74 de largura
    // na partida (7,7 bolas). Agora 0,27 local / faixa central 3,4.
    expect(fragmentCue).toContain("opts?.preview ? 0.58 : 0.32");
    expect(fragmentCue).toContain("opts?.preview ? 2.0 : 3.1");
    expect(fragmentCue).toContain("if (opts?.preview) {");
    expect(fragmentCue).toContain("CanvasTexture");
    expect(fragmentCue).not.toContain("art.aspect * 1.134 * 1.5");
  });
  test("grade usa recorte transparente grande dos fragmentos", () => {
    expect(itemImages).toContain("CUE_CUT_IMAGES");
    expect(preview).toContain('"148%" : "172%"');
  });
});

describe("v3.5 Noel e Vassoura realistas", () => {
  test("arte própria de card e recorte registrada", () => {
    expect(itemImages).toContain('"cue-noel"');
    expect(itemImages).toContain('"cue-vassoura"');
  });
  test("modelo da partida usa a arte realista (shape fragmento)", () => {
    expect(catalog).toContain('id: "cue-noel"');
    expect(fragmentCue).toContain('"cue-noel"');
    expect(fragmentCue).toContain('"cue-vassoura"');
  });
  test("rodapé v3.5", () => {
    expect(app).toContain("GG Bilhar v3.5</p>");
  });
});
