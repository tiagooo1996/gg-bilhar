// GG Bilhar v5.2 — cabeçalho da partida premium (pedido do Tiago:
// placa com foto/lvl/bolas simples demais). Placas espelhadas GG
// Neon Arena, medalha central com placar+timer, chip de estado,
// habilidade PRONTA. Só apresentação: mecânica/mesa intactas.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const theme = readFileSync(join(root, "theme.css"), "utf8");
const engine = readFileSync(join(root, "game/engine.ts"), "utf8");
const server = readFileSync(join(root, "../../server/src/actions.ts"), "utf8");

describe("v5.2 cabeçalho da partida premium", () => {
  test("rodapé v5.2", () => {
    expect(app).toContain("GG Bilhar v5.3</p>");
  });
  test("placas premium espelhadas com vez inconfundível", () => {
    expect(theme).toContain(".gg-match-plate-me");
    expect(theme).toContain(".gg-match-plate-opp");
    expect(theme).toContain(".gg-match-plate-active");
    expect(theme).toContain(".gg-match-plate-waiting");
    expect(theme).toContain(".gg-match-turn-ribbon");
    expect(app).toContain('tr("SUA VEZ")');
    expect(app).toContain('tr("JOGANDO")');
    expect(theme).toContain("prefers-reduced-motion");
  });
  test("foto maior, nome completo, nível + liga na placa", () => {
    expect(app).toContain("gg-match-avatar");
    expect(app).toContain("data-gg-plate-name");
    expect(app).not.toContain("text-ellipsis text-white\"\n              style={{ fontSize: nameSize }}");
    expect(app).toContain("gg-match-pill-level");
    expect(app).toContain("gg-match-pill-league");
    expect(app).toContain("state.league.division");
    expect(engine).toContain("opponentLeagueDivision?: number");
    // liga do adversário nos três caminhos: fila/convite e torneio
    expect(app.match(/config\.opponentLeagueDivision = opp\.leagueDivision/g)?.length).toBe(2);
    expect(server).toContain("leagueDivision: leagueDivisionOf(r.leaguePoints ?? 0, await getLeagueConfig(ctx))");
  });
  test("bandeja de bolas maior, bola 8 alvo dourada, regras intactas", () => {
    expect(theme).toContain(".gg-ball-tray");
    expect(theme).toContain(".gg-ball-tray-eight");
    expect(app).toContain('cfg.mode === "9ball" ? 12.2 : 16.2');
    expect(app).toContain("tray.showEight");
    expect(app).toContain("EmptySlot");
  });
  test("medalha central: placar + timer integrado com barra", () => {
    expect(app).toContain("gg-match-medallion");
    expect(app).toContain("gg-match-timer-fill");
    expect(app).toContain("scaleX(${Math.max(0, Math.min(1, timeLeft / 45))})");
    // timer saiu da coluna lateral (um só na tela)
    expect(app.match(/role="timer"/g)?.length).toBe(1);
  });
  test("chip de estado + habilidade PRONTA", () => {
    expect(app).toContain("gg-match-state-chip");
    expect(app).toContain('tr("MESA ABERTA")');
    expect(app).toContain('tr("BOLA 8 É O ALVO")');
    expect(app).toContain('tr("BOLA NA MÃO")');
    expect(app).toContain('tr("PRONTA")');
    expect(theme).toContain(".gg-ability-ready");
  });
  test("sem hook de prova no código final", () => {
    expect(app).not.toContain("__ggProof");
    expect(app).not.toContain("GGPROOF-TEMP");
  });
});
