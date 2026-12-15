import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");

describe("v4.8 stats sem barra atravessando o rótulo (prints do Tiago)", () => {
  test("rodapé v4.8", () => {
    expect(app).toContain("GG Bilhar v4.10</p>");
  });

  test("StatBars em grade com coluna de rótulo larga p/ fonte maior", () => {
    // coluna antiga de 54px: "PRECISÃO"/"CONTROLE" vazavam e a barra
    // passava por cima do texto na fonte maior do Android dele.
    expect(app).not.toContain("w-[54px] shrink-0");
    expect(app).toContain('"80px minmax(20px,1fr) 20px"');
    expect(app).toContain('"88px minmax(28px,1fr) 22px"');
    expect(app).toContain("overflow-hidden leading-none font-bold tracking-[-0.02em] text-ellipsis whitespace-nowrap");
  });

  test("stats continuam pequenos, sutis e no componente único", () => {
    expect(app).toContain('data-statbars={compact ? "compact" : "padrao"}');
    expect(app).toContain('compact ? "text-[9px]" : "text-[10px]"');
    expect(app).toContain('compact ? "h-[3px]" : "h-1"');
    expect(app.match(/<StatBars/g)?.length).toBeGreaterThanOrEqual(5);
  });

  test("botões longos do cartão menores, sem esticar o cartão", () => {
    expect(app).toContain('px-2 py-2 text-[13px] leading-tight" onClick={goPass}');
    expect(app).toContain('px-2 py-2 text-[13px] leading-tight" onClick={goAds}');
  });
});
