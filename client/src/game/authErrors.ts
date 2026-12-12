// Classificação dos erros de Entrar/Cadastrar (v2.77).
//
// O relato do amigo do Tiago mostrou o problema: sessão inválida virava
// uma tela confusa e parecia "senha errada". Aqui cada tipo de falha
// vira uma mensagem própria — credencial errada continua genérica
// ("e-mail ou senha", sem confirmar se o e-mail existe), mas falha de
// conexão/servidor NUNCA é apresentada como senha errada.

export const SESSION_EXPIRED_EVENT = "gg-session-expired";
export const SESSION_EXPIRED_MESSAGE = "Sua sessão expirou, entre de novo.";

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return "";
}

function errorStatus(error: unknown): number | null {
  if (!error || typeof error !== "object") return null;
  const record = error as Record<string, unknown>;
  for (const key of ["status", "statusCode", "code"]) {
    const value = record[key];
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && /^\d{3}$/.test(value)) return Number(value);
  }
  return null;
}

/** O erro é uma recusa de sessão (ausente/inválida/expirada)?
 * v2.78: critério estreito de propósito — só a recusa de sessão de
 * verdade do servidor ("Sessão expirada. Entre de novo para
 * continuar."). Frases genéricas como "entre novamente" em qualquer
 * outro erro NÃO podem derrubar o login (a saída limpa apaga o
 * token guardado). */
export function isSessionError(error: unknown): boolean {
  const msg = errorMessage(error);
  return (
    /sess[aã]o (inv[aá]lida|expirada|ausente|n[aã]o encontrada|obrigat[oó]ria)/i.test(msg) ||
    /session (invalid|expired|required|missing)/i.test(msg)
  );
}

function isConnectionError(error: unknown, msg: string, status: number | null): boolean {
  if (status === 0 || status === 408 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  if (error instanceof TypeError) return true;
  return /failed to fetch|fetch failed|network|networkerror|load failed|connection|conex[aã]o|sem internet|offline|timeout|timed out|abort|dns|econn|enotfound/i.test(
    msg,
  );
}

/**
 * Mensagem PT (chave do i18n) para mostrar no Entrar/Cadastrar.
 * Só devolve "E-mail ou senha incorretos" quando o servidor realmente
 * recusou a credencial; rede/servidor têm mensagens próprias.
 */
export function authErrorMessage(error: unknown, context: "login" | "register"): string {
  const msg = errorMessage(error).trim();
  const status = errorStatus(error);

  if (isSessionError(error)) return SESSION_EXPIRED_MESSAGE;
  if (isConnectionError(error, msg, status)) {
    return "Falha de conexão. Confira sua internet e tente de novo.";
  }
  if (status === 429 || /muitas tentativas/i.test(msg)) {
    return "Muitas tentativas. Aguarde um pouco e tente de novo.";
  }
  if (/e-mail ou senha incorretos/i.test(msg)) {
    return "E-mail ou senha incorretos. Confira os dados e tente de novo.";
  }
  if (/ainda não tem senha/i.test(msg)) {
    return "Esta conta ainda não tem senha. Defina uma senha no aplicativo para entrar com e-mail e senha.";
  }
  if (/banida permanentemente/i.test(msg)) {
    return "Conta banida permanentemente. Fale com o administrador do jogo.";
  }
  if (/banida temporariamente|conta suspensa/i.test(msg)) {
    return msg;
  }
  if (/já está cadastrado/i.test(msg)) return msg;
  if (/e-mail válido/i.test(msg)) return "Digite um e-mail válido.";
  if (status !== null && status >= 500) {
    return "O servidor está com problema agora. Tente de novo em instantes.";
  }
  if (/internal server error|erro interno|internal error/i.test(msg)) {
    return "O servidor está com problema agora. Tente de novo em instantes.";
  }
  // Mensagens conhecidas e seguras do servidor podem aparecer como
  // vieram (ex.: validação de cadastro). Erro vazio/desconhecido vira
  // genérico de servidor — nunca "senha errada".
  if (msg && !/^(error|unknown|undefined|null)$/i.test(msg)) return msg;
  return context === "login"
    ? "Não foi possível entrar agora. Tente de novo em instantes."
    : "Não foi possível cadastrar agora. Tente de novo em instantes.";
}
