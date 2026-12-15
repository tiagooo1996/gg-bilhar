// GG Bilhar v4.4 — foto fiel da prévia da loja.
//
// Causa do bug que o dono fotografou (Mesa Azul como retângulo
// chapado ao lado de mesas 3D inclinadas): cada cartão da grade
// segurava um contexto WebGL vivo, mesmo os estáticos (mesa/skin
// renderizam um quadro e param, mas o contexto continua aberto).
// Rolando a loja, os contextos acumulavam até o WebView Android
// matar o mais antigo — e o cartão caía no placeholder chapado.
// Vizinho com contexto vivo = 3D; cartão morto = retângulo.
//
// Correção de arquitetura: a prévia 3D renderiza UMA vez, fotografa
// o próprio quadro (mesmo modelo, mesmo ângulo, mesmo
// enquadramento) e o cartão passa a mostrar essa imagem fiel,
// liberando o contexto. Só taco da aba Tacos (que gira) mantém 3D
// vivo — e só enquanto está perto da tela; longe, volta a foto do
// mesmo taco na mesma pose. Nenhum cartão troca de identidade ao
// rolar, parar ou voltar, e o número de contextos simultâneos fica
// pequeno o bastante para o WebView não matar nenhum.

/** Chave da foto: item + formato do cartão (aspecto arredondado).
 * A foto é transparente e entra com object-contain sobre o mesmo
 * gradiente do cartão, então alturas diferentes do mesmo formato
 * reutilizam a mesma foto sem deformar. */
export function snapshotKey(itemId: string, width: number, height: number): string {
  const aspect = height > 0 ? Math.round((width / height) * 20) / 20 : 1;
  return `${itemId}@${aspect}`;
}

const cache = new Map<string, string>();

export function getPreviewSnapshot(key: string): string | undefined {
  return cache.get(key);
}

export function setPreviewSnapshot(key: string, dataUrl: string): void {
  // teto de memória da sessão: fotos são webp pequenas; se a loja
  // inteira for fotografada, descarta as mais antigas (Map mantém
  // ordem de inserção) — elas são refeitas sob demanda.
  if (cache.size >= 160 && !cache.has(key)) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  cache.set(key, dataUrl);
}

export function previewSnapshotCount(): number {
  return cache.size;
}

// ---- semáforo de renderização -------------------------------------
// No máximo N prévias montando/fotografando ao mesmo tempo: rolar
// rápido não cria uma enxurrada de contextos WebGL de uma vez.
// v4.7: 4 contextos bastam para os tacos visíveis (2 colunas) e
// pesam metade no WebView durante a rolagem.
export const MAX_CONCURRENT_PREVIEW_RENDERS = 4;

let activeRenders = 0;
const waiters: Array<() => void> = [];

export function activePreviewRenders(): number {
  return activeRenders;
}

/** Espera uma vaga de renderização. Retorna a função de liberação;
 * chamar mais de uma vez é seguro. Se `cancelled` virar true
 * enquanto espera, resolve mesmo assim e quem chamou desiste. */
export async function acquirePreviewRenderSlot(cancelled: () => boolean): Promise<() => void> {
  while (activeRenders >= MAX_CONCURRENT_PREVIEW_RENDERS && !cancelled()) {
    await new Promise<void>((resolve) => waiters.push(resolve));
  }
  activeRenders += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeRenders = Math.max(0, activeRenders - 1);
    const next = waiters.shift();
    if (next) next();
  };
}
