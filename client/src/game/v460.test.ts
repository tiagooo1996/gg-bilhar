// GG Bilhar v4.6 — capricho visual maior ("diferença que se veja de
// longe"): fundo com profundidade, moldura dupla, JOGAR protagonista,
// moldura de raridade na loja, perfil com presença, menu inconfundível.
// Só acabamento: mecânica, física e foto fiel da loja intactas.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const theme = readFileSync(new URL("../theme.css", import.meta.url), "utf8");

describe("v4.6 capricho visual", () => {
  test("rodapé v4.6", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
  });

  test("home protagonista: hero, JOGAR e carteira de joia", () => {
    expect(app).toContain("gg-hero");
    expect(app).toContain("gg-play-cta");
    expect(app).toContain("gg-wallet-pill");
    expect(theme).toContain(".gg-hero");
    expect(theme).toContain("@keyframes gg-play-pulse");
  });

  test("loja com moldura por raridade", () => {
    expect(app).toContain("gg-shop-card gg-rarity-${item.rarity}");
    for (const r of ["comum", "raro", "epico", "lendario"]) {
      expect(theme).toContain(`.gg-rarity-${r}`);
    }
  });

  test("perfil com presença e menu inferior inconfundível", () => {
    expect(app).toContain("gg-profile-hero");
    expect(theme).toContain(".gg-profile-hero");
    expect(theme).toContain(".gg-nav-tab-active");
  });

  test("mecânica intocada: sensibilidade, mira e foto fiel", () => {
    expect(app).toContain("AIM_SENSITIVITY_FACTORS");
    expect(app).toContain("beginAimDrag");
    const preview = readFileSync(new URL("./ItemPreview.tsx", import.meta.url), "utf8");
    expect(preview).toContain("data-preview-snapshot");
  });
});
