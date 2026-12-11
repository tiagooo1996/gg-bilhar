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
  ].join("|");
}
