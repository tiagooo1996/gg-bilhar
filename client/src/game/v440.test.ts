// GG Bilhar v4.4 — loja sem cartão chapado/trocando: foto fiel do
// modelo renderizado + 3D vivo só no taco girando perto da tela.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  acquirePreviewRenderSlot,
  getPreviewSnapshot,
  MAX_CONCURRENT_PREVIEW_RENDERS,
  setPreviewSnapshot,
  snapshotKey,
} from "./previewSnapshot";
import { createSpinPhase } from "./previewLifecycle";

const preview = readFileSync(new URL("./ItemPreview.tsx", import.meta.url), "utf8");
const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");

describe("v4.4 prévia da loja", () => {
  test("rodapé v4.4", () => {
    expect(app).toContain("GG Bilhar v6.0</p>");
  });

  test("placeholder nunca é retângulo chapado nem silhueta desenhada", () => {
    const start = preview.indexOf("export function PreviewPlaceholder");
    const end = preview.indexOf("export function ItemPreview(");
    const body = preview.slice(start, end);
    expect(body).toContain("ITEM_IMAGES[item.id]");
    // v5.9: mesa aguardando foto usa mini-mesa nas cores reais
    // (feltro/tabela inclinada) — nunca palco vazio nem retângulo
    expect(body).toContain('item.category === "mesas" && item.felt');
    expect(body).not.toContain("clipPath");
    expect(body).not.toContain("border-4");
  });

  test("grade usa foto fiel e 3D vivo só girando perto da tela", () => {
    expect(preview).toContain("data-preview-snapshot");
    expect(preview).toContain("const spinning = liveSpin && spin && item.category === \"tacos\""); // v5.1: giro vivo só no detalhe
    expect(preview).toContain("const wantLive = near && (spinning || !snapshot)");
    expect(preview).toContain("preserveDrawingBuffer: !!onSnapshot");
    expect(preview).toContain("whenGlbCueReady(item.id)");
  });

  test("foto em cache por item e formato, reutilizável", () => {
    const key = snapshotKey("table-blue", 170, 170);
    expect(key).toBe(snapshotKey("table-blue", 172, 170));
    expect(key).not.toBe(snapshotKey("table-blue", 340, 170));
    setPreviewSnapshot(key, "data:image/webp;base64,abc");
    expect(getPreviewSnapshot(key)).toContain("data:image/webp");
  });

  test("semáforo limita contextos simultâneos", async () => {
    const releases: Array<() => void> = [];
    for (let i = 0; i < MAX_CONCURRENT_PREVIEW_RENDERS; i++) {
      releases.push(await acquirePreviewRenderSlot(() => false));
    }
    let extraGranted = false;
    const extra = acquirePreviewRenderSlot(() => false).then((r) => {
      extraGranted = true;
      return r;
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(extraGranted).toBe(false);
    releases[0]!();
    const extraRelease = await extra;
    expect(extraGranted).toBe(true);
    extraRelease();
    for (const r of releases.slice(1)) r();
  });

  test("giro volta à pose da foto", () => {
    const phase = createSpinPhase(2600);
    phase.advance(50);
    phase.advance(50);
    expect(phase.phaseMs).toBe(100);
    phase.reset();
    expect(phase.advance(0) === 0).toBe(true);
  });
});
