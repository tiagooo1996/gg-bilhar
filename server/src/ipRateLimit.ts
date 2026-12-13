// GG Bilhar — rate limiting global por IP (backstop contra floods).
//
// Ações comuns: 1500 requisições por IP a cada 5 minutos. As ações da
// partida ao vivo têm balde próprio e bem maior (v2.80, achado do
// teste de carga de 2026-12-12): mirando, um jogador gera mira +
// long-poll ~11 req/s, e dois aparelhos na mesma casa dobram isso —
// no balde comum de 5 req/s médios eles esbarravam no 429 no meio de
// uma partida longa. 9000/5 min = 30 req/s médios cobrem dois
// jogadores na mesma rede mirando sem parar, com folga, e um script
// de flood continua esbarrando. Os limites finos (login, PIN,
// pedidos) vivem nas ações. Em memória, por processo: o deploy
// atual tem uma réplica só.

export const IP_RATE_LIMIT = 1500;
export const IP_LIVE_RATE_LIMIT = 9000;
export const IP_RATE_WINDOW_MS = 5 * 60_000;
export const LIVE_ACTIONS = new Set(["liveAim", "getLiveSession"]);

export function createIpRateLimiter(
  now: () => number = () => Date.now(),
): (ip: string, actionName: string) => boolean {
  const ipBuckets = new Map<string, { count: number; resetAt: number }>();

  return function ipAllowed(ip: string, actionName: string): boolean {
    const live = LIVE_ACTIONS.has(actionName);
    const key = live ? `${ip}:live` : ip;
    const limit = live ? IP_LIVE_RATE_LIMIT : IP_RATE_LIMIT;
    const t = now();
    const bucket = ipBuckets.get(key);
    if (!bucket || bucket.resetAt <= t) {
      ipBuckets.set(key, { count: 1, resetAt: t + IP_RATE_WINDOW_MS });
      return true;
    }
    bucket.count += 1;
    if (bucket.count > limit) return false;
    if (ipBuckets.size > 10_000) {
      for (const [k, b] of ipBuckets) {
        if (b.resetAt <= t) ipBuckets.delete(k);
      }
    }
    return true;
  };
}
