// GG Bilhar — partidas ao vivo (multiplayer de verdade, Versão 2.45).
//
// Até a v2.44, o "online" era só fila + identidade: dois jogadores eram
// emparelhados e cada um jogava contra a IA com o nome/foto/nível do
// outro. Este módulo é a sessão ao vivo que faltava — o servidor passa
// a ser a fonte da verdade da partida:
//
// - a sessão nasce quando o par se forma (fila ou convite), com o rack
//   determinístico gerado AQUI (o rack do cliente embaralha; o do
//   servidor é fixo, então os dois aparelhos começam da mesma mesa);
// - a física continua rodando no aparelho de quem tacou (o motor
//   Three.js do cliente), mas o resultado da tacada só vale depois que
//   o servidor valida: turno certo, timer, parâmetros AntiXit, e o
//   estado final da mesa (conservação das bolas, posições dentro da
//   mesa, sem sobreposição, lista de caídas igual ao diff da mesa).
//   A física determinística idêntica nos dois aparelhos não é
//   garantida (sin/cos podem divergir no último bit entre motores JS),
//   então o servidor APLICA as posições finais validadas e o oponente
//   as recebe como verdade — a simulação local dele é só o visual da
//   tacada, com snap para o estado autoritativo no fim;
// - as REGRAS (grupos, faltas, troca de turno, bola na mão, vitória e
//   derrota) são resolvidas AQUI, espelhando resolve8/resolve9 do
//   motor do cliente — nunca no cliente, numa partida ao vivo;
// - transporte: polling curto sobre POST /actions (o que o servidor
//   standalone já suporta), estado versionado; sem WebSocket — o plano
//   free do Render, o webview do APK e o api.ts do cliente já falam
//   esse protocolo, e o matchmaking já usa poll de 1,5 s.
//
// Limites honestos desta versão:
// - a validação é estrutural + dois testes de física baratos (Versão
//   2.47): a branca tem que ter se movido, e nenhuma bola pode aparecer
//   na boca da caçapa sem ter sido tocada — os dois testes que pegam o
//   teleporte do C3 sem falso positivo (a tacada mais fraca move bola
//   1,4 m+ de verdade). Um teleporte para o MEIO da mesa, com a branca
//   se movendo de forma plausível junto, ainda passa: fechar isso exige
//   simular a física inteira no servidor (ver RELATORIO-BANIMENTO.md).
// - os casos absurdos (5+ bolas numa tacada, bola teleportada, bola
//   ressuscitada) são recusados e logados no AntiXit;
// - habilidades que alteram o RESULTADO (Sorte do Aipo) não se aplicam
//   ao vivo: a resolução é do servidor, não do motor do cliente. As
//   baseadas em stats (Força/Efeito nos parâmetros finais) valem, pois
//   viajam junto com a tacada.

import { evaluateShot } from "./antixit";

// ------------------------------------------------------------- constantes --
// Geometria da mesa — os MESMOS números do motor do cliente
// (client/src/game/engine.ts), para servidor e cliente concordarem
// sobre onde cada bola pode estar.
export const LIVE_PLAY_W = 2.4;
export const LIVE_PLAY_H = 1.2;
export const LIVE_BALL_R = 0.048;
export const LIVE_MAX_SPEED = 5.4;
/** v4.9: teto do speedFactor reportado. O máximo legítimo do motor
 * é Força 99 (0,8 + 99×0,004 = 1,196) com Fúria do Dragão (×1,12)
 * ≈ 1,34 — 1,4 dá folga de arredondamento e fecha o 2,0 antigo,
 * que deixava tacada quase 50% mais rápida que qualquer taco real. */
export const LIVE_MAX_SPEED_FACTOR = 1.4;
/** v3.0 (espelho de client/src/game/matchRules.ts): linha da cabeça —
 * na saída (shotCount 0) o CENTRO da branca fica com x <= -0,6. */
export const LIVE_HEAD_STRING_X = -LIVE_PLAY_W / 4;
/** v3.0: velocidade mínima da tacada (era 0,9; toque suave agora é
 * de verdade). O AntiXit NÃO pode assumir piso maior que este. */
export const LIVE_MIN_SHOT_SPEED = 0.25;

/** 45 segundos por turno — a mesma regra do jogo local (v2.68). */
export const LIVE_TURN_MS = 45_000;
/** Quem sai da partida tem 60 s para voltar antes de perder por abandono. */
export const LIVE_ABANDON_MS = 60_000;
/** Sem nenhum sinal (poll) por 75 s, o jogador é dado como ausente. */
export const LIVE_STALE_MS = 75_000;
/** Uma tacada não pode encaçapar mais que isso (o break real raramente passa de 4). */
export const LIVE_MAX_POTTED_PER_SHOT = 5;
/** 4+ bolas numa tacada são tão raras que viram sinal no AntiXit. */
export const LIVE_SUSPICIOUS_POTTED = 4;
/** Tempo máximo para uma tacada em andamento se resolver (física no
 * aparelho + rede): enquanto a tacada está em voo, o relógio do turno
 * PARA — o prazo de 45 s é para MIRAR, não para as bolas rolarem.
 * Passado isso sem o envio do resultado, a falta por tempo volta a valer. */
export const LIVE_SHOT_SETTLE_MS = 25_000;
/** Intervalo mínimo entre dois envios de mira do mesmo jogador. */
export const LIVE_AIM_MIN_MS = 150;
/** Mira mais velha que isso é considerada parada: o adversário deixa
 * de ver o taco fantasma. */
export const LIVE_AIM_STALE_MS = 2_500;
/** Máximo de revanches por série (jogo 1 + 2 revanches = 3 jogos). */
export const LIVE_REMATCH_MAX = 2;
/** Quanto tempo o adversário tem para aceitar uma revanche. */
export const LIVE_REMATCH_OFFER_MS = 30_000;

/** Aposta da partida online (Versão 2.48): cada jogo vale moedas
 * conforme o MENOR nível do par — os dois pagam o mesmo e o nível
 * mais baixo fica protegido. Fórmula calibrada nos dois pontos do
 * dono: nível 20 → 1.200 moedas; nível 80 → 9.600 (≈ 10.000).
 * stake = nível² + 40×nível, arredondado para a centena mais próxima,
 * mínimo de 100 moedas. Na revanche a aposta DOBRA a cada jogo:
 * jogo 1 = base, jogo 2 = 2×base, jogo 3 = 4×base. */
export function wagerStakeForLevel(level: number): number {
  const raw = level * level + 40 * level;
  return Math.max(100, Math.round(raw / 100) * 100);
}

/** Por quanto tempo o resultado de uma partida encerrada continua
 * visível no poll (para os dois jogadores verem o placar e as
 * recompensas antes de voltar ao lobby). */
export const LIVE_RESULT_TTL_MS = 10 * 60_000;

export type LiveMode = "8ball" | "9ball";
export type LiveSeat = 0 | 1;
export type LiveGroup = "solids" | "stripes" | null;

export interface LiveBallState {
  n: number; // 0 = branca
  x: number;
  z: number;
  active: boolean;
}

export interface LiveShotParams {
  angle: number;
  power: number;
  spinX: number;
  spinY: number;
  /** Multiplicador final de velocidade (stats do taco + habilidade). */
  speedFactor: number;
  /** v3.2: Renascimento da Fênix armado (validado em actions.ts). */
  fenixArmed?: boolean;
}

export interface LiveShotResult {
  potted: number[];
  cuePotted: boolean;
  firstHit: number | null;
  anyHit: boolean;
  railAfterHit: boolean;
  balls: LiveBallState[];
}

export interface LiveLastShot {
  seat: LiveSeat;
  angle: number;
  power: number;
  spinX: number;
  spinY: number;
  speedFactor: number;
  at: number;
}

/** Mira ao vivo do jogador da vez (Versão 2.48): ângulo, força e
 * posição da branca, para o adversário ver o taco mirando na mesa.
 * Viaja sem mexer na versão da sessão (é presença, não jogada). */
export interface LiveAim {
  seat: LiveSeat;
  angle: number;
  power: number;
  cueX: number;
  cueZ: number;
  at: number;
}

/** Tacada em andamento (Versão 2.48): o taco já foi solto e a física
 * está rolando no aparelho de quem tacou. Enquanto ela existir, o
 * relógio do turno PARA (o prazo é para mirar) e o adversário já
 * pode assistir à tacada em tempo real, em vez de esperar o envio
 * do resultado depois das bolas pararem. */
export interface LiveShotInFlight {
  seat: LiveSeat;
  angle: number;
  power: number;
  spinX: number;
  spinY: number;
  speedFactor: number;
  at: number;
}

/** Aposta e série de revanches da partida (Versão 2.48). `base` é a
 * aposta do jogo 1; `amount` é a aposta do jogo atual (dobra a cada
 * revanche); `game` é 1, 2 ou 3. `offer` é o pedido de revanche
 * aguardando aceite (some quando aceito, recusado ou expirado). */
export interface LiveWager {
  base: number;
  amount: number;
  game: number;
  offer: { bySeat: LiveSeat; expiresAt: number } | null;
  /** G7 (v3.0): aposta RESERVADA (escrow) — os dois já foram
   * debitados na criação da sessão e o vencedor recebe o pote
   * (2x amount) na liquidação. Sessões antigas sem o campo liquidam
   * pelo caminho legado (perdedor paga min(saldo, aposta)). */
  escrow?: boolean;
  /** Id único da reserva, chave de idempotência do ledger. */
  escrowId?: string;
}

/** Estado autoritativo da sessão, guardado como JSON na tabela
 * live_sessions. `groups` e `pottedBy` são indexados por SEAT (0 =
 * playerA, 1 = playerB); o cliente mapeia o seu seat para o índice 0
 * do motor local. */
export interface LiveState {
  balls: LiveBallState[];
  groups: [LiveGroup, LiveGroup];
  pottedBy: [number[], number[]];
  turnSeat: LiveSeat;
  ballInHandSeat: LiveSeat | null;
  winnerSeat: LiveSeat | null;
  winReason: string;
  foulMessage: string;
  lastShot: LiveLastShot | null;
  shotCount: number;
  message: string;
  /** Mira ao vivo do jogador da vez (Versão 2.48) — null quando
   * ninguém está mirando. */
  aim: LiveAim | null;
  /** Tacada em andamento (Versão 2.48) — null fora da física. */
  shotInFlight: LiveShotInFlight | null;
  /** Último envio de mira aceito (epoch ms, para o throttle). */
  lastAimAt: number;
  /** Aposta e série de revanches (Versão 2.48) — null em partidas
   * sem aposta (nunca acontece no ao vivo: toda partida online tem). */
  wager: LiveWager | null;
  /** Partida de torneio (Versão 2.48): o torneio e a fase que esta
   * sessão decide — null em partida online comum. Partida de torneio
   * não tem aposta (o prêmio é o do evento) e o resultado alimenta a
   * prova de torneio no histórico (quarters/semis/final). */
  tournament: { id: number; stage: "quarters" | "semis" | "final" } | null;
  /** Último poll (heartbeat) de cada seat, epoch ms. */
  lastSeen: [number, number];
  /** Quando cada seat saiu da partida (epoch ms, 0 = presente). */
  leftAt: [number, number];
  /** A liquidação (moedas/XP/histórico dos dois) já foi aplicada? */
  settled?: boolean;
  /** Resumo de recompensas por profileId, depois de liquidado. */
  settledRewards?: Record<
    string,
    {
      coinsEarned: number;
      gemsEarned: number;
      xpEarned: number;
      newLevel: number;
      leveledUp: boolean;
      unlocked: string[];
      /** Aposta líquida da partida: +valor para o vencedor, -valor
       * para o perdedor, 0 sem aposta (Versão 2.48). */
      wager: number;
      /** v3.2: drop de fragmentos do vencedor (null sem drop). */
      fragment?: {
        cueId: string;
        amount: number;
        progress: number;
        required: number;
        convertedCoins: number;
        owned: boolean;
        canForge: boolean;
      } | null;
    }
  >;
  /** v3.2: Renascimento da Fênix já usado por seat (1x por partida). */
  fenixUsed?: [boolean, boolean];
}

export type LiveStatus = "waiting" | "playing" | "finished" | "abandoned";

/** Chave do par, igual nos dois sentidos — a sessão de A×B é a mesma
 * que a de B×A. */
export function livePairKey(a: number, b: number, mode: LiveMode): string {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  return `${lo}:${hi}:${mode}`;
}

/** Dificuldade do registro da partida, pela mesma regra do cliente
 * (nível do oponente: ≤8 fácil, ≤14 médio, acima difícil). */
export function difficultyForLevel(level: number): "facil" | "medio" | "dificil" {
  return level <= 8 ? "facil" : level <= 14 ? "medio" : "dificil";
}

function ballGroup(n: number): "solids" | "stripes" | null {
  if (n >= 1 && n <= 7) return "solids";
  if (n >= 9 && n <= 15) return "stripes";
  return null;
}

// ------------------------------------------------------------------- rack --
// Rack determinístico — o MESMO para os dois aparelhos, porque o rack
// do cliente embaralha (Math.random). Geometria copiada do motor:
// footX = PLAY_W/4, gap = BALL_R*2 + 0.0012, rowDx = gap * 0.87.
// 8 Ball: 8 no centro, cantos traseiros um liso (1) e um listrado
// (9), o resto em ordem fixa. 9 Ball: losango 1-2-3-2-1, 9 no centro.

const FOOT_X = LIVE_PLAY_W / 4;
const GAP = LIVE_BALL_R * 2 + 0.0012;
const ROW_DX = GAP * 0.87;

export function buildRack(mode: LiveMode): LiveBallState[] {
  const balls: LiveBallState[] = [];
  if (mode === "8ball") {
    // slots em ordem de linha (ápice primeiro): 15 posições.
    const slots: number[] = new Array(15).fill(0);
    slots[4] = 8; // centro do triângulo
    slots[10] = 1; // canto traseiro: liso
    slots[14] = 9; // canto traseiro: listrado
    const rest = [2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15];
    for (let i = 0; i < 15; i++) {
      if (slots[i] === 0) slots[i] = rest.shift()!;
    }
    let idx = 0;
    for (let row = 0; row < 5; row++) {
      for (let j = 0; j <= row; j++) {
        const n = slots[idx++]!;
        balls.push({ n, x: FOOT_X + row * ROW_DX, z: (j - row / 2) * GAP, active: true });
      }
    }
  } else {
    const slots = [1, 2, 3, 4, 9, 5, 6, 7, 8];
    const rows = [1, 2, 3, 2, 1];
    let idx = 0;
    for (let row = 0; row < 5; row++) {
      const count = rows[row]!;
      for (let j = 0; j < count; j++) {
        const n = slots[idx++]!;
        balls.push({ n, x: FOOT_X + row * ROW_DX, z: (j - (count - 1) / 2) * GAP, active: true });
      }
    }
    for (let n = 10; n <= 15; n++) balls.push({ n, x: 0, z: 0, active: false });
  }
  balls.push({ n: 0, x: -FOOT_X, z: 0, active: true });
  balls.sort((a, b) => a.n - b.n);
  return balls;
}

export function initialLiveState(
  mode: LiveMode,
  breakerSeat: LiveSeat,
  now: number,
  wager?: { base: number; amount: number; game: number; escrow?: boolean; escrowId?: string },
  tournament?: { id: number; stage: "quarters" | "semis" | "final" },
): LiveState {
  return {
    balls: buildRack(mode),
    groups: [null, null],
    pottedBy: [[], []],
    turnSeat: breakerSeat,
    // a saída começa com bola na mão, como no jogo local
    ballInHandSeat: breakerSeat,
    winnerSeat: null,
    winReason: "",
    foulMessage: "",
    lastShot: null,
    shotCount: 0,
    message: "Posicione a bola branca para a saída",
    aim: null,
    shotInFlight: null,
    lastAimAt: 0,
    wager: wager ? { ...wager, offer: null } : null,
    tournament: tournament ?? null,
    lastSeen: [now, now],
    leftAt: [0, 0],
  };
}

// --------------------------------------------------------------- validação --

export interface LiveValidation {
  ok: boolean;
  /** Código curto para o log (ex.: turno_errado, bola_teleportada). */
  code: string;
  reason: string;
}

function fail(code: string, reason: string): LiveValidation {
  return { ok: false, code, reason };
}

/** Valida a tacada e o resultado que o atirador reportou, contra o
 * estado anterior. Não confia em nada do cliente: turno, timer,
 * parâmetros AntiXit e a mesa final inteira são conferidos. */
export function validateLiveShot(
  prev: LiveState,
  _seat: LiveSeat,
  params: LiveShotParams,
  result: LiveShotResult,
  _mode: LiveMode,
): LiveValidation {
  // 1) Parâmetros da tacada (AntiXit evaluateShot). O ângulo já é
  // normalizado dentro de evaluateShot (Versão 2.48) e o teto de
  // efeito é o do jogo ao vivo (1,85 — Chama Tripla trava em 1,8).
  const v = evaluateShot(
    {
      angle: params.angle,
      power: params.power,
      spinX: params.spinX,
      spinY: params.spinY,
    },
    { maxSpin: 1.85 },
  );
  if (!v.ok) {
    return fail("tacada_invalida", `Parâmetros impossíveis para o motor do jogo: ${v.reasons.join(", ")}.`);
  }
  if (!Number.isFinite(params.speedFactor) || params.speedFactor <= 0 || params.speedFactor > LIVE_MAX_SPEED_FACTOR) {
    return fail("tacada_invalida", "Multiplicador de velocidade fora do intervalo.");
  }
  // 2) A lista de bolas tem que cobrir as 16 bolas, uma vez cada.
  if (!Array.isArray(result.balls) || result.balls.length !== 16) {
    return fail("mesa_incompleta", "O resultado tem que trazer as 16 bolas da mesa.");
  }
  const seen = new Set<number>();
  for (const b of result.balls) {
    if (!Number.isInteger(b.n) || b.n < 0 || b.n > 15 || seen.has(b.n)) {
      return fail("mesa_incompleta", "Lista de bolas inválida (número repetido ou fora de 0–15).");
    }
    seen.add(b.n);
    if (!Number.isFinite(b.x) || !Number.isFinite(b.z) || typeof b.active !== "boolean") {
      return fail("mesa_incompleta", "Posição de bola inválida.");
    }
  }
  const before = new Map(prev.balls.map((b) => [b.n, b]));
  const after = new Map(result.balls.map((b) => [b.n, b]));
  // 3) Conservação: nenhuma bola some, nenhuma ressuscita, nenhuma
  // bola nova aparece. Só o servidor recoloca bola (respot) — o
  // cliente nunca pode trazer uma bola de volta.
  for (const [n, b] of before) {
    const a = after.get(n)!;
    if (!b.active && a.active) {
      return fail("bola_ressuscitada", `A bola ${n} estava fora da mesa e voltou sem recolocação do servidor.`);
    }
  }
  // 4) Posições dentro da mesa (com folga de 12 cm além da tabela,
  // para bolas paradas na boca da caçapa) e sem sobreposição.
  const boundX = LIVE_PLAY_W / 2 + 0.12;
  const boundZ = LIVE_PLAY_H / 2 + 0.12;
  const actives = result.balls.filter((b) => b.active);
  for (const b of actives) {
    if (Math.abs(b.x) > boundX || Math.abs(b.z) > boundZ) {
      return fail("bola_teleportada", `A bola ${b.n} terminou fora da mesa.`);
    }
  }
  const minDist = LIVE_BALL_R * 2 * 0.95;
  for (let i = 0; i < actives.length; i++) {
    for (let j = i + 1; j < actives.length; j++) {
      const a = actives[i]!;
      const b = actives[j]!;
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      if (dx * dx + dz * dz < minDist * minDist) {
        return fail("bolas_sobrepostas", `As bolas ${a.n} e ${b.n} terminaram sobrepostas.`);
      }
    }
  }
  // 5) A lista de caídas tem que ser EXATAMENTE o diff da mesa: toda
  // bola que estava ativa e agora está inativa, e nada além disso.
  // É isso que impede inventar encaçapadas: a lista de eventos tem
  // que concordar com a mesa. A branca NÃO entra aqui: ela é
  // rastreada à parte por cuePotted (passo 6) e o schema nem aceita
  // 0 na lista — sem esse filtro, toda falta de branca seria
  // recusada como "não conferem".
  const downed = new Set<number>();
  for (const [n, b] of before) {
    if (n !== 0 && b.active && !after.get(n)!.active) downed.add(n);
  }
  const potted = result.potted ?? [];
  if (!Array.isArray(potted)) return fail("mesa_incompleta", "Lista de bolas encaçapadas inválida.");
  const pottedSet = new Set(potted);
  if (pottedSet.size !== potted.length) {
    return fail("mesa_incompleta", "A mesma bola aparece duas vezes na lista de caídas.");
  }
  if (pottedSet.size !== downed.size || ![...pottedSet].every((n) => downed.has(n))) {
    return fail(
      "caidas_nao_conferem",
      "As bolas encaçapadas não conferem com a mesa: alguma bola sumiu sem cair, ou foi dada como caída sem sair da mesa.",
    );
  }
  // 6) A branca: caída ⟺ cuePotted. E a branca tem que estar na mesa
  // se não caiu.
  const cueBefore = before.get(0)!;
  const cueAfter = after.get(0)!;
  if (!cueBefore.active) {
    return fail("mesa_incompleta", "A bola branca não estava na mesa antes da tacada.");
  }
  if (result.cuePotted !== !cueAfter.active) {
    return fail("caidas_nao_conferem", "A branca foi dada como caída mas continua na mesa (ou o contrário).");
  }
  // 7) Contagem absurda: 6+ bolas numa tacada só não acontece.
  if (potted.length > LIVE_MAX_POTTED_PER_SHOT) {
    return fail("bolas_demais", `${potted.length} bolas numa só tacada é impossível.`);
  }
  // 8a) v4.9: anyHit e firstHit têm que concordar — anyHit=false com
  // firstHit preenchido apagava a falta de primeiro toque ilegal, e
  // anyHit=true com firstHit=null apagava a falta de "nenhuma bola
  // tocada"/tabela. O motor honesto sempre manda os dois coerentes.
  if (result.anyHit !== (result.firstHit !== null)) {
    return fail("primeiro_toque_invalido", "anyHit não confere com a primeira bola tocada.");
  }
  // 8) firstHit tem que ser uma bola que estava na mesa (e não a branca).
  if (result.firstHit !== null) {
    if (!Number.isInteger(result.firstHit) || result.firstHit < 1 || result.firstHit > 15) {
      return fail("primeiro_toque_invalido", "Primeira bola tocada inválida.");
    }
    if (!before.get(result.firstHit)?.active) {
      return fail("primeiro_toque_invalido", "A primeira bola tocada não estava na mesa.");
    }
  }
  // 9) A branca TEM que ter se movido (Versão 2.47, C3). O motor dá à
  // branca velocidade mínima de 0,25 m/s (v3.0; era 0,9) mesmo com
  // força perto de zero — nenhuma tacada de verdade deixa a branca
  // EXATAMENTE onde estava (o limiar aqui é 5 mm, bem abaixo do que
  // 0,25 m/s rola, então toque suave honesto nunca cai nisto). A única
  // exceção é a branca colada na bola do primeiro toque (distância
  // menor que 12 cm): nela a branca pode parar no ato do contato,
  // depois de andar milímetros. Branca parada + alguma bola mexida
  // (ou caída) sem toque é teleporte, não tacada.
  if (!result.cuePotted && cueBefore.active && cueAfter.active) {
    const cueDx = cueAfter.x - cueBefore.x;
    const cueDz = cueAfter.z - cueBefore.z;
    const cueMoved = Math.sqrt(cueDx * cueDx + cueDz * cueDz);
    if (cueMoved < 0.005) {
      const first = result.firstHit !== null ? before.get(result.firstHit) : undefined;
      const touchingFirst =
        first !== undefined &&
        Math.hypot(first.x - cueBefore.x, first.z - cueBefore.z) < 0.12;
      const somethingMoved = result.balls.some((b) => {
        if (b.n === 0) return false;
        const prevB = before.get(b.n)!;
        if (!prevB.active) return false;
        return Math.hypot(b.x - prevB.x, b.z - prevB.z) > 0.01 || !b.active;
      });
      if (!touchingFirst && (somethingMoved || potted.length > 0)) {
        return fail(
          "tacada_sem_movimento",
          "A bola branca não se moveu, mas outra bola mudou de lugar — nenhuma tacada de verdade faz isso.",
        );
      }
    }
  }
  // 10) Bola que aparece na boca da caçapa sem ninguém ter encostado
  // nela (Versão 2.47, C3). Uma bola só chega a menos de 15 cm da boca
  // de uma caçapa depois de ser tocada: pela branca, ou por outra bola
  // que se moveu e passou perto dela (na posição de partida ou de
  // chegada). Se ela andou mais de 40 cm, não estava perto de nenhuma
  // caçapa antes, não foi a primeira tocada e nenhuma bola que se
  // moveu passou a menos de 25 cm dela, ela foi teleportada.
  // Centros reais das caçapas do motor do cliente (v2.82: 0,030
  // para fora da área jogável) — cliente e servidor concordam sobre
  // onde fica a boca de cada caçapa.
  const pockets: Array<{ x: number; z: number }> = [
    { x: -LIVE_PLAY_W / 2 - 0.03, z: -LIVE_PLAY_H / 2 - 0.03 },
    { x: LIVE_PLAY_W / 2 + 0.03, z: -LIVE_PLAY_H / 2 - 0.03 },
    { x: -LIVE_PLAY_W / 2 - 0.03, z: LIVE_PLAY_H / 2 + 0.03 },
    { x: LIVE_PLAY_W / 2 + 0.03, z: LIVE_PLAY_H / 2 + 0.03 },
    { x: 0, z: -LIVE_PLAY_H / 2 - 0.03 },
    { x: 0, z: LIVE_PLAY_H / 2 + 0.03 },
  ];
  const distToPocket = (x: number, z: number): number =>
    Math.min(...pockets.map((p) => Math.hypot(x - p.x, z - p.z)));
  const movedBalls = result.balls.filter((b) => {
    const prevB = before.get(b.n)!;
    return (
      prevB.active &&
      b.active &&
      Math.hypot(b.x - prevB.x, b.z - prevB.z) > 0.01
    );
  });
  for (const b of result.balls) {
    if (b.n === 0 || !b.active) continue;
    const prevB = before.get(b.n)!;
    if (!prevB.active) continue;
    const moved = Math.hypot(b.x - prevB.x, b.z - prevB.z);
    if (moved <= 0.4) continue;
    if (distToPocket(b.x, b.z) >= 0.15) continue;
    if (distToPocket(prevB.x, prevB.z) <= 0.4) continue;
    if (result.firstHit === b.n) continue;
    const touched = movedBalls.some(
      (m) =>
        m.n !== b.n &&
        (Math.hypot(m.x - prevB.x, m.z - prevB.z) < 0.25 ||
          Math.hypot(
            before.get(m.n)!.x - prevB.x,
            before.get(m.n)!.z - prevB.z,
          ) < 0.25),
    );
    if (!touched) {
      return fail(
        "bola_teleportada",
        `A bola ${b.n} apareceu na boca da caçapa sem que nenhuma bola tivesse encostado nela.`,
      );
    }
  }
  return { ok: true, code: "", reason: "" };
}

// ------------------------------------------------------------------ regras --

function remainingFor(state: LiveState, seat: LiveSeat): number {
  const g = state.groups[seat];
  if (!g) return 7;
  let count = 0;
  for (const b of state.balls) {
    if (b.active && ballGroup(b.n) === g) count++;
  }
  return count;
}

function posFree(balls: LiveBallState[], x: number, z: number): boolean {
  if (Math.abs(x) > LIVE_PLAY_W / 2 - LIVE_BALL_R || Math.abs(z) > LIVE_PLAY_H / 2 - LIVE_BALL_R) return false;
  for (const b of balls) {
    if (b.active && b.n !== 0) {
      const dx = b.x - x;
      const dz = b.z - z;
      if (dx * dx + dz * dz < (LIVE_BALL_R * 2 + 0.004) ** 2) return false;
    }
  }
  return true;
}

/** Recoloca a bola perto do foot spot, como o motor do cliente
 * (v3.0: procura em grade ao redor do ponto, do mais perto para o
 * mais longe — nunca sobreposta, mesmo com a fileira ocupada). */
function respotBall(state: LiveState, n: number): void {
  const occupied = state.balls.filter((b) => b.n !== n);
  let spot: { x: number; z: number } | null = posFree(occupied, FOOT_X, 0)
    ? { x: FOOT_X, z: 0 }
    : null;
  if (!spot) {
    const step = LIVE_BALL_R;
    const candidates: Array<{ x: number; z: number; d: number }> = [];
    for (let x = -LIVE_PLAY_W / 2 + LIVE_BALL_R; x <= LIVE_PLAY_W / 2 - LIVE_BALL_R + 1e-9; x += step) {
      for (let z = -LIVE_PLAY_H / 2 + LIVE_BALL_R; z <= LIVE_PLAY_H / 2 - LIVE_BALL_R + 1e-9; z += step) {
        candidates.push({ x, z, d: (x - FOOT_X) ** 2 + z ** 2 });
      }
    }
    candidates.sort((a, b) => a.d - b.d);
    for (const c of candidates) {
      if (posFree(occupied, c.x, c.z)) { spot = { x: c.x, z: c.z }; break; }
    }
  }
  const b = state.balls.find((bb) => bb.n === n);
  if (b) {
    b.x = spot?.x ?? 0;
    b.z = spot?.z ?? 0;
    b.active = true;
  }
  for (const arr of state.pottedBy) {
    const i = arr.indexOf(n);
    if (i >= 0) arr.splice(i, 1);
  }
}

function cloneState(s: LiveState): LiveState {
  return JSON.parse(JSON.stringify(s)) as LiveState;
}

/** Resolve a tacada já validada, espelhando resolve8/resolve9 do
 * motor do cliente. Devolve o NOVO estado (não muta o anterior).
 * O prazo do próximo turno é calculado pelo chamador
 * (nextTurnDeadline) e guardado na coluna turn_deadline_ms. */
export function resolveLiveShot(
  prev: LiveState,
  seat: LiveSeat,
  result: LiveShotResult,
  mode: LiveMode,
  opts?: { fenixArmed?: boolean },
): LiveState {
  const state = cloneState(prev);
  const other: LiveSeat = seat === 0 ? 1 : 0;
  const isBreak = prev.shotCount === 0;
  state.balls = result.balls.map((b) => ({ ...b }));
  state.lastShot = null; // preenchido pelo chamador, com os parâmetros
  state.shotCount = prev.shotCount + 1;
  state.foulMessage = "";
  state.ballInHandSeat = null;
  // a tacada resolveu: a mira e o voo terminam junto com ela
  state.aim = null;
  state.shotInFlight = null;

  // Crédito das bolas: as que caíram AGORA (diff da mesa). Com os
  // grupos definidos, a bola do adversário NÃO pontua para quem
  // tacou — ela some do jogo (ajuda o dono) mas não entra na lista
  // de ninguém. Em mesa aberta, toda caída é de quem tacou.
  const newlyDowned: number[] = [];
  for (const b of prev.balls) {
    if (b.active && b.n >= 1) {
      const after = state.balls.find((bb) => bb.n === b.n)!;
      if (!after.active) newlyDowned.push(b.n);
    }
  }
  for (const n of newlyDowned) {
    if (mode === "8ball" && n !== 8) {
      const g = state.groups[seat];
      if (g && ballGroup(n) !== g) continue;
    }
    state.pottedBy[seat].push(n);
  }

  const potted = [...new Set(result.potted)]; // v2.70: sem duplicata na contagem da faixa
  const potted8 = potted.includes(8);
  const potted9 = potted.includes(9);

  if (mode === "8ball") {
    // v4.9: grupo limpo é o de ANTES da tacada (prev) — última bola
    // do grupo + 8 na mesma tacada é derrota, não vitória. Espelho
    // de clearedBeforeShot no motor do cliente.
    const clearedBeforeShot =
      (prev.groups[seat] !== null && remainingFor(prev, seat) === 0) ||
      !prev.balls.some((b) => b.active && b.n !== 0 && b.n !== 8);
    let foul: string | null = null;
    if (result.cuePotted) foul = "Falta: a bola branca caiu na caçapa";
    else if (!result.anyHit) foul = "Falta: nenhuma bola foi tocada";
    else if (result.firstHit !== null) {
      const fg = ballGroup(result.firstHit);
      const myGroup = state.groups[seat];
      if (myGroup && fg !== myGroup) {
        if (!(result.firstHit === 8 && clearedBeforeShot)) {
          foul = "Falta: acertou primeiro a bola do adversário";
        }
      } else if (!myGroup && result.firstHit === 8) {
        // v3.0 mesa aberta: a 8 não é de ninguém — acertar ela
        // primeiro é falta, salvo se só ela restar antes da tacada
        // (v4.9, igual ao local)
        if (!clearedBeforeShot) foul = "Falta: acertou primeiro a bola 8 na mesa aberta";
      }
    }
    // v3.0 falta de tabela (igual ao local): tocou, nada caiu e
    // nenhuma bola tocou tabela depois do toque = falta. Saída é exceção.
    if (!foul && !isBreak && result.anyHit && !result.cuePotted && potted.length === 0 && !result.railAfterHit) {
      foul = "Falta: nenhuma bola tocou a tabela depois do toque";
    }

    const ownPotted = potted.filter((n) => {
      if (n === 8) return false;
      if (!state.groups[seat]) return true;
      return ballGroup(n) === state.groups[seat];
    });

    if (potted8 && isBreak) {
      // v3.0 regra padrão (igual ao local): 8 na saída NÃO vence nem
      // perde — volta para a mesa. Com falta, bola na mão do
      // adversário; sem falta, continua só se outra bola caiu.
      respotBall(state, 8);
      if (foul) {
        state.turnSeat = other;
        state.ballInHandSeat = other;
        state.foulMessage = foul;
        state.message = "Bola 8 na saída volta para a mesa — e houve falta";
      } else if (ownPotted.length > 0) {
        state.turnSeat = seat;
        state.message = "Bola 8 na saída volta para a mesa — joga de novo";
      } else {
        state.turnSeat = other;
        state.message = "Bola 8 na saída volta para a mesa";
      }
      return state;
    }

    if (potted8) {
      const cleared = clearedBeforeShot; // v4.9: antes da tacada
      // v3.2 Renascimento da Fênix: 8 antes da hora (ou 8 + branca)
      // com a habilidade armada e ainda não usada — a 8 volta para a
      // mesa, falta com bola na mão do adversário, 1x por partida.
      // Quem valida o taco equipado é actions.ts (fenixArmed).
      const fenixUsed = state.fenixUsed ?? [false, false];
      if (opts?.fenixArmed && !fenixUsed[seat] && !(cleared && !foul)) {
        fenixUsed[seat] = true;
        state.fenixUsed = fenixUsed;
        respotBall(state, 8);
        state.turnSeat = other;
        state.ballInHandSeat = other;
        state.foulMessage = "Renascimento da Fênix: a bola 8 voltou para a mesa!";
        state.message = state.foulMessage;
        return state;
      }
      if (cleared && !foul) {
        state.winnerSeat = seat;
        state.winReason = "Encaçapou a bola 8 e venceu a partida!";
      } else if (cleared && result.cuePotted) {
        state.winnerSeat = other;
        state.winReason = "Caiu no 8 e na branca ao mesmo tempo — derrota.";
      } else {
        state.winnerSeat = other;
        state.winReason = "A bola 8 caiu antes da hora — derrota.";
      }
      state.message = state.winReason;
      return state;
    }

    // v3.0 grupos pela regra padrão (WPA, igual ao local): mesa
    // ABERTA depois da saída — bola na quebra não define grupo e
    // tacada com falta também não. Define na primeira bola
    // encaçapada fora da saída, sem falta; as já caídas contam para
    // o DONO do grupo (placar redistribuído).
    if (!state.groups[seat] && !isBreak && !foul) {
      const first = potted.find((n) => n !== 8);
      if (first !== undefined) {
        const g = ballGroup(first)!;
        state.groups[seat] = g;
        state.groups[other] = g === "solids" ? "stripes" : "solids";
        const downed = state.balls.filter((b) => b.n >= 1 && !b.active).map((b) => b.n);
        state.pottedBy = [
          downed.filter((n) => ballGroup(n) === state.groups[0]),
          downed.filter((n) => ballGroup(n) === state.groups[1]),
        ];
      }
    }

    const keepTurn = !foul && ownPotted.length > 0;
    if (foul) {
      state.turnSeat = other;
      state.ballInHandSeat = other;
      state.foulMessage = foul;
      state.message = foul;
      return state;
    }
    if (keepTurn) {
      state.turnSeat = seat;
      state.message =
        ownPotted.length > 1 ? `Mandou bem! ${ownPotted.length} bolas — joga de novo` : "Bola encaçapada — joga de novo";
    } else {
      state.turnSeat = other;
      state.message = potted.length > 0 ? "Bola do adversário caiu" : "Nada caiu";
    }
    return state;
  }

  // 9 Ball
  const lowestBefore = (() => {
    let best: number | null = null;
    for (const b of prev.balls) {
      if (b.active && b.n >= 1 && (best === null || b.n < best)) best = b.n;
    }
    return best;
  })();
  let foul9: string | null = null;
  if (result.cuePotted) foul9 = "Falta: a bola branca caiu na caçapa";
  else if (!result.anyHit) foul9 = "Falta: nenhuma bola foi tocada";
  else if (lowestBefore !== null && result.firstHit !== lowestBefore) {
    foul9 = `Falta: a primeira bola tinha que ser a ${lowestBefore}`;
  }
  // v3.0 falta de tabela também no 9 Ball online (saída é exceção)
  if (!foul9 && !isBreak && result.anyHit && !result.cuePotted && potted.length === 0 && !result.railAfterHit) {
    foul9 = "Falta: nenhuma bola tocou a tabela depois do toque";
  }
  if (potted9) {
    if (!foul9) {
      state.winnerSeat = seat;
      state.winReason = "Encaçapou a bola 9 e venceu a partida!";
      state.message = state.winReason;
      return state;
    }
    respotBall(state, 9);
  }
  if (foul9) {
    state.turnSeat = other;
    state.ballInHandSeat = other;
    state.foulMessage = foul9;
    state.message = foul9;
    return state;
  }
  if (potted.length > 0) {
    state.turnSeat = seat;
    state.message = "Bola encaçapada — joga de novo";
  } else {
    state.turnSeat = other;
    state.message = "Nada caiu";
  }
  return state;
}

/** Aplica a falta por tempo esgotado: o turno passa com bola na mão
 * para o adversário. Só vale quando o prazo estourou de verdade. */
export function applyTimeoutFoul(prev: LiveState): LiveState {
  const state = cloneState(prev);
  const other: LiveSeat = state.turnSeat === 0 ? 1 : 0;
  state.turnSeat = other;
  state.ballInHandSeat = other;
  state.foulMessage = "Tempo esgotado! Falta.";
  state.message = state.foulMessage;
  state.aim = null;
  state.shotInFlight = null;
  return state;
}

/** Prazo da tacada atual (epoch ms). Guardado fora do JSON, na
 * coluna turn_deadline_ms da sessão. */
export function nextTurnDeadline(now: number): number {
  return now + LIVE_TURN_MS;
}

/** Bola na mão: a posição pedida é válida? Dentro da mesa e sem
 * tocar nenhuma outra bola ativa (a branca é reposicionada, então
 * não conta). */
export function isPlacementFree(state: LiveState, x: number, z: number): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  // v3.0 cozinha da saída (igual ao local): na quebra (shotCount 0) o
  // centro da branca fica atrás da linha da cabeça, x <= -0,6. Bola
  // na mão por falta continua em qualquer lugar livre.
  if (state.shotCount === 0 && x > LIVE_HEAD_STRING_X) return false;
  if (Math.abs(x) > LIVE_PLAY_W / 2 - LIVE_BALL_R) return false;
  if (Math.abs(z) > LIVE_PLAY_H / 2 - LIVE_BALL_R) return false;
  const minD = LIVE_BALL_R * 2 + 0.004;
  for (const b of state.balls) {
    if (!b.active || b.n === 0) continue;
    const dx = b.x - x;
    const dz = b.z - z;
    if (dx * dx + dz * dz < minD * minD) return false;
  }
  return true;
}
