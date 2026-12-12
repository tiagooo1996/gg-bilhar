// Bundle novo sem ficar preso no cache (v2.77).
//
// O index.html já vai com `no-cache, no-store` do servidor, mas um
// WebView que guardou um index antigo (de antes desse cabeçalho, ou
// por heurística) continuava rodando o bundle velho — inclusive com
// defeitos já corrigidos, como o cronômetro parado. Na abertura, o
// cliente busca o index atual SEM cache e compara o bundle que ele
// aponta com o que está rodando: se mudou, recarrega uma vez (com
// trava anti-loop) e entra direto na versão nova.

/** Extrai os caminhos de bundle JS (`/assets/*.js`) de um HTML ou
 * de uma lista de URLs de script já carregadas. */
export function bundlePathsFromHtml(html: string): string[] {
  const found = html.match(/\/assets\/[A-Za-z0-9._-]+\.js/g) ?? [];
  return [...new Set(found)];
}

export function bundlePathsFromScriptUrls(urls: string[]): string[] {
  const out: string[] = [];
  for (const url of urls) {
    const match = url.match(/\/assets\/[A-Za-z0-9._-]+\.js/);
    if (match && !out.includes(match[0])) out.push(match[0]);
  }
  return out;
}

/** O bundle publicado (index atual) é diferente do que está rodando?
 * Sem bundle identificável dos dois lados, não mexe em nada. */
export function isNewBundleAvailable(current: string[], published: string[]): boolean {
  if (current.length === 0 || published.length === 0) return false;
  return published.some((path) => !current.includes(path));
}

/** Confere na abertura e recarrega uma única vez se houver bundle
 * novo. Falha de rede/servidor nunca bloqueia o jogo. */
export async function reloadIfNewBundle(): Promise<void> {
  try {
    if (typeof window === "undefined") return;
    if (!/^https?:$/.test(window.location.protocol)) return;
    const current = bundlePathsFromScriptUrls(
      Array.from(document.scripts).map((script) => script.src).filter(Boolean),
    );
    if (current.length === 0) return;
    const res = await fetch(`${window.location.pathname}?gg-version-check=${Date.now()}`, {
      cache: "no-store",
      headers: { "cache-control": "no-cache" },
    });
    if (!res.ok) return;
    const published = bundlePathsFromHtml(await res.text());
    if (!isNewBundleAvailable(current, published)) return;
    const guardKey = `gg-bundle-reloaded:${published.join(",")}`;
    if (window.sessionStorage.getItem(guardKey)) return;
    window.sessionStorage.setItem(guardKey, "1");
    const url = new URL(window.location.href);
    url.searchParams.set("ggv", String(Date.now()));
    window.location.replace(url.toString());
  } catch {
    // sem rede ou sem permissão: o jogo abre do mesmo jeito
  }
}
