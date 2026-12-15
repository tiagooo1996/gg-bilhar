// GG Bilhar v5.2 — cabeçalho premium da partida. REVERTIDO na v5.4
// a pedido do Tiago ("volta o menu como era, tá travando"): as
// placas voltaram ao visual leve pré-v5.2. Este arquivo trava que o
// visual premium não volte sem ele pedir.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const theme = readFileSync(join(root, "theme.css"), "utf8");

describe("v5.2 revertido na v5.4 (menu como era)", () => {
  test("sem placas premium, medalha, chip ou pulso", () => {
    expect(theme).not.toContain(".gg-match-plate");
    expect(theme).not.toContain(".gg-match-medallion");
    expect(theme).not.toContain("gg-plate-turn");
    expect(app).not.toContain("gg-match-plate");
    expect(app).not.toContain("gg-match-medallion");
    expect(app).not.toContain("gg-match-state-chip");
    expect(app).not.toContain('tr("SUA VEZ")');
    expect(app).not.toContain('tr("PRONTA")');
  });
  test("placa leve antiga: avatar 32px, placar central, timer lateral", () => {
    expect(app).toContain("width: 32");
    expect(app).toContain("gg-kit-score");
    expect(app.match(/role="timer"/g)?.length).toBe(1);
    expect(app).toContain("the TURN clock pill");
  });
  test("sem hook de prova no código final", () => {
    expect(app).not.toContain("__ggProof");
    expect(app).not.toContain("GGPROOF-TEMP");
  });
});
