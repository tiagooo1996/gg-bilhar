// GG Bilhar — Avisos globais + Baú drop (cliente): overlay fora da
// partida, polling leve, baú flutuante com contagem, abertura com
// prêmio, aba do Admin só do dono e i18n PT/EN.
import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";

const app = readFileSync(new URL("./App.tsx", import.meta.url), "utf8");
const admin = readFileSync(new URL("./Admin.tsx", import.meta.url), "utf8");
const i18n = readFileSync(new URL("./i18n.ts", import.meta.url), "utf8");
const theme = readFileSync(new URL("./theme.css", import.meta.url), "utf8");

describe("avisos + baú drop — overlay do jogador", () => {
  test("overlay montado só fora da partida (não cobre a mesa)", () => {
    expect(app).toContain('<HomeNoticesOverlay profileId={profileId} toast={toast} hidden={screen === "admin"} />');
    // a partida retorna antes, com GameScreen — overlay fica no retorno do lobby
    const launchReturn = app.indexOf("if (launch) {");
    const overlayMount = app.indexOf("<HomeNoticesOverlay");
    expect(launchReturn).toBeGreaterThan(-1);
    expect(overlayMount).toBeGreaterThan(launchReturn);
    expect(app.slice(launchReturn, overlayMount)).toContain("<GameScreen");
  });

  test("polling leve de 20s na home/lobby", () => {
    expect(app).toContain('queryKey: ["home-notices", profileId]');
    expect(app).toContain("refetchInterval: 20_000");
    expect(app).toContain("api.getHomeNotices({ profileId })");
  });

  test("painel de aviso bonito padrão GG com fechar persistido", () => {
    expect(app).toContain('tr("Aviso do GG Bilhar")');
    expect(app).toContain("broadcast.title");
    expect(app).toContain("broadcast.message");
    expect(app).toContain("api.dismissBroadcast({ profileId, broadcastId })");
    expect(app).toContain("whitespace-pre-wrap");
  });

  test("baú pequeno flutuante com arte GG, brilho, contagem e restantes", () => {
    expect(app).toContain('from "./assets/bau-drop-gg.webp"');
    expect(app).toContain('from "./assets/bau-drop-gg-aberto.webp"');
    expect(app).toContain("gg-chest-float");
    expect(app).toContain("gg-chest-glow");
    expect(app).toContain("dropCountdownLabel(drop.expiresAt, nowMs)");
    expect(app).toContain('tr("Restam {n} baús"');
    expect(app).toContain('tr("Último baú!")');
    expect(existsSync(new URL("./assets/bau-drop-gg.webp", import.meta.url))).toBe(true);
    expect(existsSync(new URL("./assets/bau-drop-gg-aberto.webp", import.meta.url))).toBe(true);
  });

  test("tocar abre com animação e prêmio igual aos outros avisos", () => {
    expect(app).toContain("api.claimChestDrop({ profileId, dropId })");
    expect(app).toContain("gg-chest-shake");
    expect(app).toContain('tr("Abrindo o baú…")');
    expect(app).toContain('tr("Você ganhou")');
    expect(app).toContain("<FragmentAwardCard award={prize.fragment} />");
    expect(theme).toContain("@keyframes gg-chest-shake");
    expect(theme).toContain("prefers-reduced-motion");
  });

  test("i18n PT/EN das frases novas", () => {
    for (const k of [
      "Aviso do GG Bilhar",
      "Baú drop",
      "Presente do dono",
      "Toque para abrir",
      "Restam {n} baús",
      "Último baú!",
      "{n} dias de VIP GG",
      "{n} Baús GG guardados",
      "Frase rápida nova",
      "Você já pegou esse baú.",
      "Os baús acabaram — outros jogadores pegaram primeiro.",
      "Esse baú já saiu do ar.",
      "O dono encerrou esse baú.",
    ]) {
      expect(i18n).toContain(`"${k}":`);
    }
  });
});

describe("avisos + baú drop — Admin só do dono", () => {
  test("aba Avisos e Drops escondida do staff", () => {
    expect(admin).toContain('tabBtn("avisos", "Avisos e Drops"');
    expect(admin).toContain('{isOwner && tabBtn("avisos"');
    expect(admin).toContain('{isOwner && tab === "avisos" && <NoticesTab');
  });

  test("formulários de aviso e de drop com todos os prêmios", () => {
    expect(admin).toContain("api.adminSendBroadcast(");
    expect(admin).toContain("api.adminEndBroadcast(");
    expect(admin).toContain("api.adminCreateChestDrop(");
    expect(admin).toContain("api.adminEndChestDrop(");
    for (const label of [
      "Moedas", "Diamantes", "Item do catálogo", "Fragmentos de taco",
      "Dias de VIP GG", "Frase rápida", "Baú GG guardado",
    ]) {
      expect(admin).toContain(label);
    }
    expect(admin).toContain("Baús ilimitados (todo mundo pode pegar)");
    expect(admin).toContain("Quantidade total de baús");
    expect(admin).toContain("Tempo no ar (minutos)");
  });

  test("contadores de resgate/dispensa e encerrar antes", () => {
    expect(admin).toContain("dismissedCount");
    expect(admin).toContain("claimedCount");
    expect(admin).toContain("Encerrar aviso agora");
    expect(admin).toContain("Encerrar baú agora");
  });
});
