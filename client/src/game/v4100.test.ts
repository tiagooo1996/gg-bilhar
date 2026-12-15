import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const theme = readFileSync(join(root, "theme.css"), "utf8");
const preview = readFileSync(join(root, "game/ItemPreview.tsx"), "utf8");

describe("v4.10 tacos fantasmas na rolagem da loja", () => {
  test("rodapé v4.10", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
  });

  test("rolando, WebGL vivo some e entra o quadro congelado exato", () => {
    expect(preview).toContain('data-gg-freeze="1"');
    expect(preview).toContain('canvas[data-gg-live]');
    expect(preview).toContain('live.dataset.ggReady === "1"');
    expect(preview).toContain("ctx.drawImage(live, 0, 0)");
    expect(preview).toContain('visibility: frozen || scrolling ? "hidden" : "visible"');
    // fundo opaco cobre a foto fiel (sem taco duplo)
    expect(preview).toContain('grad.addColorStop(0, "#1d1145")');
    // ao parar de rolar, descongela e o 3D volta na mesma pose
    expect(preview).toContain("setFrozen(false)");
  });

  test("cartão sem content-visibility (pintura atrasada no WebView)", () => {
    expect(theme).not.toContain("content-visibility: auto");
    expect(theme).not.toContain("contain-intrinsic-size");
  });

  test("arte de reserva sem caixa preta e foto fiel mais rápida", () => {
    expect(preview).toContain('mixBlendMode: "screen"');
    expect(preview).toContain("capture, 300); // v4.10");
  });
});
