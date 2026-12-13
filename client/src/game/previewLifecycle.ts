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

export function previewShouldAnimate(opts: {
  visible: boolean;
  documentHidden: boolean;
  spin: boolean;
  category: string;
  hasFlames: boolean;
}): boolean {
  if (!opts.visible || opts.documentHidden) return false;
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
