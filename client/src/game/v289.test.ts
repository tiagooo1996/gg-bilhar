import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const theme = readFileSync(new URL("../theme.css", import.meta.url), "utf8");
const i18n = readFileSync(new URL("../i18n.ts", import.meta.url), "utf8");

describe("v2.89 home limpa com fonte maior do Android", () => {
  test("texto quebra só entre palavras, nunca no meio", () => {
    expect(theme).toContain("overflow-wrap: normal;");
    expect(theme).not.toContain("overflow-wrap: break-word;");
  });

  test("respiro superior seguro nunca zera", () => {
    expect(theme).toContain(".gg-safe-top { padding-top: max(1rem, env(safe-area-inset-top)); }");
    expect(app).toContain('<header className="gg-safe-top">');
    expect(app).not.toContain("pt-4 pt-safe");
  });

  test("roleta em duas linhas: texto largo, selo e GIRAR alinhados", () => {
    expect(app).toContain('className="gg-panel relative mt-3 block w-full overflow-hidden p-3.5 text-left"');
    expect(app).toContain('tr("Até 5K moedas e 90 diamantes por giro — grátis do dia, 1h de jogo e anúncios.")');
    expect(app).toContain('className="mt-3 flex items-center justify-between gap-2"');
    expect(app).not.toContain("Até 5.000 moedas");
    expect(i18n).toContain('"Up to 5K coins and 90 diamonds per spin');
  });

  test("taco equipado: imagem decente, nome inteiro, selos abaixo", () => {
    expect(app).toContain('className="h-16 w-24 shrink-0 rounded-xl object-contain p-1"');
    expect(app).toContain('className="block text-base leading-tight font-black">{itemName(cue)}');
    expect(app).not.toContain('className="min-w-0 text-sm leading-tight font-black break-words">{itemName(cue)}');
  });

  test("atalhos e barra inferior com rótulo legível (v3.0: fonte não encolhe abaixo de 11px)", () => {
    expect(app).toContain('className="max-w-full text-center text-[11px] leading-tight font-bold tracking-tight">{label}');
    expect(app).toContain('tab("passe", tr("Passe")');
    expect(i18n).toContain('"Passe Elite": "Elite Pass"');
  });

  test("abas da loja: rótulo e contador em linhas próprias", () => {
    expect(app).toContain('className="max-w-full text-[10px] font-black tracking-tight whitespace-nowrap min-[380px]:text-[11px]">{t.label}');
    expect(app).toContain('className="text-[10px] font-black opacity-75 tabular-nums">({count})');
  });

  test("nome do perfil completo, sem reticências", () => {
    expect(app).not.toContain('className="truncate text-[18px] leading-tight font-black whitespace-nowrap"');
    expect(app).toContain('data.name.length > 12 ? "text-[15px]"');
  });

  test("rodapé v3.0", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
  });
});
