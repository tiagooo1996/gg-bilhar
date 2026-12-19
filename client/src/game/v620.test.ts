// GG Bilhar v6.2 — print do Tiago na v6.1: "O menu ali de baixo tá
// muito feio, muito grande e desorganizado, e a cor também tá feia
// ali, Ver Fragmentos muito pálido sem graça". Dock em px fixo
// (não estoura com a fonte maior dele), pílula simétrica opaca,
// aba ativa dourada rica sem saltar; ouro metálico saturado nos
// botões dourados/primários. Loja foto+brilho e bolas intactas.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const theme = readFileSync(join(root, "theme.css"), "utf8");
const v62 = theme.slice(theme.indexOf("v6.2 — menu inferior"));

describe("v6.2 dock menor + dourado vivo", () => {
  test("rodapé v6.2", () => {
    expect(app).toContain("GG Bilhar v6.2</p>");
  });

  test("dock em px fixo, simétrico e opaco (sem crescer com a fonte)", () => {
    expect(v62).toContain("border-radius: 20px !important");
    expect(v62).toContain("height: 50px");
    expect(v62).not.toContain("backdrop-filter: blur");
    expect(app).not.toContain("gg-nav-tab relative flex min-h-14");
  });

  test("aba ativa dourada rica, encaixada, sem saltar", () => {
    expect(v62).toContain(".gg-nav-tab-active");
    expect(v62).toContain("transform: none !important");
    expect(v62).toContain("#f7b733");
  });

  test("botão dourado sem topo branco lavado", () => {
    const gold = v62.slice(v62.indexOf(".gg-btn-gold {"));
    expect(gold).toContain("#ffdf6b 0%, #f7b733 36%, #e08a00 74%");
    expect(gold.slice(0, 400)).not.toContain("#fff7d6");
    expect(gold.slice(0, 400)).not.toContain("#fff3c4");
  });

  test("primário roxo vivo, sem topo pálido", () => {
    const primary = v62.slice(v62.indexOf(".gg-btn-primary {"));
    expect(primary).toContain("#c084fc 0%, #9333ea 42%");
    expect(primary.slice(0, 400)).not.toContain("#e9d5ff");
  });

  test("loja foto+brilho parado e bolas não regrediram", () => {
    expect(theme).toContain(".gg-stage-glow");
    expect(theme).toContain(".gg-glow-lendario");
  });
});
