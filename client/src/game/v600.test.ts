// GG Bilhar v6.0 — Tiago na v5.9: "As bolas tá show, porém a loja a
// mesma merda". Causa: a grade fotografava cada cartão em WebGL no
// aparelho dele (arte de reserva deitada/fina trocando para a foto
// diagonal/grossa, fila de renders, montagem só com rolagem parada,
// captura adiada no scroll, contexto perdido, textura depois da
// foto, cache só em memória). Correção de arquitetura: foto de cada
// taco/mesa pré-gerada no build do modelo real; grade com <img>
// puro, zero WebGL rolando; 3D vivo só no detalhe; item editado/
// customizado volta ao caminho 3D pelo hash visual.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { SHOP_ITEMS } from "./catalog";
import { previewVisualHash, previewVisualKey } from "./previewSnapshot";
import { SHOP_PREVIEW_IMAGES } from "./shopPreviewImages";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const shopPreview = readFileSync(join(root, "game/ShopPreview.tsx"), "utf8");

describe("v6.0 loja com foto estática pré-gerada", () => {
  test("rodapé v6.0", () => {
    expect(app).toContain("GG Bilhar v6.0</p>");
  });

  test("todo taco e mesa do catálogo tem foto estática nos 2 formatos", () => {
    const items = SHOP_ITEMS.filter((i) => i.category === "tacos" || i.category === "mesas");
    expect(items.length).toBe(54);
    for (const item of items) {
      const photo = SHOP_PREVIEW_IMAGES[item.id];
      expect(photo, item.id).toBeDefined();
      for (const suffix of ["", "-wide"]) {
        const file = join(root, "assets/shop-preview", `${item.id}${suffix}.webp`);
        expect(existsSync(file), file).toBe(true);
        expect(statSync(file).size, file).toBeGreaterThan(3000);
      }
    }
    expect(Object.keys(SHOP_PREVIEW_IMAGES).length).toBe(items.length);
  });

  test("hash da foto bate com o desenho atual (foto velha não entra)", () => {
    for (const item of SHOP_ITEMS) {
      const photo = SHOP_PREVIEW_IMAGES[item.id];
      if (!photo) continue;
      expect(photo.visualHash, item.id).toBe(previewVisualHash(previewVisualKey(item)));
    }
    // desenho editado pelo Admin muda o hash → grade volta ao 3D
    const cue = SHOP_ITEMS.find((i) => i.id === "cue-gold")!;
    const edited = { ...cue, cueColors: { shaft: "#000000", wrap: "#111111", tip: "#222222" } };
    expect(previewVisualHash(previewVisualKey(edited))).not.toBe(
      SHOP_PREVIEW_IMAGES["cue-gold"]!.visualHash,
    );
  });

  test("grade usa ShopPreview (<img>), sem montar ItemPreview direto", () => {
    expect(app).toContain('import { ShopPreview as ItemPreviewLazy } from "./game/ShopPreview"');
    expect(app).not.toContain('import("./game/ItemPreview")');
    expect(shopPreview).toContain("data-shop-preview={item.id}");
    expect(shopPreview).toContain('loading="lazy"');
    expect(shopPreview).toContain("object-contain");
  });

  test("3D vivo só no detalhe (liveSpin) ou sem foto válida", () => {
    expect(shopPreview).toContain("!liveSpin && photo");
    expect(shopPreview).toContain('import("./ItemPreview")');
    expect(app).toContain("<ItemPreviewLazy item={selected} height={190}");
    expect(app).toContain("liveSpin />");
  });

  test("superfícies deitadas usam a foto larga", () => {
    expect(shopPreview).toContain("wide ? photo.wideSrc : photo.src");
    expect(app).toContain("height={132} spin wide");
    expect(app).toContain("height={110} spin={item.category === \"tacos\"} wide");
  });

  test("bolas aprovadas intactas (disco único, lisa x listrada)", () => {
    const engine = readFileSync(join(root, "game/engine.ts"), "utf8");
    expect(engine).toContain("CircleGeometry(BALL_R * 0.985, 32)");
    expect(engine).toContain("g.fillRect(0, 82, 256, 92)");
  });
});
