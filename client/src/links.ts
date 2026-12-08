// Validação de origem de links externos (auditoria de cliente M-06,
// v2.47).
//
// `payLink` e `adLink` vêm do servidor (configuração do Admin / pedido
// de recarga). Se essa configuração for adulterada, o jogador seria
// mandado para qualquer URL com a confiança do jogo — por isso o
// cliente valida a origem ANTES de renderizar ou abrir qualquer link:
//
// - Link de pagamento: allowlist estrita — só InfinitePay (o provedor
//   de pagamento do jogo, host `link.infinitepay.io` nos links manuais
//   e `*.infinitepay.io` nos checkouts criados pela API) e o domínio
//   do próprio jogo. Qualquer outro host não renderiza.
// - Link do anunciante (`adLink`): o anunciante é configurado pelo
//   dono e pode ser qualquer site legítimo (Instagram, YouTube etc.),
//   então a regra aqui é: precisa ser um `https://` bem formado, com
//   host real — `javascript:`, `data:`, `file:` e outros esquemas
//   nunca abrem. O servidor já valida o mesmo ao salvar (assertHttpLink).

const GAME_HOSTS = new Set(["gg-bilhar.onrender.com"]);

/** Hosts de pagamento aceitos: o provedor InfinitePay e o jogo. */
function isPaymentHost(host: string): boolean {
  const h = host.toLowerCase();
  return h === "link.infinitepay.io" || h.endsWith(".infinitepay.io") || GAME_HOSTS.has(h);
}

/** Converte o texto em URL ou devolve null quando não é URL válida. */
function parseUrl(raw: string | null | undefined): URL | null {
  if (!raw) return null;
  try {
    return new URL(raw.trim());
  } catch {
    return null;
  }
}

/**
 * Link de pagamento confiável? Só `https://` em host da allowlist
 * (InfinitePay / domínio do jogo). Qualquer outra origem — ou URL
 * malformada — devolve false e o link NÃO deve ser renderizado.
 */
export function isTrustedPayLink(raw: string | null | undefined): boolean {
  const u = parseUrl(raw);
  if (!u) return false;
  return u.protocol === "https:" && isPaymentHost(u.hostname);
}

/**
 * Link externo genérico (anunciante) confiável? Precisa ser um
 * `https://` bem formado, com host. Esquemas como `javascript:` /
 * `data:` / `file:` nunca passam — são o vetor de ataque real quando
 * o valor vem de configuração editável.
 */
export function isTrustedExternalLink(raw: string | null | undefined): boolean {
  const u = parseUrl(raw);
  if (!u) return false;
  return u.protocol === "https:" && u.hostname.length > 0;
}

/**
 * Abre o link do anunciante numa nova guia SOMENTE se ele passar na
 * validação. Devolve true quando abriu, false quando o link foi
 * recusado (o chamador mostra o aviso ao jogador).
 */
export function openTrustedExternalLink(raw: string | null | undefined): boolean {
  if (!isTrustedExternalLink(raw)) return false;
  window.open(raw!.trim(), "_blank", "noopener,noreferrer");
  return true;
}
