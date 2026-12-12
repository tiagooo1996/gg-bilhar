import { describe, expect, test } from "bun:test";
import { authErrorMessage, isSessionError, SESSION_EXPIRED_MESSAGE } from "./authErrors";

describe("erros de login/cadastro (v2.77)", () => {
  test("credencial recusada continua genérica, sem confirmar o e-mail", () => {
    expect(
      authErrorMessage(new Error("E-mail ou senha incorretos. Confira os dados e tente de novo."), "login"),
    ).toBe("E-mail ou senha incorretos. Confira os dados e tente de novo.");
  });

  test("falha de rede nunca vira senha errada", () => {
    for (const error of [
      new TypeError("Failed to fetch"),
      new Error("NetworkError when attempting to fetch resource."),
      Object.assign(new Error("Service Unavailable"), { status: 503 }),
      Object.assign(new Error(""), { status: 0 }),
    ]) {
      expect(authErrorMessage(error, "login")).toContain("Falha de conexão");
      expect(authErrorMessage(error, "login")).not.toContain("senha incorretos");
    }
  });

  test("erro do servidor tem mensagem própria", () => {
    expect(authErrorMessage(Object.assign(new Error("boom"), { status: 500 }), "login")).toContain(
      "servidor está com problema",
    );
    expect(authErrorMessage(new Error("Internal Server Error"), "register")).toContain(
      "servidor está com problema",
    );
  });

  test("sessão expirada é reconhecida e não vira senha errada", () => {
    const error = new Error("Sessão expirada. Entre de novo para continuar.");
    expect(isSessionError(error)).toBe(true);
    expect(authErrorMessage(error, "login")).toBe(SESSION_EXPIRED_MESSAGE);
  });

  test("limite de tentativas e e-mail já cadastrado têm mensagens próprias", () => {
    expect(authErrorMessage(new Error("Muitas tentativas. Aguarde um pouco e tente de novo."), "login")).toContain(
      "Muitas tentativas",
    );
    expect(
      authErrorMessage(new Error("Este e-mail já está cadastrado. Toque em Entrar e use a sua senha."), "register"),
    ).toContain("já está cadastrado");
  });

  test("frase genérica 'entre novamente' não é erro de sessão (v2.78)", () => {
    // Só a recusa de sessão de verdade derruba o login guardado;
    // qualquer outro erro pedindo para tentar de novo, não.
    expect(isSessionError(new Error("Algo deu errado, entre novamente."))).toBe(false);
    expect(isSessionError(new Error("Faça login novamente para continuar."))).toBe(false);
    expect(isSessionError(new Error("Sessão inválida."))).toBe(true);
  });

  test("erro desconhecido não culpa a senha", () => {
    expect(authErrorMessage(new Error(""), "login")).not.toContain("senha incorretos");
    expect(authErrorMessage(null, "register")).not.toContain("senha incorretos");
  });
});
