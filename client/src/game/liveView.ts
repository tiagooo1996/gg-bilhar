// GG Bilhar — assinatura da sessão ao vivo que a tela EXIBE (v2.65).
//
// A mira do adversário muda ~4×/s (ele envia a cada 250 ms e o
// long-poll acorda a cada mudança) e NÃO entra na assinatura de
// propósito: cada setLiveView re-renderiza a tela da partida inteira
// no React, e era isso que travava o celular de quem assistia a vez
// do outro jogador — 4 re-renders por segundo da tela cheia, contra
// 1 a cada 4 s na própria vez (quando nada acorda o poll). O taco
// fantasma da mira continua atualizando direto no motor (sem React),
// então a fluidez da mira não depende desta assinatura: só o que a
// tela MOSTRA (versão, turno, bola na mão, fim, aposta, tacada em
// voo, prazo) dispara re-render.

export interface LiveUiState {
  version: number;
  status: string;
  turnSeat: number;
  ballInHandSeat: number | null;
  winnerSeat: number | null;
  turnProfileId: number;
  turnDeadlineMs: number;
  offerBySeat: number | null;
  shotInFlightAt: number | null;
  phraseAt?: number | null;
}

/** Assinatura estável da parte visível da sessão. */
export function liveUiSignature(s: LiveUiState): string {
  return [
    s.version,
    s.status,
    s.turnSeat,
    s.ballInHandSeat ?? -1,
    s.winnerSeat ?? -1,
    s.turnProfileId,
    s.turnDeadlineMs,
    s.offerBySeat ?? -1,
    s.shotInFlightAt ?? -1,
    s.phraseAt ?? -1,
  ].join("|");
}

// ---------------------------------------------------------------------------
// v2.68 — fila do estado autoritativo durante o replay.
//
// O defeito do vídeo (placar 0-4 → 0-3 → 0-4 e a branca
// "teletransportando"): o resultado da tacada do adversário chegava
// pelo poll ENQUANTO o replay local ainda rolava, e o estado do
// servidor era aplicado no meio da física — as bolas pulavam para as
// posições finais, o placar trocava pelo autoritativo (que podia ser
// menor que o crédito otimista do replay) e a flag de "replay em
// andamento" nunca era limpa, então a tacada SEGUINTE também não era
// reproduzida e entrava por snap.
//
// A regra agora: estado autoritativo que chega durante o replay fica
// NA FILA e só entra quando o replay assenta (ou no watchdog), com
// transição suave das posições. Nunca no meio das bolas rolando.

export type LiveStateApplyDecision = "apply-now" | "queue-until-replay-settles";

export function liveStateApplyDecision(args: {
  /** Replay da tacada do adversário rolando neste aparelho. */
  replaying: boolean;
  /** Versão da sessão que chegou. */
  incomingVersion: number;
  /** Versão já aplicada no motor. */
  appliedVersion: number;
}): LiveStateApplyDecision {
  if (!args.replaying) return "apply-now";
  // Mesma versão já aplicada não muda a mesa (mira/heartbeat): pode
  // entrar; versão nova durante o replay espera o replay assentar.
  return args.incomingVersion > args.appliedVersion
    ? "queue-until-replay-settles"
    : "apply-now";
}

/**
 * Placar que nunca volta atrás dentro da mesma partida: o exibido é a
 * união (por jogador) do que já foi mostrado com o que o servidor
 * confirmou. Se o replay local creditou uma bola que o servidor não
 * creditou, o número não desce na cara do jogador; a lista exibida só
 * cresce. (O motor também parou de creditar o replay remoto de forma
 * otimista — ver engine.ts — então na prática a união só protege
 * contra divergências raras de física entre os aparelhos.)
 */
export function monotonicPotted(
  displayed: [number[], number[]],
  authoritative: [number[], number[]],
): [number[], number[]] {
  const merge = (a: number[], b: number[]): number[] => {
    const out = [...a];
    for (const n of b) if (!out.includes(n)) out.push(n);
    return out;
  };
  return [merge(displayed[0], authoritative[0]), merge(displayed[1], authoritative[1])];
}
