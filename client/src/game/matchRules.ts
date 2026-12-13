// GG Bilhar v3.0 (Lote B) — regras puras da partida, sem Three.js,
// para poder testar a regra sem montar a mesa 3D. O engine.ts usa
// exatamente estas funções; o servidor (outro lote) deve espelhar os
// mesmos números:
//
//  * Mesa lógica: PLAY_W 2,4 × PLAY_H 1,2, centro (0,0), triângulo em
//    x = +0,6 (PLAY_W/4) e saída do lado x negativo.
//  * COZINHA da saída: centro da branca com x <= -0,6
//    (-PLAY_W/4, a linha da cabeça/head string), z livre dentro da
//    mesa. Vale SÓ para a tacada de saída (shotCount 0); bola na mão
//    por falta continua em qualquer lugar livre da mesa.
//  * Velocidade da tacada: 0,25 + força × (5,4 − 0,25). Força perto
//    de zero é toque suave de verdade; o teto continua 5,4 (× o
//    speedFactor do taco/habilidade, como antes).
//  * Falta de tabela: depois do primeiro toque, se nada encaçapar e
//    nenhuma bola tocar tabela, é falta com bola na mão (8 e 9 Ball).
//    A saída é exceção (regra própria da quebra).
//  * Grupos (8 Ball, padrão WPA): mesa aberta após a saída — bola
//    encaçapada na quebra NÃO define grupo; tacada com falta também
//    não. O grupo define na primeira bola encaçapada fora da saída,
//    sem falta. Bola 8 na saída NÃO vence: volta para a mesa
//    (respot no ponto do triângulo); com falta junto, bola na mão
//    do adversário.

export const TABLE_PLAY_W = 2.4;
export const TABLE_PLAY_H = 1.2;
export const TABLE_BALL_R = 0.048;
/** Linha da cabeça: x máximo do CENTRO da branca na saída. */
export const HEAD_STRING_X = -TABLE_PLAY_W / 4; // -0,6
export const MIN_SHOT_SPEED = 0.25;
export const MAX_SHOT_SPEED = 5.4;

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

/** Limita a posição da bola na mão. Na saída (breakShot), a branca
 * fica atrás da linha da cabeça (cozinha); fora da saída, mesa toda. */
export function clampBallInHandPlacement(
  x: number,
  z: number,
  opts: { breakShot: boolean },
): { x: number; z: number } {
  const maxX = opts.breakShot ? HEAD_STRING_X : TABLE_PLAY_W / 2 - TABLE_BALL_R;
  return {
    x: clamp(x, -TABLE_PLAY_W / 2 + TABLE_BALL_R, maxX),
    z: clamp(z, -TABLE_PLAY_H / 2 + TABLE_BALL_R, TABLE_PLAY_H / 2 - TABLE_BALL_R),
  };
}

/** A posição é válida para a saída? (centro atrás/na linha) */
export function isKitchenPlacement(x: number, z: number): boolean {
  return (
    x >= -TABLE_PLAY_W / 2 + TABLE_BALL_R &&
    x <= HEAD_STRING_X &&
    Math.abs(z) <= TABLE_PLAY_H / 2 - TABLE_BALL_R
  );
}

/** Velocidade inicial da branca para uma força final 0–1. */
export function shotSpeedForPower(power: number, speedFactor = 1): number {
  const p = clamp(power, 0, 1);
  const f = Number.isFinite(speedFactor) && speedFactor > 0 ? speedFactor : 1;
  return (MIN_SHOT_SPEED + p * (MAX_SHOT_SPEED - MIN_SHOT_SPEED)) * f;
}

export interface NoRailInput {
  anyHit: boolean;
  pottedCount: number;
  cuePotted: boolean;
  railAfterHit: boolean;
  isBreak: boolean;
}

/** Falta de tabela: tocou, nada caiu e nenhuma bola foi à tabela
 * depois do toque. Saída e scratch têm regra própria (não é esta). */
export function isNoRailFoul(r: NoRailInput): boolean {
  if (r.isBreak || r.cuePotted || !r.anyHit) return false;
  return r.pottedCount === 0 && !r.railAfterHit;
}

/** Grupos só definem fora da saída e sem falta (mesa aberta padrão). */
export function shouldAssignGroups(r: {
  isBreak: boolean;
  foul: boolean;
  firstPottedNonEight: number | null;
}): boolean {
  return !r.isBreak && !r.foul && r.firstPottedNonEight !== null;
}

export interface SpotBall {
  x: number;
  z: number;
  active: boolean;
}

/** Lugar livre para recolocar uma bola (8/9): procura em grade ao
 * redor do ponto preferido, do mais perto para o mais longe, sem
 * sobrepor nenhuma bola ativa e sem sair da mesa. Null só se a mesa
 * estiver fisicamente lotada (não acontece com 16 bolas). */
export function findRespotSpot(
  occupied: SpotBall[],
  preferred: { x: number; z: number },
): { x: number; z: number } | null {
  const clearance = TABLE_BALL_R * 2 + 0.004;
  const free = (x: number, z: number) =>
    Math.abs(x) <= TABLE_PLAY_W / 2 - TABLE_BALL_R &&
    Math.abs(z) <= TABLE_PLAY_H / 2 - TABLE_BALL_R &&
    occupied.every(
      (b) => !b.active || (b.x - x) ** 2 + (b.z - z) ** 2 >= clearance ** 2,
    );
  if (free(preferred.x, preferred.z)) return { ...preferred };
  const step = TABLE_BALL_R; // meia bola por passo: grade fina o bastante
  const candidates: Array<{ x: number; z: number; d: number }> = [];
  for (
    let x = -TABLE_PLAY_W / 2 + TABLE_BALL_R;
    x <= TABLE_PLAY_W / 2 - TABLE_BALL_R + 1e-9;
    x += step
  ) {
    for (
      let z = -TABLE_PLAY_H / 2 + TABLE_BALL_R;
      z <= TABLE_PLAY_H / 2 - TABLE_BALL_R + 1e-9;
      z += step
    ) {
      candidates.push({ x, z, d: (x - preferred.x) ** 2 + (z - preferred.z) ** 2 });
    }
  }
  candidates.sort((a, b) => a.d - b.d);
  for (const c of candidates) {
    if (free(c.x, c.z)) return { x: c.x, z: c.z };
  }
  return null;
}

/** Risco aproximado de a branca seguir para uma caçapa depois do
 * contato (para a IA evitar o scratch óbvio): projeta a direção da
 * branca após o contato — componente tangencial (stun) e, em tacada
 * quase reta, o follow-through na direção da bola alvo — e mede se
 * o raio passa dentro do raio de captura de alguma caçapa.
 * Retorna 0 (seguro) a 1 (cai certo se a força chegar lá). */
export function cueScratchRisk(
  cue: { x: number; z: number },
  ghost: { x: number; z: number },
  target: { x: number; z: number },
  pockets: Array<{ x: number; z: number; r: number }>,
): number {
  const inLen = Math.hypot(ghost.x - cue.x, ghost.z - cue.z) || 1;
  const dx = (ghost.x - cue.x) / inLen;
  const dz = (ghost.z - cue.z) / inLen;
  const nLen = Math.hypot(target.x - ghost.x, target.z - ghost.z) || 1;
  const nx = (target.x - ghost.x) / nLen;
  const nz = (target.z - ghost.z) / nLen;
  const dot = dx * nx + dz * nz;
  // direção da branca depois do contato
  let ox = dx - dot * nx;
  let oz = dz - dot * nz;
  const oLen = Math.hypot(ox, oz);
  if (oLen < 0.18) {
    // tacada quase reta: a branca segue atrás da bola alvo
    ox = nx;
    oz = nz;
  } else {
    ox /= oLen;
    oz /= oLen;
  }
  let risk = 0;
  for (const p of pockets) {
    const px = p.x - ghost.x;
    const pz = p.z - ghost.z;
    const along = px * ox + pz * oz;
    if (along <= 0.02) continue; // caçapa atrás da branca
    const perp = Math.abs(px * oz - pz * ox);
    if (perp < p.r) {
      // quanto mais central e mais perto, maior o risco
      const centrality = 1 - perp / p.r;
      const closeness = Math.max(0, 1 - along / 1.6);
      risk = Math.max(risk, Math.min(1, centrality * 0.75 + closeness * 0.45));
    }
  }
  return risk;
}

/** Erro angular da IA (desvio-padrão base antes do gauss do engine):
 * longe e cortado erra mais, como gente; o difícil continua forte,
 * mas não é mais robô de 0,37°. */
export function aiAimErrorStd(
  difficulty: "facil" | "medio" | "dificil",
  cueDist: number,
  cutDot: number,
): number {
  const base = difficulty === "facil" ? 0.042 : difficulty === "medio" ? 0.024 : 0.013;
  const distanceFactor = 1 + Math.min(1.2, Math.max(0, cueDist)) * 0.35;
  const cutFactor = 1 + Math.max(0, 1 - Math.min(1, Math.max(0, cutDot))) * 0.9;
  return base * distanceFactor * cutFactor;
}
