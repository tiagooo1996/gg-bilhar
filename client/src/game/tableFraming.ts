// Enquadramento da mesa (v2.77, ajuste pedido pelo dono): a mesa
// cresce um pouquinho e sobe para aproveitar o espaço vazio acima
// dela, SEM cortar cantoneira/caçapa e sem encostar na interface.
//
// As meias-medidas abaixo são o alcance real da mesa montada
// (cantoneiras inclusive: 1,362 no comprimento e 0,762 na largura)
// mais um fio de ar. Antes eram 1,37 × 0,79 — a largura tinha ar
// demais, e era esse ar que segurava a mesa menor na tela em pé
// (a largura do canvas é quem manda no tamanho). Apertar para
// 1,366 × 0,766 deixa a mesa ~3% maior em qualquer celular.
//
// A subida é ADAPTATIVA: só usa uma parte da folga vertical que o
// formato da tela realmente tem. Num celular alto sobra folga e a
// mesa sobe; num celular onde a mesa já encosta em cima/embaixo, a
// folga é ~zero e ela praticamente não sobe — nunca corta o topo.

export interface TableFraming {
  /** true = tela em pé (mesa vertical); false = deitada. */
  viewRotated: boolean;
  /** Distância da câmera até a mesa (já com o zoom do jogador). */
  distance: number;
  /** Deslocamento do centro da vista no eixo longo da mesa (x):
   * negativo em pé = mesa puxada para CIMA da tela. */
  lookOffsetLong: number;
  /** Deslocamento do centro da vista no eixo curto (z): positivo
   * deitado = mesa puxada para CIMA da tela. */
  lookOffsetShort: number;
  /** Meia-medida enquadrada do comprimento (com o fio de ar). */
  halfLong: number;
  /** Meia-medida enquadrada da largura (com o fio de ar). */
  halfShort: number;
  /** Folga que sobra acima da mesa depois da subida (>= 0). */
  topSlack: number;
}

const HALF_LONG = 1.366;
const HALF_SHORT = 0.766;
const TAN_HALF_FOV = Math.tan((20 * Math.PI) / 180); // FOV 40° / 2
const CAM_SIDE = 0.02; // deslocamento lateral quase zero (vista de cima)
const SIN_EL = 1 / Math.hypot(CAM_SIDE, 1);
const BASE_CAM_DIST = 3.02;

export function tableCameraFraming(aspect: number, camDist: number): TableFraming {
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : 1;
  const viewRotated = a < 1;
  let fit: number;
  if (viewRotated) {
    // Em pé: a largura da tela corre pelo eixo curto da mesa e o
    // comprimento sobe pela tela.
    fit = Math.max(HALF_SHORT / (TAN_HALF_FOV * a), (HALF_LONG * SIN_EL) / TAN_HALF_FOV);
  } else {
    fit = Math.max(HALF_LONG / (TAN_HALF_FOV * Math.min(a, 2)), (HALF_SHORT * SIN_EL) / TAN_HALF_FOV);
  }
  fit = Math.min(9, Math.max(2.78, fit));
  const distance = fit * (camDist / BASE_CAM_DIST);

  // Quanto da mesa cabe na vertical da tela nesta distância: em pé
  // é o eixo longo; deitado, o curto. A folga é o que sobra além da
  // mesa — a subida usa no máximo ~42% dela (teto de 0,085), então
  // sempre resta ar em cima e nada é cortado. Com zoom aproximado
  // a folga some e a subida zera sozinha.
  const visibleHalfVertical = viewRotated
    ? (distance * TAN_HALF_FOV) / SIN_EL
    : (distance * TAN_HALF_FOV) / SIN_EL;
  const halfVertical = viewRotated ? HALF_LONG : HALF_SHORT;
  const slack = Math.max(0, visibleHalfVertical - halfVertical);
  const lift = Math.min(0.085, slack * 0.42);

  return {
    viewRotated,
    distance,
    // Em pé, o topo da tela é +x: centro da vista em -lift puxa a
    // mesa para cima. Deitado, o topo é -z: centro em +lift idem.
    lookOffsetLong: viewRotated && lift > 0 ? -lift : 0,
    lookOffsetShort: viewRotated ? 0 : lift,
    halfLong: HALF_LONG,
    halfShort: HALF_SHORT,
    topSlack: slack - lift,
  };
}
