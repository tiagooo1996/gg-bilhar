import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const theme = readFileSync(join(root, "theme.css"), "utf8");
const preview = readFileSync(join(root, "game/ItemPreview.tsx"), "utf8");

describe("v5.1 botão com letra saindo + fantasma residual", () => {
  test("rodapé v5.1", () => {
    expect(app).toContain("GG Bilhar v5.5</p>");
  });
  test("contenção global de botões e dock sem blur", () => {
    expect(theme).toContain('button, [role="button"] { min-width: 0; max-width: 100%; }');
    expect(theme).toContain("letter-spacing: 0.02em");
    expect(theme).toContain(".gg-bottom-nav { backdrop-filter: none;");
    expect(theme).not.toContain("backdrop-filter: blur");
    expect(theme).toContain(".gg-shop-card .gg-btn-gold, .gg-shop-card .gg-btn-primary");
  });
  test("botões nomeados cabem: fragmentos, GIRAR, nav, coleção", () => {
    expect(app).toContain('px-1 py-1.5 text-[11px] tracking-normal whitespace-nowrap');
    expect(app).toContain("h-[64px] min-h-0 w-[64px]");
    expect(theme).toContain(".gg-btn-gold.absolute");
    expect(app).toContain('text-[10.5px] leading-tight font-black tracking-tight whitespace-nowrap');
  });
  test("grade da loja sem camada viva capaz de duplicar", () => {
    expect(preview).toContain("liveSpin = false");
    expect(preview).not.toContain("data-gg-freeze");
    // detalhe do item mantém o giro vivo (uma prévia, fora da grade)
    expect(app).toContain("liveSpin />");
  });
});
