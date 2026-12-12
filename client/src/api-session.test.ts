// GG Bilhar — testes da saída limpa de sessão (v2.78).
//
// Contexto: "minha sessão fica só expirando" (dono, logo depois da
// v2.77). Causa: o editor de jogador do Admin chamava getState do
// ALVO com callerProfileId = alvo e o token do dono; o servidor
// recusava a sessão do alvo ("Sessão expirada") e a saída limpa
// apagava a sessão válida do dono a cada jogador aberto no Admin.
//
// A correção tem duas camadas (Admin.tsx manda callerProfileId =
// dono; aqui, a rede de segurança): a saída limpa só derruba o login
// guardado quando o erro é sobre a PRÓPRIA sessão guardada —
// token que falhou ainda é o guardado e a chamada era sobre o
// perfil guardado. Erro de sessão de outro perfil, ou resposta
// atrasada de antes de um login novo, nunca expulsa quem logou.

import { describe, test, expect, beforeAll } from "bun:test";

const store = new Map<string, string>();
(globalThis as Record<string, unknown>).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    store.set(k, v);
  },
  removeItem: (k: string) => {
    store.delete(k);
  },
};

type ApiModule = typeof import("./api");
let api: ApiModule;

beforeAll(async () => {
  api = await import("./api");
});

function loginAs(profileId: number, token: string) {
  store.set("gg-profile", String(profileId));
  store.set("gg-session", token);
}

describe("saída limpa só derruba a própria sessão (v2.78)", () => {
  test("erro de sessão de OUTRO perfil (bug do Admin) não derruba o dono", () => {
    loginAs(7, "token-do-dono");
    // chamada antiga do editor: alvo 9, caller 9, token do dono
    expect(
      api.sessionErrorConcernsStoredSession(
        { profileId: 9, callerProfileId: 9 },
        "token-do-dono",
      ),
    ).toBe(false);
    expect(store.get("gg-session")).toBe("token-do-dono");
  });

  test("erro de sessão do próprio perfil derruba (token morto de verdade)", () => {
    loginAs(7, "token-morto");
    expect(
      api.sessionErrorConcernsStoredSession(
        { profileId: 7, callerProfileId: 7 },
        "token-morto",
      ),
    ).toBe(true);
    expect(api.clearExpiredSession("token-morto")).toBe(true);
    expect(store.get("gg-session")).toBeUndefined();
    expect(store.get("gg-profile")).toBeUndefined();
  });

  test("resposta atrasada de antes do login novo não apaga a sessão nova", () => {
    loginAs(7, "token-novo");
    expect(
      api.sessionErrorConcernsStoredSession({ profileId: 7 }, "token-velho"),
    ).toBe(false);
    expect(api.clearExpiredSession("token-velho")).toBe(false);
    expect(store.get("gg-session")).toBe("token-novo");
    expect(store.get("gg-profile")).toBe("7");
  });

  test("chamada sem ids de perfil com o token guardado ainda limpa", () => {
    loginAs(7, "token-morto");
    expect(api.sessionErrorConcernsStoredSession({}, "token-morto")).toBe(true);
  });
});
