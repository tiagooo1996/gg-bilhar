// GG Bilhar v3.0 (Lote E) — compressão e cache do standalone.
//
// Antes: bundle de ~1,7 MB servido SEM compressão (gzip seria ~474 KB,
// brotli ~388 KB) a cada primeiro acesso no celular. Agora o
// standalone negocia Accept-Encoding (brotli > gzip), comprime uma
// vez e guarda em memória (assets têm hash no nome e são imutáveis;
// o index é pequeno). Imagens/modelos já comprimidos (webp/glb/png/
// apk) passam intactos — comprimir de novo só gastaria CPU.
//
// Cache: index nunca em cache (aponta para o bundle novo), assets
// com hash imutáveis por 1 ano, resto revalida.

import { brotliCompressSync, gzipSync, constants as zlibConstants } from "node:zlib";

export type ContentEncoding = "br" | "gzip";

/** Escolhe a codificação pelo Accept-Encoding (respeita q=0). */
export function pickEncoding(acceptEncoding: string | null | undefined): ContentEncoding | null {
  if (!acceptEncoding) return null;
  const accepted = new Map<string, number>();
  for (const part of acceptEncoding.split(",")) {
    const [name, ...params] = part.trim().toLowerCase().split(";");
    if (!name) continue;
    let q = 1;
    for (const p of params) {
      const m = p.trim().match(/^q=([0-9.]+)$/);
      if (m) q = Number(m[1]);
    }
    accepted.set(name, q);
  }
  const ok = (name: string) => (accepted.get(name) ?? accepted.get("*") ?? 0) > 0;
  if (ok("br")) return "br";
  if (ok("gzip")) return "gzip";
  return null;
}

const COMPRESSIBLE = /^(text\/|application\/(json|javascript|xml)|image\/svg\+xml)/;
export function isCompressibleType(contentType: string | null | undefined): boolean {
  return !!contentType && COMPRESSIBLE.test(contentType);
}

/** Abaixo disto comprimir não paga (header + CPU). */
export const MIN_COMPRESS_BYTES = 1024;

export function cacheControlFor(pathname: string): string {
  if (pathname === "/" || pathname === "/index.html") {
    return "no-cache, no-store, must-revalidate";
  }
  if (pathname.startsWith("/assets/")) {
    return "public, max-age=31536000, immutable";
  }
  return "no-cache";
}

// Cache em memória das variantes comprimidas. Chave inclui tamanho e
// mtime (arquivo trocado = variante nova). Teto simples de entradas:
// o dist inteiro tem dezenas de arquivos; 128 cobre com folga.
const cache = new Map<string, Uint8Array>();
const MAX_CACHE_ENTRIES = 128;

export function compressBytes(
  bytes: Uint8Array,
  encoding: ContentEncoding,
  cacheKey?: string,
): Uint8Array {
  if (cacheKey) {
    const hit = cache.get(cacheKey);
    if (hit) return hit;
  }
  const out =
    encoding === "br"
      ? brotliCompressSync(bytes, {
          // qualidade 9: q11 encolhe ~35 KB a mais mas leva ~4,9 s
          // na primeira compressão do bundle (medido) — o primeiro
          // jogador depois de um restart pagaria isso. q9: ~0,2 s.
          params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 9 },
        })
      : gzipSync(bytes, { level: 9 });
  const result = new Uint8Array(out);
  if (cacheKey) {
    if (cache.size >= MAX_CACHE_ENTRIES) cache.clear();
    cache.set(cacheKey, result);
  }
  return result;
}

/** Comprime a resposta se valer a pena (tipo compressível, tamanho
 * mínimo, cliente aceita). Devolve a resposta original caso contrário.
 * Usado nas respostas JSON de /actions; arquivos estáticos usam o
 * caminho com cache em serveStatic. */
export async function compressResponse(req: Request, res: Response): Promise<Response> {
  if (req.method === "HEAD" || res.headers.has("content-encoding")) return res;
  const encoding = pickEncoding(req.headers.get("accept-encoding"));
  if (!encoding || !isCompressibleType(res.headers.get("content-type"))) return res;
  const bytes = new Uint8Array(await res.arrayBuffer());
  if (bytes.length < MIN_COMPRESS_BYTES) {
    return new Response(bytes, { status: res.status, statusText: res.statusText, headers: res.headers });
  }
  const headers = new Headers(res.headers);
  headers.set("content-encoding", encoding);
  headers.set("vary", "Accept-Encoding");
  headers.delete("content-length");
  return new Response(compressBytes(bytes, encoding), {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}
