// GG Bilhar — v2.93: coluna direita da partida sem sobreposição
// (barra de força flexível) + frases rápidas vendáveis na loja.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { liveUiSignature } from "./liveView";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const admin = readFileSync(new URL("../Admin.tsx", import.meta.url), "utf8");
const i18n = readFileSync(new URL("../i18n.ts", import.meta.url), "utf8");
const server = readFileSync(new URL("../../../server/src/actions.ts", import.meta.url), "utf8");
const pg = readFileSync(new URL("../../../server/src/pg.ts", import.meta.url), "utf8");

describe("v2.93 coluna direita sem sobreposição", () => {
  test("barra de força flexiona no espaço que sobra, sem altura fixa", () => {
    // o defeito: height fixo de 240px transbordava sobre o efeito
    expect(app).toContain("min-h-[110px]");
    expect(app).toContain("maxHeight: height");
    expect(app).not.toContain("height: height - 70");
    expect(app).toContain('height: "calc(100% - 70px)"');
  });

  test("filhos fixos da coluna não encolhem; só a força flexiona", () => {
    expect(app).toContain("flex min-h-0 w-[68px] shrink-0 flex-col");
    expect(app).toContain("flex min-h-0 w-full flex-1 flex-col items-center justify-end");
    // controle de efeito (SpinPad) nunca é espremido
    expect(app).toContain('className="flex shrink-0 flex-col items-center gap-1"');
  });
});

describe("v2.93 frases rápidas na loja e na partida", () => {
  test("aba Frases na loja com seção própria e contador", () => {
    expect(app).toContain('{ id: "frases", label: tr("Frases") }');
    expect(app).toContain("function PhrasesShopSection");
    expect(app).toContain('tab === "frases" && <PhrasesShopSection');
    expect(app).toContain("Equipadas ({a}/{b})");
  });

  test("menu da partida mostra as equipadas e envia pelo servidor", () => {
    expect(app).toContain("equippedPhrases.map");
    expect(app).toContain(".getQuickPhrases");
    expect(app).toContain(".sendLivePhrase");
    // frase do adversário aparece com o nome dele
    expect(app).toContain("session.phrase.seat !== session.mySeat");
  });

  test("assinatura da sessão muda quando chega frase nova", () => {
    const base = {
      version: 3, status: "playing", turnSeat: 0, ballInHandSeat: null,
      winnerSeat: null, turnProfileId: 1, turnDeadlineMs: 1000,
      offerBySeat: null, shotInFlightAt: null,
    };
    expect(liveUiSignature({ ...base, phraseAt: null }))
      .not.toBe(liveUiSignature({ ...base, phraseAt: 12345 }));
  });

  test("servidor: catálogo editável, limite de 5 e envio validado", () => {
    expect(server).toContain("QUICK_PHRASE_MAX_EQUIPPED = 5");
    expect(server).toContain('"Me Respeita!"');
    expect(server).toContain('"Muito Fácil!"');
    expect(server).toContain("buyQuickPhrase");
    expect(server).toContain("setEquippedPhrases");
    expect(server).toContain("sendLivePhrase");
    expect(server).toContain("adminUpdateQuickPhrases");
    expect(server).toContain("quickPhrasesConfig");
  });

  test("Admin tem a aba Frases do dono", () => {
    expect(admin).toContain("function PhrasesEditor");
    expect(admin).toContain('tabBtn("frases", "Frases"');
    expect(admin).toContain("api.adminUpdateQuickPhrases");
  });

  test("frases padrão traduzidas PT/EN", () => {
    expect(i18n).toContain('"Me Respeita!": "Respect me!"');
    expect(i18n).toContain('"Muito Fácil!": "Too easy!"');
    expect(i18n).toContain('"Frases": "Phrases"');
  });

  test("migration 0019 na lista do Postgres (regra do AGENTS.md)", () => {
    expect(pg).toContain('"0019_frases_rapidas.sql"');
  });

  test("rodapé v2.94", () => {
    expect(app).toContain("GG Bilhar v2.94</p>");
  });
});
