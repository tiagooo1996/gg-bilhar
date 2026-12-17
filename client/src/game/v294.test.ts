// GG Bilhar — v2.94: cartões da loja compactos. O dono mandou print
// da aba Frases com cartões gigantes (1 coluna no celular, muito
// espaço vazio) e pediu "deixa mais pequeno". Frases viram grade de
// 2 colunas com cartão enxuto; Premium vira 3 colunas; itens da loja
// 2 colunas mantendo a altura da arte.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");

describe("v2.94 loja compacta", () => {
  test("Frases em 2 colunas sempre, sem cartão gigante de 1 coluna", () => {
    expect(app).toContain('className="mt-2.5 grid grid-cols-2 items-stretch gap-2"');
    // o defeito: 1 coluna abaixo de 420px = cartão enorme no celular
    expect(app).not.toContain("grid-cols-1 items-stretch gap-3 min-[420px]:grid-cols-2");
  });

  test("cartão da frase enxuto: sem altura mínima nem balão gigante", () => {
    expect(app).not.toContain("min-h-[92px]");
    expect(app).toContain("flex flex-1 items-start gap-1.5 px-2 pt-2 pb-1.5");
    expect(app).toContain("h-6 w-6 shrink-0 items-center justify-center rounded-md text-xs");
    expect(app).toContain("px-1 py-1.5 text-center text-[11px] leading-snug font-black"); // v3.4: palavra inteira no balão
    // botão de comprar/equipar menor, preço K/M/B continua via fmt
    expect(app).toContain('tr("Comprar por {n}", { n: fmt(phrase.price) })');
  });

  test("chips Equipadas (X/5) continuam no topo, menores", () => {
    expect(app).toContain("Equipadas ({a}/{b})");
    expect(app).toContain("px-2 py-0.5 text-[11px] font-black text-white");
  });

  test("Premium em 3 colunas sempre, sem cartão largo vazio", () => {
    expect(app).toContain('className="mt-2 grid grid-cols-3 gap-1.5"');
    expect(app).not.toContain("grid-cols-1 gap-2 min-[420px]:grid-cols-3");
  });

  test("itens da loja em 2 colunas, arte mantém a altura", () => {
    expect(app).toContain('className={`mt-3 grid grid-cols-2 items-stretch gap-2 ${tab === "frases" ? "hidden" : ""}`}');
    // tacos/skins continuam com espaço para a arte girando/estática
    expect(app).toContain('gg-preview-stage gg-stage-glow gg-glow-${item.rarity} flex h-[185px] w-full items-center justify-center');
    expect(app).toContain("text-[14px] leading-tight font-black"); // v4.7: nome inteiro compacto, selo embaixo
  });

  test("rodapé v3.0", () => {
    expect(app).toContain("GG Bilhar v6.1</p>");
  });
});
