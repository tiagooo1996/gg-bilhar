import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = join(import.meta.dir, "..");
const app = readFileSync(join(src, "App.tsx"), "utf8");
const admin = readFileSync(join(src, "Admin.tsx"), "utf8");
const theme = readFileSync(join(src, "theme.css"), "utf8");
const server = readFileSync(join(src, "..", "..", "server", "src", "actions.ts"), "utf8");

describe("v5.0 grande atualização GG Neon Arena", () => {
  test("rodapé v5.0", () => {
    expect(app).toContain("GG Bilhar v6.1</p>");
  });
  test("visual novo: arena, vidro com canto cortado, dock flutuante, palco da loja", () => {
    expect(theme).toContain("GG NEON ARENA");
    expect(theme).toContain(".gg-bottom-nav");
    expect(theme).not.toContain("backdrop-filter: blur"); // v5.1: blur removido (fantasma)
    expect(theme).toContain(".gg-preview-stage");
    expect(theme).toContain(".gg-screen-title::after");
    expect(app).toContain("gg-preview-stage gg-stage-glow gg-glow-${item.rarity} flex h-[185px]");
    expect(app).toContain("gg-menu-icon");
  });
  test("sistemas novos reais: coleção, primeiros passos, vitrine do dia e do perfil", () => {
    expect(app).toContain("function CollectionScreen");
    expect(app).toContain("function FirstStepsCard");
    expect(app).toContain("function DailyShowcase");
    expect(app).toContain("function ProfileShowcase");
    expect(app).toContain('"colecao"');
    expect(app).toContain("state.ownedItems");
    expect(app).toContain("dailyShowcaseItem");
  });
  test("sons de interface respeitam o mudo existente", () => {
    expect(app).toContain("function playUiClick");
    expect(app).toContain('localStorage.getItem("gg-muted") === "1"');
  });
  test("versus mostra o adversário antes da mesa (fila, convite e torneio)", () => {
    expect(app).toContain("function VersusOverlay");
    expect(app).toContain("Adversário encontrado");
    expect(app).toContain("setVersus({ opp: opponent, mode, fromQueue: true })");
    expect(app).toContain("setTVersus({");
    expect(app).toContain("O adversário saiu. Voltando para a busca");
    expect(theme).toContain(".gg-versus");
  });
  test("servidor manda taco, liga e retrospecto do adversário", () => {
    expect(server).toContain("equippedCue: p.equippedCue");
    expect(server).toContain("leagueDivision: leagueDivisionOf(p.leaguePoints ?? 0, await getLeagueConfig(ctx))");
  });
  test("Admin repaginado: visão geral, áreas agrupadas e busca, funções preservadas", () => {
    expect(admin).toContain('"inicio"');
    expect(admin).toContain("ADMIN_AREAS");
    expect(admin).toContain("Buscar seção");
    expect(admin).toContain("gg-admin-hero");
    expect(admin).toContain('tabBtn("premium", "Premium"');
    expect(admin).toContain('tabBtn("frases", "Frases"');
    expect(admin).toContain("function FragmentsTab");
    expect(admin).toContain('tab === "fragmentos"');
    // staff continua sem áreas de dinheiro
    expect(admin).toContain('title: "Loja e dinheiro"');
  });
});
