// GG Bilhar — cliente WebSocket da partida ao vivo (v2.81).
//
// Troca o transporte da mira/estado online: em vez de liveAim HTTP a
// cada ~180 ms + long-poll acordando a cada mira do adversário, uma
// conexão persistente empurra mira e estado na hora. Se o socket não
// conectar ou cair (rede, WebView antiga, servidor dormindo), o App
// volta sozinho ao long-poll HTTP de sempre e este módulo tenta
// reconectar com backoff — a partida nunca trava por causa do socket.

export type LiveAimMsg = {
  seat: number;
  angle: number;
  power: number;
  cueX: number;
  cueZ: number;
  at: number;
};

export type LiveSocketHandlers<S> = {
  onSession: (session: S) => void;
  onAim: (aim: LiveAimMsg | null, serverNowMs: number) => void;
  onStatus: (connected: boolean) => void;
};

/** URL do socket a partir da origem da página (http->ws, https->wss). */
export function liveSocketUrl(loc: { protocol: string; host: string }): string {
  const scheme = loc.protocol === "https:" ? "wss:" : "ws:";
  return `${scheme}//${loc.host}/ws`;
}

/** Backoff de reconexão: 1s, 2s, 4s... teto de 15s. */
export function reconnectDelayMs(attempt: number): number {
  return Math.min(15_000, 1000 * 2 ** Math.max(0, attempt));
}

export class LiveSocket<S> {
  private ws: WebSocket | null = null;
  private stopped = false;
  private attempt = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  connected = false;

  constructor(
    private opts: {
      profileId: number;
      sessionId: number;
      token: string;
      handlers: LiveSocketHandlers<S>;
      url?: string;
    },
  ) {}

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.setConnected(false);
    try {
      this.ws?.close();
    } catch {
      // já fechado
    }
    this.ws = null;
  }

  /** Envia a mira pelo socket; false = usar o HTTP (fallback). */
  sendAim(aim: { angle: number; power: number; cueX: number; cueZ: number }): boolean {
    if (!this.connected || !this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify({ type: "aim", ...aim }));
      return true;
    } catch {
      return false;
    }
  }

  private setConnected(v: boolean): void {
    if (this.connected === v) return;
    this.connected = v;
    this.opts.handlers.onStatus(v);
  }

  private connect(): void {
    if (this.stopped) return;
    let ws: WebSocket;
    try {
      const url =
        this.opts.url ??
        liveSocketUrl({ protocol: window.location.protocol, host: window.location.host });
      ws = new WebSocket(url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      // autenticação na primeira mensagem — token nunca vai na URL
      try {
        ws.send(
          JSON.stringify({
            type: "auth",
            profileId: this.opts.profileId,
            sessionId: this.opts.sessionId,
            sessionToken: this.opts.token,
          }),
        );
      } catch {
        // o onclose agenda a reconexão
      }
    };
    ws.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
      } catch {
        return;
      }
      if (msg.type === "session" && msg.session) {
        // primeira sessão = autenticado e ressincronizado
        this.attempt = 0;
        this.setConnected(true);
        this.startPing();
        this.opts.handlers.onSession(msg.session as S);
      } else if (msg.type === "aim") {
        this.opts.handlers.onAim(
          (msg.aim as LiveAimMsg | null) ?? null,
          typeof msg.serverNowMs === "number" ? msg.serverNowMs : Date.now(),
        );
      }
    };
    ws.onclose = (ev) => {
      this.setConnected(false);
      if (this.pingTimer) clearInterval(this.pingTimer);
      // 4401/4404 = sessão inválida ou partida trocada: reconectar
      // com os mesmos dados não resolve — o HTTP assume e a próxima
      // montagem da tela cria um socket novo.
      if (ev.code === 4401 || ev.code === 4404) return;
      this.scheduleReconnect();
    };
    ws.onerror = () => {
      try {
        ws.close();
      } catch {
        // o onclose agenda a reconexão
      }
    };
  }

  private startPing(): void {
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.pingTimer = setInterval(() => {
      try {
        this.ws?.send(JSON.stringify({ type: "ping" }));
      } catch {
        // o onclose agenda a reconexão
      }
    }, 25_000);
  }

  private scheduleReconnect(): void {
    if (this.stopped || this.reconnectTimer) return;
    const delay = reconnectDelayMs(this.attempt);
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }
}
