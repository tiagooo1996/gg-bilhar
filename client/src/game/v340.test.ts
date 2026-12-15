// GG Bilhar v3.4 — pente fino da loja (vídeo do dono): rolagem sem
// fantasma, tacos sem achatar e padronização total (mesmo lado,
// mesmo ângulo, mesma rotação, mesmo enquadramento, mesmo tamanho).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  FLAT_ART_CUE_FIT,
  PREVIEW_MAX_PIXEL_RATIO,
  previewShouldAnimate,
  SHOP_CUE_ANGLE_RAD,
} from "./previewLifecycle";

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), "utf8");
const app = read("../App.tsx");
const preview = read("./ItemPreview.tsx");
const fragmentCue = read("./fragmentCue.ts");
const blackAnime = read("./blackAnimeCue.ts");

describe("v3.4 loja sem fantasma na rolagem", () => {
  const base = { visible: true, documentHidden: false, spin: true, category: "tacos", hasFlames: false };
  test("giro pausa enquanto a loja rola e retoma depois", () => {
    expect(previewShouldAnimate(base)).toBe(true);
    expect(previewShouldAnimate({ ...base, scrolling: true })).toBe(false);
    expect(previewShouldAnimate({ ...base, scrolling: false })).toBe(true);
    // chama também pausa na rolagem (nada repinta durante o scroll)
    expect(previewShouldAnimate({ ...base, category: "peles", hasFlames: true, scrolling: true })).toBe(false);
  });
  test("pixelRatio da prévia tem teto (menos GPU por cartão)", () => {
    expect(PREVIEW_MAX_PIXEL_RATIO).toBeLessThanOrEqual(1.5);
    expect(preview).toContain("PREVIEW_MAX_PIXEL_RATIO");
  });
  test("lazy com histerese: monta perto, só desmonta longe", () => {
    // v3.6 (dono reprovou a grade CSS da v3.5: "deixa como tava"):
    // grade volta ao 3D lazy com histerese da v3.4.
    const lazy = preview.slice(preview.indexOf("export function ItemPreviewLazy"));
    expect(lazy).toContain("IntersectionObserver");
    // v4.2: monta 480px antes (GLB pronto ao aparecer) e nunca
    // desmonta durante a rolagem ("os tacos ficam mudando")
    expect(lazy).toContain("PREVIEW_MOUNT_MARGIN_PX");
    expect(lazy).toContain("PREVIEW_UNMOUNT_MARGIN_PX");
    expect(lazy).toContain("farAway && !isShopScrolling()");
  });
  test("reserva é a arte do item, nunca barra borrada", () => {
    expect(preview).toContain("PreviewPlaceholder");
    expect(preview).toContain("ITEM_IMAGES[item.id]");
    expect(preview).not.toContain("blur(3px)");
  });
});

describe("v3.4 tacos sem achatar", () => {
  test("arte plana oscila sem nunca ficar de perfil", async () => {
    const { cueSpinAngleFlat, FLAT_ART_SPIN_AMPLITUDE_RAD, CUE_SPIN_PERIOD_MS } = await import("./cueSpin");
    expect(FLAT_ART_SPIN_AMPLITUDE_RAD).toBeLessThan(Math.PI / 2);
    for (let t = 0; t < CUE_SPIN_PERIOD_MS; t += 50) {
      expect(Math.abs(cueSpinAngleFlat(t))).toBeLessThanOrEqual(FLAT_ART_SPIN_AMPLITUDE_RAD + 1e-9);
    }
    expect(preview).toContain("flatPhase.advance(dt)"); // v4.2: fase acumulada, sem salto pós-rolagem
    expect(fragmentCue).not.toContain("crossPivot");
    expect(blackAnime).not.toContain("crossPivot");
  });
  test("núcleo com espessura de taco (prévia maior que partida)", () => {
    expect(fragmentCue).toContain("opts?.preview ? 1.35 : 1.25"); // v3.5 corrigida: nucleo com corpo na partida
  });
  test("enquadramento da arte plana não é encolhido pela aura", () => {
    expect(FLAT_ART_CUE_FIT.sizeY).toBeLessThan(4.3);
    expect(FLAT_ART_CUE_FIT.sizeY).toBeGreaterThan(4.0);
    expect(preview).toContain("FLAT_ART_CUE_FIT");
  });
  test("modelo GLB no mesmo tamanho e lado dos demais", () => {
    expect(preview).toContain("Math.min(3.3 / length, 0.42 / width)");
    expect(preview).toContain("holder.quaternion");
  });
});

describe("v3.4 padronização da loja inteira", () => {
  test("mesmo ângulo para todo taco/skin 3D", () => {
    expect(SHOP_CUE_ANGLE_RAD).toBeGreaterThan(0.5);
    expect(SHOP_CUE_ANGLE_RAD).toBeLessThan(0.75);
    expect(preview).toContain("cueFit.blackanime ? 0 : SHOP_CUE_ANGLE_RAD");
    expect(preview).not.toContain("aspect >= 1.35 ? 1.08");
  });
  test("mesma altura de prévia (185px) em todas as abas", () => {
    const shop = app.slice(app.indexOf("const preview = (item: ShopItem)"), app.indexOf("return (\n    <div className=\"mx-auto min-h-dvh w-full max-w-3xl px-4 pb-10\">\n      <ScreenHeader title={tr(\"Loja\")}"));
    expect(shop).not.toContain("flex h-[140px]");
    expect(shop).not.toContain("flex h-[190px]");
    expect(shop).toContain("h-[185px]");
  });
  test("selo FRAGMENTOS não cobre o rank", () => {
    expect(app).toContain("absolute right-2 bottom-2 flex items-center gap-1 rounded-md border border-[rgba(168,85,247,0.75)]");
  });
  test("frase não quebra no meio da palavra", () => {
    expect(app).toContain("[overflow-wrap:normal] [word-break:normal]");
  });
  test("rodapé v3.4", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
  });
});
