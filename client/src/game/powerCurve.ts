// Balanceamento da força (v2.77): a puxada da barra NÃO é mais a
// força aplicada de forma linear. O dono testou online e a tacada
// saía muito forte mesmo puxando pouco (puxada de 25% já aplicava
// 25% de força, e a velocidade mínima alta fazia o resto).
//
// Agora a força aplicada segue uma curva progressiva (potência 1,8):
// puxada pequena = tacada fraca e controlada de verdade; a força
// máxima só chega no fim da puxada. A porcentagem mostrada na barra
// é ESTA força aplicada — o que o jogador lê é o que a bola recebe.
//
//   puxada → força aplicada (antes → depois)
//     10%  →   10% →  1,6%
//     25%  →   25% →  8,2%
//     50%  →   50% → 28,7%
//     75%  →   75% → 59,6%
//    100%  →  100% →  100%
//
// A IA não passa por aqui: ela escolhe a força final direto
// (beginStrike), então o nível dela não muda. Habilidades de força
// (powerMult) multiplicam DEPOIS da curva, como antes.

/** Puxada em repouso: barra no topo, 0%. É para cá que ela volta
 * depois de cada tacada e no começo de cada mira/bola na mão — o
 * erro que o dono achou era a barra NÃO voltar (nascia e ficava em
 * 55%), então a tacada seguinte já começava puxada e saía forte
 * mesmo puxando pouco. */
export const POWER_PULL_REST = 0;

/** Limita a puxada ao curso da barra (0 = topo/repouso, 1 = fim). */
export function clampPowerPull(pull: number): number {
  if (!Number.isFinite(pull)) return POWER_PULL_REST;
  return Math.min(1, Math.max(0, pull));
}

/** Converte a puxada da barra (0–1) na força aplicada (0–1). */
export function shotPowerFromPull(pull: number): number {
  return Math.pow(clampPowerPull(pull), 1.8);
}

/** Foto mínima do HUD para decidir o reset da barra. */
export interface PowerAimSnapshot {
  turn: number;
  aiming: boolean;
  placing: boolean;
}

/** A barra zera quando uma mira nova começa: primeira mira da
 * partida, troca de turno, volta a mirar depois das bolas rolarem,
 * bola na mão (falta/timeout) e confirmação da posição. Durante a
 * MESMA mira (jogador puxando) nunca zera. */
export function shouldResetPowerPull(
  prev: PowerAimSnapshot | null,
  next: PowerAimSnapshot,
): boolean {
  if (!next.aiming && !next.placing) return false;
  if (!prev) return true;
  if (prev.turn !== next.turn) return true;
  if (!prev.aiming && !prev.placing) return true;
  return prev.placing && next.aiming;
}

/** v3.0 (Lote B): a puxada é um GESTO de arrastar, não a posição
 * absoluta do dedo. Tocar direto na parte de baixo da barra não vira
 * força máxima instantânea: a força nasce em 0 onde o dedo pousou e
 * cresce com a distância arrastada para baixo (fração da altura da
 * barra). Arrastar de volta para cima desfaz a puxada — é a zona de
 * cancelamento: voltar perto do topo e soltar cancela a tacada. */
export function pullFromDrag(startClientY: number, clientY: number, barHeight: number): number {
  if (!Number.isFinite(startClientY) || !Number.isFinite(clientY) || !(barHeight > 0)) {
    return POWER_PULL_REST;
  }
  return clampPowerPull((clientY - startClientY) / barHeight);
}

/** Puxada mínima para a tacada sair ao soltar. Abaixo disto (toque
 * sem arrastar, ou arrastou de volta ao topo) soltar CANCELA — e
 * pointercancel do sistema também cancela, nunca taca. Com a curva
 * progressiva, 6% de puxada é força aplicada ~0,6%: abaixo disso
 * não há tacada intencional, só toque acidental. */
export const MIN_PULL_TO_SHOOT = 0.06;

export function decidePowerRelease(
  pull: number,
  opts: { systemCancelled: boolean },
): "shoot" | "cancel" {
  if (opts.systemCancelled) return "cancel";
  return clampPowerPull(pull) >= MIN_PULL_TO_SHOOT ? "shoot" : "cancel";
}
