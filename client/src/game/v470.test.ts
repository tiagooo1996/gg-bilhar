import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MAX_CONCURRENT_PREVIEW_RENDERS } from "./previewSnapshot";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const theme = readFileSync(join(root, "theme.css"), "utf8");
const preview = readFileSync(join(root, "game/ItemPreview.tsx"), "utf8");

describe("v4.7 lag da rolagem + cartão compacto + stats sutis", () => {
  test("rodapé v4.7", () => {
    expect(app).toContain("GG Bilhar v4.9</p>");
  });

  test("fundo em camada fixa única, sem background-attachment fixed", () => {
    const v47 = theme.slice(theme.indexOf("v4.7 — lag"));
    expect(v47).toContain("body::after");
    expect(v47).toContain("position: fixed");
    expect(v47).not.toContain("background-attachment: fixed");
  });

  test("cartão com content-visibility e sombra contida", () => {
    const v47 = theme.slice(theme.indexOf("v4.7 — lag"));
    expect(v47).toContain("content-visibility: auto");
    expect(v47).toContain("contain-intrinsic-size: auto 440px");
    expect(v47).toContain(".gg-shop-card .gg-btn-gold::after");
    expect(v47).toContain("animation: none");
  });

  test("3D novo só monta com a rolagem parada; teto de contextos menor", () => {
    expect(preview).toContain("(!scrolling || hasSlot)");
    expect(MAX_CONCURRENT_PREVIEW_RENDERS).toBe(4);
  });

  test("taco maior no cartão e botão Ver fragmentos em uma linha", () => {
    expect(app).toContain("h-[185px]");
    expect(app).toContain("text-[13px] whitespace-nowrap");
  });

  test("stats pequenos e sutis no componente único padronizado", () => {
    expect(app).toContain('data-statbars={compact ? "compact" : "padrao"}');
    expect(app).toContain('compact ? "text-[9px]" : "text-[10px]"');
    expect(app).toContain('compact ? "h-[3px]" : "h-1"');
    // todos os lugares usam o mesmo componente
    expect(app.match(/<StatBars/g)?.length).toBeGreaterThanOrEqual(5);
  });
});
