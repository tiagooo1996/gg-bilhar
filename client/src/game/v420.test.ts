// GG Bilhar v4.3 — rolagem da loja sem tacos mudando + 3 mesas do dono.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { createSpinPhase, PREVIEW_MOUNT_MARGIN_PX, PREVIEW_UNMOUNT_MARGIN_PX } from "./previewLifecycle";
import { SHOP_ITEMS, feltPatternOf } from "./catalog";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const preview = readFileSync(new URL("./ItemPreview.tsx", import.meta.url), "utf8");
const glb = readFileSync(new URL("./glbCue.ts", import.meta.url), "utf8");
const server = readFileSync(new URL("../../../server/src/actions.ts", import.meta.url), "utf8");

describe("v4.2 rolagem + mesas", () => {
  test("rodapé v4.2", () => { expect(app).toContain("GG Bilhar v4.10</p>"); });
  test("monta antes de aparecer, desmonta longe e nunca rolando", () => {
    expect(PREVIEW_MOUNT_MARGIN_PX).toBeGreaterThanOrEqual(400);
    expect(PREVIEW_UNMOUNT_MARGIN_PX).toBeGreaterThan(PREVIEW_MOUNT_MARGIN_PX);
    expect(preview).toContain("farAway && !isShopScrolling()");
    expect(preview).toContain("preloadGlbCues()");
  });
  test("giro sem salto ao pausar na rolagem", () => {
    const p = createSpinPhase(2600);
    const a1 = p.advance(16);
    const a2 = p.advance(16);
    expect(Math.abs(a2 - a1)).toBeLessThan(0.05);
    // frame longo (pausa da rolagem) não gira meia volta
    const a3 = p.advance(5000);
    expect(Math.abs(a3 - a2)).toBeLessThan(0.13);
    const flat = createSpinPhase(2600, 0.96);
    expect(Math.abs(flat.advance(16))).toBeLessThanOrEqual(0.96);
  });
  test("GLB em cache entra síncrono, sem flash do fallback", () => {
    expect(glb).toContain("resolved.get(def.url)");
    expect(glb).toContain("preloadGlbCues");
  });
  test("3 mesas novas completas, espelho no servidor", () => {
    const mesas = ["table-verde-ouro", "table-azul-diamante", "table-vermelha-fogo"];
    for (const id of mesas) {
      const item = SHOP_ITEMS.find((i) => i.id === id)!;
      expect(item.category).toBe("mesas");
      expect(item.felt).toBeTruthy();
      expect(feltPatternOf(item)).toBeTruthy();
      expect(server).toContain(`"${id}"`);
    }
    expect(SHOP_ITEMS.find((i) => i.id === "table-azul-diamante")!.currency).toBe("gems");
  });
});
