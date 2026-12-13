import { describe, expect, test } from "bun:test";
import { readFileSync, existsSync } from "node:fs";
const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const i18n = readFileSync(new URL("../i18n.ts", import.meta.url), "utf8");
describe("v2.87 medalhas Ouro/Prata/Bronze com arte própria", () => {
  test("rótulos novos PT/EN, sem renomear conquistas/fotos", () => {
    expect(app).toContain('label: tr("Ouro")');
    expect(app).toContain('label: tr("Prata")');
    expect(app).toContain('label: tr("Bronze")');
    expect(app).not.toContain('label: tr("Campeão")');
    expect(app).not.toContain('label: tr("Veterano")');
    expect(i18n).toContain('"Ouro": "Gold"');
    expect(i18n).toContain('"Prata": "Silver"');
    expect(i18n).toContain('"Bronze": "Bronze"');
  });
  test("arte das 3 medalhas existe e é usada no cartão e no rank", () => {
    for (const n of ["ouro", "prata", "bronze"])
      expect(existsSync(new URL(`../assets/medalha-${n}.webp`, import.meta.url))).toBe(true);
    expect(app).toContain("SEASON_MEDAL_ART");
    expect(app).toContain("grayscale(1)");
    expect(app).toContain("seasonLabel(earned.seasonLabel)");
  });
  test("cabeçalho do taco equipado sem sobreposição", () => {
    expect(app).toContain("flex flex-wrap items-center justify-between");
  });
  test("rodapé v2.93", () => {
    expect(app).toContain("GG Bilhar v2.93</p>");
  });
});
