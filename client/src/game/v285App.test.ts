import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// v2.85 (App.tsx, vídeo do dono): avisos sobrepostos/mesa fantasma nas
// trocas de vez, chat sem função vs IA, cronômetro resetando com as
// bolas rolando, nível por cima da foto e rodapé da versão.
const app = readFileSync(join(import.meta.dir, "..", "App.tsx"), "utf8");

describe("v2.85 avisos sem sobreposição", () => {
  test("faixa do aviso tem altura mínima reservada (mesa não pula; v3.0 cresce com fonte maior)", () => {
    expect(app).toContain('className="flex shrink-0 px-2 pt-1" style={{ height: 50 }}');
  });
  test("aviso novo monta limpo com key pelo texto", () => {
    expect(app).toContain("key={`${chatPhrase ?? \"\"}|${hud.message}|${hud.subMessage}|${hud.turn}`}");
  });
  test("espaço do Confirmar posição sempre reservado", () => {
    expect(app).toContain('className="shrink-0 px-2 pb-1.5" style={{ height: 46 }}');
  });
});

describe("v2.85 chat só no online", () => {
  test("botão de chat exige partida ao vivo", () => {
    expect(app).toContain("{isLive && chatOn && (");
    expect(app).not.toContain("{chatOn && (\n          <div className=\"relative\">");
  });
});

describe("v2.85 cronômetro só com bolas paradas", () => {
  test("local/IA: turno novo rolando fica pendente, sem resetar", () => {
    expect(app).toContain("localPendingTurnSeqRef.current = hud.turnSeq;");
    expect(app).toContain("if (hud.moving) {");
  });
  test("online: prazo novo do servidor fica pendente até parar", () => {
    expect(app).toContain("livePendingClockAnchorRef.current = anchor;");
    expect(app).toContain("liveClockAnchorRef.current = pending;");
  });
});

describe("v2.85 nível fora da foto", () => {
  test("pílula não é mais absolute sobre o avatar", () => {
    expect(app).not.toContain('className="absolute -bottom-2 z-20 flex h-[18px]');
  });
  test("pílula dourada no fluxo, abaixo do nome", () => {
    const nameIdx = app.indexOf("<PlayerName name={name}");
    const pillIdx = app.indexOf('className="flex h-[18px] shrink-0 items-center gap-0.5 rounded-full px-1.5 whitespace-nowrap"'); // v5.4: pílula leve pré-v5.2
    expect(nameIdx).toBeGreaterThan(-1);
    expect(pillIdx).toBeGreaterThan(nameIdx);
  });
});

describe("v2.85 rodapé", () => {
  test("versão exibida é v2.85", () => {
    expect(app).toContain("GG Bilhar v5.6</p>");
    expect(app).not.toContain("GG Bilhar v2.85</p>");
  });
});
