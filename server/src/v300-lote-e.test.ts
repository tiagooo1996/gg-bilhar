// GG Bilhar v3.0 — Lote E (fechamento): o servidor espelha as regras
// do Lote B (cliente) no julgamento online — cozinha na saída, falta
// de tabela, grupos/8 padrão (WPA) e velocidade mínima 0,25 — para
// online e local julgarem igual. Também trava o agendamento de
// eventos (futuro não aparece; janela que começa assume sozinha).
import { describe, expect, test } from "bun:test";
import { effectiveEventOf } from "./actions";
import {
  LIVE_HEAD_STRING_X,
  LIVE_MIN_SHOT_SPEED,
  buildRack,
  initialLiveState,
  isPlacementFree,
  resolveLiveShot,
  validateLiveShot,
  type LiveBallState,
  type LiveState,
} from "./live";

function table(mode: "8ball" | "9ball", down: number[], cue: { x: number; z: number } | null = { x: -0.5, z: 0.1 }): LiveBallState[] {
  return buildRack(mode).map((b) => {
    if (b.n === 0) return cue ? { ...b, ...cue, active: true } : { ...b, active: false };
    if (down.includes(b.n)) return { ...b, active: false };
    return { ...b };
  });
}
function afterBreak(mode: "8ball" | "9ball" = "8ball"): LiveState {
  const s = initialLiveState(mode, 0, Date.now());
  s.shotCount = 1;
  s.ballInHandSeat = null;
  return s;
}
const shot = (p: Partial<{ potted: number[]; cuePotted: boolean; firstHit: number | null; anyHit: boolean; railAfterHit: boolean; balls: LiveBallState[] }>) => ({
  potted: [], cuePotted: false, firstHit: 1, anyHit: true, railAfterHit: true,
  balls: table("8ball", []), ...p,
});

describe("v3.0 cozinha na saída (servidor)", () => {
  test("linha da cabeça é x=-0,6 e velocidade mínima é 0,25", () => {
    expect(LIVE_HEAD_STRING_X).toBe(-0.6);
    expect(LIVE_MIN_SHOT_SPEED).toBe(0.25);
  });
  test("na quebra, centro da branca tem que ficar x <= -0,6", () => {
    const s = initialLiveState("8ball", 0, Date.now());
    expect(isPlacementFree(s, -0.6, 0)).toBe(true);
    expect(isPlacementFree(s, -0.9, 0.3)).toBe(true);
    expect(isPlacementFree(s, -0.59, 0)).toBe(false);
    expect(isPlacementFree(s, 0, 0)).toBe(false);
    expect(isPlacementFree(s, 0.6, 0)).toBe(false);
  });
  test("bola na mão por falta continua em qualquer lugar livre", () => {
    const s = afterBreak();
    expect(isPlacementFree(s, 0, 0.3)).toBe(true);
    expect(isPlacementFree(s, 0.9, -0.3)).toBe(true);
  });
});

describe("v3.0 falta de tabela online (8 e 9 Ball)", () => {
  test("8 Ball: tocou, nada caiu, sem tabela = falta com bola na mão", () => {
    const next = resolveLiveShot(afterBreak(), 0, shot({ railAfterHit: false }), "8ball");
    expect(next.foulMessage).toMatch(/tabela/);
    expect(next.turnSeat).toBe(1);
    expect(next.ballInHandSeat).toBe(1);
  });
  test("8 Ball: com tabela depois do toque não é falta", () => {
    const next = resolveLiveShot(afterBreak(), 0, shot({ railAfterHit: true }), "8ball");
    expect(next.foulMessage).toBe("");
    expect(next.turnSeat).toBe(1);
    expect(next.ballInHandSeat).toBeNull();
  });
  test("saída é exceção: quebra sem tabela não é falta de tabela", () => {
    const s = initialLiveState("8ball", 0, Date.now());
    const next = resolveLiveShot(s, 0, shot({ railAfterHit: false }), "8ball");
    expect(next.foulMessage).toBe("");
  });
  test("9 Ball: falta de tabela vale igual", () => {
    const s = afterBreak("9ball");
    const next = resolveLiveShot(s, 0, { ...shot({ railAfterHit: false }), balls: table("9ball", []) }, "9ball");
    expect(next.foulMessage).toMatch(/tabela/);
    expect(next.ballInHandSeat).toBe(1);
  });
  test("encaçar dispensa a tabela", () => {
    const next = resolveLiveShot(afterBreak(), 0, shot({ potted: [1], railAfterHit: false, balls: table("8ball", [1]) }), "8ball");
    expect(next.foulMessage).toBe("");
    expect(next.turnSeat).toBe(0);
  });
});

describe("v3.0 grupos/8 padrão no online", () => {
  test("bola na quebra NÃO define grupo (mesa aberta)", () => {
    const s = initialLiveState("8ball", 0, Date.now());
    const next = resolveLiveShot(s, 0, shot({ potted: [1], balls: table("8ball", [1]) }), "8ball");
    expect(next.groups).toEqual([null, null]);
    expect(next.turnSeat).toBe(0);
  });
  test("primeira bola fora da saída sem falta define e redistribui o placar", () => {
    const s = afterBreak();
    // 9 caiu na quebra (creditada a quem quebrou); agora o seat 1
    // encaçapa a 2 fora da saída: seat1=lisas, seat0=listradas e a 9
    // passa para o dono do grupo (seat 0)
    s.balls = table("8ball", [9]);
    s.pottedBy = [[9], []];
    s.turnSeat = 1;
    const next = resolveLiveShot(s, 1, shot({ potted: [2], firstHit: 2, balls: table("8ball", [9, 2]) }), "8ball");
    expect(next.groups).toEqual(["stripes", "solids"]);
    expect(next.pottedBy[0]).toEqual([9]);
    expect(next.pottedBy[1]).toEqual([2]);
  });
  test("tacada com falta não define grupo", () => {
    const s = afterBreak();
    const next = resolveLiveShot(s, 0, shot({ potted: [1], cuePotted: true, balls: table("8ball", [1], null) }), "8ball");
    expect(next.groups).toEqual([null, null]);
    expect(next.ballInHandSeat).toBe(1);
  });
  test("8 na saída não vence: volta para a mesa e passa a vez sem outra bola", () => {
    const s = initialLiveState("8ball", 0, Date.now());
    const next = resolveLiveShot(s, 0, shot({ potted: [8], balls: table("8ball", [8]) }), "8ball");
    expect(next.winnerSeat).toBeNull();
    expect(next.balls.find((b) => b.n === 8)?.active).toBe(true);
    expect(next.turnSeat).toBe(1);
    expect(next.pottedBy.flat()).not.toContain(8);
  });
  test("8 na saída com outra bola: continua jogando, mesa aberta", () => {
    const s = initialLiveState("8ball", 0, Date.now());
    const next = resolveLiveShot(s, 0, shot({ potted: [8, 3], balls: table("8ball", [8, 3]) }), "8ball");
    expect(next.winnerSeat).toBeNull();
    expect(next.balls.find((b) => b.n === 8)?.active).toBe(true);
    expect(next.turnSeat).toBe(0);
    expect(next.groups).toEqual([null, null]);
  });
  test("8 na saída com falta: bola na mão do adversário", () => {
    const s = initialLiveState("8ball", 0, Date.now());
    const next = resolveLiveShot(s, 0, shot({ potted: [8], cuePotted: true, balls: table("8ball", [8], null) }), "8ball");
    expect(next.winnerSeat).toBeNull();
    expect(next.balls.find((b) => b.n === 8)?.active).toBe(true);
    expect(next.ballInHandSeat).toBe(1);
  });
  test("mesa aberta acertando a 8 primeiro é falta", () => {
    const next = resolveLiveShot(afterBreak(), 0, shot({ firstHit: 8 }), "8ball");
    expect(next.foulMessage).toMatch(/bola 8 na mesa aberta/);
    expect(next.ballInHandSeat).toBe(1);
  });
  test("respot da 8 nunca sobrepõe outra bola", () => {
    const s = initialLiveState("8ball", 0, Date.now());
    // ocupa o foot spot e vizinhança com bolas do rack já lá; a 8
    // recolocada tem que ficar livre de todas
    const next = resolveLiveShot(s, 0, shot({ potted: [8], balls: table("8ball", [8]) }), "8ball");
    const eight = next.balls.find((b) => b.n === 8)!;
    for (const b of next.balls) {
      if (b.n === 8 || !b.active) continue;
      expect(Math.hypot(b.x - eight.x, b.z - eight.z)).toBeGreaterThanOrEqual(0.048 * 2 * 0.95);
    }
  });
});

describe("v3.0 AntiXit com velocidade mínima 0,25", () => {
  test("toque suave honesto (branca anda pouco) não é recusado", () => {
    const s = afterBreak();
    s.balls = table("8ball", [], { x: -0.6, z: 0 });
    // branca rolou 3 cm e encostou de leve: com piso 0,25 é plausível
    const balls = table("8ball", [], { x: -0.57, z: 0 });
    const v = validateLiveShot(s, 0, { angle: 0, power: 0.02, spinX: 0, spinY: 0, speedFactor: 1 },
      { potted: [], cuePotted: false, firstHit: 1, anyHit: true, railAfterHit: true, balls }, "8ball");
    expect(v.ok).toBe(true);
  });
  test("branca imóvel com outra bola mexida continua teleporte", () => {
    const s = afterBreak();
    s.balls = table("8ball", [], { x: -0.6, z: 0 });
    const balls = table("8ball", [], { x: -0.6, z: 0 }).map((b) => (b.n === 1 ? { ...b, x: b.x - 0.3 } : b));
    const v = validateLiveShot(s, 0, { angle: 0, power: 0.5, spinX: 0, spinY: 0, speedFactor: 1 },
      { potted: [], cuePotted: false, firstHit: 5, anyHit: true, railAfterHit: true, balls }, "8ball");
    expect(v.ok).toBe(false);
    expect(v.code).toBe("tacada_sem_movimento");
  });
});

describe("v3.0 agendamento de eventos", () => {
  const ev = (id: string, startsAt: number, endsAt: number, enabled = true) => ({
    id, name: id, nameEn: id, theme: "padrao" as const, enabled, startsAt, endsAt,
    giftCoins: 0, giftGems: 0, giftGemDays: [], missions: [
      { target: 1, rewardCoins: 0, rewardGems: 0 }, { target: 1, rewardCoins: 0, rewardGems: 0 },
      { target: 1, rewardCoins: 0, rewardGems: 0 }, { target: 1, rewardCoins: 0, rewardGems: 0 },
    ],
  });
  test("evento futuro não aparece antes; quando a janela abre, assume sozinho", () => {
    const doc = { activeEventId: "natal", events: [ev("natal", 0, 100), ev("carnaval", 200, 300)] };
    expect(effectiveEventOf(doc, 50).id).toBe("natal");
    // entre janelas: ninguém ativo (devolve o manual, active=false)
    expect(effectiveEventOf(doc, 150).id).toBe("natal");
    // janela do Carnaval abriu: troca sozinho, sem o dono tocar
    expect(effectiveEventOf(doc, 250).id).toBe("carnaval");
    // acabou: volta ao manual (inativo)
    expect(effectiveEventOf(doc, 350).id).toBe("natal");
  });
  test("ativo manual na janela ganha de outro também na janela; desligado não assume", () => {
    const doc = { activeEventId: "natal", events: [ev("natal", 0, 300), ev("carnaval", 200, 300)] };
    expect(effectiveEventOf(doc, 250).id).toBe("natal");
    const doc2 = { activeEventId: "natal", events: [ev("natal", 0, 100), ev("carnaval", 200, 300, false)] };
    expect(effectiveEventOf(doc2, 250).id).toBe("natal");
  });
});

import { gunzipSync, brotliDecompressSync } from "node:zlib";
import {
  cacheControlFor,
  compressBytes,
  isCompressibleType,
  pickEncoding,
} from "./staticCompression";

describe("v3.0 compressão e cache do standalone", () => {
  test("negocia brotli > gzip e respeita q=0", () => {
    expect(pickEncoding("gzip, deflate, br")).toBe("br");
    expect(pickEncoding("gzip")).toBe("gzip");
    expect(pickEncoding("br;q=0, gzip")).toBe("gzip");
    expect(pickEncoding("identity")).toBeNull();
    expect(pickEncoding(null)).toBeNull();
  });
  test("só comprime texto/js/css/json/svg — webp/glb/apk passam intactos", () => {
    expect(isCompressibleType("text/html; charset=utf-8")).toBe(true);
    expect(isCompressibleType("application/javascript")).toBe(true);
    expect(isCompressibleType("text/css")).toBe(true);
    expect(isCompressibleType("application/json")).toBe(true);
    expect(isCompressibleType("image/webp")).toBe(false);
    expect(isCompressibleType("model/gltf-binary")).toBe(false);
    expect(isCompressibleType("application/vnd.android.package-archive")).toBe(false);
  });
  test("cache: index nunca, assets imutáveis, resto revalida", () => {
    expect(cacheControlFor("/")).toContain("no-store");
    expect(cacheControlFor("/index.html")).toContain("no-store");
    expect(cacheControlFor("/assets/index-abc123.js")).toBe("public, max-age=31536000, immutable");
    expect(cacheControlFor("/favicon.ico")).toBe("no-cache");
  });
  test("brotli e gzip descomprimem para o original e encolhem JS", () => {
    const js = new TextEncoder().encode("const x = 'gg bilhar';\n".repeat(4000));
    const br = compressBytes(js, "br");
    const gz = compressBytes(js, "gzip");
    expect(br.length).toBeLessThan(js.length / 4);
    expect(gz.length).toBeLessThan(js.length / 4);
    expect(new Uint8Array(brotliDecompressSync(br))).toEqual(js);
    expect(new Uint8Array(gunzipSync(gz))).toEqual(js);
  });
});
