// GG Bilhar v3.0 (Lote B) — ciclo de vida do preview 3D da loja,
// sem importar Three.js (testável com objetos falsos).
//
// Regras do dono + auditoria:
//  * Só taco da aba Tacos gira; skin/mesa/modelo são estáticos e
//    renderizam um quadro (não RAF infinito).
//  * Fora da tela ou com a aba escondida, o RAF pausa.
//  * Cleanup libera geometria/material/textura próprios e força a
//    perda do contexto WebGL — EXCETO recursos compartilhados
//    (modelo GLB em cache, textura de superfície em cache), marcados
//    com userData.ggShared, que pertencem a outros previews/partida.

/** Ângulo único de exibição de todo taco/skin da loja (v3.4, pedido
 * do dono: "tudo pro mesmo lado, mesmo ângulo, mesma rotação, mesmo
 * enquadramento"): ponta no alto à direita, base embaixo à esquerda,
 * inclinado ~35,5° da vertical em qualquer cartão/tela. Antes o
 * procedural mudava o ângulo conforme a largura do cartão e a arte
 * plana (fragmentos/Black Anime) usava outro ângulo — cada taco
 * parecia de um tamanho. */
export const SHOP_CUE_ANGLE_RAD = 0.62;

/** Enquadramento da arte plana (fragmentos/Black Anime) na loja.
 * A bounding box real inclui a aura/fumaça da arte (quase tão larga
 * quanto o taco é longo), então enquadrar por ela encolhia o taco
 * ~20% em relação aos procedurais — o "taco pequeno/fino" do vídeo
 * do dono. O enquadramento padrão usa o comprimento do taco na
 * diagonal + margem modesta: mesmo tamanho visual dos demais, a
 * aura pode respirar até a borda sem empurrar o taco para dentro. */
export const FLAT_ART_CUE_FIT = { sizeX: 2.85, sizeY: 4.15 } as const;

/** Teto de pixelRatio das prévias da loja: em DPR 2+ cada cartão
 * virava um canvas WebGL de ~350×340 girando; uma grade cheia deles
 * derrubava o compositor do Android e a rolagem mostrava fantasma/
 * duplicação de cartões e textos (vídeo do dono, v3.3). 1,5 mantém
 * a nitidez no cartão pequeno com ~44% menos pixels por prévia. */
export const PREVIEW_MAX_PIXEL_RATIO = 1.5;

/** v4.2 (bug "os tacos ficam mudando" ao rolar): a prévia monta
 * 480px ANTES de entrar na tela (era 80px) para o GLB/textura já
 * estarem prontos quando o cartão aparece — sem troca
 * fallback→modelo na frente do jogador. Desmonta só a 520px de
 * distância E nunca durante a rolagem (desmontar/remontar no meio
 * do scroll trocava arte 2D ↔ 3D e reiniciava o giro). */
export const PREVIEW_MOUNT_MARGIN_PX = 1500; // v5.1: foto pronta antes de entrar na tela
export const PREVIEW_UNMOUNT_MARGIN_PX = 1600;

/** Fase do giro de vitrine acumulada só enquanto anima: pausar na
 * rolagem e retomar NÃO salta o ângulo (antes o ângulo vinha do
 * relógio absoluto do RAF — ao parar de rolar, o taco "mudava" de
 * posição de repente). dt limitado para um frame longo não girar
 * meio volta de uma vez. */
export function createSpinPhase(periodMs: number, amplitudeRad?: number) {
  let phaseMs = 0;
  return {
    advance(dtMs: number): number {
      phaseMs += Math.min(Math.max(dtMs, 0), 50);
      const turns = phaseMs / periodMs;
      return amplitudeRad === undefined
        ? -turns * Math.PI * 2
        : -Math.sin(turns * Math.PI * 2) * amplitudeRad;
    },
    get phaseMs() { return phaseMs; },
    // v4.4: volta à pose inicial (a mesma da foto da prévia), para
    // o 3D vivo nascer exatamente sobre a imagem do cartão.
    reset() { phaseMs = 0; },
  };
}

// ---- pausa do giro durante a rolagem (anti-fantasma) -------------
// Enquanto a página rola, nenhuma prévia repinta: o quadro parado
// rola junto com o cartão (compositor) e o giro retoma ~160ms depois
// que a rolagem para. Repintar 8-12 canvas WebGL durante o scroll é
// o que fazia texto/cartão duplicar deslocado no celular do dono.
let shopScrolling = false;
let scrollIdleTimer: ReturnType<typeof setTimeout> | null = null;
const scrollListeners = new Set<(scrolling: boolean) => void>();
let scrollHookInstalled = false;

export function isShopScrolling(): boolean {
  return shopScrolling;
}

export function subscribeShopScrolling(cb: (scrolling: boolean) => void): () => void {
  scrollListeners.add(cb);
  if (!scrollHookInstalled && typeof window !== "undefined") {
    scrollHookInstalled = true;
    window.addEventListener(
      "scroll",
      () => {
        if (!shopScrolling) {
          shopScrolling = true;
          for (const fn of scrollListeners) fn(true);
        }
        if (scrollIdleTimer) clearTimeout(scrollIdleTimer);
        scrollIdleTimer = setTimeout(() => {
          shopScrolling = false;
          for (const fn of scrollListeners) fn(false);
        }, 160);
      },
      { passive: true, capture: true },
    );
  }
  return () => scrollListeners.delete(cb);
}

export function previewShouldAnimate(opts: {
  visible: boolean;
  documentHidden: boolean;
  spin: boolean;
  category: string;
  hasFlames: boolean;
  scrolling?: boolean;
}): boolean {
  if (!opts.visible || opts.documentHidden || opts.scrolling) return false;
  // chamas tremulam mesmo em skin estática (Black Anime é taco, mas
  // o detalhe pode pedir spin=false e o fogo continua vivo)
  if (opts.hasFlames) return true;
  return opts.spin && opts.category === "tacos";
}

interface Disposable {
  dispose?: () => void;
  userData?: Record<string, unknown>;
}
interface PreviewNode {
  traverse?: (cb: (o: PreviewNode) => void) => void;
  geometry?: Disposable;
  material?: Disposable | Disposable[];
  userData?: Record<string, unknown>;
  [key: string]: unknown;
}

const TEXTURE_KEYS = [
  "map",
  "emissiveMap",
  "roughnessMap",
  "metalnessMap",
  "normalMap",
  "alphaMap",
  "aoMap",
  "bumpMap",
  "displacementMap",
  "lightMap",
  "envMap",
] as const;

function isShared(r: Disposable | undefined): boolean {
  return !!r && r.userData?.ggShared === true;
}

/** Marca geometria/materiais/texturas de um objeto como
 * compartilhados (cache de modelo/superfície): o cleanup do preview
 * não pode descartá-los. */
export function markSharedResources(root: unknown): void {
  const node = root as PreviewNode;
  const visit = (o: PreviewNode) => {
    if (o.geometry) (o.geometry.userData ??= {}).ggShared = true;
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      (m.userData ??= {}).ggShared = true;
      for (const k of TEXTURE_KEYS) {
        const tex = (m as Record<string, unknown>)[k] as Disposable | null | undefined;
        if (tex && typeof tex === "object") (tex.userData ??= {}).ggShared = true;
      }
    }
  };
  if (typeof node.traverse === "function") node.traverse(visit);
  else visit(node);
}

/** Descarta tudo que é do preview (uma vez por recurso), pulando os
 * compartilhados. Retorna quantos recursos foram descartados. */
export function disposePreviewResources(root: unknown): number {
  const seen = new Set<object>();
  let disposed = 0;
  const drop = (r: Disposable | undefined) => {
    if (!r || typeof r.dispose !== "function" || isShared(r) || seen.has(r)) return;
    seen.add(r);
    try {
      r.dispose();
      disposed += 1;
    } catch {
      /* recurso já liberado pelo driver — cleanup continua */
    }
  };
  const visit = (o: PreviewNode) => {
    drop(o.geometry);
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of mats) {
      if (!isShared(m)) {
        for (const k of TEXTURE_KEYS) {
          drop((m as Record<string, unknown>)[k] as Disposable | undefined);
        }
      }
      drop(m);
    }
  };
  const node = root as PreviewNode;
  if (typeof node.traverse === "function") node.traverse(visit);
  else visit(node);
  return disposed;
}
