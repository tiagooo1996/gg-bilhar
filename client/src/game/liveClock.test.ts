// GG Bilhar — testes do cronômetro online (v2.68).
//
// Defeito: o cronômetro contava num celular e ficava travado no da
// esposa. Causas: conta com a hora local do aparelho, congelamento
// durante tacada em voo com poll atrasado e setInterval estrangulado.
// A correção ancora a contagem nos segundos do servidor + relógio
// monotônico. Estes testes travam esse contrato.

import { describe, test, expect } from "bun:test";
import {
  TURN_SECONDS,
  clockSecondsLeft,
  estimateServerOffsetMs,
  localTurnSecondsLeft,
  makeClockAnchor,
  shouldReanchor,
} from "./liveClock";

describe("turno de 45s (v2.68)", () => {
  test("TURN_SECONDS é 45", () => {
    expect(TURN_SECONDS).toBe(45);
  });
});

describe("offset do servidor", () => {
  test("relógio do aparelho adiantado 5 min: offset compensa", () => {
    // servidor diz 1_000_000; o aparelho (adiantado 300s) marcou
    // 1_300_000 na ida e 1_300_200 na volta
    const offset = estimateServerOffsetMs(1_000_000, 1_300_000, 1_300_200);
    expect(offset).toBe(-300_100);
  });

  test("relógio certo: offset é só a latência", () => {
    const offset = estimateServerOffsetMs(1_000_100, 1_000_000, 1_000_200);
    expect(offset).toBe(0);
  });
});

describe("contagem ancorada (sem depender da hora do aparelho)", () => {
  const anchor = makeClockAnchor({
    deadlineMs: 2_000_000,
    secondsLeft: 45,
    serverNowMs: 1_955_000,
    // aparelho com a hora 10 minutos adiantada
    requestStartedEpochMs: 2_555_000,
    responseReceivedEpochMs: 2_555_200,
    receivedPerfMs: 10_000,
  });

  test("começa nos segundos do servidor", () => {
    expect(clockSecondsLeft(anchor, 10_000)).toBe(45);
  });

  test("desce pelo tempo monotônico, mesmo com a hora do aparelho errada", () => {
    expect(clockSecondsLeft(anchor, 11_000)).toBe(44);
    expect(clockSecondsLeft(anchor, 20_500)).toBe(35);
    expect(clockSecondsLeft(anchor, 54_000)).toBe(1);
  });

  test("poll falhando: continua descendo até zero e para no zero", () => {
    expect(clockSecondsLeft(anchor, 55_000)).toBe(0);
    expect(clockSecondsLeft(anchor, 120_000)).toBe(0);
  });

  test("intervalo estrangulado por 20s: volta já no número certo", () => {
    // nenhum tick entre 10s e 30s (Android economizando bateria):
    // o próximo tick mostra 25, não 44
    expect(clockSecondsLeft(anchor, 30_000)).toBe(25);
  });

  test("sem prazo (sessão antiga) mostra o turno cheio", () => {
    const noDeadline = makeClockAnchor({
      deadlineMs: 0,
      secondsLeft: 45,
      serverNowMs: 1_955_000,
      requestStartedEpochMs: 1_955_000,
      responseReceivedEpochMs: 1_955_100,
      receivedPerfMs: 10_000,
    });
    expect(clockSecondsLeft(noDeadline, 999_000)).toBe(45);
    expect(clockSecondsLeft(null, 999_000)).toBe(45);
  });
});

describe("reancoragem sem pulo", () => {
  const base = makeClockAnchor({
    deadlineMs: 2_000_000,
    secondsLeft: 45,
    serverNowMs: 1_955_000,
    requestStartedEpochMs: 1_955_000,
    responseReceivedEpochMs: 1_955_100,
    receivedPerfMs: 10_000,
  });

  test("mesmo prazo, leitura coerente: mantém a âncora (sem pulo)", () => {
    const next = makeClockAnchor({
      deadlineMs: 2_000_000,
      secondsLeft: 40,
      serverNowMs: 1_960_000,
      requestStartedEpochMs: 1_960_000,
      responseReceivedEpochMs: 1_960_100,
      receivedPerfMs: 15_000,
    });
    expect(shouldReanchor(base, next, 15_000)).toBe(false);
  });

  test("prazo novo (turno novo): reancora na hora", () => {
    const next = makeClockAnchor({
      deadlineMs: 2_045_000,
      secondsLeft: 45,
      serverNowMs: 2_000_000,
      requestStartedEpochMs: 2_000_000,
      responseReceivedEpochMs: 2_000_100,
      receivedPerfMs: 55_000,
    });
    expect(shouldReanchor(base, next, 55_000)).toBe(true);
  });

  test("diferença grande no mesmo prazo: reancora (corrige deriva)", () => {
    const next = makeClockAnchor({
      deadlineMs: 2_000_000,
      secondsLeft: 20,
      serverNowMs: 1_980_000,
      requestStartedEpochMs: 1_980_000,
      responseReceivedEpochMs: 1_980_100,
      receivedPerfMs: 15_000,
    });
    expect(shouldReanchor(base, next, 15_000)).toBe(true);
  });
});

describe("cronômetro local/IA (v2.82)", () => {
  // prazo ancorado em performance.now()=10_000, turno de 45 s
  const deadline = 10_000 + TURN_SECONDS * 1000;

  test("conta desde o início do turno (bola na mão da quebra inclusa)", () => {
    expect(localTurnSecondsLeft(deadline, 10_000)).toBe(45);
    expect(localTurnSecondsLeft(deadline, 12_000)).toBe(43);
    expect(localTurnSecondsLeft(deadline, 22_500)).toBe(33);
  });

  test("confirmar a posição não renova: o mesmo prazo segue descendo", () => {
    // posicionou por 20 s e confirmou — restam 25, não 45
    expect(localTurnSecondsLeft(deadline, 30_000)).toBe(25);
  });

  test("para no zero e nunca fica negativo", () => {
    expect(localTurnSecondsLeft(deadline, 55_000)).toBe(0);
    expect(localTurnSecondsLeft(deadline, 999_000)).toBe(0);
  });

  test("sem prazo ancorado mostra o turno cheio", () => {
    expect(localTurnSecondsLeft(0, 123_456)).toBe(TURN_SECONDS);
  });
});
