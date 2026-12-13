// GG Bilhar — testes do limite por IP (v2.80).
//
// Achado do teste de carga de 2026-12-12: o limite comum de
// 1500 req/5 min por IP podia bloquear dois jogadores na mesma casa
// no meio de uma partida online longa (mira + long-poll geram
// ~11 req/s por jogador). A v2.80 deu às ações ao vivo um balde
// próprio de 9000/5 min. Aqui provamos:
//  1. mira/long-poll passam muito além do limite comum sem 429;
//  2. flood em ação comum continua bloqueado no limite comum;
//  3. os baldes são independentes (estourar um não bloqueia o outro);
//  4. a janela de 5 minutos renova o balde.

import { describe, test, expect } from "bun:test";
import {
  createIpRateLimiter,
  IP_RATE_LIMIT,
  IP_LIVE_RATE_LIMIT,
  IP_RATE_WINDOW_MS,
} from "./ipRateLimit";

describe("limite por IP (v2.80)", () => {
  test("mira e long-poll não batem no limite comum", () => {
    const ipAllowed = createIpRateLimiter(() => 1_000_000);
    // Bem além do limite comum, alternando mira e long-poll como
    // dois jogadores na mesma casa fariam numa partida longa.
    for (let i = 0; i < IP_RATE_LIMIT * 4; i++) {
      const action = i % 2 === 0 ? "liveAim" : "getLiveSession";
      expect(ipAllowed("203.0.113.7", action)).toBe(true);
    }
  });

  test("flood em ação comum continua bloqueado", () => {
    const ipAllowed = createIpRateLimiter(() => 1_000_000);
    for (let i = 0; i < IP_RATE_LIMIT; i++) {
      expect(ipAllowed("203.0.113.8", "getState")).toBe(true);
    }
    expect(ipAllowed("203.0.113.8", "getState")).toBe(false);
  });

  test("baldes independentes: estourar o comum não bloqueia o ao vivo", () => {
    const ipAllowed = createIpRateLimiter(() => 1_000_000);
    for (let i = 0; i < IP_RATE_LIMIT; i++) {
      ipAllowed("203.0.113.9", "getState");
    }
    expect(ipAllowed("203.0.113.9", "getState")).toBe(false);
    expect(ipAllowed("203.0.113.9", "liveAim")).toBe(true);
    expect(ipAllowed("203.0.113.9", "getLiveSession")).toBe(true);
  });

  test("ao vivo também tem teto (9000/5 min)", () => {
    const ipAllowed = createIpRateLimiter(() => 1_000_000);
    for (let i = 0; i < IP_LIVE_RATE_LIMIT; i++) {
      expect(ipAllowed("203.0.113.10", "liveAim")).toBe(true);
    }
    expect(ipAllowed("203.0.113.10", "liveAim")).toBe(false);
  });

  test("janela de 5 minutos renova o balde", () => {
    let t = 1_000_000;
    const ipAllowed = createIpRateLimiter(() => t);
    for (let i = 0; i < IP_RATE_LIMIT; i++) {
      ipAllowed("203.0.113.11", "getState");
    }
    expect(ipAllowed("203.0.113.11", "getState")).toBe(false);
    t += IP_RATE_WINDOW_MS;
    expect(ipAllowed("203.0.113.11", "getState")).toBe(true);
  });
});
