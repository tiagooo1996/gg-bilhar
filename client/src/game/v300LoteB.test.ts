// GG Bilhar v3.0 — Lote B (gameplay/partida): cozinha na saída,
// velocidade mínima, barra por gesto com cancelamento, falta de
// tabela, confirmação de saída, fila→IA, preview sem RAF infinito,
// IA mais humana, grupos/8 padrão, respot sem sobreposição e
// remoteStrike sem travamento silencioso.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  HEAD_STRING_X,
  aiAimErrorStd,
  clampBallInHandPlacement,
  cueScratchRisk,
  findRespotSpot,
  isKitchenPlacement,
  isNoRailFoul,
  shouldAssignGroups,
  shotSpeedForPower,
} from "./matchRules";
import {
  MIN_PULL_TO_SHOOT,
  decidePowerRelease,
  pullFromDrag,
  shotPowerFromPull,
} from "./powerCurve";
import {
  disposePreviewResources,
  markSharedResources,
  previewShouldAnimate,
} from "./previewLifecycle";

const engine = readFileSync(new URL("./engine.ts", import.meta.url), "utf8");
const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const preview = readFileSync(new URL("./ItemPreview.tsx", import.meta.url), "utf8");
const i18n = readFileSync(new URL("../i18n.ts", import.meta.url), "utf8");

describe("1. cozinha na saída", () => {
  test("linha da cabeça em x=-0,6 e branca não passa dela na quebra", () => {
    expect(HEAD_STRING_X).toBe(-0.6);
    // dedo colado no triângulo (x=0,55): branca para na linha
    expect(clampBallInHandPlacement(0.55, 0, { breakShot: true }).x).toBe(-0.6);
    const clamped = clampBallInHandPlacement(1.1, 0.9, { breakShot: true });
    expect(clamped.x).toBe(-0.6);
    expect(clamped.z).toBeCloseTo(0.552);
    expect(isKitchenPlacement(-0.6, 0)).toBe(true);
    expect(isKitchenPlacement(-0.59, 0)).toBe(false);
  });

  test("bola na mão por falta continua em qualquer lugar livre", () => {
    expect(clampBallInHandPlacement(0.55, 0.2, { breakShot: false })).toEqual({
      x: 0.55,
      z: 0.2,
    });
  });

  test("engine limita placeAt/posFree e desenha a linha só na saída", () => {
    expect(engine).toContain("breakShot: this.shotCount === 0");
    expect(engine).toContain("x > HEAD_STRING_X) return false");
    expect(engine).toContain("kitchenLine.visible = this.phase === \"place\" && this.shotCount === 0");
    expect(engine).toContain("atrás da linha dourada");
  });
});

describe("2. velocidade mínima / toque suave", () => {
  test("força perto de zero é fraca de verdade; teto igual", () => {
    expect(shotSpeedForPower(0)).toBeCloseTo(0.25);
    expect(shotSpeedForPower(1)).toBeCloseTo(5.4);
    // puxada de 10% (força aplicada 1,6%): antes 0,97 u/s, agora ~0,33
    expect(shotSpeedForPower(shotPowerFromPull(0.1))).toBeLessThan(0.4);
    // puxada de 25%: antes ~1,27; agora toque controlado
    expect(shotSpeedForPower(shotPowerFromPull(0.25))).toBeLessThan(0.75);
    // speedFactor do taco continua multiplicando
    expect(shotSpeedForPower(1, 1.2)).toBeCloseTo(6.48);
  });

  test("engine usa a fórmula nova (sem piso 0,9)", () => {
    expect(engine).toContain("shotSpeedForPower(p.power, p.speedFactor)");
    expect(engine).not.toContain("0.9 + p.power * (MAX_SPEED - 0.9)");
  });
});

describe("3. barra de força por gesto, com cancelamento", () => {
  test("tocar embaixo não carrega força: vale a distância arrastada", () => {
    // pousou em y=900 (embaixo) e não arrastou: força zero
    expect(pullFromDrag(900, 900, 240)).toBe(0);
    // arrastou 120px numa barra de 240: meia puxada, onde quer que pousou
    expect(pullFromDrag(100, 220, 240)).toBeCloseTo(0.5);
    expect(pullFromDrag(700, 820, 240)).toBeCloseTo(0.5);
    // arrastou de volta para cima do ponto inicial: zero (cancelamento)
    expect(pullFromDrag(300, 250, 240)).toBe(0);
  });

  test("soltar abaixo do mínimo cancela; pointercancel nunca taca", () => {
    expect(decidePowerRelease(0, { systemCancelled: false })).toBe("cancel");
    expect(decidePowerRelease(MIN_PULL_TO_SHOOT - 0.01, { systemCancelled: false })).toBe("cancel");
    expect(decidePowerRelease(0.5, { systemCancelled: false })).toBe("shoot");
    expect(decidePowerRelease(1, { systemCancelled: true })).toBe("cancel");
  });

  test("App usa gesto + onCancel e o motor tem a trava mínima", () => {
    expect(app).toContain("pullFromDrag(dragStartYRef.current, clientY, r.height)");
    expect(app).toContain("onPointerCancel={(e) => release(true, e.pointerId)}");
    expect(app).not.toContain("onPointerCancel={release}");
    expect(app).toContain("Tacada cancelada");
    expect(engine).toContain("if (this.power < MIN_PULL_TO_SHOOT)");
  });
});

describe("4. falta de tabela (8 e 9 Ball)", () => {
  const base = { anyHit: true, pottedCount: 0, cuePotted: false, railAfterHit: false, isBreak: false };
  test("tocou, nada caiu, nenhuma tabela = falta", () => {
    expect(isNoRailFoul(base)).toBe(true);
    expect(isNoRailFoul({ ...base, railAfterHit: true })).toBe(false);
    expect(isNoRailFoul({ ...base, pottedCount: 1 })).toBe(false);
    expect(isNoRailFoul({ ...base, isBreak: true })).toBe(false);
    expect(isNoRailFoul({ ...base, anyHit: false })).toBe(false);
    expect(isNoRailFoul({ ...base, cuePotted: true })).toBe(false);
  });

  test("resolve8 e resolve9 aplicam com aviso PT/EN", () => {
    const occurrences = engine.split("Falta: nenhuma bola tocou a tabela depois do toque").length - 1;
    expect(occurrences).toBe(2);
    expect(i18n).toContain("Foul: no ball reached a rail after contact");
    expect(app).toContain("nenhuma bola encaçapar nem tocar a tabela");
  });
});

describe("5. sair da partida com confirmação", () => {
  test("seta e Saída pedem confirmação; fim de partida sai direto", () => {
    expect(app).toContain("const requestExitMatch");
    expect(app.split("onClick={requestExitMatch}").length - 1).toBe(2);
    expect(app).toContain("Sair agora conta como abandono");
    expect(app).toContain("aposta de {n} moedas");
    expect(app).toContain("Continuar jogando");
    expect(i18n).toContain("Leave the match?");
  });
});

describe("6. fila online vazia oferece IA", () => {
  test("após 20s, aceitar joga contra IA e recusar mantém a busca", () => {
    expect(app).toContain("elapsed >= 20 && !aiOfferDismissed");
    expect(app).toContain("playAgainstAiFromQueue");
    expect(app).toContain("setAiOfferDismissed(true)");
    expect(app).toContain("buildMatchConfig(profile, mode, \"ai\", \"medio\")");
    expect(i18n).toContain("Play against the AI");
    expect(i18n).toContain("Keep searching");
  });
});

describe("7. ItemPreview sem RAF infinito e com cleanup", () => {
  test("só taco da aba Tacos anima; fora da tela/aba oculta pausa", () => {
    const base = { visible: true, documentHidden: false, spin: true, category: "tacos", hasFlames: false };
    expect(previewShouldAnimate(base)).toBe(true);
    expect(previewShouldAnimate({ ...base, category: "peles" })).toBe(false);
    expect(previewShouldAnimate({ ...base, category: "mesas" })).toBe(false);
    expect(previewShouldAnimate({ ...base, spin: false })).toBe(false);
    expect(previewShouldAnimate({ ...base, visible: false })).toBe(false);
    expect(previewShouldAnimate({ ...base, documentHidden: true })).toBe(false);
  });

  test("cleanup descarta o próprio e preserva o compartilhado", () => {
    let disposed = 0;
    const mk = () => ({ dispose: () => { disposed += 1; }, userData: {} as Record<string, unknown> });
    const ownTex = mk();
    const own = { geometry: mk(), material: { ...mk(), map: ownTex } };
    const sharedNode = { geometry: mk(), material: mk() };
    const sharedRoot = { traverse: (cb: (o: unknown) => void) => cb(sharedNode) };
    markSharedResources(sharedRoot);
    const root = {
      traverse: (cb: (o: unknown) => void) => {
        cb(own);
        sharedRoot.traverse(cb);
        cb(own); // repetido não descarta duas vezes
      },
    };
    expect(disposePreviewResources(root)).toBe(3); // geo + material + textura próprios
    expect(disposed).toBe(3);
  });

  test("preview pausa fora da tela e libera contexto no cleanup", () => {
    expect(preview).toContain("new IntersectionObserver");
    expect(preview).toContain("visibilitychange");
    expect(preview).toContain("disposePreviewResources(scene)");
    expect(preview).toContain("renderer.forceContextLoss()");
    expect(preview).toContain("markSharedResources(root)");
  });
});

describe("8. IA mais humana", () => {
  test("erro cresce com distância/corte e difícil não é robô", () => {
    const near = aiAimErrorStd("dificil", 0.2, 0.95);
    const farCut = aiAimErrorStd("dificil", 1.1, 0.4);
    expect(farCut).toBeGreaterThan(near * 1.8);
    // desvio angular típico do difícil numa tacada comum: > 0,5°
    expect(aiAimErrorStd("dificil", 0.7, 0.85) * 0.816 * (180 / Math.PI)).toBeGreaterThan(0.5);
    expect(aiAimErrorStd("facil", 0.7, 0.85)).toBeGreaterThan(aiAimErrorStd("medio", 0.7, 0.85));
    expect(aiAimErrorStd("medio", 0.7, 0.85)).toBeGreaterThan(aiAimErrorStd("dificil", 0.7, 0.85));
  });

  test("risco de scratch detecta branca seguindo para a caçapa", () => {
    const pockets = [{ x: 1.23, z: 0.63, r: 0.082 }];
    // tacada reta em direção à caçapa do canto: branca segue atrás
    const risky = cueScratchRisk(
      { x: 0.2, z: 0.1 },
      { x: 0.9, z: 0.45 },
      { x: 0.97, z: 0.49 },
      pockets,
    );
    const safe = cueScratchRisk(
      { x: 0.2, z: -0.4 },
      { x: 0.9, z: -0.1 },
      { x: 0.97, z: -0.06 },
      pockets,
    );
    expect(risky).toBeGreaterThan(0.4);
    expect(safe).toBe(0);
    expect(engine).toContain("cueScratchRisk(cue, { x: gx, z: gz }, tb, POCKETS)");
    expect(engine).toContain("scratchWeight");
    expect(engine).toContain("positionWeight");
  });
});

describe("9. grupos/8 padrão e respot sem sobreposição", () => {
  test("grupo não define na saída nem em falta", () => {
    expect(shouldAssignGroups({ isBreak: true, foul: false, firstPottedNonEight: 3 })).toBe(false);
    expect(shouldAssignGroups({ isBreak: false, foul: true, firstPottedNonEight: 3 })).toBe(false);
    expect(shouldAssignGroups({ isBreak: false, foul: false, firstPottedNonEight: 3 })).toBe(true);
    expect(shouldAssignGroups({ isBreak: false, foul: false, firstPottedNonEight: null })).toBe(false);
  });

  test("8 na saída volta para a mesa (não é vitória relâmpago)", () => {
    expect(engine).toContain("Bola 8 na saída volta para a mesa");
    expect(engine).not.toContain("vitória relâmpago");
    expect(i18n).toContain("8 ball on the break goes back on the table");
  });

  test("respot acha lugar livre mesmo com a fileira ocupada", () => {
    const occupied = [];
    // fileira inteira ocupada do ponto do triângulo até a borda +x
    for (let x = 0.6; x <= 1.15; x += 0.1) occupied.push({ x, z: 0, active: true });
    occupied.push({ x: 0.6, z: 0.1, active: true }, { x: 0.6, z: -0.1, active: true });
    const spot = findRespotSpot(occupied, { x: 0.6, z: 0 });
    expect(spot).not.toBeNull();
    for (const b of occupied) {
      expect(Math.hypot(b.x - spot!.x, b.z - spot!.z)).toBeGreaterThanOrEqual(0.1);
    }
    expect(Math.abs(spot!.x)).toBeLessThanOrEqual(1.2 - 0.048 + 1e-9);
    expect(engine).toContain("findRespotSpot(");
  });
});

describe("10. remoteStrike sem travamento silencioso", () => {
  test("engine retorna boolean e App só marca replaying se aceitar", () => {
    expect(engine).toContain("remoteStrike(params: LiveShotParams): boolean");
    expect(app).toContain("const startRemoteReplay");
    expect(app).toContain("if (!startRemoteReplay(inFlight))");
    expect(app).toContain("recoverStuckReplay");
    expect(app).toContain("Sincronizando a partida…");
    // nenhum call site antigo marcando replaying antes de chamar
    expect(app).not.toContain("liveReplayingRef.current = true;\n            liveReplayStartedAtRef.current = Date.now();\n            liveReplayedShotRef.current = { ...inFlight };");
  });
});
