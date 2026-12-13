// GG Bilhar — relógio do turno online (v2.68).
//
// O defeito relatado: o cronômetro contava num celular e ficava
// travado no outro. Três causas se somavam no código anterior:
//  1. os segundos eram calculados como deadline do servidor menos o
//     Date.now() LOCAL — um aparelho com a hora adiantada/atrasada
//     mostrava outro número (ou zero para sempre);
//  2. enquanto havia tacada em voo o intervalo simplesmente NÃO
//     atualizava o número: se o poll atrasava/falhava e o
//     shotInFlight ficava velho na tela, o relógio congelava;
//  3. setInterval estrangulado pelo Android (economia de bateria)
//     fazia o número andar aos pulos quando voltava.
//
// A correção: cada visão da sessão traz serverNowMs + turnSecondsLeft
// (calculados no servidor). Na chegada, ancoramos a contagem num
// relógio MONOTÔNICO (performance.now): segundos restantes =
// turnSecondsLeft - tempo monotônico decorrido desde a chegada. A
// hora do aparelho não entra na conta, o poll pode falhar que a
// contagem continua, e quando o intervalo volta de um estrangulamento
// o número já está certo (o decorrido é real, não "um tick").

export interface LiveClockAnchor {
  /** Prazo do turno (epoch ms do servidor; vale mirando e na bola na mão). */
  deadlineMs: number;
  /** Segundos restantes que o servidor calculou ao montar a visão. */
  secondsLeftAtAnchor: number;
  /** performance.now() no instante em que a visão chegou. */
  receivedPerfMs: number;
  /** Offset estimado servidor - cliente (ms), para diagnóstico e para
   * converter prazos futuros sem depender da hora do aparelho. */
  serverOffsetMs: number;
}

export const TURN_SECONDS = 45;

/**
 * Estima o offset do relógio do servidor em relação ao cliente.
 * `requestStartedEpochMs`/`responseReceivedEpochMs` são Date.now() do
 * cliente antes/depois da chamada; o serverNowMs foi carimbado no meio
 * do caminho, então o ponto médio da viagem é a melhor estimativa.
 */
export function estimateServerOffsetMs(
  serverNowMs: number,
  requestStartedEpochMs: number,
  responseReceivedEpochMs: number,
): number {
  const midpoint = (requestStartedEpochMs + responseReceivedEpochMs) / 2;
  return serverNowMs - midpoint;
}

export function makeClockAnchor(args: {
  deadlineMs: number;
  secondsLeft: number;
  serverNowMs: number;
  requestStartedEpochMs: number;
  responseReceivedEpochMs: number;
  receivedPerfMs: number;
}): LiveClockAnchor {
  return {
    deadlineMs: args.deadlineMs,
    secondsLeftAtAnchor: Math.max(0, Math.min(TURN_SECONDS, args.secondsLeft)),
    receivedPerfMs: args.receivedPerfMs,
    serverOffsetMs: estimateServerOffsetMs(
      args.serverNowMs,
      args.requestStartedEpochMs,
      args.responseReceivedEpochMs,
    ),
  };
}

/**
 * Segundos a exibir agora, a partir da âncora e do relógio monotônico.
 * Sem prazo (sessão antiga) mostra o turno cheio. Nunca negativo, nunca
 * acima do turno. Não depende de Date.now(): um aparelho com a hora
 * errada conta igual ao outro.
 */
export function clockSecondsLeft(anchor: LiveClockAnchor | null, nowPerfMs: number): number {
  if (!anchor || anchor.deadlineMs <= 0) return TURN_SECONDS;
  const elapsedSec = Math.max(0, (nowPerfMs - anchor.receivedPerfMs) / 1000);
  return Math.max(0, Math.ceil(anchor.secondsLeftAtAnchor - elapsedSec));
}

/**
 * v2.82 — cronômetro da partida local/contra a IA. O defeito: ele só
 * contava mirando na vez do jogador; posicionando a branca (bola na
 * mão, inclusive a quebra), na vez da IA e com as bolas rolando ele
 * congelava no 0:45 — o mesmo defeito que o online teve até a v2.77,
 * nunca corrigido no caminho local. Agora o App ancora um prazo
 * monotônico por turno (HudState.turnSeq) e conta em todos os
 * estados, igual ao online: 45 s cobrem posicionar + mirar, e
 * confirmar a posição não renova o prazo.
 */
export function localTurnSecondsLeft(deadlinePerfMs: number, nowPerfMs: number): number {
  if (deadlinePerfMs <= 0) return TURN_SECONDS;
  const left = Math.ceil((deadlinePerfMs - nowPerfMs) / 1000);
  return Math.max(0, Math.min(TURN_SECONDS, left));
}

/**
 * Reancora sem fazer o número pular para trás/para frente à toa: se o
 * prazo é o MESMO (mesmo turno) e a nova leitura difere da extrapolada
 * por no máximo 1 s, mantém a âncora atual (a contagem segue lisa);
 * prazo novo (turno novo) ou diferença grande reancora na hora.
 */
export function shouldReanchor(
  current: LiveClockAnchor | null,
  next: LiveClockAnchor,
  nowPerfMs: number,
): boolean {
  if (!current) return true;
  if (current.deadlineMs !== next.deadlineMs) return true;
  const extrapolated = clockSecondsLeft(current, nowPerfMs);
  const fresh = clockSecondsLeft(next, nowPerfMs);
  return Math.abs(extrapolated - fresh) > 1;
}
