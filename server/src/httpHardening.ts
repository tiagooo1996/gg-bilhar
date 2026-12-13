// GG Bilhar — endurecimento HTTP do servidor standalone (M26, v3.0).
//
// Funções puras, testáveis sem subir o servidor:
// - limite de corpo do POST /actions (antes req.json() sem teto);
// - headers de segurança básicos em toda resposta;
// - classificação de erro: mensagem feita para o jogador (português,
//   curta) passa; detalhe interno (SQL, banco, rede, stack) vira
//   mensagem genérica — nunca vaza para o cliente.

/** Teto do corpo de /actions. A maior ação legítima é o envio de
 * foto desativado (dataBase64 até 2,8M de caracteres); 3 MiB cobre
 * tudo que o cliente atual manda e barra flood de corpo gigante. */
export const MAX_ACTION_BODY_BYTES = 3 * 1024 * 1024;

export const SECURITY_HEADERS: Record<string, string> = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "SAMEORIGIN",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  // CSP conservadora: não quebra o cliente/ads, mas barra object,
  // base hijack e enquadramento por terceiros.
  "content-security-policy":
    "object-src 'none'; base-uri 'self'; frame-ancestors 'self'",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
};

/** Devolve a resposta com os headers de segurança (sem sobrescrever
 * os que a rota já definiu, ex.: cache-control/content-type). */
export function withSecurityHeaders(res: Response): Response {
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!headers.has(k)) headers.set(k, v);
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

const INTERNAL_ERROR_PATTERNS: RegExp[] = [
  /failed query/i,
  /\bsql\b/i,
  /postgres|supabase|drizzle|libsql|sqlite/i,
  /relation .* does not exist/i,
  /column .* does not exist/i,
  /duplicate key|unique constraint|foreign key/i,
  /ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EPIPE/i,
  /connection (terminated|closed|refused)/i,
  /password authentication/i,
  /at Object\.|at async |node_modules/i,
  /response validation failed/i,
];

/** A mensagem pode ir para o jogador? As ações lançam Error com texto
 * em português feito para a tela ("Saldo insuficiente..."). Qualquer
 * sinal de detalhe interno, texto multilinha ou gigante é barrado. */
export function isSafeClientErrorMessage(message: string): boolean {
  if (!message || message.length > 300) return false;
  if (message.includes("\n")) return false;
  return !INTERNAL_ERROR_PATTERNS.some((re) => re.test(message));
}

export const GENERIC_ACTION_ERROR =
  "O servidor não conseguiu responder essa ação. Tente de novo.";
