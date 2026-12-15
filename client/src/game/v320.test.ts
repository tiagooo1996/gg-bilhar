// GG Bilhar v3.2 — fragmentos de tacos + troféus com arte própria.

import { describe, test, expect } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACHIEVEMENTS,
  FRAGMENT_CUE_IDS,
  SHOP_ITEMS,
  applyCatalogSync,
  itemById,
} from "./catalog";
import { ITEM_IMAGES } from "./itemImages";
import { TROPHY_IMAGES } from "./trophyImages";

const HERE = dirname(fileURLToPath(import.meta.url));
const app = readFileSync(join(HERE, "..", "App.tsx"), "utf8");
const admin = readFileSync(join(HERE, "..", "Admin.tsx"), "utf8");
const i18n = readFileSync(join(HERE, "..", "i18n.ts"), "utf8");
const preview = readFileSync(join(HERE, "ItemPreview.tsx"), "utf8");
const engine = readFileSync(join(HERE, "engine.ts"), "utf8");
const fragmentCue = readFileSync(join(HERE, "fragmentCue.ts"), "utf8");

describe("v3.2 catálogo de fragmentos", () => {
  test("9 tacos exclusivos com custos e raridades aprovados", () => {
    expect([...FRAGMENT_CUE_IDS]).toEqual([
      "cue-frag-bambu",
      "cue-frag-retro",
      "cue-frag-tsunami",
      "cue-frag-vulcao",
      "cue-frag-fenix",
      "cue-frag-tempestade",
      "cue-frag-samurai",
      "cue-frag-dragao-celestial",
      "cue-frag-rei-gg",
    ]);
    const items = FRAGMENT_CUE_IDS.map((id) => SHOP_ITEMS.find((i) => i.id === id)!);
    expect(items.map((i) => i.fragmentCost)).toEqual([5, 5, 12, 12, 40, 40, 40, 100, 100]);
    expect(items.map((i) => i.rarity)).toEqual([
      "comum", "comum", "raro", "raro", "epico", "epico", "epico", "lendario", "lendario",
    ]);
    for (const item of items) {
      expect(item.category).toBe("tacos");
      expect(item.fragmentOnly).toBe(true);
      expect(item.cueShape).toBe("fragmento");
      expect(item.ability).toBeTruthy();
      expect(item.stats).toBeTruthy();
      for (const stat of Object.values(item.stats!)) {
        expect(stat).toBeGreaterThanOrEqual(40);
        expect(stat).toBeLessThanOrEqual(100);
      }
      expect(ITEM_IMAGES[item.id]).toBeTruthy();
      const slug = item.id.replace("cue-frag-", "");
      expect(existsSync(join(HERE, "..", "assets", `taco-frag-${slug}.webp`))).toBe(true);
      expect(existsSync(join(HERE, "..", "assets", `taco-frag-${slug}-cut.webp`))).toBe(true);
    }
    const legendary = items.slice(7);
    for (const item of legendary) {
      expect(Math.min(...Object.values(item.stats!))).toBeGreaterThanOrEqual(90);
    }
  });

  test("habilidades aprovadas estão ligadas ao sistema existente", () => {
    const byId = new Map(SHOP_ITEMS.map((i) => [i.id, i]));
    expect(byId.get("cue-frag-bambu")!.ability!.kind).toBe("mira-firme");
    expect(byId.get("cue-frag-retro")!.ability!.powerMult).toBeGreaterThan(1);
    expect(byId.get("cue-frag-tsunami")!.ability!.kind).toBe("efeito-perfeito");
    expect(byId.get("cue-frag-vulcao")!.ability!.powerMult).toBe(1.3);
    expect(byId.get("cue-frag-fenix")!.ability).toMatchObject({ kind: "renascimento-fenix", uses: 1 });
    expect(byId.get("cue-frag-tempestade")!.ability!.kind).toBe("corte-luz");
    expect(byId.get("cue-frag-samurai")!.ability!.kind).toBe("mira-neon");
    expect(byId.get("cue-frag-dragao-celestial")!.ability).toMatchObject({ kind: "assinatura-ouro", powerMult: 1.2 });
    expect(byId.get("cue-frag-rei-gg")!.ability).toMatchObject({ kind: "furia-dragao", powerMult: 1.35, spinMult: 2 });
  });

  test("override do Admin nunca torna taco de fragmentos vendável", () => {
    const original = SHOP_ITEMS.find((i) => i.id === "cue-frag-bambu")!;
    try {
      applyCatalogSync([
        { ...original, price: 999, currency: "gems", fragmentOnly: false, fragmentCost: 999, cueShape: "katana" },
      ], [], []);
      const effective = itemById("cue-frag-bambu");
      expect(effective.fragmentOnly).toBe(true);
      expect(effective.fragmentCost).toBe(5);
      expect(effective.cueShape).toBe("fragmento");
    } finally {
      applyCatalogSync([], [], []);
    }
  });
});

describe("v3.2 telas, aviso, loja e Admin", () => {
  test("aviso de fragmento aparece nas fontes e tela Fragmentos tem Forjar", () => {
    expect(app).toContain("function FragmentAwardCard");
    expect(app).toContain("function FragmentsScreen");
    expect(app.match(/<FragmentAwardCard/g)?.length ?? 0).toBeGreaterThanOrEqual(5);
    expect(app).toContain("liveFragment");
    expect(app).toContain("wonFragment");
    expect(app).toContain("prize.fragment");
    expect(app).toContain("fragmentAward");
    expect(app).toContain("Forjar");
    expect(app).toContain("GG Bilhar v4.10</p>");
  });

  test("loja mostra progresso/forjar e exclui fragmentOnly do comprar", () => {
    expect(app).toContain("selected.fragmentOnly");
    expect(app).toContain("Exclusivo de fragmentos");
    expect(app).toContain("Ver fragmentos e forjar");
    expect(app).toContain("!owned.has(selected.id) && !selected.fragmentOnly");
    expect(app).toContain("item.fragmentOnly");
    expect(app).toContain("Ver fragmentos");
  });

  test("Admin tem Fragmentos, roleta, baú e evento configuráveis", () => {
    expect(admin).toContain("function FragmentsTab");
    expect(admin).toContain('tab === "fragmentos"');
    expect(admin).toContain("Adicionar prêmio de fragmento");
    expect(admin).toContain("Quais tacos podem cair neste prêmio");
    expect(admin).toContain("Fragmentos de taco");
    expect(admin).toContain("Prêmio — fragmentos de taco");
    expect(admin).toContain("rewardFragments");
    expect(admin).toContain("fragmentCueId");
  });

  test("vitrine gira só tacos e partida usa arte do taco equipado/adversário", () => {
    expect(preview).toContain('item.cueShape === "fragmento"');
    expect(preview).toContain("buildFragmentCue(item.id");
    expect(preview).toContain('spin && item.category === "tacos"');
    expect(engine).toContain('style.cueShape === "fragmento" && style.cueItemId');
    expect(engine).toContain("buildFragmentCue(style.cueItemId");
    expect(app).toContain("cueItemId: cue.id");
    expect(app).toContain("cueItemId: oppItem.id");
    expect(fragmentCue).toContain("FRAGMENT_CUE_ART");
  });

  test("PT/EN cobre tacos, habilidades e aviso", () => {
    for (const text of [
      "Cue Fragments",
      "Bamboo Cue",
      "GG King Cue",
      "Phoenix Rebirth",
      "Royal Decree",
      "Phoenix Rebirth: the 8 ball is back on the table!",
    ]) {
      expect(i18n).toContain(text);
    }
  });
});

describe("v3.2 troféus", () => {
  test("cada conquista tem arte própria GG em WebP", () => {
    expect(ACHIEVEMENTS).toHaveLength(12); // v3.3: +2 difíceis
    expect(Object.keys(TROPHY_IMAGES).sort()).toEqual(ACHIEVEMENTS.map((a) => a.id).sort());
    for (const achievement of ACHIEVEMENTS) {
      expect(TROPHY_IMAGES[achievement.id]).toBeTruthy();
      expect(existsSync(join(HERE, "..", "assets", `trofeu-${achievement.id}.webp`))).toBe(true);
    }
    expect(ACHIEVEMENTS.map((a) => a.title)).toContain("Encaçapador");
    expect(ACHIEVEMENTS.map((a) => a.title)).toContain("Máquina de caçapas");
    expect(ACHIEVEMENTS.map((a) => a.title)).toContain("Colecionador");
  });

  test("grade não vaza nomes: quebra só entre palavras e fonte adaptativa", () => {
    expect(app).toContain("function AchievementsGrid");
    expect(app).toContain("TROPHY_IMAGES[a.id]");
    expect(app).toContain("min-w-0 overflow-hidden");
    expect(app).toContain("[overflow-wrap:normal]");
    expect(app).toContain("[word-break:normal]");
    expect(app).toContain("[hyphens:none]");
    expect(app).toContain("longestWord > 10");
    expect(app).toContain("grayscale(1)");
    expect(app).toMatch(/<Lock size=\{1[0-9]\}/);
  });
});
