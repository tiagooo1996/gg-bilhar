import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { fmtCompact, fmtExact } from "./compactNumber";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const admin = readFileSync(new URL("../Admin.tsx", import.meta.url), "utf8");

describe("v2.88 números compactos K/M/B em todo o jogo", () => {
  test("até 999 sai o número normal", () => {
    expect(fmtCompact(0)).toBe("0");
    expect(fmtCompact(7)).toBe("7");
    expect(fmtCompact(999)).toBe("999");
    expect(fmtCompact(-999)).toBe("-999");
  });

  test("milhares viram K", () => {
    expect(fmtCompact(1000)).toBe("1K");
    expect(fmtCompact(1500)).toBe("1,5K");
    expect(fmtCompact(12000)).toBe("12K");
    expect(fmtCompact(12500)).toBe("12,5K");
    expect(fmtCompact(999000)).toBe("999K");
    expect(fmtCompact(999499)).toBe("999,5K");
  });

  test("milhões viram M e bilhões viram B", () => {
    expect(fmtCompact(1_000_000)).toBe("1M");
    expect(fmtCompact(1_500_000)).toBe("1,5M");
    expect(fmtCompact(2_500_000)).toBe("2,5M");
    expect(fmtCompact(999_000_000)).toBe("999M");
    expect(fmtCompact(1_000_000_000)).toBe("1B");
    expect(fmtCompact(1_500_000_000)).toBe("1,5B");
  });

  test("nunca mostra 1000K nem 1000M: arredondamento promove", () => {
    expect(fmtCompact(999_950)).toBe("1M");
    expect(fmtCompact(999_999)).toBe("1M");
    expect(fmtCompact(999_950_000)).toBe("1B");
    expect(fmtCompact(999_999_999)).toBe("1B");
  });

  test("negativos compactam com sinal", () => {
    expect(fmtCompact(-1000)).toBe("-1K");
    expect(fmtCompact(-1500)).toBe("-1,5K");
    expect(fmtCompact(-2_500_000)).toBe("-2,5M");
    expect(fmtCompact(-1_000_000_000)).toBe("-1B");
  });

  test("EN usa ponto decimal, sufixos iguais", () => {
    expect(fmtCompact(1500, "en-US")).toBe("1.5K");
    expect(fmtCompact(2_500_000, "en-US")).toBe("2.5M");
    expect(fmtCompact(1_000_000_000, "en-US")).toBe("1B");
    expect(fmtCompact(999, "en-US")).toBe("999");
  });

  test("valor exato continua disponível para aria/tooltip/Admin", () => {
    expect(fmtExact(1_500_000)).toBe("1.500.000");
    expect(fmtExact(1_500_000, "en-US")).toBe("1,500,000");
    expect(fmtExact(999)).toBe("999");
  });

  test("App usa a função única em tudo (sem mil/mi nem K solto)", () => {
    expect(app).toContain('from "./game/compactNumber"');
    expect(app).toContain("const fmt = (n: number) => fmtCompact(n, getLocale());");
    expect(app).not.toContain('" mi"');
    expect(app).not.toContain('" mil"');
    // aria-labels de saldo e curtidas mostram o valor exato
    expect(app).toContain('n: fmtExact(profile.coins, getLocale())');
    expect(app).toContain('n: fmtExact(count, getLocale())');
  });

  test("Admin: resumo compacto, conferência/edição exata", () => {
    expect(admin).toContain('from "./game/compactNumber"');
    expect(admin).toContain("fmtCompact(totalCoins)");
    expect(admin).toContain("fmtCompact(p.coins)");
    // toast de saldo definido continua com o valor exato
    expect(admin).toContain("Saldo de ${profile.name} definido: ${fmt(r.coins)}");
  });

  test("rodapé v2.92", () => {
    expect(app).toContain("GG Bilhar v2.92</p>");
  });
});
