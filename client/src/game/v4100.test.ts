import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const theme = readFileSync(join(root, "theme.css"), "utf8");
const preview = readFileSync(join(root, "game/ItemPreview.tsx"), "utf8");

describe("v4.10 tacos fantasmas na rolagem da loja", () => {
  test("rodapé v4.10", () => {
    expect(app).toContain("GG Bilhar v5.2</p>");
  });

  test("v5.1: grade sem 3D vivo — só foto fiel, giro vivo só no detalhe", () => {
    expect(preview).not.toContain('data-gg-freeze="1"');
    expect(preview).toContain("liveSpin = false");
    expect(preview).toContain('const spinning = liveSpin && spin && item.category === "tacos"');
    expect(preview).toContain('visibility: scrolling || !spinning ? "hidden" : "visible"');
    expect(preview).toContain("data-preview-snapshot={item.id}");
  });

  test("cartão sem content-visibility (pintura atrasada no WebView)", () => {
    expect(theme).not.toContain("content-visibility: auto");
    expect(theme).not.toContain("contain-intrinsic-size");
  });

  test("arte de reserva sem caixa preta e foto fiel mais rápida", () => {
    expect(preview).toContain('mixBlendMode: "screen"');
    expect(preview).toContain("capture, 300); // v4.10");
  });
});
