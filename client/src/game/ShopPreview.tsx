// GG Bilhar v6.0 — prévia da loja sem WebGL na grade.
//
// Diagnóstico do "loja continua bugada" no celular do dono (v5.9):
// a grade fotografava cada cartão em tempo real no aparelho dele —
// arte de reserva (taco deitado e fino, caixa 3:2) aparecia primeiro
// e trocava para a foto 3D (diagonal e grossa) na frente dele;
// rolando rápido, a fila de no máximo 4 renders + montagem só com a
// rolagem parada + captura adiada durante o scroll deixavam cartões
// na arte de reserva por segundos; contexto WebGL perdido, textura
// de arte chegando depois da foto e cache só em memória (refazia
// tudo a cada abertura) completavam a troca de identidade. As
// provas locais, paradas e com CPU sobrando, não reproduziam isso.
//
// Correção de arquitetura: a foto de cada taco/mesa é gerada UMA vez
// no build (tools/generate-shop-previews.ts, mesmo modelo/ângulo/
// enquadramento do detalhe) e a grade mostra <img> puro — perfeito
// desde o primeiro instante, identidade nunca troca, rolagem sem
// montar contexto nenhum. O 3D vivo girando continua no detalhe do
// item (liveSpin). Item customizado pelo Admin ou com desenho
// editado (hash visual diferente do gerado) cai no caminho antigo
// 3D/foto em tempo real — nunca imagem velha em silêncio.
import { lazy, Suspense } from "react";
import type { ShopItem } from "./catalog";
import { previewVisualHash, previewVisualKey } from "./previewSnapshot";
import { SHOP_PREVIEW_IMAGES } from "./shopPreviewImages";

// Chunk 3D (Three.js) só carrega para o detalhe girando e para item
// sem foto estática válida — a grade comum não baixa nem monta WebGL.
const LiveItemPreview = lazy(() =>
  import("./ItemPreview").then((m) => ({ default: m.ItemPreviewLazy })),
);

export function ShopPreview({
  item,
  height = 150,
  spin = true,
  liveSpin = false,
  wide = false,
}: {
  item: ShopItem;
  height?: number;
  spin?: boolean;
  /** detalhe do item: 3D vivo girando (única prévia WebGL da loja) */
  liveSpin?: boolean;
  /** superfície deitada (fragmentos/perfil/vitrine/evento) */
  wide?: boolean;
}) {
  const photo = SHOP_PREVIEW_IMAGES[item.id];
  const photoValid =
    !liveSpin && photo && photo.visualHash === previewVisualHash(previewVisualKey(item));
  if (photoValid) {
    return (
      <div style={{ height }} className="relative w-full overflow-hidden">
        <img
          src={wide ? photo.wideSrc : photo.src}
          alt=""
          aria-hidden
          draggable={false}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-contain"
          data-shop-preview={item.id}
        />
      </div>
    );
  }
  return (
    <Suspense
      fallback={
        <div
          style={{ height, background: "linear-gradient(160deg,#1d1145,#0d0620)" }}
          className="w-full"
          aria-hidden
        />
      }
    >
      <LiveItemPreview item={item} height={height} spin={spin} liveSpin={liveSpin} />
    </Suspense>
  );
}
