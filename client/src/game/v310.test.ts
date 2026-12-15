// GG Bilhar v3.1 — correções dos 9 prints do Tiago (fonte maior do
// Android) + pedidos extras: sem 3 pontinhos na partida, tacos
// padronizados e girando um pouco mais rápido, histórico só últimas
// 5 e prévia de efeito animada mostrando o efeito de verdade.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { CUE_SPIN_PERIOD_MS } from "./cueSpin";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const theme = readFileSync(new URL("../theme.css", import.meta.url), "utf8");
const preview = readFileSync(new URL("./ItemPreview.tsx", import.meta.url), "utf8");
const shopArt = readFileSync(new URL("./ShopArt.tsx", import.meta.url), "utf8");
const actions = readFileSync(
  new URL("../../../server/src/actions.ts", import.meta.url),
  "utf8",
);

describe("v3.1 prints do Tiago", () => {
  test("rodapé v3.2", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
    expect(app).not.toContain("GG Bilhar v3.0</p>");
  });

  test("loja: nome inteiro, selo de raridade embaixo (sem Mold/ura)", () => {
    expect(app).toContain(
      '<p className="text-[14px] leading-tight font-black">{itemName(item)}</p>',
    );
    // o defeito: nome com break-words ao lado do selo shrink-0
    expect(app).not.toContain(
      '<p className="min-w-0 text-sm leading-snug font-black break-words">{itemName(item)}</p>',
    );
  });

  test("Premium: preços empilhados, sem vazar do cartão", () => {
    expect(app).toContain("flex flex-col text-sm leading-tight font-black whitespace-nowrap text-cyan-200");
    expect(app).not.toContain('className="mr-1.5 text-[11px] text-[var(--dim)] line-through"');
  });

  test("home: TORNEIO inteiro, sem corte", () => {
    expect(app).toContain('text-[12px] leading-tight font-black tracking-normal whitespace-nowrap">{tr("TORNEIO")}');
    expect(app).not.toContain("min-[380px]:text-base min-[380px]:tracking-wide");
  });

  test("histórico: só últimas 5, nome completo sem reticências", () => {
    expect(app).toContain("state.matchHistory.slice(0, 5).map");
    expect(app).toContain('<p className="text-sm leading-snug font-bold">');
    expect(actions).toContain(".limit(5);");
  });

  test("barra de status: faixa opaca mascara a rolagem por baixo", () => {
    expect(theme).toContain("height: env(safe-area-inset-top, 0px)");
    expect(theme).toContain("body::before");
  });

  test("partida: sem 3 pontinhos, pausa abre o mesmo menu", () => {
    expect(app).not.toContain("MoreHorizontal");
    expect(app).not.toContain('aria-label={tr("Opções da partida")}');
    // o botão de pausa continua chamando openMenu
    expect(app).toContain('aria-label={tr("Pausar partida")}');
    expect(app.match(/onClick=\{openMenu\}/g)?.length).toBe(1);
  });

  test("tacos padronizados: ponta alto-direita, giro mais rápido", () => {
    expect(preview).toContain("group.rotation.z = -theta;");
    expect(preview).toContain("holder.quaternion"); // v3.4: modelo no mesmo lado/tamanho
    expect(CUE_SPIN_PERIOD_MS).toBe(2600);
    // skins continuam estáticas: giro só na aba Tacos
    expect(preview).toContain('const effectiveSpin = spin && item.category === "tacos";');
  });

  test("efeitos: prévia animada com partículas grandes e brilho", () => {
    expect(shopArt).toContain("gg-fx-particle");
    expect(shopArt).toContain("gg-fx-ball");
    expect(shopArt).toContain("drop-shadow(0 0 7px");
    expect(theme).toContain("@keyframes gg-fx-flow");
    expect(theme).toContain("prefers-reduced-motion");
  });
});
