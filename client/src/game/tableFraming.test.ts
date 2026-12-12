import { describe, expect, test } from "bun:test";
import { tableCameraFraming } from "./tableFraming";

// v2.77 (mesa maior e mais para cima): o enquadramento novo aperta
// o ar em volta da mesa (~3% maior) e sobe usando só parte da folga
// vertical real da tela — em nenhum formato a mesa pode cortar.
const TAN_HALF = Math.tan((20 * Math.PI) / 180);
// alcance real das cantoneiras montadas
const CASTING_HALF_LONG = 1.362;
const CASTING_HALF_SHORT = 0.762;

describe("tableCameraFraming (mesa maior, puxada para cima)", () => {
  test("390px e 360px em pé: mesa vertical, maior que antes e subida sem cortar", () => {
    // aspectos do canvas da partida (largura útil × altura útil)
    for (const aspect of [322 / 666, 292 / 562]) {
      const f = tableCameraFraming(aspect, 3.02);
      expect(f.viewRotated).toBe(true);
      // subiu (centro da vista deslocado para o lado da branca)
      expect(f.lookOffsetLong).toBeLessThan(0);
      // ainda sobra ar acima da mesa depois da subida
      expect(f.topSlack).toBeGreaterThan(0.02);
      // largura: cantoneiras cabem na tela com um fio de margem
      const visibleHalfShort = f.distance * TAN_HALF * aspect;
      expect(visibleHalfShort).toBeGreaterThan(CASTING_HALF_SHORT);
      expect(visibleHalfShort - CASTING_HALF_SHORT).toBeLessThan(0.01);
      // ~3% maior que o enquadramento antigo (halfShort 0,79)
      const oldDistance = 0.79 / (TAN_HALF * aspect);
      expect(oldDistance / f.distance).toBeGreaterThan(1.025);
      expect(oldDistance / f.distance).toBeLessThan(1.04);
    }
  });

  test("celular onde a mesa já encosta em cima/embaixo: subida quase zero, sem corte", () => {
    // canvas mais "quadrado" (print do dono): a folga vertical some
    const f = tableCameraFraming(0.556, 3.02);
    expect(f.viewRotated).toBe(true);
    expect(Math.abs(f.lookOffsetLong)).toBeLessThan(0.01);
    expect(f.topSlack).toBeGreaterThanOrEqual(0);
    const visibleHalfLong = f.distance * TAN_HALF;
    expect(visibleHalfLong).toBeGreaterThan(CASTING_HALF_LONG);
  });

  test("zoom aproximado zera a subida (a mesa pode cortar pelo zoom, não pela subida)", () => {
    const f = tableCameraFraming(322 / 666, 2.3);
    expect(f.lookOffsetLong).toBe(0);
    expect(f.topSlack).toBe(0);
  });

  test("deitado: mesa horizontal, subida no eixo certo e sem corte", () => {
    const f = tableCameraFraming(1.9, 3.02);
    expect(f.viewRotated).toBe(false);
    expect(f.lookOffsetLong).toBe(0);
    expect(f.lookOffsetShort).toBeGreaterThanOrEqual(0);
    expect(f.topSlack).toBeGreaterThanOrEqual(0);
    const visibleHalfLong = f.distance * TAN_HALF * 1.9;
    expect(visibleHalfLong).toBeGreaterThan(CASTING_HALF_LONG);
  });
});
