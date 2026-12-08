// GG AntiXit V2 — pure validation rules (integrated in Versão 2.21).
//
// TypeScript port of the standalone module delivered by the owner
// (~/workspace/gg-antixit-v2/server/rules.mjs, GG-AntiXIT-V2-Modulo_0).
// These functions are pure: no client input is trusted as match truth,
// they only judge whether a request is plausible. The behavioural
// guards in actions.ts (atomic rate-limit reservation, server-side
// prices/balances, one-payment-per-tournament-stage, champion check)
// call them; the module's own test-suite (tests/antixit.test.mjs in
// the delivered module) pins the exact same semantics.

export const ANTIXIT_VERSION = "2.1.0";

export const LIMITS = Object.freeze({
  matchMinIntervalMs: 20_000,
  adMinIntervalMs: 5_000,
  max8BallPotted: 15,
  max9BallPotted: 9,
});

export type MatchMode = "8ball" | "9ball";
export type MatchDifficulty = "facil" | "medio" | "dificil" | "local";

export interface RuleVerdict {
  ok: boolean;
  reasons: string[];
}

export function validateMatchRequest(input: {
  mode: string;
  ballsPotted: number;
  difficulty: string;
  won: unknown;
}): RuleVerdict {
  const { mode, ballsPotted, difficulty, won } = input;
  const reasons: string[] = [];
  if (mode !== "8ball" && mode !== "9ball") reasons.push("modo_invalido");
  if (!Number.isInteger(ballsPotted) || ballsPotted < 0) {
    reasons.push("contagem_bolas_invalida");
  }
  if (mode === "9ball" && ballsPotted > LIMITS.max9BallPotted) {
    reasons.push("bolas_impossiveis_9ball");
  }
  if (mode === "8ball" && ballsPotted > LIMITS.max8BallPotted) {
    reasons.push("bolas_impossiveis_8ball");
  }
  // GG Bilhar v2.47 (sistema de banimento): ballsPotted é SÓ o que o
  // próprio jogador encaçapou (o motor só credita as bolas do grupo
  // dele + a 8; a bola do adversário nunca entra na lista dele). No 8
  // Ball o máximo de um jogador é 8 (7 do grupo + a 8); no 9 Ball, 9
  // (1–9). Quem PERDE o 9 Ball nunca encaçapou a 9 — ela é a bola que
  // decide — então derrota com 9 bolas é impossível; no 8 Ball a
  // derrota com 8 continua possível (encaçar a 8 antes da hora).
  if (mode === "8ball" && ballsPotted > 8) {
    reasons.push("bolas_demais_8ball");
  }
  if (mode === "9ball" && won === false && ballsPotted > 8) {
    reasons.push("bolas_demais_9ball_derrota");
  }
  if (mode === "9ball" && won === true && ballsPotted < 1) {
    reasons.push("vitoria_9ball_sem_bolas");
  }
  if (
    difficulty !== "facil" &&
    difficulty !== "medio" &&
    difficulty !== "dificil" &&
    difficulty !== "local"
  ) {
    reasons.push("dificuldade_invalida");
  }
  if (typeof won !== "boolean") reasons.push("resultado_invalido");
  return { ok: reasons.length === 0, reasons };
}

export function isRateLimited(
  lastAcceptedAt: number,
  now: number,
  minimumIntervalMs: number,
): boolean {
  if (!Number.isFinite(lastAcceptedAt) || !Number.isFinite(now)) return true;
  return now - lastAcceptedAt < minimumIntervalMs;
}

export interface ShotParams {
  angle: number;
  power: number;
  spinX: number;
  spinY: number;
}

export function evaluateShot(
  shot: ShotParams,
  limits?: { maxPower?: number; maxSpin?: number },
): RuleVerdict {
  const { angle, power, spinX, spinY } = shot;
  const reasons: string[] = [];
  if (![angle, power, spinX, spinY].every(Number.isFinite)) {
    reasons.push("parametro_nao_finito");
  }
  // Versão 2.48 (falso positivo do AntiXit, 08/12/2026): o ângulo é
  // uma DIREÇÃO no círculo — o motor acumula a mira sem normalizar
  // (aimAngle cresce/diminui a cada arraste), então uma tacada
  // legítima chega com -0,5 rad ou 7,3 rad e era recusada como
  // "angulo_fora_do_intervalo". Qualquer ângulo finito é a mesma
  // direção de um ângulo em [0, 2π): normaliza antes de julgar, em
  // vez de recusar. Só valor não-finito continua impossível.
  const normAngle = Number.isFinite(angle)
    ? ((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
    : angle;
  if (Number.isFinite(normAngle) && (normAngle < 0 || normAngle > Math.PI * 2)) {
    reasons.push("angulo_fora_do_intervalo");
  }
  if (Number.isFinite(power) && (power < 0 || power > 1)) {
    reasons.push("forca_fora_do_intervalo");
  }
  // Versão 2.48: o efeito legítimo passa de ±1 — o pad é ±1, o stat
  // Efeito multiplica até ~1,3 e a Chama Tripla trava em ±1,8 (o
  // recordMatch já tolerava até 1,85, mas o ao vivo julgava com o
  // teto cru de ±1 e recusava tacada honesta com efeito alto).
  const maxSpin = limits?.maxSpin ?? 1;
  if (Number.isFinite(spinX) && (spinX < -maxSpin || spinX > maxSpin)) {
    reasons.push("efeito_x_fora_do_intervalo");
  }
  if (Number.isFinite(spinY) && (spinY < -maxSpin || spinY > maxSpin)) {
    reasons.push("efeito_y_fora_do_intervalo");
  }
  if (limits && Number.isFinite(power) && limits.maxPower !== undefined && power > limits.maxPower) {
    reasons.push("forca_acima_do_limite_do_jogo");
  }
  return { ok: reasons.length === 0, reasons };
}

export type SignalKind =
  | "invalid_payload"
  | "impossible_ball_count"
  | "rapid_match"
  | "repeated_reward"
  | "invalid_shot"
  | "integrity_warning";

export interface SignalScore {
  score: number;
  level: "clear" | "low" | "medium" | "high";
  action: "log_only" | "increase_monitoring" | "hold_for_review";
}

/** Conservative risk aggregation: signals flag/review; they do not auto-ban. */
export function scoreSignals(signals: readonly string[] = []): SignalScore {
  const weights: Record<string, number> = {
    invalid_payload: 20,
    impossible_ball_count: 35,
    rapid_match: 25,
    repeated_reward: 40,
    invalid_shot: 30,
    integrity_warning: 10,
  };
  const score = Math.min(
    100,
    signals.reduce((sum, s) => sum + (weights[s] ?? 0), 0),
  );
  return {
    score,
    level: score >= 70 ? "high" : score >= 35 ? "medium" : score > 0 ? "low" : "clear",
    action:
      score >= 70
        ? "hold_for_review"
        : score >= 35
          ? "increase_monitoring"
          : "log_only",
  };
}
