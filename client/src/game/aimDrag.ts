// Arraste de mira na partida.
//
// v2.82 (dono): "a rotação do taco na partida, ele demora pra virar
// e vira ao contrário" + "girando pela ponta" — o corpo do taco
// acompanha o dedo pivotando na ponta junto à branca.
// v4.0 (dono, vídeo do Roberto oscilando em volta da bola 8 por
// ~14s sem travar no ângulo): "corrija a sensibilidade, olha a
// dificuldade pra controlar, lá no menu a sensibilidade baixa tem
// que ser bem baixa mesmo". A escala antiga era alta demais nos
// três níveis (Baixa 0,41°/px, Normal 0,64°/px, Alta 0,92°/px —
// 1px de tremida do dedo já girava a mira quase meio grau).
// Escala nova, com diferença real entre os níveis:
//   Baixa  ≈ 0,07°/px  (100px de arraste ≈ 7° — ajuste fino de verdade)
//   Normal ≈ 0,34°/px  (100px ≈ 34°)
//   Alta   ≈ 0,76°/px  (100px ≈ 76°)
// E o arraste passa por um filtro estabilizador (AimDragFilter):
// suaviza a tremida do dedo, rejeita saltos de um evento só e, ao
// soltar, a mira fica exatamente onde parou — sem salto final.

/** Radianos de giro por pixel de arraste (antes da sensibilidade). */
export const AIM_DRAG_RAD_PER_PX = 0.012;

export type AimSensitivity = "baixa" | "normal" | "alta";

/** Fator de cada nível sobre AIM_DRAG_RAD_PER_PX. */
export const AIM_SENSITIVITY_FACTORS: Record<AimSensitivity, number> = {
  baixa: 0.1,
  normal: 0.5,
  alta: 1.1,
};

/** Graus de giro por pixel de arraste em cada nível (medição v4.0). */
export function aimDegPerPx(level: AimSensitivity): number {
  return AIM_DRAG_RAD_PER_PX * AIM_SENSITIVITY_FACTORS[level] * (180 / Math.PI);
}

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

/**
 * Estabilizador do arraste de mira (v4.0).
 *
 * O dedo no celular treme ±1–3px mesmo "parado" e os eventos de
 * toque chegam com saltos; aplicado direto, isso vira a oscilação
 * em volta do alvo que o dono filmou. O filtro mantém uma posição
 * suavizada que persegue o dedo com constante de tempo curta
 * (rápido o bastante para não parecer atraso, lento o bastante
 * para a tremida não passar), limita o salto de um evento só e
 * ignora micro-movimento abaixo do limiar. Ao soltar NÃO há
 * correção final: a mira trava onde a posição suavizada parou,
 * sem salto ao tocar nem ao soltar.
 *
 * Uso: begin(x, y, t) no pointerdown; move(x, y, t) devolve o
 * delta suavizado (px) a aplicar; end() no pointerup/cancel.
 * t em milissegundos (performance.now / event.timeStamp).
 */
export class AimDragFilter {
  private sx = 0;
  private sy = 0;
  // última posição suavizada já aplicada à mira (histerese anti-tremida)
  private ex = 0;
  private ey = 0;
  private lastT = 0;
  private active = false;
  /** Constante de tempo da suavização (ms). */
  static readonly TAU_MS = 42;
  /** Salto máximo aceito de um evento só (px) — anti-glitch. */
  static readonly MAX_STEP_PX = 64;
  /** Histerese: a posição suavizada precisa sair deste raio (px) da
   * última aplicada para a mira se mexer — tremida dentro do raio
   * não gira nada, arraste firme passa inteiro. */
  static readonly HYSTERESIS_PX = 0.9;

  begin(x: number, y: number, t: number): void {
    this.sx = x;
    this.sy = y;
    this.ex = x;
    this.ey = y;
    this.lastT = t;
    this.active = true;
  }

  move(x: number, y: number, t: number): { dx: number; dy: number } {
    if (!this.active) {
      this.begin(x, y, t);
      return { dx: 0, dy: 0 };
    }
    const dt = Math.min(100, Math.max(1, t - this.lastT));
    this.lastT = t;
    // persegue o dedo: alpha pela constante de tempo (independe da
    // taxa de eventos — coalescidos ou não, o resultado é o mesmo)
    const alpha = 1 - Math.exp(-dt / AimDragFilter.TAU_MS);
    let stepX = (x - this.sx) * alpha;
    let stepY = (y - this.sy) * alpha;
    const stepLen = Math.hypot(stepX, stepY);
    if (stepLen > AimDragFilter.MAX_STEP_PX) {
      const k = AimDragFilter.MAX_STEP_PX / stepLen;
      stepX *= k;
      stepY *= k;
    }
    this.sx += stepX;
    this.sy += stepY;
    const dx = this.sx - this.ex;
    const dy = this.sy - this.ey;
    if (Math.hypot(dx, dy) < AimDragFilter.HYSTERESIS_PX) {
      return { dx: 0, dy: 0 };
    }
    this.ex = this.sx;
    this.ey = this.sy;
    return { dx, dy };
  }

  /** Soltou o dedo: trava onde está, sem salto de correção. */
  end(): void {
    this.active = false;
  }

  get isActive(): boolean {
    return this.active;
  }
}
