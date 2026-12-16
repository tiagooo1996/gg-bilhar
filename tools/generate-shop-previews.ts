// GG Bilhar v6.0 — gera as fotos estáticas da grade da loja.
//
// Uso: bun tools/generate-shop-previews.ts
//
// Fotografa cada taco/mesa do catálogo com o modelo 3D real (mesmo
// componente do detalhe, mesmo ângulo/enquadramento) num Chromium
// headless e grava:
//   client/src/assets/shop-preview/<id>.webp  (transparente, 342×380×1,5)
//   client/src/game/shopPreviewImages.ts      (mapa id → imagem + hash visual)
//
// A grade da loja mostra essas imagens com <img> puro: zero WebGL,
// zero foto em tempo real, zero arte de reserva trocando na frente
// do jogador ao rolar. Rode de novo quando o desenho de um item do
// catálogo mudar (cor/forma/design/feltro/modelo) — o hash visual no
// manifesto faz a grade ignorar foto velha e voltar ao caminho 3D
// até a regeneração, então nunca mostra imagem errada em silêncio.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SHOP_ITEMS } from "../client/src/game/catalog";
import { previewVisualHash, previewVisualKey } from "../client/src/game/previewSnapshot";

const ROOT = join(import.meta.dir, "..");
const OUT_DIR = join(ROOT, "client/src/assets/shop-preview");
const MANIFEST = join(ROOT, "client/src/game/shopPreviewImages.ts");
const BUILD_DIR = "/tmp/gg-shop-preview-gen";
const PORT = 4481;
const DBG = 9421;
const CHROME =
  process.env.CHROME_BIN ||
  join(process.env.HOME!, ".cache/ms-playwright/chromium-1259/chrome-linux/chrome");
if (!existsSync(CHROME)) {
  console.error(`Chromium não encontrado em ${CHROME} — defina CHROME_BIN.`);
  process.exit(1);
}

const items = SHOP_ITEMS.filter((i) => i.category === "tacos" || i.category === "mesas");
console.log(`gerando ${items.length} fotos estáticas da loja…`);

// ---- bundle do harness (mesmo código do jogo) ----------------------
rmSync(BUILD_DIR, { recursive: true, force: true });
mkdirSync(BUILD_DIR, { recursive: true });
const built = await Bun.build({
  entrypoints: [join(import.meta.dir, "shop-previews/harness.tsx")],
  outdir: BUILD_DIR,
  target: "browser",
  minify: false,
  loader: { ".webp": "file", ".glb": "file", ".png": "file", ".jpg": "file" },
  naming: { entry: "harness.js", asset: "assets/[name]-[hash].[ext]" },
});
if (!built.success) {
  for (const log of built.logs) console.error(log);
  process.exit(1);
}
writeFileSync(
  join(BUILD_DIR, "index.html"),
  `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;background:transparent}</style></head><body><div id="root"></div><script type="module" src="./harness.js"></script></body></html>`,
);
const server = Bun.serve({
  port: PORT,
  async fetch(req) {
    const path = new URL(req.url).pathname;
    const file = Bun.file(join(BUILD_DIR, path === "/" ? "index.html" : path));
    return (await file.exists()) ? new Response(file) : new Response("não achei", { status: 404 });
  },
});

// ---- Chromium headless via CDP -------------------------------------
const chrome = spawn(
  CHROME,
  [
    "--headless=new",
    "--no-sandbox",
    "--use-gl=swiftshader",
    "--enable-unsafe-swiftshader",
    `--remote-debugging-port=${DBG}`,
    "--window-size=420,520",
    "about:blank",
  ],
  { stdio: "ignore" },
);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
async function wsUrl(): Promise<string> {
  for (let i = 0; i < 60; i++) {
    try {
      const list = (await (await fetch(`http://127.0.0.1:${DBG}/json/list`)).json()) as Array<{
        type: string;
        webSocketDebuggerUrl?: string;
      }>;
      const page = list.find((t) => t.type === "page" && t.webSocketDebuggerUrl);
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {
      /* chrome ainda subindo */
    }
    await sleep(200);
  }
  throw new Error("Chromium não respondeu no CDP");
}
const ws = new WebSocket(await wsUrl());
await new Promise((r) => ws.addEventListener("open", r, { once: true }));
let seq = 0;
const pend = new Map<number, (v: unknown) => void>();
ws.addEventListener("message", (e) => {
  const m = JSON.parse(String(e.data)) as { id?: number; result?: unknown };
  if (m.id && pend.has(m.id)) {
    pend.get(m.id)!(m.result);
    pend.delete(m.id);
  }
});
const send = (method: string, params: Record<string, unknown> = {}) => {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise<unknown>((r) => pend.set(id, r));
};
const ev = async (expr: string): Promise<unknown> => {
  const res = (await send("Runtime.evaluate", {
    expression: expr,
    returnByValue: true,
    awaitPromise: true,
  })) as { result?: { value?: unknown }; exceptionDetails?: { text?: string } } | undefined;
  if (res?.exceptionDetails) throw new Error(`harness: ${res.exceptionDetails.text ?? "erro"}`);
  return res?.result?.value;
};

try {
  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", {
    width: 420,
    height: 520,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await send("Page.navigate", { url: `http://127.0.0.1:${PORT}/` });
  for (let i = 0; i < 60; i++) {
    if ((await ev("Array.isArray(window.__shopPreviewIds)")) === true) break;
    await sleep(250);
  }
  const ids = (await ev("window.__shopPreviewIds")) as string[];
  if (!Array.isArray(ids) || ids.length !== items.length) {
    throw new Error(`harness listou ${ids?.length} itens, catálogo tem ${items.length}`);
  }

  mkdirSync(OUT_DIR, { recursive: true });
  const entries: Array<{ id: string; hash: string; bytes: number }> = [];
  for (const item of items) {
    let totalBytes = 0;
    for (const wide of [false, true]) {
      const dataUrl = (await ev(
        `window.__renderShopPreview(${JSON.stringify(item.id)}, ${wide})`,
      )) as string;
      const match = /^data:image\/(webp|png);base64,(.+)$/.exec(dataUrl ?? "");
      if (!match) throw new Error(`foto inválida de ${item.id}`);
      if (match[1] !== "webp") throw new Error(`foto de ${item.id} não é webp (${match[1]})`);
      const bytes = Buffer.from(match[2]!, "base64");
      if (bytes.length < 3000) throw new Error(`foto de ${item.id} suspeita: ${bytes.length} bytes`);
      writeFileSync(join(OUT_DIR, `${item.id}${wide ? "-wide" : ""}.webp`), bytes);
      totalBytes += bytes.length;
      await sleep(120); // desmonta o preview anterior antes do próximo
    }
    entries.push({
      id: item.id,
      hash: previewVisualHash(previewVisualKey(item)),
      bytes: totalBytes,
    });
    console.log(`  ${item.id}.webp + wide ${(totalBytes / 1024).toFixed(1)} KB`);
  }

  const varName = (id: string) =>
    "img_" + id.replace(/[^a-zA-Z0-9]+(.)/g, (_, c: string) => c.toUpperCase());
  const manifest = `// GERADO por tools/generate-shop-previews.ts — não editar à mão.
// Fotos estáticas da grade da loja (v6.0): cada taco/mesa fotografado
// do modelo 3D real no build, mesmo ângulo/enquadramento do detalhe.
// A grade mostra <img> puro (zero WebGL rolando). O hash é a
// assinatura visual do item na geração: se o Admin mudar o desenho,
// o hash não bate e a grade volta ao caminho 3D/foto em tempo real
// até rodar o gerador de novo — nunca imagem velha em silêncio.
${entries.map((e) => `import ${varName(e.id)} from "../assets/shop-preview/${e.id}.webp";\nimport ${varName(e.id)}Wide from "../assets/shop-preview/${e.id}-wide.webp";`).join("\n")}

export interface ShopPreviewImage {
  /** cartão da grade (retrato, aspecto do palco 185px) */
  src: string;
  /** superfícies deitadas (fragmentos/perfil/vitrine/evento) */
  wideSrc: string;
  visualHash: string;
}

export const SHOP_PREVIEW_IMAGES: Record<string, ShopPreviewImage> = {
${entries.map((e) => `  ${JSON.stringify(e.id)}: { src: ${varName(e.id)}, wideSrc: ${varName(e.id)}Wide, visualHash: ${JSON.stringify(e.hash)} },`).join("\n")}
};
`;
  writeFileSync(MANIFEST, manifest);
  const total = entries.reduce((s, e) => s + e.bytes, 0);
  console.log(
    `pronto: ${entries.length} itens × 2 formatos, ${(total / 1024).toFixed(0)} KB no total, manifesto em client/src/game/shopPreviewImages.ts`,
  );
} finally {
  chrome.kill();
  server.stop(true);
}
