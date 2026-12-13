import { describe, expect, test } from "bun:test";
import {
  CUE_FIXED_RENDER_LENGTH,
  SETTLE_SPEED_EPS,
  SETTLE_TIME_S,
  cueFixedScaleZ,
  cueNaturalLength,
  cueThicknessScale,
  pocketJawPolygons,
} from "./engine";

// v2.85 (vídeo do dono): tacos grossos/curtos tipo foguete, mesa
// aberta em volta das caçapas, halo/mira confusos, logo competindo
// e cronômetro resetando com bolas rolando.
describe("v2.85 taco mais longo e fino, sem deformar", () => {
  test("comprimento fixo maior (0,98) igual p/ todo taco/skin", () => {
    expect(CUE_FIXED_RENDER_LENGTH).toBeCloseTo(0.98, 6);
    for (const shape of [undefined, "dragon", "blackanime", "gohanstaff", "trident", "katana"]) {
      expect(cueNaturalLength(shape) * 0.9 * cueFixedScaleZ(shape)).toBeCloseTo(
        CUE_FIXED_RENDER_LENGTH,
        6,
      );
    }
  });

  test("espessura ~30% menor: base ≈33% do diâmetro da bola", () => {
    // base local r=0,0335, pivô 0,9, bola Ø0,096
    const buttRatio = (0.0335 * 2 * cueThicknessScale(undefined) * 0.9) / 0.096;
    expect(buttRatio).toBeGreaterThan(0.28);
    expect(buttRatio).toBeLessThan(0.38);
    expect(cueThicknessScale("dragon")).toBeLessThan(0.6);
    expect(cueThicknessScale("blackanime")).toBeLessThanOrEqual(0.5);
  });
});

describe("v2.85 caçapas fechadas (jaws desenhados, física intacta)", () => {
  const jaws = pocketJawPolygons();

  test("12 cunhas: 2 por caçapa (4 cantos + 2 laterais)", () => {
    expect(jaws.length).toBe(12);
  });

  test("nenhum ponto da cunha invade o buraco desenhado", () => {
    for (const jaw of jaws) {
      for (const pt of jaw.points) {
        const d = Math.hypot(pt.x - jaw.pocket.x, pt.z - jaw.pocket.z);
        expect(d).toBeGreaterThan(jaw.pocket.vis + 0.008);
      }
    }
  });

  test("face da cunha fora do corredor de queda (bola não atravessa tabela)", () => {
    // distância do centro da caçapa ao segmento face (ponta da
    // tabela → ponta da cunha): tem de ficar além do raio da bola
    // (0,048) com folga, senão a bola desenhada cortaria a cunha
    // ao entrar/afundar.
    const segDist = (
      px: number, pz: number,
      ax: number, az: number,
      bx: number, bz: number,
    ) => {
      const dx = bx - ax;
      const dz = bz - az;
      const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
    };
    for (const jaw of jaws) {
      const [a, b] = [jaw.points[0]!, jaw.points[1]!];
      expect(segDist(jaw.pocket.x, jaw.pocket.z, a.x, a.z, b.x, b.z)).toBeGreaterThan(0.055);
    }
  });

  test("cunhas dentro da mesa (não vazam do tampo)", () => {
    for (const jaw of jaws) {
      for (const pt of jaw.points) {
        expect(Math.abs(pt.x)).toBeLessThanOrEqual(1.34);
        expect(Math.abs(pt.z)).toBeLessThanOrEqual(0.74);
      }
    }
  });

  test("ponta da cunha rente ao aro (fecha o vão, sem cobrir o buraco)", () => {
    for (const jaw of jaws) {
      const tip = jaw.points[1]!;
      const d = Math.hypot(tip.x - jaw.pocket.x, tip.z - jaw.pocket.z);
      // aro externo ≈ vis+0,0075; ponta a no máximo ~0,02 dele
      expect(d - (jaw.pocket.vis + 0.0075)).toBeLessThan(0.02);
    }
  });
});

describe("v2.85 cronômetro só vira com a mesa quieta", () => {
  test("assentamento exige bola realmente parada", () => {
    expect(SETTLE_SPEED_EPS).toBeLessThanOrEqual(0.012);
    expect(SETTLE_TIME_S).toBeGreaterThanOrEqual(0.45);
  });
});
