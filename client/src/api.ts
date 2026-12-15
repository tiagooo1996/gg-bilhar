// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. `createActionClient` returns a proxy that POSTs `{action, args}`
// to `./actions` and returns the typed response.
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime (bun:sqlite, file APIs, etc.). With
// `verbatimModuleSyntax: true`, dropping `type` is a compile error.

import type { Actions } from "../../server/src/actions";
import { createActionClient } from "@hatch/space-sdk/client";
import { isSessionError, SESSION_EXPIRED_EVENT } from "./game/authErrors";

const rawApi = createActionClient<typeof Actions>();

// ---------------------------------------------------------------------------
// Sessão (auditoria de cliente C-01, v2.47).
//
// O `sessionToken` é guardado no login em `gg-session` e prova que este
// aparelho entrou com a senha do dono. Antes desta versão o cliente só o
// enviava em 3 lugares (`getState`, `claimAppReward` e Admin) — todo o
// resto autenticava-se só pelo `profileId`, um inteiro sequencial e
// publicamente listável. O wrapper abaixo anexa o token a TODA chamada
// de ação, para que o servidor possa exigir sessão válida nas mutações
// (o servidor ignora chaves desconhecidas — zod descarta — enquanto o
// schema de cada ação não declarar `sessionToken`, então enviar o token
// desde já não quebra os deploys atuais).
//
// Perfis legados (sem login, sem token): a chamada segue sem o token,
// como antes — o servidor nega a mutação e a UI mostra "faça login
// novamente" (ver `isSessionError`) em vez de quebrar.
// ---------------------------------------------------------------------------

export const SESSION_STORAGE_KEY = "gg-session";
export const PROFILE_STORAGE_KEY = "gg-profile";

/** Token da sessão de login guardado no aparelho, ou null sem login. */
export function getSessionToken(): string | null {
  try {
    return localStorage.getItem(SESSION_STORAGE_KEY);
  } catch {
    return null;
  }
}

/** Id do perfil guardado no aparelho, ou null sem perfil.
 * v4.9 (auditoria): valor corrompido ("abc", "1.5", "0", "-3",
 * "12abc") NÃO vira NaN/0/perfil errado — é tratado como sem
 * perfil, para o app cair na tela de Entrar em vez de chamar
 * getState com id inválido em loop. */
export function getStoredProfileId(): number | null {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw || !/^\d+$/.test(raw.trim())) return null;
    const n = Number(raw.trim());
    return Number.isSafeInteger(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export { isSessionError, SESSION_EXPIRED_EVENT };

/**
 * Saída limpa de sessão morta (v2.77): apaga token + perfil guardados
 * e avisa o AppShell UMA vez para voltar à tela de Entrar com a
 * mensagem certa. Sem isso o cliente repetia getState com o token
 * morto (o React Query tentava 3x) e enchia o registro de segurança
 * de `sessao_invalida_leitura` — foi o que aconteceu com o Roberto.
 * Chamadas concorrentes depois da primeira limpeza não disparam de
 * novo: o armazenamento já está vazio.
 */
export function clearExpiredSession(expectedToken?: string | null): boolean {
  try {
    // v2.78: só limpa se o token guardado ainda é o MESMO que falhou.
    // Uma chamada antiga em voo (token morto, de antes do login)
    // respondendo depois de um login novo não pode apagar a sessão
    // recém-criada — era um caminho para "acabei de logar e caí".
    if (expectedToken !== undefined && getSessionToken() !== expectedToken) {
      return false;
    }
    const hadProfile = localStorage.getItem(PROFILE_STORAGE_KEY) !== null;
    const hadToken = localStorage.getItem(SESSION_STORAGE_KEY) !== null;
    localStorage.removeItem(SESSION_STORAGE_KEY);
    localStorage.removeItem(PROFILE_STORAGE_KEY);
    if (!hadProfile && !hadToken) return false;
  } catch {
    return false;
  }
  try {
    window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
  } catch {
    // sem window (teste) — a limpeza já aconteceu
  }
  return true;
}

/**
 * O erro de sessão é sobre a sessão GUARDADA neste aparelho?
 * (v2.78 — causa do "minha sessão fica só expirando" do dono: o
 * editor de jogador do Admin chamava getState do ALVO com o token do
 * dono; o servidor recusava a sessão do alvo e a saída limpa apagava
 * a sessão válida do dono.)
 *
 * Só derruba o login local quando:
 * - o token que a chamada usou ainda é o token guardado (ninguém
 *   logou de novo no meio do caminho); e
 * - a chamada era sobre o próprio perfil guardado (profileId ou
 *   callerProfileId batem com gg-profile) — erro de sessão de OUTRO
 *   perfil nunca expulsa quem está logado aqui.
 */
export function sessionErrorConcernsStoredSession(
  args: unknown,
  tokenUsed: string | null,
): boolean {
  if (getSessionToken() !== tokenUsed) return false;
  const storedProfileId = getStoredProfileId();
  if (storedProfileId === null) return true;
  if (args === null || typeof args !== "object" || Array.isArray(args)) return true;
  const record = args as Record<string, unknown>;
  const ids = [record.profileId, record.callerProfileId].filter(
    (v): v is number => typeof v === "number",
  );
  if (ids.length === 0) return true;
  return ids.includes(storedProfileId);
}

type RawApi = typeof rawApi;

/**
 * O cliente de ações com o token anexado. Mesma tipagem do cliente
 * original — nenhum call-site precisa mudar: `api.buyItem(...)`,
 * `api.recordMatch(...)` etc. passam a enviar `sessionToken` junto.
 */
// Ações de entrada/saída não disparam a saída limpa: um erro nelas é
// tratado na própria tela (senha errada, conexão etc.), sem expulsar
// quem já está na tela de Entrar.
const SESSION_CLEANUP_EXEMPT = new Set([
  "loginProfile",
  "createProfile",
  "setProfilePassword",
  "logout",
  "logoutProfile",
  "logoutAll",
  "checkAdminAccess",
]);

/**
 * Erro de painel é erro de painel (v2.78): ação do Painel Admin
 * nunca derruba a sessão do jogo — o erro aparece no painel e o
 * jogador continua logado. Se o token estiver morto de verdade,
 * a próxima ação normal do jogo (getState) faz a saída limpa.
 */
function isPanelAction(prop: string): boolean {
  return prop.startsWith("admin") || SESSION_CLEANUP_EXEMPT.has(prop);
}

export const api: RawApi = new Proxy(rawApi, {
  get(target, prop, receiver) {
    const fn = Reflect.get(target, prop, receiver) as unknown;
    if (typeof prop !== "string" || typeof fn !== "function") return fn;
    return async (args: unknown) => {
      const token = getSessionToken();
      const enriched =
        token && args !== null && typeof args === "object" && !Array.isArray(args)
          ? { ...(args as Record<string, unknown>), sessionToken: token }
          : args;
      try {
        return await (fn as (a: unknown) => Promise<unknown>)(enriched);
      } catch (error) {
        if (
          !isPanelAction(prop) &&
          isSessionError(error) &&
          sessionErrorConcernsStoredSession(args, token)
        ) {
          clearExpiredSession(token);
        }
        throw error;
      }
    };
  },
}) as RawApi;

// ---------------------------------------------------------------------------
// Logout (auditoria de cliente M-02, v2.47).
//
// `logoutProfile({ profileId, sessionToken })` é a ação do servidor
// que apaga a linha da sessão — sem ela, "sair" só apagaria o token
// local e a sessão continuaria válida no servidor por 30 dias.
// A chamada é best-effort: se o servidor ainda não oferecer a ação
// (deploy anterior ao endurecimento do backend), a falha é engolida
// e a limpeza local em `switchProfile` continua valendo.
// ---------------------------------------------------------------------------

/**
 * Revoga a sessão atual no servidor. Devolve true quando o servidor
 * confirmou a revogação; false quando não havia token ou o servidor
 * ainda não oferece a ação (a limpeza local deve acontecer de todo
 * jeito — ver `switchProfile` em App.tsx).
 */
export async function logoutServerSession(profileId: number): Promise<boolean> {
  const token = getSessionToken();
  if (!token) return false;
  try {
    const fn = (
      rawApi as unknown as Record<string, ((args: unknown) => Promise<unknown>) | undefined>
    ).logoutProfile;
    if (typeof fn !== "function") return false;
    await fn({ profileId, sessionToken: token });
    return true;
  } catch {
    return false;
  }
}

// Re-exported for convenience so client code can do
//
//     import { api, type ApiResponse } from "./api";
//     type Article = ApiResponse<typeof api, "listArticles">["articles"][number];
//
// They are also available directly from "@hatch/space-sdk/client".
export type { ApiRequest, ApiResponse } from "@hatch/space-sdk/client";
