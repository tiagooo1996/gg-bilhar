// GG Bilhar v6.1 — Tiago na v6.0: "Tirou o efeito deles e a
// rotação?" e aceitou "Tenta o brilho leve na grade da loja".
// Brilho volta como CSS puro sobre a foto pré-gerada: halo na cor
// do item + partículas discretas, intensidade por raridade, só
// opacity/transform animando. Zero WebGL e zero rotação na grade
// (o bug não volta); 3D vivo girando segue no detalhe e na partida.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const theme = readFileSync(join(root, "theme.css"), "utf8");
const shopPreview = readFileSync(join(root, "game/ShopPreview.tsx"), "utf8");

describe("v6.1 brilho leve na grade da loja", () => {
  test("rodapé v6.1", () => {
    expect(app).toContain("GG Bilhar v6.2</p>");
  });

  test("todo palco da grade tem brilho por raridade e cor do item", () => {
    const stages = app.match(/gg-stage-glow gg-glow-\$\{item\.rarity\}/g) ?? [];
    expect(stages.length).toBe(9);
    expect(app).toContain("item.cueGlow ?? item.ability?.color ?? item.fxColor ?? item.felt ?? RARITY_COLORS[item.rarity]");
    expect(app).toContain('"--gg-glow"');
  });

  test("halo e partículas em CSS, intensidade crescente por raridade", () => {
    expect(theme).toContain(".gg-stage-glow::before");
    expect(theme).toContain(".gg-stage-glow::after");
    expect(theme).toContain("var(--gg-glow, #b95cff)");
    const halo = (r: string) =>
      Number(theme.match(new RegExp(`\\.gg-glow-${r}\\s+\\{ --gg-glow-halo: ([0-9.]+)`))![1]);
    expect(halo("comum")).toBeLessThan(halo("raro"));
    expect(halo("raro")).toBeLessThan(halo("epico"));
    expect(halo("epico")).toBeLessThan(halo("lendario"));
  });

  test("brilho parado: sem animação, filter, box-shadow ou backdrop", () => {
    // pulso animado medido: 16,7 FPS rolando (CPU 4x) contra 38,6
    // estático — o brilho fica parado para não custar rolagem
    const section = theme.slice(theme.indexOf("v6.1 — brilho leve"), theme.indexOf("v6.2 — menu inferior"));
    expect(section).not.toContain("@keyframes");
    expect(section).not.toMatch(/^\s*animation:/m);
    expect(section).not.toMatch(/^\s*filter:/m);
    expect(section).not.toMatch(/^\s*box-shadow:/m);
    expect(section).not.toMatch(/backdrop-filter/);
  });

  test("grade continua foto pura, zero WebGL, 3D vivo só no detalhe", () => {
    expect(shopPreview).toContain("data-shop-preview={item.id}");
    expect(app).not.toContain('import("./game/ItemPreview")');
    expect(app).toContain("liveSpin />");
  });

  test("bolas aprovadas intactas", () => {
    const engine = readFileSync(join(root, "game/engine.ts"), "utf8");
    expect(engine).toContain("CircleGeometry(BALL_R * 0.985, 32)");
    expect(engine).toContain("g.fillRect(0, 82, 256, 92)");
  });
});
