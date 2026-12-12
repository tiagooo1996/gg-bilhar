// GG Bilhar — teste da assinatura da visão ao vivo (v2.65).
//
// Defeito 3: assistir a vez do adversário travava a tela porque o
// long-poll acordava ~4×/s (a mira fantasma chega a cada 250 ms) e cada
// retorno chamava setLiveView() com o objeto inteiro — um re-render
// completo da tela da partida 4×/s. A correção: o poll só atualiza o
// estado quando liveUiSignature() muda — e a mira não entra na
// assinatura de propósito. Estes testes travam esse contrato: tudo o
// que muda a UI entra na assinatura; a mira, não.

import { describe, test, expect } from "bun:test";
import { liveStateApplyDecision, liveUiSignature, monotonicPotted, type LiveUiState } from "./liveView";

function base(over: Partial<LiveUiState> = {}): LiveUiState {
  return {
    version: 3,
    status: "playing",
    turnSeat: 0,
    ballInHandSeat: null,
    winnerSeat: null,
    turnProfileId: 10,
    turnDeadlineMs: 1_700_000_000_000,
    offerBySeat: null,
    shotInFlightAt: null,
    ...over,
  };
}

describe("liveUiSignature", () => {
  test("estados iguais geram a mesma assinatura", () => {
    expect(liveUiSignature(base())).toBe(liveUiSignature(base()));
  });

  test("cada campo que muda a UI muda a assinatura", () => {
    const sig = liveUiSignature(base());
    expect(liveUiSignature(base({ version: 4 }))).not.toBe(sig);
    expect(liveUiSignature(base({ turnSeat: 1 }))).not.toBe(sig);
    expect(liveUiSignature(base({ ballInHandSeat: 1 }))).not.toBe(sig);
    expect(liveUiSignature(base({ winnerSeat: 0 }))).not.toBe(sig);
    expect(liveUiSignature(base({ status: "finished" }))).not.toBe(sig);
    expect(liveUiSignature(base({ turnProfileId: 11 }))).not.toBe(sig);
    expect(liveUiSignature(base({ turnDeadlineMs: 1_700_000_030_000 }))).not.toBe(sig);
    expect(liveUiSignature(base({ offerBySeat: 1 }))).not.toBe(sig);
    expect(liveUiSignature(base({ shotInFlightAt: 1_700_000_001_000 }))).not.toBe(sig);
  });

  test("a assinatura é uma string estável e curta (cabe no ref de comparação)", () => {
    const sig = liveUiSignature(base());
    expect(typeof sig).toBe("string");
    expect(sig.length).toBeLessThan(120);
  });
});

describe("fila do estado autoritativo (v2.68)", () => {
  test("sem replay, estado novo entra na hora", () => {
    expect(
      liveStateApplyDecision({ replaying: false, incomingVersion: 5, appliedVersion: 4 }),
    ).toBe("apply-now");
  });

  test("resultado chegando NO MEIO do replay fica na fila (sem teletransporte)", () => {
    expect(
      liveStateApplyDecision({ replaying: true, incomingVersion: 5, appliedVersion: 4 }),
    ).toBe("queue-until-replay-settles");
  });

  test("mesma versão durante o replay não muda a mesa: pode entrar", () => {
    expect(
      liveStateApplyDecision({ replaying: true, incomingVersion: 4, appliedVersion: 4 }),
    ).toBe("apply-now");
  });
});

describe("placar nunca volta atrás (v2.68)", () => {
  test("autoritativo menor que o exibido não desce o placar (0-4 não vira 0-3)", () => {
    const displayed: [number[], number[]] = [[], [9, 10, 11, 12]];
    const authoritative: [number[], number[]] = [[], [9, 10, 11]];
    expect(monotonicPotted(displayed, authoritative)[1]).toEqual([9, 10, 11, 12]);
  });

  test("autoritativo maior entra e soma sem duplicar", () => {
    const displayed: [number[], number[]] = [[1, 2], [9]];
    const authoritative: [number[], number[]] = [[1, 2, 3], [9, 10]];
    expect(monotonicPotted(displayed, authoritative)).toEqual([
      [1, 2, 3],
      [9, 10],
    ]);
  });
});
