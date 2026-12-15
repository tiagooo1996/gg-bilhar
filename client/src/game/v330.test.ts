// GG Bilhar v3.3 — troféu bonito ao lado das Medalhas, imagens de
// tacos padronizadas (card 960x640, quadro 3:2) e recortes de
// fragmentos sem achatamento (canvas 1024x384, plano na proporção
// exata, sem clamp de largura).

import { describe, test, expect } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { FRAGMENT_CUE_ART } from "./fragmentCue";
import { TROPHY_ART, TROPHY_IMAGES } from "./trophyImages";
import { ACHIEVEMENTS } from "./catalog";

const HERE = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(HERE, "..", "App.tsx"), "utf8");
const fragmentCue = readFileSync(join(HERE, "fragmentCue.ts"), "utf8");
const itemImages = readFileSync(join(HERE, "itemImages.ts"), "utf8");

/** Dimensões de um WebP (VP8/VP8L/VP8X) sem dependência externa. */
function webpSize(path: string): [number, number] {
  const b = readFileSync(path);
  const kind = b.toString("ascii", 12, 16);
  if (kind === "VP8X") return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
  if (kind === "VP8L") {
    const v = b.readUInt32LE(21);
    return [(v & 0x3fff) + 1, ((v >> 14) & 0x3fff) + 1];
  }
  // VP8 lossy: frame tag + magic + escala/dimensões
  return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
}
const asset = (n: string) => join(HERE, "..", "assets", n);

describe("v3.3 troféu bonito", () => {
  test("arte do troféu GG existe e é quadrada", () => {
    expect(TROPHY_ART).toBeTruthy();
    expect(existsSync(asset("trofeu-gg.webp"))).toBe(true);
    const [w, h] = webpSize(asset("trofeu-gg.webp"));
    expect(w).toBe(h);
  });
  test("perfil, vitória e torneios usam a arte (não o ícone genérico)", () => {
    expect(app).toContain("TROPHY_ART");
    expect(app.match(/src=\{TROPHY_ART\}/g)?.length).toBe(3);
    expect(app).not.toContain('<Trophy size={40} className="shrink-0');
    expect(app).not.toContain("<Trophy size={44}");
  });
});

describe("v3.3 tacos padronizados e sem achatamento", () => {
  test("toda arte de card de taco é 960x640 (3:2)", () => {
    const cards = [
      "taco-dragon-free", "taco-dragon-elite", "taco-dourado", "taco-roxo-neon",
      "taco-cristal", "taco-prata", "taco-vermelho", "taco-coroa-gg",
      "taco-black-anime-card",
      "taco-frag-bambu", "taco-frag-retro", "taco-frag-tsunami", "taco-frag-vulcao",
      "taco-frag-fenix", "taco-frag-tempestade", "taco-frag-samurai",
      "taco-frag-dragao-celestial", "taco-frag-rei-gg",
    ];
    for (const n of cards) expect(webpSize(asset(`${n}.webp`))).toEqual([960, 640]);
  });
  test("textura do Black Anime na partida continua a original", () => {
    expect(itemImages).toContain("taco-black-anime-card.webp");
    const blackAnime = readFileSync(join(HERE, "blackAnimeCue.ts"), "utf8");
    expect(blackAnime).toContain('from "../assets/taco-black-anime.webp"');
  });
  test("recortes de fragmentos: canvas único 1024x384", () => {
    for (const n of ["bambu", "retro", "tsunami", "vulcao", "fenix", "tempestade", "samurai", "dragao-celestial", "rei-gg"]) {
      expect(webpSize(asset(`taco-frag-${n}-cut.webp`))).toEqual([1024, 384]);
    }
  });
  test("plano 3D na proporção exata, sem clamp que achata", () => {
    for (const art of Object.values(FRAGMENT_CUE_ART)) {
      expect(art.aspect).toBe(384 / 1024);
    }
    // v3.6 (dono: "deixa como tava"): arte aprovada volta à
    // partida, contida (0,32 local) — sem Vassoura gigante
    expect(fragmentCue).toContain("opts?.preview ? 0.58 : 0.32");
    expect(fragmentCue).not.toContain("art.aspect * 1.134 * 1.5");
    expect(fragmentCue).not.toContain("Math.min(0.66");
  });
  test("eixo da arte alinhado ao núcleo (Bambu não parece 2 tacos)", () => {
    // O recorte do Bambu nasce com o eixo ~47px acima do centro;
    // sem compensação o núcleo dourado aparecia ao lado da arte.
    expect(FRAGMENT_CUE_ART["cue-frag-bambu"]!.axisY).toBeLessThan(160);
    for (const art of Object.values(FRAGMENT_CUE_ART)) {
      expect(art.axisY).toBeGreaterThan(100);
      expect(art.axisY).toBeLessThan(284);
    }
    // v3.5: compensação com o zoom do plano; núcleo com corpo de
    // taco procedural (o fino da v3.3/v3.4 foi reprovado no celular)
    expect(fragmentCue).toContain("mesh.position.set(-((192 - art.axisY) / 384) * W * crop");
    expect(fragmentCue).toContain("seg(0.0215, 0.0335, 0.62");
  });
  test("quadros 3:2 nas telas de taco (fragmentos, detalhe, passe)", () => {
    expect(app.match(/aspect-\[3\/2\] w-full object-contain/g)?.length).toBeGreaterThanOrEqual(2);
    expect(app).toContain('item.category === "tacos" ? "w-[72px]"');
    expect(app).not.toContain('ITEM_IMAGES["cue-gold"]} alt="" className="h-10 w-10');
  });
  test("2 conquistas difíceis com arte, progresso e PT/EN", () => {
    const hard = ACHIEVEMENTS.filter((a) => a.id === "online-wins-500" || a.id === "pot-5000");
    expect(hard.map((a) => a.title)).toEqual(["Lenda Viva GG", "Imortal da Mesa"]);
    expect(ACHIEVEMENTS.length).toBe(12);
    for (const a of hard) {
      expect(TROPHY_IMAGES[a.id]).toBeTruthy();
      expect(webpSize(asset(`trofeu-${a.id}.webp`))).toEqual([256, 256]);
    }
    expect(app).toContain('case "online-wins-500":');
    expect(app).toContain("target: 5000");
    const i18n = readFileSync(join(HERE, "..", "i18n.ts"), "utf8");
    expect(i18n).toContain('"Lenda Viva GG": "Living Legend GG"');
    expect(i18n).toContain('"Imortal da Mesa": "Immortal of the Table"');
  });
  test("rodapé v3.3", () => {
    expect(app).toContain("GG Bilhar v4.10</p>");
  });
});
