// Typed RPC client. Types come straight from `server/src/actions.ts` — no
// codegen. `createActionClient` returns a proxy that POSTs `{action, args}`
// to `./actions` and returns the typed response.
//
// `import type { Actions }` is type-only by design: the client bundle never
// pulls in any server runtime (bun:sqlite, file APIs, etc.). With
// `verbatimModuleSyntax: true`, dropping `type` is a compile error.

import type { Actions } from "../../server/src/actions";
import { createActionClient } from "@hatch/space-sdk/client";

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

/** Id do perfil guardado no aparelho, ou null sem perfil. */
export function getStoredProfileId(): number | null {
  try {
    const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const n = Number.parseInt(raw, 10);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

/**
 * O erro é uma recusa de sessão (ausente / inválida / expirada)?
 * Usado pela UI para pedir novo login em vez de mostrar um erro
 * genérico quando o servidor passa a exigir o token.
 */
export function isSessionError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error ?? "");
  return (
    /sess[aã]o (inv[aá]lida|expirada|ausente|n[aã]o encontrada|obrigat[oó]ria)/i.test(msg) ||
    /fa[cç]a login novamente|entre novamente|login novamente/i.test(msg) ||
    /session (invalid|expired|required|missing)/i.test(msg)
  );
}

type RawApi = typeof rawApi;

/**
 * O cliente de ações com o token anexado. Mesma tipagem do cliente
 * original — nenhum call-site precisa mudar: `api.buyItem(...)`,
 * `api.recordMatch(...)` etc. passam a enviar `sessionToken` junto.
 */
export const api: RawApi = new Proxy(rawApi, {
  get(target, prop, receiver) {
    const fn = Reflect.get(target, prop, receiver) as unknown;
    if (typeof prop !== "string" || typeof fn !== "function") return fn;
    return (args: unknown) => {
      const token = getSessionToken();
      const enriched =
        token && args !== null && typeof args === "object" && !Array.isArray(args)
          ? { ...(args as Record<string, unknown>), sessionToken: token }
          : args;
      return (fn as (a: unknown) => Promise<unknown>)(enriched);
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
