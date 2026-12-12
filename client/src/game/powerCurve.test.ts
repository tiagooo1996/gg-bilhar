import { describe, expect, test } from "bun:test";
import {
  POWER_PULL_REST,
  clampPowerPull,
  shotPowerFromPull,
  shouldResetPowerPull,
  type PowerAimSnapshot,
} from "./powerCurve";

// v2.77: curva progressiva da força — puxada pequena tem que sair
// fraca de verdade; força máxima só no fim da puxada.
describe("shotPowerFromPull (curva de força v2.77)", () => {
  test("pontos da puxada batem com a tabela aprovada", () => {
    const table: Array<[number, number]> = [
      [0.1, 0.016],
      [0.25, 0.082],
      [0.5, 0.287],
      [0.75, 0.596],
      [1, 1],
    ];
    for (const [pull, expected] of table) {
      expect(shotPowerFromPull(pull)).toBeCloseTo(expected, 2);
    }
  });

  test("puxada pequena é muito mais fraca que a linear antiga", () => {
    expect(shotPowerFromPull(0.1)).toBeLessThan(0.03);
    expect(shotPowerFromPull(0.25)).toBeLessThan(0.1);
    expect(shotPowerFromPull(0.5)).toBeLessThan(0.35);
  });

  test("monotônica e limitada a 0–1", () => {
    let prev = -1;
    for (let p = 0; p <= 1.0001; p += 0.05) {
      const v = shotPowerFromPull(p);
      expect(v).toBeGreaterThan(prev);
      prev = v;
    }
    expect(shotPowerFromPull(0)).toBe(0);
    expect(shotPowerFromPull(-0.5)).toBe(0);
    expect(shotPowerFromPull(1.5)).toBe(1);
  });
});

// v2.77 (erro achado pelo dono): a barra não voltava para o lugar —
// depois de tacar, a próxima tacada já começava puxada. O repouso é
// 0% e toda mira nova zera a barra, sem zerar no meio da puxada.
describe("barra de força volta para o zero entre tacadas", () => {
  const aim = (turn: number): PowerAimSnapshot => ({ turn, aiming: true, placing: false });
  const place = (turn: number): PowerAimSnapshot => ({ turn, aiming: false, placing: true });
  const rolling = (turn: number): PowerAimSnapshot => ({ turn, aiming: false, placing: false });

  test("repouso é 0% e a puxada é limitada ao curso da barra", () => {
    expect(POWER_PULL_REST).toBe(0);
    expect(shotPowerFromPull(POWER_PULL_REST)).toBe(0);
    expect(clampPowerPull(-0.2)).toBe(0);
    expect(clampPowerPull(0.4)).toBe(0.4);
    expect(clampPowerPull(1.4)).toBe(1);
    expect(clampPowerPull(Number.NaN)).toBe(0);
  });

  test("sequência de tacadas: cada mira nova começa zerada, sem acumular", () => {
    // 1ª mira (bola na mão -> mira), tacada forte, bolas rolando,
    // 2ª mira do mesmo jogador, tacada, falta -> bola na mão do
    // outro, confirma a posição e mira: zera em todas as entradas.
    const sequence: Array<[PowerAimSnapshot | null, PowerAimSnapshot, boolean]> = [
      [null, place(0), true],
      [place(0), aim(0), true],
      [aim(0), aim(0), false], // mesma mira, puxando: NÃO zera
      [aim(0), rolling(0), false],
      [rolling(0), aim(0), true], // 2ª tacada: barra de volta ao zero
      [aim(0), rolling(0), false],
      [rolling(0), place(1), true], // falta: bola na mão, troca o turno
      [place(1), aim(1), true], // confirmou a posição: mira zerada
      [aim(1), aim(0), true], // local: troca de jogador mirando
    ];
    for (const [prev, next, expected] of sequence) {
      expect(shouldResetPowerPull(prev, next)).toBe(expected);
    }
  });
});
