// Versão 2.88: formatação compacta de números em todo o jogo, a
// pedido do dono — "os troféus e qualquer outro número quando passa
// de 999 já vira pra 1K e sempre K, M, B".
//
// Regra única de exibição (PT e EN iguais, só o separador decimal
// muda com o idioma):
//   até 999        → "999"
//   1.000          → "1K"      1.500 → "1,5K"     12.000 → "12K"
//   999.000        → "999K"    1.000.000 → "1M"   2.500.000 → "2,5M"
//   1.000.000.000  → "1B"
// Nunca mostra "1000K": o arredondamento promove para a unidade
// seguinte (999.950 → "1M"). Negativos e zero tratados. É só
// exibição — saldo, compra e aposta continuam calculando com o
// valor exato; onde o valor exato importa (aria-label, tooltip,
// campos de edição do Admin), usa-se fmtExact.

const UNITS: ReadonlyArray<{ limit: number; suffix: string }> = [
  { limit: 1_000_000_000, suffix: "B" },
  { limit: 1_000_000, suffix: "M" },
  { limit: 1_000, suffix: "K" },
];

export function fmtCompact(n: number, locale = "pt-BR"): string {
  if (!Number.isFinite(n)) return String(n);
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (abs < 1000) {
    // Inteiros (o caso do jogo) saem limpos; decimais pequenos
    // mantêm no máximo 1 casa, sem zero à direita.
    const v = Math.round(abs * 10) / 10;
    const body = Number.isInteger(v)
      ? String(v)
      : String(v).replace(".", locale === "en-US" ? "." : ",");
    return `${sign}${body}`;
  }
  for (let i = 0; i < UNITS.length; i++) {
    const { limit, suffix } = UNITS[i]!;
    if (abs >= limit) {
      let value = Math.round((abs / limit) * 10) / 10;
      let unit = suffix;
      // 999.950 → 1000,0K não existe: promove para 1M (e 999,95M → 1B).
      if (value >= 1000 && i > 0) {
        value = Math.round((abs / UNITS[i - 1]!.limit) * 10) / 10;
        unit = UNITS[i - 1]!.suffix;
      }
      const body = Number.isInteger(value)
        ? String(value)
        : String(value).replace(".", locale === "en-US" ? "." : ",");
      return `${sign}${body}${unit}`;
    }
  }
  return `${sign}${abs}`;
}

/** Valor exato com separador de milhar — aria-labels, tooltips e
 * telas de conferência/edição do Admin. */
export function fmtExact(n: number, locale = "pt-BR"): string {
  if (!Number.isFinite(n)) return String(n);
  return n.toLocaleString(locale);
}
