// Arraste de mira na partida (correção pedida pelo dono, v2.82):
// "a rotação do taco na partida, ele demora pra virar e vira ao
// contrário" + "girando pela ponta".
//
// O taco pivota em torno da ponta, encostada na bola branca: quem o
// dedo arrasta é o CORPO do taco (a base, na parte de baixo da tela),
// então o corpo tem que acompanhar o dedo — arrastar para a direita
// leva a base para a direita e a linha de mira gira para a esquerda,
// como empurrar a base de um taco de verdade em volta da branca.
// Antes o sinal era o oposto: o dedo ia para um lado e o taco
// virava para o outro.
//
// Velocidade: antes 0,011 rad/px × sensibilidade (Normal 0,7 =
// 0,0077 rad/px ≈ 44° num arraste de 100px) — lento. Agora
// 0,016 rad/px: Normal ≈ 0,0112 rad/px ≈ 64°/100px (+45%),
// Baixa ≈ 41°/100px (precisão), Alta ≈ 92°/100px.

/** Radianos de giro por pixel de arraste (antes da sensibilidade). */
export const AIM_DRAG_RAD_PER_PX = 0.016;

/**
 * Novo ângulo de mira depois de um arraste de (dx, dy) pixels de tela
 * (y para baixo), já escalado pela sensibilidade escolhida.
 *
 * Só a componente do arraste PERPENDICULAR à direção da mira na tela
 * gira o taco (a componente ao longo da mira não gira nada). O sinal
 * faz o corpo do taco seguir o dedo pivotando na ponta, em qualquer
 * quadrante e nos dois formatos de tela:
 * - em pé (mesa vertical): direita da tela = +z, cima = +x;
 * - deitado: direita = +x, cima = -z.
 * Nos dois, aimAngle crescente = giro horário na tela; por isso o
 * arraste tangencial horário (empurrar a base no sentido horário)
 * SUBTRAI do ângulo — a base acompanha o dedo e a mira gira ao
 * contrário dela, em volta da ponta.
 */
export function aimAngleAfterDrag(
  aimAngle: number,
  dxPixels: number,
  dyPixels: number,
  viewRotated: boolean,
): number {
  const s = Math.sin(aimAngle);
  const c = Math.cos(aimAngle);
  const sx = viewRotated ? s : c; // direção da mira na tela, x
  const sy = viewRotated ? -c : s; // direção da mira na tela, y (baixo)
  // componente tangencial horária do arraste (perpendicular à mira)
  const swing = dxPixels * -sy + dyPixels * sx;
  return aimAngle - swing * AIM_DRAG_RAD_PER_PX;
}
