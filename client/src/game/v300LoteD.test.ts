// GG Bilhar — v3.0 Lote D (catálogo, itens novos e arte): set GG
// combinando, degraus raros, avatares Gato/Leão, moldura premium,
// Carnaval e as correções da auditoria de catálogo. Trava os
// invariantes: espelho cliente×servidor, PT/EN completo, rank =
// raridade, blurb curto e stats+habilidade em todo taco/skin.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { SHOP_ITEMS, RANK_FOR_RARITY, feltPatternOf, itemById } from "./catalog";
import { fxKindOf } from "./ShopArt";

const server = readFileSync(new URL("../../../server/src/actions.ts", import.meta.url), "utf8");
const i18n = readFileSync(new URL("../i18n.ts", import.meta.url), "utf8");

const NEW_IDS = [
  "cue-coroa-gg",
  "table-gg-arena",
  "balls-gg-neon-dourado",
  "fx-coroa-dourada",
  "cue-madeira-nobre",
  "balls-cristal-azul",
  "fx-roxo-neon",
  "avatar-gato",
  "avatar-leao",
  "frame-neon-roxo-gg",
  "skin-carnaval",
];

describe("v3.0 Lote D — catálogo", () => {
  test("120 itens (108 até a v3.9 + 12 personalizados v4.0), ids únicos, 11 novos presentes", () => {
    expect(SHOP_ITEMS.length).toBe(120);
    expect(new Set(SHOP_ITEMS.map((i) => i.id)).size).toBe(120);
    for (const id of NEW_IDS) expect(SHOP_ITEMS.some((i) => i.id === id)).toBe(true);
  });

  test("set GG: preços da vitrine e teto de gasto novo", () => {
    const price = (id: string) => itemById(id).price;
    expect(price("cue-coroa-gg")).toBe(6500);
    expect(price("table-gg-arena")).toBe(1200);
    expect(price("balls-gg-neon-dourado")).toBe(900);
    expect(price("fx-coroa-dourada")).toBe(700);
    for (const id of NEW_IDS.slice(0, 4)) expect(itemById(id).currency).toBe("gems");
    // o Coroa GG segue o taco comprável mais forte; na v3.2 o Rei GG
    // (100 fragmentos, não vendável) é o troféu máximo do sistema.
    const cues = SHOP_ITEMS.filter((i) => i.stats);
    const purchasable = cues.filter((i) => !i.fragmentOnly);
    const sum = (id: string) => Object.values(itemById(id).stats!).reduce((a, b) => a + b, 0);
    expect(Math.max(...purchasable.map((i) => sum(i.id)))).toBe(sum("cue-coroa-gg"));
    expect(Math.max(...cues.map((i) => sum(i.id)))).toBe(sum("cue-frag-rei-gg"));
  });

  test("todo taco/skin tem stats + habilidade ativa", () => {
    for (const i of SHOP_ITEMS.filter((x) => x.category === "tacos" || x.category === "peles")) {
      expect(i.stats, i.id).toBeDefined();
      expect(i.ability, i.id).toBeDefined();
    }
  });

  test("rank nunca contradiz a raridade", () => {
    for (const i of SHOP_ITEMS) {
      if (i.rank) expect(i.rank, i.id).toBe(RANK_FOR_RARITY[i.rarity]);
    }
  });

  test("blurb curto (só nome + descrição breve, máx. 90)", () => {
    for (const i of SHOP_ITEMS) expect(i.blurb.length, i.id).toBeLessThanOrEqual(90);
  });

  test("PT/EN completo: nome e blurb EN de todo item (incl. Moldura VIP)", () => {
    for (const i of SHOP_ITEMS) {
      const occurrences = i18n.split(`"${i.id}":`).length - 1;
      expect(occurrences, i.id).toBeGreaterThanOrEqual(2);
    }
  });

  test("espelho do servidor: preço/moeda idênticos p/ todo item", () => {
    for (const i of SHOP_ITEMS) {
      const m = server.match(new RegExp(`"${i.id}": \\{ price: (\\d+), slot: "[a-z]+"(, currency: "gems")?`));
      expect(m, i.id).not.toBeNull();
      expect(Number(m![1]), i.id).toBe(i.price);
      expect(Boolean(m![2]), i.id).toBe(i.currency === "gems");
    }
  });

  test("Carnaval preparado p/ Admin → Evento (tema + gate no servidor)", () => {
    expect(itemById("skin-carnaval").carnival).toBe(true);
    expect(server).toContain('z.enum(["natal", "carnaval", "padrao"])');
    expect(server).toContain("CARNIVAL_ITEM_IDS");
  });

  test("arte/pipeline dos novos: feltro GG, rastro coroa, moldura premium", () => {
    expect(feltPatternOf(itemById("table-gg-arena"))).toBe("gg");
    expect(fxKindOf(itemById("fx-coroa-dourada"))).toBe("crown");
    expect(fxKindOf(itemById("fx-roxo-neon"))).toBe("glow");
    expect(itemById("frame-neon-roxo-gg").frameArt).toBe("neon-gg");
    for (const f of ["taco-coroa-gg.webp", "skin-carnaval.webp", "moldura-neon-gg.webp"]) {
      expect(existsSync(new URL(`../assets/${f}`, import.meta.url)), f).toBe(true);
    }
    // assets mortos removidos do bundle
    for (const f of ["skins-grid.webp", "black-anime.glb"]) {
      expect(existsSync(new URL(`../assets/${f}`, import.meta.url)), f).toBe(false);
    }
  });
});
