// GG Bilhar v4.0 — pacote do dono: Taco Noel e Taco Vassoura
// substituídos pelos designs novos dele + 12 tacos personalizados
// novos (arte dele no card, modelo 3D próprio com emblema), e a
// sensibilidade da mira recalibrada (Baixa bem baixa + filtro
// estabilizador, vídeo do Roberto oscilando na bola 8).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { SHOP_ITEMS } from "./catalog";
import { FRAGMENT_CUE_ART } from "./fragmentCue";
import { ITEM_IMAGES, CUE_CUT_IMAGES } from "./itemImages";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const app = read("../App.tsx");
const fragmentCue = read("./fragmentCue.ts");
const server = read("../../../server/src/actions.ts");

const NEW_IDS = [
  "cue-rei-de-ouro", "cue-dragao-de-fogo", "cue-lobo-de-gelo",
  "cue-pantera-roxa", "cue-alien-venom", "cue-bola-8-royal",
  "cue-sakura-dourada", "cue-escorpiao-rubro", "cue-raio-cosmico",
  "cue-galaxia-estelar", "cue-serpente-dourada", "cue-dragao-de-gelo",
];

describe("v4.0 tacos do dono + sensibilidade", () => {
  test("rodapé v4.0", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
  });

  test("12 tacos novos completos no catálogo (stats, habilidade, arte, modelo)", () => {
    for (const id of NEW_IDS) {
      const item = SHOP_ITEMS.find((i) => i.id === id);
      expect(item, id).toBeDefined();
      expect(item!.category).toBe("tacos");
      expect(item!.cueShape).toBe("fragmento");
      expect(item!.stats).toBeDefined();
      expect(item!.ability).toBeDefined();
      expect(ITEM_IMAGES[id], `card ${id}`).toBeDefined();
      expect(CUE_CUT_IMAGES[id], `cut ${id}`).toBeDefined();
      expect(FRAGMENT_CUE_ART[id], `art ${id}`).toBeDefined();
      expect(fragmentCue).toContain(`"${id}": build`);
      // servidor espelha o preço
      expect(server).toContain(`"${id}": { price: ${item!.price}, slot: "cue"`);
    }
  });

  test("raridades do pacote e preços sem passar do teto Coroa GG (6.500)", () => {
    const byId = (id: string) => SHOP_ITEMS.find((i) => i.id === id)!;
    for (const id of ["cue-rei-de-ouro", "cue-dragao-de-fogo", "cue-galaxia-estelar", "cue-serpente-dourada", "cue-dragao-de-gelo"]) {
      expect(byId(id).rarity).toBe("lendario");
      expect(byId(id).currency).toBe("gems");
      expect(byId(id).price).toBeLessThan(6500);
      expect(byId(id).price).toBeGreaterThan(4000);
    }
    for (const id of ["cue-lobo-de-gelo", "cue-pantera-roxa", "cue-alien-venom", "cue-escorpiao-rubro", "cue-raio-cosmico"]) {
      expect(byId(id).rarity).toBe("epico");
      expect(byId(id).currency).toBe("gems");
    }
    for (const id of ["cue-bola-8-royal", "cue-sakura-dourada"]) {
      expect(byId(id).rarity).toBe("raro");
      expect(byId(id).currency).toBeUndefined();
      expect(byId(id).price).toBeGreaterThanOrEqual(4000);
      expect(byId(id).price).toBeLessThanOrEqual(6500);
    }
    // Alien Venom é taco novo, não substitui a skin Venom
    expect(byId("skin-venom")).toBeDefined();
  });

  test("Noel/Vassoura substituídos, preço e habilidade intactos", () => {
    const noel = SHOP_ITEMS.find((i) => i.id === "cue-noel")!;
    const vassoura = SHOP_ITEMS.find((i) => i.id === "cue-vassoura")!;
    expect(noel.price).toBe(6500);
    expect(vassoura.price).toBe(5500);
    expect(noel.ability!.name).toBe("Nevasca da Mira");
    expect(vassoura.ability!.name).toBe("Varredura Mágica");
    expect(noel.blurb).toContain("árvore de Natal");
    expect(vassoura.blurb).toContain("abóbora");
    expect(fragmentCue).toContain("ÁRVORE de Natal");
    expect(fragmentCue).toContain("ABÓBORA na amarração");
    expect(fragmentCue).toContain("madeira TORCIDA");
  });

  test("sensibilidade: Baixa bem baixa + filtro estabilizador ligado", () => {
    expect(app).toContain("baixa: 0.1");
    expect(app).toContain("beginAimDrag");
    expect(app).toContain("aimDragMove");
    expect(app).toContain("endAimDrag");
  });
});
