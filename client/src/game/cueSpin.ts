// Giro de vitrine dos tacos da aba Tacos (pedido do dono, v2.82):
// "quando gira ele demora e gira ao contrário, tem que ficar girando
// pela ponta pra girar certo".
//
// Antes: uma volta a cada ~6,9s (t/1100) no sentido positivo do eixo
// Y — lento e, visto da ponta do taco, anti-horário. O Black Anime
// nem girava: só balançava ±22° em torno do eixo vertical da tela,
// com a ponta passeando de um lado para o outro.
//
// Agora: volta completa em 3,6s, no sentido horário visto da ponta
// (ângulo negativo em torno do eixo longitudinal que passa pela
// ponta), e o ItemPreview aplica esse ângulo em torno do EIXO DO
// PRÓPRIO TACO — a linha ponta→base — para todos os tacos que giram,
// Black Anime inclusive. A ponta fica ancorada no lugar; quem gira
// em volta dela é o corpo do taco (asa, aletas, cerdas, gorro...).
// Skins (aba Skins) continuam paradas, como sempre.

/** Tempo de uma volta completa do taco na vitrine. */
// v3.1 (pedido do Tiago): giro um pouco mais rápido, 3,6s -> 2,6s
// por volta. Só tacos da aba Tacos giram; skins estáticas.
export const CUE_SPIN_PERIOD_MS = 2600;

/**
 * Ângulo do giro no instante t (ms, relógio do requestAnimationFrame).
 * Negativo = horário visto da ponta do taco; magnitude cresce uma
 * volta inteira a cada CUE_SPIN_PERIOD_MS.
 */
export function cueSpinAngle(tMs: number): number {
  const turns = tMs / CUE_SPIN_PERIOD_MS;
  return -turns * Math.PI * 2;
}

/** Giro da arte plana (fragmentos/Black Anime) na loja, v3.4.
 * A arte é um plano: numa volta completa ele fica de perfil 2× e o
 * taco achata/some numa linha — o "taco achatado" do vídeo do dono.
 * Oscilando ±55° em torno da frente, no mesmo período dos demais
 * tacos, a arte está sempre legível e o núcleo 3D dá a espessura;
 * nunca perfil, nunca achatado. */
export const FLAT_ART_SPIN_AMPLITUDE_RAD = 0.96;
export function cueSpinAngleFlat(tMs: number): number {
  return -Math.sin((tMs / CUE_SPIN_PERIOD_MS) * Math.PI * 2) * FLAT_ART_SPIN_AMPLITUDE_RAD;
}
