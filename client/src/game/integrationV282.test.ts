// Integração final do pacote pente fino v2.82: renomes sincronizados
// (só exibição — id/preço intactos), override antigo do Admin não
// ressuscita nome velho nem apaga arte, e as 3 chaves do engine em EN.
import { afterAll, describe, expect, test } from "bun:test";
import { ACHIEVEMENTS, AD_TIERS, MISSIONS, applyCatalogSync, itemById } from "./catalog";
import { setLang, tr } from "../i18n";

describe("renomes v2.82 (id e preço intactos)", () => {
  test("nomes novos no catálogo", () => {
    expect(itemById("skin-gelo-eterno").name).toBe("Skin do Gelo Eterno");
    expect(itemById("balls-natal").name).toBe("Bolas Natalinas");
    expect(itemById("table-neon").name).toBe("Mesa Violeta Neon");
    expect(itemById("table-neon-roxa").name).toBe("Mesa Neon Roxa");
    expect(itemById("frame-dragon").name).toBe("Moldura Dragon de Diamantes");
    // raridade Épico sem "Lendário" no nome
    expect(itemById("cue-gold").name).toBe("Taco Dourado da Coroa");
    expect(itemById("cue-gold").rarity).toBe("epico");
  });
  test("preços não mudaram nos renomeados", () => {
    expect(itemById("skin-gelo-eterno").price).toBe(1600);
    expect(itemById("balls-natal").price).toBe(3200);
    expect(itemById("table-neon").price).toBe(5000);
    expect(itemById("table-neon-roxa").price).toBe(5500);
    expect(itemById("frame-dragon").price).toBe(0);
    expect(itemById("cue-gold").price).toBe(8000);
  });
  test("AD_TIERS fala diamantes; missão/conquista falam Expert", () => {
    expect(AD_TIERS.map((t) => t.label)).toContain("30 diamantes");
    expect(AD_TIERS.map((t) => t.label)).toContain("100 diamantes");
    expect(MISSIONS.find((m) => m.id === "daily-win-hard")?.desc).toBe("Vença a IA — Expert");
    expect(ACHIEVEMENTS.find((a) => a.id === "win-hard")?.desc).toBe("Vença a IA — Expert");
  });
  test("habilidades falam Efeito máximo, não Spin", () => {
    const descs = ["cue-crystal", "skin-gelo-eterno", "skin-rena-noel"].map(
      (id) => itemById(id).ability?.desc ?? "",
    );
    for (const d of descs) {
      expect(d).toContain("Efeito máximo");
      expect(d).not.toContain("Spin");
    }
  });
});

describe("override antigo do Admin (JSON pré-renome)", () => {
  afterAll(() => applyCatalogSync([], [], []));
  test("nome antigo conhecido vira o nome novo; arte visual sobrevive", () => {
    const dragon = itemById("frame-dragon");
    applyCatalogSync(
      [
        {
          ...dragon,
          name: "Moldura Dragon de Gemas",
          price: 123,
          frameArt: undefined,
          modelKey: undefined,
        },
      ],
      [],
      [],
    );
    const merged = itemById("frame-dragon");
    expect(merged.name).toBe("Moldura Dragon de Diamantes");
    expect(merged.price).toBe(123); // edição de preço do dono vale
    expect(merged.frameArt).toBe("gems");
    expect(merged.modelKey).toBe("gemframe");
  });
  test("nome editado de propósito pelo dono é respeitado", () => {
    const table = itemById("table-neon");
    applyCatalogSync([{ ...table, name: "Mesa do Tiago" }], [], []);
    expect(itemById("table-neon").name).toBe("Mesa do Tiago");
  });
});

describe("chaves do engine em EN", () => {
  afterAll(() => setLang("pt"));
  test("tempo esgotado, tacada executada e falta do 9 Ball traduzem", () => {
    setLang("en");
    expect(tr("Tempo esgotado! Falta.")).toBe("Time's up! Foul.");
    expect(tr("Tacada executada…")).toBe("Shot taken…");
    expect(tr("Falta: a primeira bola tinha que ser a {n}", { n: 3 })).toBe(
      "Foul: the first ball had to be the 3",
    );
    // mensagem já interpolada vinda do servidor (live.ts) também traduz
    expect(tr("Falta: a primeira bola tinha que ser a 5")).toBe(
      "Foul: the first ball had to be the 5",
    );
  });
});
