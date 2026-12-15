// GG Bilhar v4.9 — correções de CLIENTE/SISTEMAS da auditoria v4.8:
// 1. Admin salvar item não apaga passOnly/eventOnly/rewardOnly;
// 2. ItemPreview não reconstrói no canvas de contexto perdido e
//    digitar no Admin não mata o preview; failed reseta ao trocar;
// 3. ProfileEditor sincroniza após refresh; botões rápidos com
//    pending; 4. cache de perfil público por espectador + limpeza
//    no logout/troca; 5. rename invalida ["players"];
// 6. roleta sem "1h 60min", prizes vazio avisa, sair no giro
//    invalida saldo; 7. baús com cleanup e prêmio que não some;
// 8. chat preserva rascunho novo e só auto-rola perto do fim;
// 9. i18n do torneio/pagamento, seasonLabel de março, tag
//    "Melhor valor"; 10. nonce morto do Assistir removido;
// 11. ABILITY_KINDS com renascimento-fenix, inventário
//    loading/erro/vazio; 12. foto da loja invalida com o visual;
// 13. profileId corrompido no localStorage tratado.
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { applyCatalogSync, getShopItems, SHOP_ITEMS, type ShopItem } from "./game/catalog";
import { previewVisualKey, snapshotKey } from "./game/previewSnapshot";
import { seasonLabel, setLang, tr } from "./i18n";

const root = import.meta.dir;
const app = readFileSync(join(root, "App.tsx"), "utf8");
const admin = readFileSync(join(root, "Admin.tsx"), "utf8");
const preview = readFileSync(join(root, "game/ItemPreview.tsx"), "utf8");

function stripped(id: string): ShopItem {
  const item = { ...SHOP_ITEMS.find((i) => i.id === id)! };
  delete item.passOnly;
  delete item.eventOnly;
  delete item.rewardOnly;
  return item;
}

describe("v4.9 [1] flags exclusivas sobrevivem ao salvar no Admin", () => {
  afterAll(() => applyCatalogSync([], [], []));

  test("override antigo sem as flags herda do item embutido", () => {
    applyCatalogSync(
      [
        { ...stripped("cue-elite"), price: 123 },
        { ...stripped("skin-caneta-dourada"), price: 456 },
        { ...stripped("frame-vip"), price: 789 },
      ],
      [],
      [],
    );
    const byId = new Map(getShopItems().map((i) => [i.id, i]));
    expect(byId.get("cue-elite")!.passOnly).toBe(true);
    expect(byId.get("skin-caneta-dourada")!.eventOnly).toBe(true);
    expect(byId.get("frame-vip")!.rewardOnly).toBe(true);
  });

  test("false explícito (desligado de propósito) é respeitado", () => {
    applyCatalogSync([{ ...stripped("cue-elite"), passOnly: false }], [], []);
    expect(getShopItems().find((i) => i.id === "cue-elite")!.passOnly).toBe(false);
  });

  test("payload do Admin manda as três flags explícitas, qualquer categoria", () => {
    expect(admin).toContain("payload.passOnly = !!item.passOnly;");
    expect(admin).toContain("payload.eventOnly = !!item.eventOnly;");
    expect(admin).toContain("payload.rewardOnly = !!item.rewardOnly;");
    expect(admin).not.toContain("if (item.eventOnly) payload.eventOnly = true;");
  });
});

describe("v4.9 [2+12] preview estável e foto fiel por visual", () => {
  const base = {
    id: "cue-x",
    category: "tacos",
    rarity: "epico",
    cueColors: { shaft: "#111111", wrap: "#222222", tip: "#333333" },
    cueGlow: "#a855f7",
    cueDesign: "neon-circuit",
  };

  test("nome/preço não mudam a chave visual; cor/design mudam", () => {
    const key = previewVisualKey(base);
    // objeto novo (digitar no Admin) com mesmo visual = mesma chave
    expect(previewVisualKey({ ...base, cueColors: { ...base.cueColors } })).toBe(key);
    expect(previewVisualKey({ ...base, cueColors: { ...base.cueColors, shaft: "#ff0000" } })).not.toBe(key);
    expect(previewVisualKey({ ...base, cueDesign: "wood" })).not.toBe(key);
    expect(previewVisualKey({ ...base, id: "cue-y" })).not.toBe(key);
  });

  test("foto da loja: visual novo = chave nova; mesmo visual reusa", () => {
    const a = snapshotKey("cue-x", 170, 185, previewVisualKey(base));
    expect(snapshotKey("cue-x", 170, 185, previewVisualKey({ ...base }))).toBe(a);
    const changed = { ...base, cueGlow: "#f5c542" };
    expect(snapshotKey("cue-x", 170, 185, previewVisualKey(changed))).not.toBe(a);
  });

  test("efeito depende do visual (não do objeto) e canvas tem key de geração", () => {
    expect(preview).toContain("}, [visualKey, height, spin, failed]);");
    expect(preview).not.toContain("}, [item, height, spin, failed]);");
    expect(preview).toContain('key={`${visualKey}-${height}-${spin ? "spin" : "still"}`}');
    // failed reseta ao trocar de visual/item
    expect(preview).toContain("if (prevVisualKey !== visualKey)");
    expect(preview).toContain("setFailed(false);");
    // grade remonta o 3D vivo e descarta foto velha quando o visual muda
    expect(preview).toContain("key={`${item.id}-${visualKey}-${retry}`}");
    expect(preview).toContain("snapshotKey(item.id, el.clientWidth || 170, height, visualKey)");
  });
});

describe("v4.9 [3+11] Admin: editor sincronizado, pending, inventário", () => {
  test("ProfileEditor remonta com versão dos campos editáveis", () => {
    expect(admin).toContain("key={`${p.id}:${selected.coins}:${selected.gems}:");
    expect(admin).not.toContain("<ProfileEditor\n                        key={p.id}");
  });

  test("botões rápidos são mutation e travam durante qualquer gravação de saldo", () => {
    expect(admin).toContain("const quickAdjust = useMutation({");
    expect(admin).toContain("const walletPending = setWallet.isPending || adjust.isPending || quickAdjust.isPending;");
    expect(admin).toContain("disabled={walletPending}");
    // nenhuma chamada solta de ajuste rápido sem pending
    expect(admin).not.toContain("void api.adminAdjustWallet({ ...adminAuth(callerId), profileId: profile.id, coinsDelta: v");
  });

  test("ABILITY_KINDS inclui renascimento-fenix", () => {
    expect(admin).toContain('{ kind: "renascimento-fenix"');
  });

  test("inventário distingue carregando / erro / vazio", () => {
    expect(admin).toContain("{stateQ.isPending && <li");
    expect(admin).toContain("Não foi possível carregar o inventário.");
    expect(admin).toContain("Nenhum item no inventário.");
    expect(admin).not.toContain('{owned.size === 0 && <li className="text-xs font-semibold text-[var(--dim)]">Carregando inventário…</li>}');
  });
});

describe("v4.9 [4+5] caches por conta e rename", () => {
  test("perfil público é cacheado por espectador", () => {
    expect(app).toContain('queryKey: ["publicProfile", viewerProfileId, targetProfileId]');
    expect(app).not.toContain('queryKey: ["publicProfile", targetProfileId]');
  });

  test("logout/troca de conta limpa o cache de queries", () => {
    expect(app).toContain("if (prev !== null && prev !== profileId)");
    expect(app).toContain("queryClient.clear();");
  });

  test("rename invalida a chave real da lista de jogadores", () => {
    expect(app).toContain('void queryClient.invalidateQueries({ queryKey: ["players"] });');
    expect(app).not.toContain('queryKey: ["players", profile.id]');
  });
});

describe("v4.9 [6] roleta", () => {
  test("tempo de liberação normalizado (nunca 1h 60min)", () => {
    expect(app).toContain("const resetTotalMin = resetInMs > 0 ? Math.ceil(resetInMs / 60000) : 0;");
    expect(app).toContain("m: resetTotalMin % 60");
    expect(app).not.toContain("m: Math.ceil((resetInMs % 3600000) / 60000)");
    // a conta em si: 1h59min30s restantes = 2h 0min, não 1h 60min
    const total = Math.ceil((3600000 + 59.5 * 60000) / 60000);
    expect([Math.floor(total / 60), total % 60]).toEqual([2, 0]);
  });

  test("prizes vazio avisa e invalida em vez de engolir o giro", () => {
    expect(app).toContain('toast(tr("Seu giro foi registrado! Recarregando a roleta para mostrar o prêmio."));');
  });

  test("sair durante o giro invalida roleta e saldo no cleanup", () => {
    expect(app).toContain("const spinInFlightRef = useRef(false);");
    expect(app).toContain("if (spinInFlightRef.current) {");
    expect(app).toContain('void queryClient.invalidateQueries({ queryKey: ["state", profile.id] });');
  });
});

describe("v4.9 [7] baús: cleanup e prêmio que não some", () => {
  test("baú drop e Baú GG limpam o timer de revelação ao desmontar", () => {
    expect(app).toContain("const revealTimerRef = useRef<number | undefined>(undefined);");
    expect(app).toContain("useEffect(() => () => window.clearTimeout(revealTimerRef.current), []);");
    expect(app).toContain("const chestTimerRef = useRef<number | undefined>(undefined);");
    expect(app).toContain("useEffect(() => () => window.clearTimeout(chestTimerRef.current), []);");
  });

  test("reabrir o Baú GG não apaga o prêmio revelado", () => {
    expect(app).not.toContain('setView("chest"); setPrize(null);');
    expect(app).toContain('onClick={() => setView("chest")}');
  });
});

describe("v4.9 [8] chat: rascunho e auto-scroll", () => {
  test("enviar não apaga rascunho novo digitado durante o envio", () => {
    expect(app).toContain("setDraft((prev) => (prev.trim() === body ? \"\" : prev));");
  });

  test("auto-scroll só perto do fim (envio próprio força)", () => {
    expect(app).toContain("const nearBottomRef = useRef(true);");
    expect(app).toContain("if (el && (nearBottomRef.current || forceScrollRef.current))");
    expect(app).toContain("nearBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;");
  });
});

describe("v4.9 [9] i18n sem vazamentos", () => {
  afterAll(() => setLang("pt"));

  test("seasonLabel traduz março (ç) e os outros meses", () => {
    setLang("en");
    expect(seasonLabel("Março de 2026")).toBe("March 2026");
    expect(seasonLabel("março de 2027")).toBe("March 2027");
    expect(seasonLabel("Dezembro de 2026")).toBe("December 2026");
    setLang("pt");
    expect(seasonLabel("Março de 2026")).toBe("Março de 2026");
  });

  test("textos do torneio e motivo de entrada traduzem", () => {
    setLang("en");
    expect(tr("Data do evento:")).toBe("Event date:");
    expect(tr("Vagas:")).toBe("Spots:");
    expect(tr("Rank mínimo:")).toBe("Minimum rank:");
    expect(tr("Inscrevendo…")).toBe("Registering…");
    expect(tr("ENCERRADO")).toBe("CLOSED");
    expect(tr("{name} — chave do torneio", { name: "Copa GG" })).toBe("Copa GG — tournament bracket");
    expect(tr("Este torneio é só para convidados — você não foi convidado.")).toContain("invite-only");
    expect(tr("Este torneio exige nível 10 ou mais — você está no nível 3.")).toBe(
      "This tournament requires level 10 or higher — you are at level 3.",
    );
    expect(tr("Este torneio é só para convidados ou para quem tem nível 10 ou mais — você está no nível 3.")).toContain("level 10");
    setLang("pt");
  });

  test("mensagens de verificação de pagamento traduzem", () => {
    setLang("en");
    expect(tr("Pagamento confirmado — seu pacote já foi creditado!")).toContain("Payment confirmed");
    expect(tr("Este pedido já foi pago e creditado.")).toContain("already been paid");
    setLang("pt");
    // nenhuma verificação mostra a mensagem crua do servidor
    expect(app).not.toContain("toast(r.message);");
    expect(app.split("toast(tr(r.message));").length - 1).toBe(3);
  });

  test("torneio sem texto hardcoded e tag Melhor valor alinhada", () => {
    expect(app).not.toContain('column("final", finals, "Final")');
    expect(app).not.toContain("Data do evento:{");
    expect(app).not.toContain("Rank mínimo:{");
    expect(app).not.toContain('"Inscrevendo…" :');
    expect(app).not.toContain("{t.enterReason}");
    expect(app).toContain("pack.tag.trim().toUpperCase() === \"MELHOR VALOR\"");
    expect(app).not.toContain('pack.tag === "MELHOR VALOR"');
  });
});

describe("v4.9 [10] anúncio Assistir sem nonce morto", () => {
  test("só um nonce por fluxo, do placement certo", () => {
    expect(app).not.toContain(
      'adNonceRef.current = await requestAdNonce(profile.id, "roleta");\n      adNonceRef.current = await requestAdNonce(profile.id, "assistir");',
    );
    // roleta: 1 chamada (host local da roleta); assistir: nativo + local
    expect(app.split('requestAdNonce(profile.id, "roleta")').length - 1).toBe(1);
    expect(app.split('requestAdNonce(profile.id, "assistir")').length - 1).toBe(2);
  });
});

describe("v4.9 [13] profileId corrompido", () => {
  const store = new Map<string, string>();
  let getStoredProfileId: typeof import("./api").getStoredProfileId;

  beforeAll(async () => {
    (globalThis as Record<string, unknown>).localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    getStoredProfileId = (await import("./api")).getStoredProfileId;
  });

  test("valores inválidos viram null, nunca NaN", () => {
    for (const bad of ["abc", "NaN", "1.5", "0", "-3", "12abc", "", "  ", "1e3"]) {
      store.set("gg-profile", bad);
      expect(getStoredProfileId()).toBeNull();
    }
    store.delete("gg-profile");
    expect(getStoredProfileId()).toBeNull();
  });

  test("id válido continua valendo", () => {
    store.set("gg-profile", "42");
    expect(getStoredProfileId()).toBe(42);
  });

  test("App usa o parser estrito e limpa o valor corrompido", () => {
    expect(app).toContain("const id = getStoredProfileId();");
    expect(app).not.toContain('return v ? Number(v) : null;');
  });
});
