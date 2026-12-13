import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const catalog = readFileSync(new URL("./catalog.ts", import.meta.url), "utf8");
const shopArt = readFileSync(new URL("./ShopArt.tsx", import.meta.url), "utf8");
const server = readFileSync(new URL("../../../server/src/actions.ts", import.meta.url), "utf8");

describe("v2.92 Moldura VIP com arte própria", () => {
  test("catálogo usa a arte vip, não mais o anel CSS com coroinha", () => {
    expect(catalog).toContain('id: "frame-vip"');
    expect(catalog).toContain('frameArt: "vip"');
    expect(catalog).not.toContain('frameArt: "crown", christmas');
  });

  test("FrameArt renderiza a imagem da moldura com centro transparente", () => {
    expect(shopArt).toContain('import molduraVip from "../assets/moldura-vip.webp"');
    expect(shopArt).toContain('kind === "vip"');
    expect(shopArt).toContain("size * 1.51");
    // ajuste do Tiago: anel fino + placa "VIP" embaixo
    expect(shopArt).toContain('placa "VIP" embaixo');
    expect(catalog).toContain("Moldura dourada fina com gemas roxas, coroa e placa VIP");
  });

  test("override antigo do Admin com crown não esconde a arte nova", () => {
    expect(catalog).toContain('item.id === "frame-vip" && item.frameArt === "crown"');
  });

  test("servidor aceita frameArt vip ao salvar no Admin", () => {
    expect(server).toContain('"christmas", "vip"');
  });

  test("arte também na placa da partida do próprio jogador", () => {
    expect(app).toContain('profile.equippedFrame === "frame-vip"');
    expect(app).toContain('<FrameArt kind="vip" size={40} />');
  });

  test("rodapé v2.93", () => {
    expect(app).toContain("GG Bilhar v2.93</p>");
  });
});
