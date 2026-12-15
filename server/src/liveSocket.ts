// GG Bilhar — WebSocket da partida ao vivo (v2.81).
//
// Antes: a mira do adversário viajava por HTTP — liveAim a cada
// ~180 ms de um lado e long-poll getLiveSession acordando a cada mira
// do outro (~16 requisições/s por partida, cada uma com autenticação
// e consultas ao banco). Agora a partida abre UMA conexão WebSocket:
// - a mira entra por mensagem pequena e é empurrada na hora para o
//   adversário (sem ler o banco, sem re-render);
// - tacada/turno/bola na mão/fim/revanche são empurrados pelo
//   servidor quando o estado muda (onLiveSessionChange);
// - o prazo do turno (45 s) ganha um temporizador no servidor: mesmo
//   com os dois jogadores parados, a falta por tempo é aplicada e
//   empurrada na hora (antes quem fazia isso era o long-poll);
// - presença/banimento são revalidados a cada 20 s pela MESMA ação
//   getLiveSession do HTTP — nenhuma regra nova, nenhum atalho.
//
// Segurança: a primeira mensagem autentica com profileId +
// sessionToken (o token nunca vai na URL) e a sessão assinada é a
// sessão ativa DAQUELE perfil (getLiveSession) — jogador fora da
// partida não assina nada e não recebe dado de outra mesa. Mira pelo
// socket passa pela MESMA ação liveAim do HTTP (turno, bola na mão,
// tacada em voo, limites). Anti-flood: mira no máximo 20/s por
// conexão (excesso descartado), teto de mensagens/s com fechamento,
// payload máximo no Bun.serve. Se o socket cair, o cliente volta
// sozinho ao long-poll HTTP (fallback intacto).

import type { ServerWebSocket } from "bun";
import type { ActionDefinition, Ctx } from "@hatch/space-sdk";
import { Actions, getLiveAimMemory, onLiveSessionChange, setLiveAimFromSocket } from "./actions";

export type LiveSocketData = {
  profileId: number;
  sessionToken: string;
  sessionId: number;
  seat: number;
  authed: boolean;
  aimTimes: number[];
  msgTimes: number[];
  badMsgs: number;
  lastSig: string;
  heartbeat: ReturnType<typeof setInterval> | null;
  authTimer: ReturnType<typeof setTimeout> | null;
  // v4.9: auth em andamento — segunda mensagem de auth concorrente
  // não autentica de novo (vazava um heartbeat por auth duplicada)
  authenticating: boolean;
};

export function newLiveSocketData(): LiveSocketData {
  return {
    profileId: 0,
    sessionToken: "",
    sessionId: 0,
    seat: -1,
    authed: false,
    aimTimes: [],
    msgTimes: [],
    badMsgs: 0,
    lastSig: "",
    heartbeat: null,
    authTimer: null,
    authenticating: false,
  };
}

const AIM_MAX_PER_SEC = 20;
const MSG_MAX_PER_SEC = 60;
const HEARTBEAT_MS = 20_000;
const AUTH_TIMEOUT_MS = 5_000;
const META_TTL_MS = 10 * 60_000;

type SessionView = {
  sessionId: number;
  version: number;
  status: string;
  mySeat: number;
  turnSeat: number;
  ballInHandSeat: number | null;
  winnerSeat: number | null;
  turnDeadlineMs: number;
  shotInFlight: { at: number } | null;
  wager: { offerBySeat: number | null; offerExpiresAt: number } | null;
  [k: string]: unknown;
};

function viewSignature(s: SessionView): string {
  return [
    s.sessionId,
    s.version,
    s.status,
    s.turnSeat,
    s.ballInHandSeat ?? "-",
    s.winnerSeat ?? "-",
    s.turnDeadlineMs,
    s.shotInFlight?.at ?? "-",
    s.wager?.offerBySeat ?? "-",
    s.wager?.offerExpiresAt ?? "-",
  ].join("|");
}

export class LiveSocketHub {
  private bySession = new Map<number, Set<ServerWebSocket<LiveSocketData>>>();
  private deadlineTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private pushing = new Set<number>();
  private pushPending = new Set<number>();
  // estado mínimo da sessão em memória (atualizado a cada visão
  // lida) para validar a mira sem tocar no banco
  private meta = new Map<
    number,
    {
      status: string;
      turnSeat: number;
      ballInHandSeat: number | null;
      shotInFlight: boolean;
      at: number;
    }
  >();

  private noteMeta(session: SessionView): void {
    // v4.9: sessão encerrada não fica no meta (mira já é barrada pela
    // ausência) e entradas velhas expiram — o mapa não cresce para
    // sempre com uma entrada por partida já terminada.
    this.pruneMeta();
    if (session.status === "finished" || session.status === "abandoned") {
      this.meta.delete(session.sessionId);
      return;
    }
    this.meta.set(session.sessionId, {
      status: session.status,
      turnSeat: session.turnSeat,
      ballInHandSeat: session.ballInHandSeat,
      shotInFlight: session.shotInFlight !== null,
      at: Date.now(),
    });
  }

  private pruneMeta(now: number = Date.now()): void {
    for (const [id, entry] of this.meta) {
      if (now - entry.at >= META_TTL_MS && !this.bySession.has(id)) {
        this.meta.delete(id);
      }
    }
  }

  /** Limpa meta/timer de uma sessão sem nenhum socket ligado. */
  private cleanupSession(sessionId: number): void {
    if (this.bySession.has(sessionId)) return;
    this.meta.delete(sessionId);
    const timer = this.deadlineTimers.get(sessionId);
    if (timer) {
      clearTimeout(timer);
      this.deadlineTimers.delete(sessionId);
    }
  }

  constructor(private ctxFactory: (def: ActionDefinition) => Ctx) {
    onLiveSessionChange((sessionId, kind) => {
      if (kind === "aim") this.pushAim(sessionId);
      else void this.pushState(sessionId);
    });
  }

  private ctx(): Ctx {
    return this.ctxFactory(
      (Actions as Record<string, ActionDefinition>).getLiveSession as ActionDefinition,
    );
  }

  private async callAction(name: string, args: Record<string, unknown>): Promise<unknown> {
    const def = (Actions as Record<string, { handler: (c: Ctx, a: unknown) => Promise<unknown> }>)[name];
    if (!def) throw new Error(`ação desconhecida: ${name}`);
    return def.handler(this.ctx(), args);
  }

  private send(ws: ServerWebSocket<LiveSocketData>, payload: unknown): void {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // socket morrendo: o close limpa
    }
  }

  handleOpen(ws: ServerWebSocket<LiveSocketData>): void {
    ws.data.authTimer = setTimeout(() => {
      if (!ws.data.authed) ws.close(4401, "auth timeout");
    }, AUTH_TIMEOUT_MS);
  }

  async handleMessage(
    ws: ServerWebSocket<LiveSocketData>,
    raw: string | Buffer,
  ): Promise<void> {
    const now = Date.now();
    const d = ws.data;
    d.msgTimes = d.msgTimes.filter((t) => now - t < 1000);
    d.msgTimes.push(now);
    if (d.msgTimes.length > MSG_MAX_PER_SEC) {
      ws.close(4429, "flood");
      return;
    }
    let msg: Record<string, unknown>;
    try {
      msg = JSON.parse(typeof raw === "string" ? raw : raw.toString("utf8")) as Record<string, unknown>;
    } catch {
      if (++d.badMsgs >= 3) ws.close(4400, "bad message");
      return;
    }
    if (msg.type === "ping") {
      this.send(ws, { type: "pong", at: now });
      return;
    }
    if (!d.authed) {
      if (msg.type !== "auth") {
        ws.close(4401, "auth required");
        return;
      }
      // v4.9: auth duplicada concorrente é ignorada — só a primeira
      // autentica (e só ela cria o heartbeat da conexão)
      if (d.authenticating) return;
      d.authenticating = true;
      try {
        await this.authenticate(ws, msg);
      } finally {
        d.authenticating = false;
      }
      return;
    }
    if (msg.type === "auth") return; // já autenticado: ignora re-auth
    if (msg.type === "aim") {
      d.aimTimes = d.aimTimes.filter((t) => now - t < 1000);
      if (d.aimTimes.length >= AIM_MAX_PER_SEC) return; // excesso descartado
      d.aimTimes.push(now);
      const { angle, power, cueX, cueZ } = msg as Record<string, unknown>;
      if (![angle, power, cueX, cueZ].every((v) => typeof v === "number" && Number.isFinite(v))) return;
      // Caminho rápido: socket já autenticado + turno conferido no
      // estado em memória + limites físicos/throttle em
      // setLiveAimFromSocket. Zero consulta ao banco por mira.
      const meta = this.meta.get(d.sessionId);
      if (!meta || meta.status !== "playing" || meta.shotInFlight) return;
      if (meta.turnSeat !== d.seat && meta.ballInHandSeat !== d.seat) return;
      setLiveAimFromSocket(this.ctx(), d.sessionId, d.seat as 0 | 1, {
        angle: angle as number,
        power: power as number,
        cueX: cueX as number,
        cueZ: cueZ as number,
      });
      return;
    }
    if (++d.badMsgs >= 5) ws.close(4400, "bad message");
  }

  private async authenticate(
    ws: ServerWebSocket<LiveSocketData>,
    msg: Record<string, unknown>,
  ): Promise<void> {
    const profileId = msg.profileId;
    const sessionToken = msg.sessionToken;
    const sessionId = msg.sessionId;
    if (
      typeof profileId !== "number" ||
      !Number.isInteger(profileId) ||
      profileId <= 0 ||
      typeof sessionToken !== "string" ||
      sessionToken.length < 8 ||
      sessionToken.length > 128 ||
      typeof sessionId !== "number" ||
      !Number.isInteger(sessionId) ||
      sessionId <= 0
    ) {
      ws.close(4401, "auth invalid");
      return;
    }
    let session: SessionView | null;
    try {
      const res = (await this.callAction("getLiveSession", {
        profileId,
        sessionToken,
      })) as { session: SessionView | null };
      session = res.session;
    } catch {
      ws.close(4401, "auth invalid");
      return;
    }
    // Só assina a PRÓPRIA sessão ativa: id diferente (outra partida,
    // revanche já trocada, sessão encerrada) não entra.
    if (!session || session.sessionId !== sessionId) {
      ws.close(4404, "session not found");
      return;
    }
    const d = ws.data;
    d.profileId = profileId;
    d.sessionToken = sessionToken;
    d.sessionId = sessionId;
    d.seat = session.mySeat;
    d.authed = true;
    if (d.authTimer) clearTimeout(d.authTimer);
    this.join(ws, sessionId);
    this.noteMeta(session);
    d.lastSig = viewSignature(session);
    this.send(ws, { type: "session", session });
    this.scheduleDeadline(session);
    // um único heartbeat por conexão, sempre
    if (d.heartbeat) clearInterval(d.heartbeat);
    d.heartbeat = setInterval(() => void this.heartbeat(ws), HEARTBEAT_MS);
  }

  private join(ws: ServerWebSocket<LiveSocketData>, sessionId: number): void {
    let set = this.bySession.get(sessionId);
    if (!set) {
      set = new Set();
      this.bySession.set(sessionId, set);
    }
    set.add(ws);
  }

  private leave(ws: ServerWebSocket<LiveSocketData>): void {
    const sessionId = ws.data.sessionId;
    const set = this.bySession.get(sessionId);
    if (set) {
      set.delete(ws);
      if (set.size === 0) this.bySession.delete(sessionId);
    }
    if (sessionId > 0) this.cleanupSession(sessionId);
  }

  handleClose(ws: ServerWebSocket<LiveSocketData>): void {
    if (ws.data.authTimer) clearTimeout(ws.data.authTimer);
    ws.data.authTimer = null;
    if (ws.data.heartbeat) clearInterval(ws.data.heartbeat);
    ws.data.heartbeat = null;
    this.leave(ws);
  }

  /** Mira nova em memória: empurra só para o adversário, sem banco. */
  private pushAim(sessionId: number): void {
    const set = this.bySession.get(sessionId);
    if (!set || set.size === 0) return;
    const aim = getLiveAimMemory(this.ctx(), sessionId);
    for (const ws of [...set]) {
      if (aim && ws.data.seat === aim.seat) continue;
      this.send(ws, { type: "aim", aim, serverNowMs: Date.now() });
    }
  }

  /** Estado mudou: relê a visão de cada jogador e empurra se mudou. */
  async pushState(sessionId: number): Promise<void> {
    const set = this.bySession.get(sessionId);
    if (!set || set.size === 0) return;
    if (this.pushing.has(sessionId)) {
      // mudança durante um push em voo não pode se perder (era o fim
      // da partida que não chegava): agenda outra passada
      this.pushPending.add(sessionId);
      return;
    }
    this.pushing.add(sessionId);
    try {
      for (const ws of [...set]) {
        await this.refreshSocket(ws, true);
      }
    } finally {
      this.pushing.delete(sessionId);
      if (this.pushPending.delete(sessionId)) void this.pushState(sessionId);
    }
  }

  private async refreshSocket(
    ws: ServerWebSocket<LiveSocketData>,
    onlyIfChanged: boolean,
  ): Promise<void> {
    const d = ws.data;
    if (!d.authed) return;
    let session: SessionView | null;
    try {
      const res = (await this.callAction("getLiveSession", {
        profileId: d.profileId,
        sessionToken: d.sessionToken,
      })) as { session: SessionView | null };
      session = res.session;
    } catch {
      // sessão revogada/banido: fecha — o cliente cai para o HTTP,
      // que devolve o erro certo para a tela.
      ws.close(4401, "session invalid");
      return;
    }
    if (!session) return;
    this.noteMeta(session);
    if (session.sessionId !== d.sessionId) {
      // revanche aceita: a sessão nova substitui a antiga
      this.leave(ws);
      d.sessionId = session.sessionId;
      d.seat = session.mySeat;
      this.join(ws, d.sessionId);
      d.lastSig = viewSignature(session);
      this.send(ws, { type: "session", session });
      this.scheduleDeadline(session);
      return;
    }
    const sig = viewSignature(session);
    if (!onlyIfChanged || sig !== d.lastSig) {
      d.lastSig = sig;
      this.send(ws, { type: "session", session });
    }
    this.scheduleDeadline(session);
  }

  /** Prazo do turno / expiração da revanche: acorda na hora certa. */
  private scheduleDeadline(session: SessionView): void {
    const sessionId = session.sessionId;
    const prev = this.deadlineTimers.get(sessionId);
    if (prev) clearTimeout(prev);
    const now = Date.now();
    const candidates: number[] = [];
    if (session.status === "playing" && session.turnDeadlineMs > now) {
      candidates.push(session.turnDeadlineMs + 60);
    }
    const offerExpiresAt = session.wager?.offerExpiresAt ?? 0;
    if (session.wager?.offerBySeat !== null && session.wager?.offerBySeat !== undefined && offerExpiresAt > now) {
      candidates.push(offerExpiresAt + 60);
    }
    if (candidates.length === 0) {
      this.deadlineTimers.delete(sessionId);
      return;
    }
    const at = Math.min(...candidates);
    const timer = setTimeout(() => {
      this.deadlineTimers.delete(sessionId);
      void this.pushState(sessionId);
    }, Math.max(30, at - now));
    this.deadlineTimers.set(sessionId, timer);
  }

  private async heartbeat(ws: ServerWebSocket<LiveSocketData>): Promise<void> {
    try {
      ws.ping();
    } catch {
      // o close limpa
    }
    // presença + revalidação (banimento/sessão) pela ação de sempre
    await this.refreshSocket(ws, true);
  }

  /** Contagem para teste/diagnóstico (sem dado de jogador). */
  socketCount(): number {
    let n = 0;
    for (const set of this.bySession.values()) n += set.size;
    return n;
  }

  /** Contagem para teste/diagnóstico (sem dado de jogador). */
  metaCount(): number {
    this.pruneMeta();
    return this.meta.size;
  }
}
