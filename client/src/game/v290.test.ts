import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");

describe("v2.90 Configurações sem sobreposição", () => {
  test("recompensa diária em duas linhas: rótulo em cima, selo embaixo", () => {
    expect(app).toContain('className="flex min-w-0 flex-1 flex-col items-start gap-1.5"');
    // o selo longo não é mais shrink-0 + nowrap espremendo o rótulo
    expect(app).not.toContain("shrink-0 rounded-full border px-2.5 py-1 text-xs font-black whitespace-nowrap");
    expect(app).toContain('max-w-full rounded-full border px-2.5 py-1 text-xs leading-tight font-black');
    expect(app).toContain('tr("Coletada hoje · amanhã +{n}"');
  });

  test("som: controles descem de linha em vez de espremer o rótulo", () => {
    expect(app).toContain('className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-3.5 py-2.5 text-left"');
    expect(app).toContain('className="min-w-28 flex-1 text-[15px] font-bold">{tr("Som do jogo")}');
  });

  test("segmentados de idioma/sensibilidade sem nowrap", () => {
    expect(app).toContain('min-w-0 rounded-lg px-3 py-1.5 text-[13px] leading-tight font-black');
    expect(app).toContain('min-w-0 rounded-lg px-2 py-1.5 text-[13px] leading-tight font-black');
    expect(app).not.toContain("rounded-lg px-3 py-1.5 text-[13px] font-black whitespace-nowrap");
    expect(app).not.toContain("rounded-lg px-2 py-1.5 text-[13px] font-black whitespace-nowrap");
  });

  test("cabeçalho de modal: título encolhe, fechar nunca é espremido", () => {
    expect(app).toContain('<h2 className="min-w-0 flex-1 text-lg font-black">{title}</h2>');
    expect(app).toContain('className="gg-btn-ghost flex h-11 w-11 shrink-0 items-center justify-center"');
  });

  test("modal de partida: prêmio desce de linha, rótulo com min-w-0", () => {
    expect(app).toContain('className="gg-btn-ghost flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-left"');
    expect(app).toContain('className="min-w-0 flex-1 basis-40"');
    expect(app).not.toContain("flex shrink-0 items-center gap-1 text-xs font-black whitespace-nowrap");
  });

  test("rodapé v3.0", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
  });
});
