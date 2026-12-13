import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
const admin = readFileSync(new URL("../Admin.tsx", import.meta.url), "utf8");
const catalog = readFileSync(new URL("./catalog.ts", import.meta.url), "utf8");
const i18n = readFileSync(new URL("../i18n.ts", import.meta.url), "utf8");
const playerName = readFileSync(new URL("./PlayerName.tsx", import.meta.url), "utf8");

describe("v2.91 Loja Premium", () => {
  test("seção Premium no topo da Loja com VIP, Pacote e Baú", () => {
    expect(app).toContain("<PremiumShopSection state={state} toast={toast} />");
    expect(app).toContain('tr("Loja Premium")');
    expect(app).toContain("VIP GG");
    expect(app).toContain('tr("Pacote Iniciante")');
    expect(app).toContain('tr("Baú GG")');
  });

  test("VIP sem cobrança automática escondida e com os dois preços", () => {
    expect(app).toContain('tr("Compra única de {n} dias — sem renovação automática, sem cobrança escondida."');
    expect(app).toContain('createOrder.mutate("vip-gg")');
    expect(app).toContain("api.buyVipWithGems");
    expect(app).toContain("api.claimVipDaily");
  });

  test("Pacote Iniciante com valor riscado e oferta única", () => {
    expect(app).toContain("line-through");
    expect(app).toContain('createOrder.mutate("pacote-iniciante")');
    expect(app).toContain("starterAvailable");
  });

  test("Baú mostra chances, abre com animação e converte duplicado", () => {
    expect(app).toContain('tr("Chances de cada prêmio")');
    expect(app).toContain("animate-bounce");
    expect(app).toContain("api.openChest");
    expect(app).toContain('tr("Últimas aberturas")');
  });

  test("Moldura VIP no catálogo e selo VIP no nome", () => {
    expect(catalog).toContain('"frame-vip"');
    expect(catalog).toContain("Moldura VIP GG");
    expect(playerName).toContain("VIP");
    expect(app).toContain("vip={profile.vipActive}");
  });

  test("Admin edita a Loja Premium e entrega baús", () => {
    expect(admin).toContain("PremiumEditor");
    expect(admin).toContain("adminUpdatePremiumShop");
    expect(admin).toContain("adminGrantChest");
    expect(admin).toContain('tabBtn("premium", "Premium"');
  });

  test("traduções EN da Loja Premium", () => {
    expect(i18n).toContain('"Loja Premium": "Premium Shop"');
    expect(i18n).toContain('"Baú GG": "GG Chest"');
    expect(i18n).toContain('"Pacote Iniciante": "Starter Pack"');
  });

  test("rodapé v2.93", () => {
    expect(app).toContain("GG Bilhar v2.93</p>");
  });
});
