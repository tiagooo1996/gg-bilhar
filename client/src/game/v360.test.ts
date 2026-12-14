// GG Bilhar v3.6 — dono reprovou a v3.5 ("os tacos nada a ver com
// as fotos e efeitos, mudou tudo") e definiu: "Corrija tudo, olha
// item por item, e deixa como tava e só melhore os tacos muito
// simples sem efeito". Grade volta ao 3D de antes (lazy, giro
// pausado na rolagem), arte aprovada volta à partida sobre o núcleo
// grosso, tacos simples ganham arte/efeito/identidade.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const app = read("../App.tsx");
const preview = read("./ItemPreview.tsx");
const fragmentCue = read("./fragmentCue.ts");
const catalog = read("./catalog.ts");
const itemImages = read("./itemImages.ts");
const theme = read("../theme.css");
const cueArt = read("./cueArt.ts");

describe("v3.6 grade como antes da v3.5 (3D lazy, sem desenho CSS)", () => {
  test("ItemPreviewLazy monta o 3D perto da tela e desmonta longe", () => {
    const lazy = preview.slice(preview.indexOf("export function ItemPreviewLazy"));
    expect(lazy).toContain("IntersectionObserver");
    expect(lazy).toContain("<ItemPreview");
    expect(lazy).not.toContain("gg-cue-sway");
    expect(lazy).not.toContain("clipPath");
    expect(lazy).not.toContain("object-cover");
    expect(lazy).not.toContain('"172%"');
  });
  test("sem CSS de balanço da v3.5", () => {
    expect(theme).not.toContain("gg-cue-sway");
  });
  test("placeholder longe da tela é a arte real inteira (contain)", () => {
    const lazy = preview.slice(preview.indexOf("export function ItemPreviewLazy"));
    expect(lazy).toContain("object-contain");
  });
});

describe("v3.6 partida: arte aprovada sobre núcleo grosso", () => {
  test("núcleo dos fragmentos com medidas do taco procedural", () => {
    expect(fragmentCue).toContain("seg(0.0215, 0.0335, 0.62, -1.4, wrapMat)");
    expect(fragmentCue).toContain("opts?.preview ? 1.35 : 2.4");
  });
  test("plano de arte contido na loja E na partida (identidade = foto)", () => {
    expect(fragmentCue).toContain("opts?.preview ? 0.58 : 0.32");
    expect(fragmentCue).toContain("opts?.preview ? 2.0 : 3.1");
    expect(fragmentCue).not.toContain("stripTex");
  });
  test("emblemas próprios na base continuam", () => {
    for (const id of [
      "cue-frag-bambu", "cue-frag-retro", "cue-frag-tsunami", "cue-frag-vulcao",
      "cue-frag-fenix", "cue-frag-tempestade", "cue-frag-samurai",
      "cue-frag-dragao-celestial", "cue-frag-rei-gg", "cue-noel", "cue-vassoura",
    ]) {
      expect(fragmentCue).toContain(`case "${id}"`);
    }
  });
});

describe("v3.6 tacos simples com arte e efeito", () => {
  test("todo taco e skin tem arte real registrada", () => {
    for (const id of [
      "cue-classic", "cue-pro-black", "cue-madeira-nobre", "cue-elite",
      "cue-legend", "cue-aurora", "cue-eclipse", "cue-prisma",
      "cue-foguete-espacial", "cue-katana", "skin-gelo-eterno", "skin-rena-noel",
    ]) {
      expect(itemImages).toContain(`"${id}"`);
    }
  });
  test("clássico, profissional e madeira nobre ganharam efeito (cueGlow)", () => {
    for (const id of ["cue-classic", "cue-pro-black", "cue-madeira-nobre"]) {
      const line = catalog.split("\n").find((l) => l.includes(`id: "${id}"`)) ?? "";
      expect(line).toContain("cueGlow:");
    }
  });
  test("designs simples enriquecidos", () => {
    expect(cueArt).toContain("v3.6 (dono:");
    expect(cueArt).toContain("v3.6: carbono");
    expect(cueArt).toContain("v3.6: Elite GG");
  });
  test("rodapé v3.6", () => {
    expect(app).toContain("GG Bilhar v3.6</p>");
  });
});
