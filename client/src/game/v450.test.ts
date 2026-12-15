// GG Bilhar v4.5 — UI Kit do dono: só acabamento visual que soma
// (paleta/painéis/botões/glow), sem tocar mecânica nem layout.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const theme = readFileSync(new URL("../theme.css", import.meta.url), "utf8");

describe("v4.5 UI Kit", () => {
  test("rodapé v4.5", () => {
    expect(app).toContain("GG Bilhar v5.2</p>");
  });

  test("paleta e acabamento do kit aplicados em CSS", () => {
    expect(theme).toContain("--bg: #080b20");
    expect(theme).toContain("--gold: #e2b447");
    expect(theme).toContain(".gg-bottom-nav");
    expect(theme).toContain(".gg-nav-tab-active");
    expect(theme).toContain(".gg-kit-score");
    expect(theme).toContain(".gg-kit-turn");
    expect(app).toContain("gg-bottom-nav");
    expect(app).toContain("gg-match-medallion"); // v5.2: medalha central no lugar do placar do kit
  });

  test("glows do kit otimizados existem e são leves", () => {
    for (const name of ["roxo", "dourado", "azul"]) {
      const url = new URL(`../assets/ui-kit-glow-${name}.webp`, import.meta.url);
      expect(existsSync(url)).toBe(true);
    }
    expect(theme).toContain("ui-kit-glow-roxo.webp");
    expect(theme).toContain("ui-kit-glow-azul.webp");
  });

  test("mecânica intocada: sensibilidade e foto fiel preservadas", () => {
    expect(app).toContain("AIM_SENSITIVITY_FACTORS");
    expect(app).toContain("beginAimDrag");
    const preview = readFileSync(new URL("./ItemPreview.tsx", import.meta.url), "utf8");
    expect(preview).toContain("data-preview-snapshot");
  });
});
