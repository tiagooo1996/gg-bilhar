// GG Bilhar — servidor standalone (Versão 2.42).
//
// O jogo nasceu como espaço do Muse: o navegador chama o servidor por
// POST ./actions e o runtime do Muse (@hatch/space-sdk) fornecia o banco,
// os arquivos e a execução das ações. Este arquivo é o equivalente
// standalone disso, para rodar fora do Muse (Render, plano free):
//
// - escuta em process.env.PORT (o Render exige);
// - serve o cliente compilado (client/dist) com fallback SPA;
// - despacha POST /actions para o MESMO módulo server/src/actions.ts,
//   com o MESMO formato de Ctx que o runtime do Muse entrega
//   (database, storage/blobs, privileged handlers) — nenhuma ação foi
//   reescrita ou adaptada para este servidor;
// - o banco é escolhido pela variável DATABASE_URL (ver schema.ts):
//   com ela, o Postgres do Supabase (pg.ts + schema pg-core, com as
//   migrations de supabase/ aplicadas na subida); sem ela, o SQLite
//   local (libsql + drizzle), com as migrations de drizzle/ aplicadas
//   na subida, exatamente como o jogo roda hoje;
// - o APK do jogo (apk/gg-bilhar.apk, quando existir no checkout) é
//   servido em GET /gg-bilhar.apk para o botão discreto "Baixar o app"
//   da tela inicial — o arquivo é o mesmo APK compilado pela pipeline
//   em apk/build-manual/ e não vai para dentro do bundle web.
// - os handlers privilegiados (server/src/privileged.ts) rodam no mesmo
//   processo e leem o ambiente do servidor — a chave da InfinitePay
//   (INFINITE_PAY_API_KEY) nunca é logada nem devolvida a nenhuma ação.
//
// O que este servidor NÃO faz (limites honestos da v2.42):
// - não tem agente, inferência nem ferramentas do Muse (ctx.agent,
//   ctx.inference, ctx.tool): nenhuma ação do jogo usa isso hoje; se uma
//   ação futura usar, ela falha com erro claro em vez de silencioso.
// - ctx.invalidateQueries() é no-op: no Muse ele avisa os clientes
//   abertos via bridge; aqui cada cliente invalida o próprio cache
//   React Query depois das mutações, como já faz.
//
// Variáveis de ambiente (nenhuma secreta vai para arquivo ou log):
// - PORT: porta HTTP (o Render define; padrão 3000).
// - GG_DATA_DIR: onde ficam app.db e os blobs (padrão ./data).
// - DATABASE_URL: string de conexão do Postgres do Supabase
//   (Settings → Database → Connection string → URI, com a senha do
//   banco). SEM ela, o jogo roda no SQLite local — que no plano free
//   do Render é efêmero e se perde a cada redeploy/reinício. COM ela,
//   os dados vivem no Postgres e sobrevivem a tudo. O host da string
//   é resolvido para IPv4 antes de conectar (pg.ts), porque o DNS do
//   Render devolve o host do Supabase em IPv6 e a conexão é recusada.
//   Se a direta falhar, o servidor tenta sozinho o Session Pooler do
//   Supabase (Supavisor, porta 6543) com a mesma senha — ver pg.ts
//   (buildPoolerUrl). O log de boot diz qual dos dois caminhos
//   funcionou; se nenhum funcionar, o servidor morre com o motivo
//   exato de cada tentativa em vez de fingir que o banco está ligado.
//   A string nunca é logada nem devolvida a nenhuma ação: só booleanos
//   (configurada ou não), no painel Admin e no /healthz.
// - INFINITE_PAY_API_KEY: chave do Checkout da InfinitePay (v2.42) —
//   lida só pelos handlers privilegiados; nunca aparece em log,
//   arquivo ou tela.

import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@libsql/client";
import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import {
  createPrivilegedExecutor,
  isAction,
  type ActionDefinition,
  type BlobClient,
  type BlobMetadata,
  type Ctx,
  type PrivilegedTransport,
} from "@hatch/space-sdk";
import { Actions } from "./actions";
import {
  GENERIC_ACTION_ERROR,
  MAX_ACTION_BODY_BYTES,
  isSafeClientErrorMessage,
  withSecurityHeaders,
} from "./httpHardening";
import { createIpRateLimiter } from "./ipRateLimit";
import {
  MIN_COMPRESS_BYTES,
  cacheControlFor,
  compressBytes,
  compressResponse,
  isCompressibleType,
  pickEncoding,
} from "./staticCompression";
import { LiveSocketHub, newLiveSocketData, type LiveSocketData } from "./liveSocket";
import { PrivilegedHandlers } from "./privileged";
import * as schema from "./schema";
import {
  applyPgMigrations,
  countPgGameTables,
  createPgConnection,
  type PgDb,
} from "./pg";

// ------------------------------------------------------------ caminhos -----

// Raiz do repositório: sobe de server/src até a pasta que tem
// package.json + drizzle/ + client/dist. Funciona tanto com
// `bun run server/src/standalone.ts` quanto com o servidor compilado.
function findRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(process.cwd()),
    resolve(here, "..", ".."),
    resolve(here, ".."),
  ];
  for (const c of candidates) {
    try {
      const pkg = Bun.file(join(c, "package.json"));
      if (pkg.size > 0) return c;
    } catch {
      // tenta o próximo candidato
    }
  }
  return resolve(here, "..", "..");
}

const ROOT = findRoot();
const DATA_DIR = process.env.GG_DATA_DIR
  ? resolve(process.env.GG_DATA_DIR)
  : join(ROOT, "data");
const DB_PATH = join(DATA_DIR, "app.db");
const BLOBS_DIR = join(DATA_DIR, "blobs");
const DIST_DIR = join(ROOT, "client", "dist");
const MIGRATIONS_DIR = join(ROOT, "drizzle");

const PORT = Number(process.env.PORT ?? 3000);
if (!Number.isInteger(PORT) || PORT <= 0 || PORT > 65535) {
  console.error(`[gg-bilhar] PORT inválida: ${process.env.PORT ?? ""}`);
  process.exit(1);
}

const databaseUrlConfigured = (process.env.DATABASE_URL ?? "").trim().length > 0;
const infinitePayConfigured = (process.env.INFINITE_PAY_API_KEY ?? "").trim().length > 0;

// ------------------------------------------------------------------ db -----
// Dois modos, escolhidos pela variável DATABASE_URL (ver schema.ts):
// - COM DATABASE_URL: Postgres do Supabase (pg.ts + schema pg-core).
//   As migrations supabase/migrations/0001–0022 são aplicadas na subida
//   (idempotente — com o banco pronto, não muda nada). Se a conexão
//   falhar ou faltar tabela, o servidor MORRE com erro claro no log em
//   vez de subir fingindo que o banco está ligado.
// - SEM DATABASE_URL: SQLite local em disco (libsql + drizzle), com as
//   migrations drizzle/0001–0035 aplicadas na subida, como sempre.

// Os diretórios são criados ANTES de abrir o banco: o cliente libsql
// falha se a pasta ainda não existir.
await mkdir(DATA_DIR, { recursive: true });
await mkdir(BLOBS_DIR, { recursive: true });

let db: LibSQLDatabase<typeof schema> | PgDb;
let pgPool: import("pg").Pool | null = null;

if (databaseUrlConfigured) {
  const pg = await createPgConnection(process.env.DATABASE_URL as string);
  pgPool = pg.pool;
  try {
    await applyPgMigrations(pg.pool, ROOT);
    const tables = await countPgGameTables(pg.pool);
    console.log(
      `[gg-bilhar] Postgres ligado via ${pg.via === "pooler" ? `Session Pooler (Supavisor) em ${pg.viaHost ?? "?"}` : "conexão direta (IPv4)"}: ${tables}/35 tabelas do jogo no banco`,
    );
    if (tables < 35) {
      throw new Error(
        `só ${tables}/35 tabelas do jogo existem no Postgres — rode as migrations supabase/migrations/0001–0022 no SQL Editor do Supabase`,
      );
    }
  } catch (e) {
    console.error("[gg-bilhar] ERRO: não consegui ligar no Postgres (DATABASE_URL).", e);
    console.error(
      "[gg-bilhar] Confira a string de conexão no painel do Render e o status do projeto no Supabase. O servidor não subiu em modo local para não fingir que o banco está ligado.",
    );
    await pg.pool.end().catch(() => {});
    process.exit(1);
  }
  db = pg.db;
} else {
  const libsql = createClient({ url: `file:${DB_PATH}` });
  db = drizzle(libsql, { schema });
  // Aplica as migrations SQLite (drizzle/0001–0035) na subida. O
  // migrador do drizzle grava o que já foi aplicado e só roda o que
  // falta — subir de novo com o banco pronto não reaplica nada.
  await migrate(db, { migrationsFolder: MIGRATIONS_DIR });
}

// --------------------------------------------------------------- blobs -----
// BlobClient em disco, com o mesmo contrato do runtime do Muse:
// put(key, bytes, { contentType }), getUrl(key) -> /blobs/<key>.
// O contentType vai num sidecar <key>.meta.json, porque a chave do jogo
// (profile-photo/<id>) não tem extensão para adivinhar o tipo.

function assertSafeKey(key: string): void {
  if (!key || key.startsWith("/") || key.includes("..") || key.includes("\\")) {
    throw new Error(`Chave de blob inválida: ${key}`);
  }
}

function blobPath(key: string): string {
  return join(BLOBS_DIR, ...key.split("/"));
}

function blobMetaPath(key: string): string {
  return `${blobPath(key)}.meta.json`;
}

async function readMeta(key: string): Promise<{ contentType: string } | null> {
  try {
    const raw = await readFile(blobMetaPath(key), "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && "contentType" in parsed) {
      return { contentType: String((parsed as { contentType: unknown }).contentType) };
    }
    return null;
  } catch {
    return null;
  }
}

const blobs: BlobClient = {
  async put(key, data, options) {
    assertSafeKey(key);
    const bytes =
      typeof data === "string"
        ? Buffer.from(data, "utf8")
        : data instanceof Blob
          ? Buffer.from(await data.arrayBuffer())
          : Buffer.from(data as ArrayBuffer);
    const path = blobPath(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, bytes);
    await writeFile(
      blobMetaPath(key),
      JSON.stringify({ contentType: options?.contentType ?? "application/octet-stream" }),
      "utf8",
    );
  },

  async getUrl(key) {
    assertSafeKey(key);
    return `/blobs/${key.split("/").map(encodeURIComponent).join("/")}`;
  },

  async delete(key) {
    assertSafeKey(key);
    await rm(blobPath(key), { force: true });
    await rm(blobMetaPath(key), { force: true });
  },

  async head(key): Promise<BlobMetadata | null> {
    assertSafeKey(key);
    try {
      const info = await stat(blobPath(key));
      if (!info.isFile()) return null;
      const meta = await readMeta(key);
      return {
        key,
        contentType: meta?.contentType ?? "application/octet-stream",
        size: info.size,
        sizeBytes: info.size,
        etag: `${info.size}-${info.mtimeMs}`,
        visibility: "public",
        createdAtMs: info.birthtimeMs,
        updatedAtMs: info.mtimeMs,
        public: true,
      };
    } catch {
      return null;
    }
  },

  async list(prefix = ""): Promise<BlobMetadata[]> {
    const out: BlobMetadata[] = [];
    async function walk(dir: string, rel: string): Promise<void> {
      let entries;
      try {
        entries = await readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const relPath = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) await walk(join(dir, e.name), relPath);
        else if (!e.name.endsWith(".meta.json")) {
          const meta = await blobs.head(relPath);
          if (meta && (!prefix || meta.key.startsWith(prefix))) out.push(meta);
        }
      }
    }
    await walk(BLOBS_DIR, "");
    return out;
  },
};

// ---------------------------------------------------------- privileged -----
// O transporte privilegiado é o próprio conjunto de handlers do jogo
// (server/src/privileged.ts): eles leem o ambiente do processo e
// devolvem só booleanos, URLs de checkout e vereditos de pagamento —
// a chave da InfinitePay nunca sai daqui.

const privilegedTransport: PrivilegedTransport = async (contract, args) => {
  const entry = PrivilegedHandlers.entries.find((e) => e.contract.name === contract.name);
  if (!entry) {
    throw new Error(`Handler privilegiado '${contract.name}' não configurado no servidor standalone.`);
  }
  return entry.handler(args);
};

// ----------------------------------------------------------------- ctx -----
// O Ctx que as ações recebem é o mesmo formato do runtime do Muse.
// agent / inference / tool não existem fora do Muse: nenhuma ação do
// jogo usa esses campos hoje; se uma ação futura usar, falha com erro
// claro em vez de fingir que funcionou.

function unavailable(what: string): never {
  throw new Error(`${what} não está disponível no servidor standalone.`);
}

function createCtx(def: ActionDefinition): Ctx {
  return {
    slug: "gg-bilhar",
    invocationId: randomUUID(),
    spaceDir: ROOT,
    db: (() => db) as Ctx["db"],
    blobs,
    executePrivileged: createPrivilegedExecutor(
      def.privileged ?? [],
      privilegedTransport,
    ).executePrivileged,
    invalidateQueries: () => {},
    emit: () => {},
    agent: {
      spawnTask: async () => unavailable("Tarefas de agente (ctx.agent)"),
      send: async () => unavailable("Tarefas de agente (ctx.agent)"),
      status: async () => unavailable("Tarefas de agente (ctx.agent)"),
    } as Ctx["agent"],
    inference: {
      complete: async () => unavailable("Inferência (ctx.inference)"),
    } as Ctx["inference"],
    tool: {} as Ctx["tool"],
  };
}

// ------------------------------------------------------------- actions -----
// O cliente (client/src/api.ts) faz POST ./actions com
// { action, args, actionCallId } e espera { data } ou { error }.
// O despachante valida os argumentos e a resposta com os mesmos
// schemas zod da definição da ação, como o worker do Muse faz.

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  return "Erro interno do servidor.";
}

// A5 — rate limiting global por IP (backstop contra floods), com
// balde próprio e maior para as ações da partida ao vivo (v2.80).
// Lógica e números em ./ipRateLimit.ts, cobertos por teste.
const ipAllowed = createIpRateLimiter();

/** Lê o corpo em streaming com teto em BYTES (v4.9): aborta assim
 * que o teto estoura, sem carregar o corpo inteiro na memória.
 * Antes req.text() lia tudo e só depois media — corpo gigante (ou
 * infinito, chunked sem content-length) enchia a memória do Render
 * free antes de qualquer recusa. Devolve null se exceder o teto. */
async function readBodyWithLimit(
  req: Request,
  limitBytes: number,
): Promise<string | null> {
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > limitBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function handleActions(req: Request, ip: string): Promise<Response> {
  // M26 (v3.0): limite de corpo — content-length declarado acima do
  // teto é recusado sem ler; corpo real é lido em streaming com o
  // mesmo teto (header pode mentir/omitir).
  const declared = Number(req.headers.get("content-length") ?? 0);
  if (Number.isFinite(declared) && declared > MAX_ACTION_BODY_BYTES) {
    return json({ error: "Requisição grande demais." }, 413);
  }
  let body: unknown;
  try {
    const text = await readBodyWithLimit(req, MAX_ACTION_BODY_BYTES);
    if (text === null) {
      return json({ error: "Requisição grande demais." }, 413);
    }
    body = JSON.parse(text) as unknown;
  } catch {
    return json({ error: "Corpo da requisição inválido: esperado JSON." }, 400);
  }
  const actionName =
    body && typeof body === "object" && "action" in body
      ? String((body as { action: unknown }).action)
      : "";
  const args =
    body && typeof body === "object" && "args" in body
      ? (body as { args: unknown }).args
      : {};
  // A5: limite por IP depois de saber a ação (balde ao vivo separado).
  if (!ipAllowed(ip, actionName)) {
    return json({ error: "Muitas requisições. Aguarde um pouco e tente de novo." }, 429);
  }
  const def = (Actions as Record<string, unknown>)[actionName];
  if (!def || !isAction(def)) {
    return json({ error: `Ação desconhecida: ${actionName || "(vazia)"}` }, 404);
  }
  let parsedArgs: unknown;
  try {
    parsedArgs = def.request.parse(args ?? {});
  } catch (e) {
    // B2: o detalhe do Zod (nomes de campos, limites) vai só para o
    // log do servidor — o cliente recebe uma mensagem genérica.
    console.error(`[gg-bilhar] argumentos inválidos para ${actionName}:`, errorMessage(e));
    return json({ error: "Argumentos inválidos. Confira os dados e tente de novo." }, 400);
  }
  try {
    const result = await def.handler(createCtx(def), parsedArgs);
    const data = def.response.parse(result);
    return json({ data });
  } catch (e) {
    // A5: erros marcados com statusCode (ex.: 429 de rate limit)
    // devolvem o próprio status, com a mensagem genérica.
    const statusCode = (e as { statusCode?: unknown } | null)?.statusCode;
    if (typeof statusCode === "number") {
      return json({ error: e instanceof Error ? e.message : "Muitas tentativas. Aguarde um pouco e tente de novo." }, statusCode);
    }
    // As ações lançam Error com mensagens em português feitas para o
    // jogador ("E-mail ou senha incorretos", "Saldo insuficiente"...):
    // devolve a mensagem com 400 para o cliente mostrar. M26 (v3.0):
    // detalhe interno (SQL/banco/rede/stack) NUNCA vaza — vira 500
    // genérico e o detalhe fica só no log do servidor.
    if (e instanceof Error && isSafeClientErrorMessage(e.message)) {
      console.error(`[gg-bilhar] ação ${actionName} falhou: ${e.message}`);
      return json({ error: e.message }, 400);
    }
    console.error(`[gg-bilhar] ação ${actionName} falhou (interno):`, e);
    return json({ error: GENERIC_ACTION_ERROR }, 500);
  }
}

// -------------------------------------------------------------- static -----
// client/dist com fallback SPA: arquivo existe -> serve; senão, e não
// for /assets/*, devolve index.html para o React resolver a rota.

function safeJoin(base: string, rel: string): string | null {
  const resolved = resolve(base, `.${sep}${rel}`);
  return resolved === base || resolved.startsWith(base + sep) ? resolved : null;
}

async function serveStatic(pathname: string, req: Request): Promise<Response> {
  const rel = pathname === "/" ? "/index.html" : pathname;
  const filePath = safeJoin(DIST_DIR, rel);
  if (filePath) {
    const file = Bun.file(filePath);
    if (await file.exists()) {
      // v2.68: index nunca em cache (aponta para o bundle novo);
      // assets com hash imutáveis. v3.0: brotli/gzip negociado —
      // bundle 1,7 MB vira ~388 KB (br) / ~474 KB (gzip) no celular,
      // comprimido uma vez e guardado em memória.
      const headers: Record<string, string> = {
        "cache-control": cacheControlFor(rel),
        vary: "Accept-Encoding",
      };
      if (file.type) headers["content-type"] = file.type;
      const encoding = pickEncoding(req.headers.get("accept-encoding"));
      if (encoding && file.size >= MIN_COMPRESS_BYTES && isCompressibleType(file.type)) {
        headers["content-encoding"] = encoding;
        if (req.method === "HEAD") return new Response(null, { headers });
        const bytes = new Uint8Array(await file.arrayBuffer());
        const cacheKey = `${filePath}:${file.size}:${file.lastModified}:${encoding}`;
        return new Response(compressBytes(bytes, encoding, cacheKey), { headers });
      }
      if (req.method === "HEAD") {
        headers["content-length"] = String(file.size);
        return new Response(null, { headers });
      }
      return new Response(file, { headers });
    }
  }
  if (pathname.startsWith("/assets/")) return new Response("Não encontrado.", { status: 404 });
  const index = Bun.file(join(DIST_DIR, "index.html"));
  if (await index.exists()) {
    return new Response(index, {
      headers: { "cache-control": "no-cache, no-store, must-revalidate" },
    });
  }
  return new Response("Cliente não compilado: rode `bun run build` antes de subir o servidor.", {
    status: 503,
  });
}

async function serveBlob(pathname: string): Promise<Response> {
  const key = decodeURIComponent(pathname.slice("/blobs/".length));
  try {
    assertSafeKey(key);
  } catch {
    return new Response("Não encontrado.", { status: 404 });
  }
  const file = Bun.file(blobPath(key));
  if (!(await file.exists())) return new Response("Não encontrado.", { status: 404 });
  const meta = await readMeta(key);
  if (meta?.contentType) {
    return new Response(file, { headers: { "content-type": meta.contentType } });
  }
  return new Response(file);
}

// Download do aplicativo (Versão 2.44): o botão discreto "Baixar o
// app" da tela inicial aponta para /gg-bilhar.apk. O arquivo é o APK
// compilado pela pipeline em apk/build-manual/ e fica no checkout do
// Render (apk/gg-bilhar.apk) — não é gerado aqui nem vai para o
// bundle web. Sem o arquivo no disco, a rota devolve 404 e o cliente
// esconde o botão (o probe HEAD confere o content-type antes de
// mostrar). HEAD devolve só os cabeçalhos, sem o corpo.
const APK_PATH = join(ROOT, "apk", "gg-bilhar.apk");
const APK_HEADERS = {
  "content-type": "application/vnd.android.package-archive",
  "content-disposition": 'attachment; filename="gg-bilhar.apk"',
};

async function serveApk(method: string): Promise<Response> {
  const file = Bun.file(APK_PATH);
  if (!(await file.exists())) return new Response("Não encontrado.", { status: 404 });
  const headers: Record<string, string> = {
    ...APK_HEADERS,
    "content-length": String(file.size),
  };
  if (method === "HEAD") return new Response(null, { headers });
  return new Response(file, { headers });
}

// -------------------------------------------------------------- server -----

// v2.81 (WebSocket): conexão persistente da partida ao vivo em /ws —
// mira e estado empurrados na hora; o long-poll HTTP continua como
// fallback automático no cliente. Autenticação e regras vivem em
// liveSocket.ts (mesmas ações do HTTP).
const liveHub = new LiveSocketHub((def) => createCtx(def));

const server = Bun.serve<LiveSocketData>({
  port: PORT,
  hostname: "0.0.0.0",
  websocket: {
    maxPayloadLength: 4096,
    idleTimeout: 60,
    open(ws) {
      liveHub.handleOpen(ws);
    },
    message(ws, message) {
      void liveHub.handleMessage(ws, message as string | Buffer);
    },
    close(ws) {
      liveHub.handleClose(ws);
    },
  },
  async fetch(req, srv) {
    let res = await handleFetch(req, srv);
    // v3.0: JSON grande de /actions (estado da partida, catálogo)
    // também vai comprimido quando o cliente aceita.
    if (res && new URL(req.url).pathname === "/actions") {
      res = await compressResponse(req, res);
    }
    // M26: headers de segurança em toda resposta HTTP (o upgrade de
    // WebSocket devolve undefined e não passa por aqui).
    return res ? withSecurityHeaders(res) : res;
  },
});

async function handleFetch(
  req: Request,
  srv: { upgrade: (req: Request, opts: { data: LiveSocketData }) => boolean },
): Promise<Response | undefined> {
    const url = new URL(req.url);
    const pathname = url.pathname;
    try {
      if (pathname === "/ws") {
        // Só a própria origem abre socket (site e WebView do APK são
        // a mesma origem); sem Origin (teste local) também entra, mas
        // a autenticação da primeira mensagem continua obrigatória.
        const origin = req.headers.get("origin");
        if (origin) {
          let originHost = "";
          try {
            originHost = new URL(origin).host;
          } catch {
            originHost = "";
          }
          if (!originHost || originHost !== req.headers.get("host")) {
            return json({ error: "Origem não permitida." }, 403);
          }
        }
        if (srv.upgrade(req, { data: newLiveSocketData() })) return undefined;
        return json({ error: "WebSocket não disponível." }, 400);
      }
      if (pathname === "/actions") {
        if (req.method !== "POST") {
          return json({ error: "Use POST em /actions." }, 405);
        }
        // A5: limite global por IP (x-forwarded-for do proxy do Render).
        const ip =
          req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
        return await handleActions(req, ip);
      }
      if (pathname === "/healthz" && req.method === "GET") {
        return json({
          ok: true,
          mode: databaseUrlConfigured ? "postgres" : "local",
          time: new Date().toISOString(),
        });
      }
      if (pathname.startsWith("/blobs/") && req.method === "GET") {
        return await serveBlob(pathname);
      }
      if (pathname === "/gg-bilhar.apk" && (req.method === "GET" || req.method === "HEAD")) {
        return await serveApk(req.method);
      }
      if (req.method === "GET" || req.method === "HEAD") {
        return await serveStatic(pathname, req);
      }
      return new Response("Não encontrado.", { status: 404 });
    } catch (e) {
      console.error("[gg-bilhar] erro no servidor:", e);
      return json({ error: "Erro interno do servidor." }, 500);
    }
}

console.log(`[gg-bilhar] servidor standalone v2.42 no ar em http://0.0.0.0:${server.port}`);
console.log(
  databaseUrlConfigured
    ? "[gg-bilhar] banco: Postgres do Supabase (DATABASE_URL configurada)"
    : `[gg-bilhar] banco: SQLite local em ${DB_PATH} (migrations de drizzle/ aplicadas) — no plano free do Render o disco é efêmero, os dados se perdem a cada redeploy`,
);
console.log(`[gg-bilhar] blobs em ${BLOBS_DIR} · cliente em ${DIST_DIR}`);
console.log(
  `[gg-bilhar] DATABASE_URL configurada: ${databaseUrlConfigured ? "sim" : "não"} · InfinitePay configurada: ${infinitePayConfigured ? "sim" : "não"}`,
);
// A4: o fallback de dono (primeiro perfil criado) continua valendo,
// mas o boot avisa quando o ADMIN_EMAIL não está configurado — o
// Tiago precisa setar a variável no Render (o aviso também aparece no
// Painel Admin, em adminGetSettings.ownerEmailConfigured).
if (!(process.env.ADMIN_EMAIL ?? "").trim()) {
  console.log(
    "[gg-bilhar] AVISO: ADMIN_EMAIL não configurado — o dono do Painel Admin é o primeiro perfil criado no banco. Configure ADMIN_EMAIL no Render com o e-mail do dono.",
  );
}
console.log(
  `[gg-bilhar] SSV de anúncios: AdMob ${process.env.ADMOB_SSV_KEY ? "configurado" : "NÃO configurado"} · Unity ${process.env.UNITY_SSV_SECRET ? "configurado" : "NÃO configurado"} — sem as chaves, verifyAdReward devolve configured:false e o watchAd continua valendo só a confirmação do cliente (ver relatório da auditoria 2026-12-08).`,
);

process.on("SIGTERM", () => {
  server.stop();
  if (pgPool) {
    pgPool.end().finally(() => process.exit(0));
  } else {
    process.exit(0);
  }
});
