// GG Bilhar v3.0 — Lote E (fechamento, cliente): Carnaval na loja
// (selo, esconder fora do evento, recusa clara), tema Carnaval no
// Admin, designs novos nas listas, templates de evento, arte
// estática de taco no detalhe e rodapé v3.0.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
const admin = readFileSync(new URL("./Admin.tsx", import.meta.url), "utf8");
const i18n = readFileSync(new URL("./i18n.ts", import.meta.url), "utf8");

describe("v3.0 rodapé", () => {
  test("rodapé v3.0", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
    expect(app).not.toContain("GG Bilhar v2.94</p>");
  });
});

describe("v3.0 Carnaval na loja", () => {
  test("item de Carnaval some fora do evento (quem tem continua vendo)", () => {
    expect(app).toContain('state.christmas.theme === "carnaval"');
    expect(app).toContain("!i.carnival || carnivalActive || owned.has(i.id)");
  });
  test("selo Carnaval no card e no detalhe", () => {
    expect(app).toContain('{tr("Carnaval")}');
    expect(app).toContain("PartyPopper");
  });
  test("fora do evento o detalhe recusa claro, sem botão de comprar", () => {
    expect(app).toContain("Item do Carnaval GG — à venda só durante o evento de Carnaval.");
    expect(app).toContain("!(selected.carnival && !carnivalActive)");
  });
  test("vitrine do evento segue o tema Carnaval", () => {
    expect(app).toContain("isCarnaval ? i.carnival : i.christmas");
    expect(app).toContain("Itens do Carnaval na loja");
  });
  test("frases novas têm EN", () => {
    for (const k of [
      "Carnaval",
      "Item do Carnaval GG — à venda só durante o evento de Carnaval.",
      "Itens do Carnaval na loja",
      "Na saída, a bola branca fica atrás da linha dourada (cozinha).",
    ]) {
      expect(i18n).toContain(`"${k}":`);
    }
  });
});

describe("v3.0 detalhe da loja", () => {
  test("taco com arte estática mostra a arte no detalhe (3D girando continua)", () => {
    expect(app).toContain('ITEM_IMAGES[selected.id] && selected.category !== "avatares"');
    expect(app).not.toContain('selected.category !== "tacos" && selected.category !== "avatares"');
  });
});

describe("v3.0 Admin — eventos e editor", () => {
  test("tema Carnaval no seletor do Admin → Evento", () => {
    expect(admin).toContain('<option value="carnaval">Carnaval');
    expect(admin).toContain('"Tema Carnaval"');
  });
  test("templates prontos aplicáveis num toque (Natal, Ano Novo, Carnaval, Páscoa)", () => {
    for (const label of ["Natal", "Ano Novo", "Carnaval", "Páscoa"]) {
      expect(admin).toContain(`label: "${label}"`);
    }
    expect(admin).toContain("Aplicar agora");
    expect(admin).toContain("adminSetActiveEvent");
    expect(admin).toContain('itemId: "skin-carnaval"');
    expect(admin).toContain('itemId: "skin-rena-noel"');
  });
  test("agendamento explicado e status na lista", () => {
    expect(admin).toContain("AGENDADO");
    expect(admin).toContain("entra sozinho");
  });
  test("item exclusivo de missão configurável", () => {
    expect(admin).toContain("Item exclusivo da missão (opcional)");
  });
  test("designs novos e arte de moldura nas listas do editor", () => {
    for (const v of ["coroa-gg-art", "madeira-nobre-art", "carnaval-art", "neon-gg"]) {
      expect(admin).toContain(`value: "${v}"`);
    }
    expect(admin).toContain("FRAME_ART_OPTIONS");
    expect(admin).toContain("payload.carnival = true");
  });
});
