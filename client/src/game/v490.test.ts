// GG Bilhar v4.9 — correções de gameplay da auditoria v4.8:
// 1. fim online só autoritativo (engine + App/torneio);
// 2. Sorte do Aipo não arma nem aplica no online;
// 3. última bola do grupo + 8 na mesma tacada = derrota (cliente e
//    espelho do servidor — aqui o servidor é exercitado de verdade);
// 4. applyLuck exige toque legal e não apaga falta de tabela;
// 5. validação online: anyHit ⟺ firstHit, teto speedFactor 1,4;
// 6. tutorial segura o deadline; 7. multi-touch por pointerId;
// 8. spin reset, mira inicial no alvo, predict t>=0, teclado
//    disabled, guardas NaN; 9. rodapé v4.9.
import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  LIVE_MAX_SPEED_FACTOR,
  buildRack,
  initialLiveState,
  resolveLiveShot,
  validateLiveShot,
  type LiveBallState,
  type LiveState,
} from "../../../server/src/live";

const root = join(import.meta.dir, "..");
const app = readFileSync(join(root, "App.tsx"), "utf8");
const engine = readFileSync(join(root, "game/engine.ts"), "utf8");
const live = readFileSync(join(root, "../../server/src/live.ts"), "utf8");

function table(down: number[], cue: { x: number; z: number } | null = { x: -0.5, z: 0.1 }): LiveBallState[] {
  return buildRack("8ball").map((b) => {
    if (b.n === 0) return cue ? { ...b, ...cue, active: true } : { ...b, active: false };
    if (down.includes(b.n)) return { ...b, active: false };
    return { ...b };
  });
}
/** Seat 0 = lisas, só falta a 7 (down = 1..6); listradas todas na mesa. */
function lastBallState(): LiveState {
  const s = initialLiveState("8ball", 0, Date.now());
  s.shotCount = 5;
  s.ballInHandSeat = null;
  s.groups = ["solids", "stripes"];
  s.balls = table([1, 2, 3, 4, 5, 6]);
  s.pottedBy = [[1, 2, 3, 4, 5, 6], []];
  return s;
}
const shot = (p: Record<string, unknown>) => ({
  potted: [] as number[],
  cuePotted: false,
  firstHit: 7 as number | null,
  anyHit: true,
  railAfterHit: true,
  balls: table([1, 2, 3, 4, 5, 6]),
  ...p,
});

describe("v4.9 [3] última do grupo + 8 na mesma tacada (servidor)", () => {
  test("é derrota: grupo não estava limpo ANTES da tacada", () => {
    const next = resolveLiveShot(
      lastBallState(),
      0,
      shot({ potted: [7, 8], balls: table([1, 2, 3, 4, 5, 6, 7, 8]) }),
      "8ball",
    );
    expect(next.winnerSeat).toBe(1);
  });

  test("grupo já limpo antes + 8 limpa continua vitória", () => {
    const s = lastBallState();
    s.balls = table([1, 2, 3, 4, 5, 6, 7]);
    const next = resolveLiveShot(
      s,
      0,
      shot({ potted: [8], firstHit: 8, balls: table([1, 2, 3, 4, 5, 6, 7, 8]) }),
      "8ball",
    );
    expect(next.winnerSeat).toBe(0);
  });

  test("Fênix salva a última+8 (8 volta, sem vencedor)", () => {
    const next = resolveLiveShot(
      lastBallState(),
      0,
      shot({ potted: [7, 8], balls: table([1, 2, 3, 4, 5, 6, 7, 8]) }),
      "8ball",
      { fenixArmed: true },
    );
    expect(next.winnerSeat).toBeNull();
    expect(next.balls.find((b) => b.n === 8)?.active).toBe(true);
    expect(next.ballInHandSeat).toBe(1);
  });

  test("primeiro toque na 8 com última do grupo caindo continua falta", () => {
    // acertou a 8 primeiro (grupo não limpo) e a 7 caiu junto:
    // sem a 8 cair, é falta com bola na mão — não "grupo limpo".
    const next = resolveLiveShot(
      lastBallState(),
      0,
      shot({ potted: [7], firstHit: 8, balls: table([1, 2, 3, 4, 5, 6, 7]) }),
      "8ball",
    );
    expect(next.winnerSeat).toBeNull();
    expect(next.foulMessage).toMatch(/adversário/);
    expect(next.ballInHandSeat).toBe(1);
  });

  test("cliente captura clearedBeforeShot em applyShot e usa no resolve8", () => {
    expect(engine).toContain("private clearedBeforeShot = false;");
    expect(engine).toContain("this.clearedBeforeShot =");
    expect(engine).toContain("const cleared = this.clearedBeforeShot;");
    expect(engine).not.toContain("const cleared =\n        (this.groups[shooter] !== null && this.remainingFor(shooter) === 0) || onlyEightLeft;");
    expect(live).toContain("const cleared = clearedBeforeShot;");
  });
});

describe("v4.9 [5] validação online anyHit/speedFactor (servidor)", () => {
  const params = { angle: 0, power: 0.5, spinX: 0, spinY: 0, speedFactor: 1 };
  const prev = () => {
    const s = initialLiveState("8ball", 0, Date.now());
    s.shotCount = 1;
    s.ballInHandSeat = null;
    return s;
  };
  const result = (p: Record<string, unknown>) => ({
    potted: [] as number[],
    cuePotted: false,
    firstHit: 1 as number | null,
    anyHit: true,
    railAfterHit: true,
    balls: table([]),
    ...p,
  });

  test("tacada coerente passa; teto é 1,4", () => {
    expect(LIVE_MAX_SPEED_FACTOR).toBe(1.4);
    expect(validateLiveShot(prev(), 0, params, result({}), "8ball").ok).toBe(true);
    expect(validateLiveShot(prev(), 0, { ...params, speedFactor: 1.4 }, result({}), "8ball").ok).toBe(true);
  });

  test("speedFactor acima do teto legítimo é recusado", () => {
    for (const speedFactor of [1.41, 1.5, 2]) {
      const v = validateLiveShot(prev(), 0, { ...params, speedFactor }, result({}), "8ball");
      expect(v.ok).toBe(false);
      expect(v.code).toBe("tacada_invalida");
    }
  });

  test("anyHit=false com firstHit preenchido é recusado", () => {
    const v = validateLiveShot(prev(), 0, params, result({ anyHit: false, firstHit: 1 }), "8ball");
    expect(v.ok).toBe(false);
    expect(v.code).toBe("primeiro_toque_invalido");
  });

  test("anyHit=true com firstHit=null é recusado", () => {
    const v = validateLiveShot(prev(), 0, params, result({ anyHit: true, firstHit: null }), "8ball");
    expect(v.ok).toBe(false);
    expect(v.code).toBe("primeiro_toque_invalido");
  });

  test("sem toque coerente (anyHit=false, firstHit=null) passa na validação", () => {
    expect(validateLiveShot(prev(), 0, params, result({ anyHit: false, firstHit: null }), "8ball").ok).toBe(true);
  });
});

describe("v4.9 [1] fim online só autoritativo", () => {
  test("engine: endGame local no live não encerra nem dispara onGameOver", () => {
    expect(engine).toContain("private endGame(winner: 0 | 1, reason: string, authoritative = false)");
    expect(engine).toContain("if (this.cfg.live && !authoritative)");
    expect(engine).toContain('this.endGame(s.winnerSeat, s.winReason || s.message || tr("Fim de partida"), true);');
  });

  test("App: handleGameOver live exige winnerSeat autoritativo", () => {
    expect(app).toContain("if (!s || s.winnerSeat === null) return;");
    expect(app).toContain("const authWinner = (s.winnerSeat === s.mySeat ? 0 : 1) as 0 | 1;");
    expect(app).toContain("onTournamentResult(authWinner === 0);");
  });

  test("App: estado aplicado sem vencedor limpa finalWinner e rearma torneio", () => {
    expect(app).toContain("if (engineState.winnerSeat === null) {");
    expect(app).toContain("setFinalWinner(null);");
    expect(app).toContain("tournamentResultSentRef.current = false;");
    expect(app).toContain("onTournamentResult(engineState.winnerSeat === 0);");
  });
});

describe("v4.9 [2] Sorte do Aipo fora do online", () => {
  test("não arma no live, não aplica no live, botão desabilitado", () => {
    expect(engine).toContain('if (this.cfg.live && ab.kind === "sorte-aipo") return false;');
    expect(engine).toContain('if (!this.cfg.live && this.armedKind === "sorte-aipo"');
    expect(app).toContain('(isLive && cfg.cueAbility.kind === "sorte-aipo")');
  });
});

describe("v4.9 [4] applyLuck exige toque legal e não apaga falta de tabela", () => {
  test("guardas no applyLuck", () => {
    expect(engine).toContain("if (this.cfg.live) return;");
    expect(engine).toContain("if (!rec.anyHit || rec.firstHit === null) return;");
    expect(engine).toContain("if (this.targetBeforeShot !== null && rec.firstHit !== this.targetBeforeShot) return;");
    expect(engine).toContain("if (!legalFirst) return;");
    expect(engine).toContain("if (!rec.railAfterHit && this.shotCount !== 1) return;");
  });
});

describe("v4.9 [6] tutorial segura o deadline", () => {
  test("âncora local espera fechar, tick congela, liveTimeout não dispara", () => {
    expect(app).toContain("if (tutorialOpen) return;");
    expect(app).toContain("if (paused || tutorialOpen) {");
    expect(app).toContain("paused || tutorialOpen || hud?.gameOver");
  });
});

describe("v4.9 [7] multi-touch por pointerId", () => {
  test("mesa: segundo dedo não rouba nem encerra a mira", () => {
    expect(app).toContain("dragRef = useRef<{ pointerId: number; lastX: number; lastY: number } | null>(null);");
    expect(app).toContain("if (dragRef.current) return; // v4.9: já há um dedo mirando");
    expect(app).toContain("e.pointerId !== dragRef.current.pointerId");
  });

  test("PowerBar: só o dedo da puxada move/solta (segundo não taca)", () => {
    expect(app).toContain("activePointerRef.current = e.pointerId;");
    expect(app).toContain("if (disabled || draggingRef.current) return;");
    expect(app).toContain("onPointerUp={(e) => release(false, e.pointerId)}");
    expect(app).toContain("if (pointerId !== undefined && pointerId !== activePointerRef.current) return;");
  });

  test("SpinPad: só o dedo que pousou move o efeito", () => {
    expect(app).toContain("if (disabled || activePointerRef.current !== null) return;");
    expect(app).toContain("e.pointerId !== activePointerRef.current || e.buttons !== 1");
  });
});

describe("v4.9 [8] baixos: spin/mira/predict/teclado/NaN", () => {
  test("spin reseta no gameKey/reiniciar", () => {
    expect(app).toContain("setSpin({ x: 0, y: 0 }); // v4.9: efeito não herda da partida anterior");
  });

  test("mira inicial do turno na bola-alvo legal mais perto", () => {
    expect(engine).toContain("private initialAimAngle(): number | null {");
    expect(engine).toContain("if (!this.isLegalTarget(b.n, this.turn)) continue;");
    expect(engine).toContain("const initialAim = this.initialAimAngle();");
  });

  test("predict aceita t=0 (bola encostada na branca)", () => {
    expect(engine).toContain("const t = Math.max(0, proj - Math.sqrt(rr * rr - perp2));");
    expect(engine).not.toContain("if (t > 0 && t < bestT)");
  });

  test("teclado respeita disabled em PowerBar e SpinPad", () => {
    expect(app.match(/if \(disabled\) return; \/\/ v4\.9: teclado respeita disabled/g)?.length).toBe(2);
  });

  test("guardas NaN em setSpin/adjustAim", () => {
    expect(engine).toContain("if (!Number.isFinite(x) || !Number.isFinite(y)) return;");
    expect(engine).toContain("if (!Number.isFinite(delta)) return;");
  });
});

describe("v4.9 [9] rodapé", () => {
  test("rodapé v4.9", () => {
    expect(app).toContain("GG Bilhar v4.11</p>");
    expect(app).not.toContain("GG Bilhar v4.8</p>");
  });
});
