// GG Bilhar v6.0 — harness do gerador de fotos estáticas da loja.
//
// Renderiza UM item por vez com o MESMO componente 3D do detalhe
// (ItemPreview: mesmo modelo, mesmo ângulo, mesmo enquadramento) num
// palco fixo 342×380 (aspecto do cartão da grade, 2× o tamanho real)
// e devolve a foto transparente do quadro. O script
// tools/generate-shop-previews.ts fotografa todos os tacos/mesas uma
// única vez, aqui no build — o celular do jogador nunca mais monta
// WebGL nem fotografa cartão rolando a grade (era a loja bugada:
// arte de reserva deitada/fina trocando para a foto diagonal/grossa
// na frente dele, fila de 4 renders, contexto perdido, textura
// chegando depois da foto).
import { createRoot } from "react-dom/client";
import { SHOP_ITEMS, type ShopItem } from "../../client/src/game/catalog";
import { ItemPreview } from "../../client/src/game/ItemPreview";
import { CUE_CUT_IMAGES, ITEM_IMAGES } from "../../client/src/game/itemImages";

export const PREVIEW_STAGE = { width: 342, height: 380 } as const;
/** Palco largo (fragmentos/perfil/vitrine/evento): mesmo modelo e
 * ângulo, enquadrado para cartão deitado — sem isso a foto retrato
 * encolhia o taco nessas superfícies. */
export const PREVIEW_STAGE_WIDE = { width: 384, height: 240 } as const;

/** Itens cuja grade dependia da foto em tempo real: tacos e mesas
 * (skins já mostram arte estática; bolas/avatares/efeitos/molduras/
 * fotos já são DOM/imagem). */
export function shopPreviewItems(): ShopItem[] {
  return SHOP_ITEMS.filter((i) => i.category === "tacos" || i.category === "mesas");
}

const rootEl = document.getElementById("root")!;
const root = createRoot(rootEl);

// Texturas de arte (fragmentos/Black Anime) carregam async e NÃO
// estavam na espera da foto em tempo real — a foto podia sair antes
// da arte chegar. Aqui tudo é pré-carregado e decodificado antes do
// primeiro render.
async function preloadArt(): Promise<void> {
  const urls = [...new Set([...Object.values(ITEM_IMAGES), ...Object.values(CUE_CUT_IMAGES)])];
  await Promise.allSettled(
    urls.map(async (url) => {
      const img = new Image();
      img.src = url;
      await img.decode();
    }),
  );
}

let ready: Promise<void> | null = null;

async function renderItem(id: string, wide = false): Promise<string> {
  ready ??= preloadArt();
  await ready;
  const item = SHOP_ITEMS.find((i) => i.id === id);
  if (!item) throw new Error(`item desconhecido: ${id}`);
  const stage = wide ? PREVIEW_STAGE_WIDE : PREVIEW_STAGE;
  return await new Promise<string>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout fotografando ${id}`)), 30000);
    root.render(
      <div style={{ width: stage.width, height: stage.height, background: "transparent" }}>
        <ItemPreview
          key={`${id}-${wide ? "wide" : "card"}`}
          item={item}
          height={stage.height}
          spin={false}
          onSnapshot={(url) => {
            clearTimeout(timer);
            resolve(url);
          }}
          onFailed={() => {
            clearTimeout(timer);
            reject(new Error(`WebGL falhou fotografando ${id}`));
          }}
        />
      </div>,
    );
  });
}

declare global {
  interface Window {
    __shopPreviewIds: string[];
    __renderShopPreview: (id: string, wide?: boolean) => Promise<string>;
  }
}
window.__shopPreviewIds = shopPreviewItems().map((i) => i.id);
window.__renderShopPreview = renderItem;
rootEl.textContent = "pronto";
