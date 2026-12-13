// GG Bilhar — testes do cliente WebSocket da partida (v2.81).
import { describe, test, expect } from "bun:test";
import { liveSocketUrl, reconnectDelayMs } from "./liveSocket";

describe("WebSocket da partida (v2.81)", () => {
  test("URL segue a origem: https vira wss, http vira ws", () => {
    expect(liveSocketUrl({ protocol: "https:", host: "gg-bilhar.onrender.com" })).toBe(
      "wss://gg-bilhar.onrender.com/ws",
    );
    expect(liveSocketUrl({ protocol: "http:", host: "localhost:3000" })).toBe(
      "ws://localhost:3000/ws",
    );
  });

  test("backoff de reconexão dobra com teto de 15s", () => {
    expect(reconnectDelayMs(0)).toBe(1000);
    expect(reconnectDelayMs(1)).toBe(2000);
    expect(reconnectDelayMs(2)).toBe(4000);
    expect(reconnectDelayMs(10)).toBe(15_000);
  });
});
