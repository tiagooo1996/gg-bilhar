// GG Bilhar v3.0 — Lote C (UI, primeira experiência e retenção).
// Testes puros da caixa de entrada/tutorial + conferência de código
// dos padrões que a auditoria UI pediu (erro+retry, modal de item,
// textos verdadeiros, nonce de anúncio, Admin sem perder edição).
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { deriveInboxItems, shouldShowTutorial, unreadInboxCount } from "./retention";

const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
const admin = readFileSync(new URL("./Admin.tsx", import.meta.url), "utf8");
const theme = readFileSync(new URL("./theme.css", import.meta.url), "utf8");
const i18n = readFileSync(new URL("./i18n.ts", import.meta.url), "utf8");

describe("v3.0 lote C — caixa de entrada do sino (só cliente)", () => {
  const base = {
    canClaimDaily: false,
    pendingMissions: 0,
    rouletteSpins: 0,
    chatUnread: 0,
    eventGiftAvailable: false,
    achievementsUnlocked: 0,
    todayKey: "2026-12-13",
  };
  test("sem nada pendente, caixa vazia", () => {
    expect(deriveInboxItems(base)).toEqual([]);
  });
  test("avisos derivados do estado, diário primeiro", () => {
    const items = deriveInboxItems({ ...base, canClaimDaily: true, pendingMissions: 2, rouletteSpins: 3, chatUnread: 1 });
    expect(items.map((i) => i.kind)).toEqual(["daily", "missions", "chat", "roulette"]);
    expect(items[1]!.count).toBe(2);
  });
  test("não lidos contam só ids novos; fato novo volta a avisar", () => {
    const items = deriveInboxItems({ ...base, pendingMissions: 2 });
    expect(unreadInboxCount(items, ["missions-1"])).toBe(1);
    expect(unreadInboxCount(items, ["missions-2"])).toBe(0);
  });
});

describe("v3.0 lote C — tutorial da primeira partida", () => {
  test("só novato que ainda não viu", () => {
    expect(shouldShowTutorial(0, false)).toBe(true);
    expect(shouldShowTutorial(0, true)).toBe(false);
    expect(shouldShowTutorial(5, false)).toBe(false);
  });
  test("overlay pulável, sem cobrir a mesa, PT/EN via tr", () => {
    expect(app).toContain("FirstMatchTutorial");
    expect(app).toContain('tr("Pular tutorial")');
    expect(app).toContain("pointer-events-none");
    expect(app).toContain('Puxe a barra da direita para baixo e solte para tacar.');
  });
});

describe("v3.0 lote C — primeira experiência", () => {
  test("Google rebaixado, cadastro é a ação principal", () => {
    expect(app).toContain('tr("Criar conta grátis e ganhar 1K moedas")');
    expect(app).toContain('tr("Entrar com Google — em breve")');
    expect(app).not.toContain('className="flex w-full items-center justify-center gap-2 rounded-xl bg-white');
  });
  test("recuperação de senha honesta, sem beco", () => {
    expect(app).toContain('tr("Ainda não há recuperação automática de senha por e-mail.")');
    expect(app).toContain("Guarde sua senha num lugar seguro.");
  });
  test("home de novato: um botão de jogar evidente e sem Missões 3x", () => {
    expect(app).toContain("isNewPlayer");
    expect(app).toContain('tr("Primeira vez? Toque em JOGAR: a primeira partida ensina os controles.")');
  });
});

describe("v3.0 lote C — correções da auditoria UI", () => {
  test("detalhe do item abre em modal visível", () => {
    expect(app).toContain("<Modal title={itemName(selected)}");
  });
  test("erro + tentar de novo (Liga não mente, Premium/Frases não somem/travam)", () => {
    expect(app).toContain("function QueryErrorState");
    expect(app).toContain("leagueQ.isError");
    expect(app).toContain("phrasesQ.isError");
    expect(app).toContain("q.isError");
    // divisão mais alta só com divisões carregadas
    expect(app).toContain("divisions && division >= divisions.length - 1");
  });
  test("textos verdadeiros: aposta é em moedas virtuais", () => {
    expect(app).not.toContain("sem apostas, sem saques");
    expect(i18n).not.toContain("no betting, no withdrawals");
  });
  test("jargão de anúncio fora da tela do jogador", () => {
    expect(app).not.toContain('tr("plugin AdMob indisponível")');
    expect(app).not.toContain('tr("Nenhum plugin de anúncio');
    expect(app).toContain('tr("O anúncio não carregou agora. Tente de novo em alguns instantes.")');
  });
  test("números K/M/B gerados, sem 1.000/3.000 fixos na UI", () => {
    expect(app).not.toContain("1.000 moedas");
    expect(app).toContain("adTierLabel");
  });
  test("Admin avisa edição não salva ao trocar de aba", () => {
    expect(admin).toContain("pendingTab");
    expect(admin).toContain("alterações não salvas");
  });
  test("alvo de toque mínimo de 40px e StatBars sem coluna fixa+nowrap", () => {
    expect(theme).toContain("min-height: 2.5rem");
    expect(app).not.toContain('compact ? "w-[78px]');
    expect(app).toContain('w-[54px] shrink-0 leading-none font-bold text-[var(--dim)] uppercase'); // v4.7: stats pequenos/sutis padronizados
  });
  test("faixa de aviso da partida legível e flexível", () => {
    expect(app).toContain("minHeight: 52");
    expect(app).toContain("text-[12px] leading-snug");
  });
  test("anúncio recompensado adota startAdView (nonce) sem quebrar o fluxo", () => {
    expect(app).toContain("startAdView");
    expect(app).toContain("adNonce");
    expect(app).toContain('"assistir"');
    expect(app).toContain('"roleta"');
  });
  test("conquistas alcançáveis do perfil e da home, com progresso", () => {
    expect(app).toContain('go("achievements")');
    expect(app).toContain('tr("Ver conquistas")');
    expect(app).toContain("grid-cols-2 gap-2.5");
  });
  test("roleta continua sem mostrar % ao jogador (regra do dono)", () => {
    const roulette = app.slice(app.indexOf("function RouletteScreen"), app.indexOf("function RechargeScreen") > 0 ? app.indexOf("function RechargeScreen") : undefined);
    expect(roulette).not.toContain("chance}%");
    expect(roulette).not.toContain("{p.chance}");
  });
});
