// GG Bilhar — Postgres do Supabase no servidor standalone.
//
// Usado só quando DATABASE_URL está configurada (ver schema.ts). O
// pool `pg` conecta na string de conexão do Supabase (Settings →
// Database → Connection string → URI, com a senha do banco) e o
// drizzle trabalha com o schema pg-core (schema-pg.ts).
//
// Conexão:
// - Supabase exige SSL. O `pg` não verifica a cadeia do certificado
//   por padrão nesse ambiente, então usamos ssl com
//   rejectUnauthorized: false — o mesmo que a maioria dos clientes
//   Node faz com o Supabase. Só desliga o SSL quando a própria URL
//   traz sslmode=disable (banco local de teste, sem TLS).
// - Fallback automático para o Session Pooler (Supavisor): se a
//   conexão direta falhar, o servidor tenta os hosts do pooler —
//   porque o host direto do Supabase é IPv6-only (não tem registro
//   A, confirmado por DNS em 2026-12-07) e o Render recusa o IPv6
//   (ECONNREFUSED, errno -111). O pooler é IPv4 e é o único caminho
//   viável a partir do Render.
// - O host do pooler NÃO dá para derivar da região: a base de
//   conhecimento do Supabase diz que o host parece
//   `aws-1-us-east-2.pooler.supabase.com`, que o número é um índice
//   de cluster (não parte da região), que uma região pode ter mais
//   de um, e que `aws-0` não é um padrão seguro — o host certo só
//   existe no diálogo Connect do painel. Por isso o servidor tenta
//   os candidatos em paralelo (aws-0 e aws-1 × regiões candidatas,
//   começando por us-west-2, a região do projeto) e para no primeiro
//   que conectar. O erro "tenant/user not found" do pooler é
//   problema de host/usuário, nunca de senha: ele aparece quando o
//   cluster não conhece o tenant (região ou índice errado).
// - Escape: se o dono souber o host exato (Connect → Session
//   pooler), pode fixá-lo com SUPABASE_POOLER_HOST ou a string
//   completa com SUPABASE_POOLER_URL — sem isso o servidor tenta os
//   candidatos sozinho, sem o dono precisar mexer em nada.
// - IPv4 forçado na direta (resolveDatabaseUrlToIPv4): resolve o
//   host com consulta explícita de registro A (resolve4). O host
//   direto do Supabase NÃO TEM registro A (só AAAA), então a
//   resolução falha com ENODATA e o log diz isso explicitamente —
//   a tentativa direta usa a string original (IPv6) e falha rápido
//   no Render. O hostname original vai como SNI (ssl.servername)
//   para o TLS continuar identificando o servidor certo.
// - Pool pequeno (máx. 5 conexões): o plano free do Render tem 512 MB
//   de RAM e o Supabase free limita conexões simultâneas. O jogo faz
//   uma consulta por ação; 5 conexões sobram.
// - Timeouts curtos: se o banco não responder em 10s na subida, o
//   servidor morre com erro claro no log em vez de ficar no ar sem
//   banco (toda ação falharia do mesmo jeito, mas sem explicar nada).
//   As tentativas do pooler rodam em paralelo com limite de ~10s
//   cada, para a subida não passar de ~15s mesmo se todos os
//   candidatos falharem.
//
// Migrations: na subida, o servidor aplica supabase/migrations/
// 0001–0022.sql na ordem, com UM cliente do pool. Os arquivos são
// idempotentes (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS), então
// rodar de novo com o banco pronto não muda nada — é só uma rede de
// segurança: se o dono já rodou a migration no SQL Editor do
// Supabase, aqui não acontece nada; se não rodou, o servidor cria as
// 35 tabelas sozinho na primeira subida. RLS é ativado pelos arquivos,
// sem policies: o servidor conecta como dono das tabelas e não é
// afetado pelo RLS.
//
// Nenhum segredo vai para arquivo ou log: a string de conexão só
// existe na variável de ambiente e no objeto Pool em memória.

import { resolve4 } from "node:dns/promises";
import { readFile } from "node:fs/promises";
import { isIP } from "node:net";
import { join } from "node:path";
import { Pool } from "pg";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import * as pgSchema from "./schema-pg";

export type PgDb = NodePgDatabase<typeof pgSchema>;

/** Arquivos de migration do Supabase, na ordem em que devem rodar. */
const PG_MIGRATION_FILES = [
  "0001_gg_bilhar_schema.sql",
  "0002_profile_login_email_senha.sql",
  "0003_purchase_orders_infinitepay.sql",
  "0004_app_reward.sql",
  "0005_live_sessions.sql",
  "0006_sessions.sql",
  "0007_match_history_tournament.sql",
  "0008_ad_window.sql",
  "0009_punishments.sql",
  "0010_equipped_balls.sql",
  "0011_tournament_events_no_bots.sql",
  "0012_seguranca_sessoes_ledger.sql",
  "0013_likes_perfil_publico.sql",
  "0014_login_streak.sql",
  "0015_liga_gg.sql",
  "0016_presenca_amigos.sql",
  "0017_chat_amigos.sql",
  "0018_loja_premium.sql",
  "0019_frases_rapidas.sql",
  "0020_liga_sentinela.sql",
  "0021_fragmentos_tacos.sql",
  "0022_avisos_bau_drop.sql",
] as const;

export interface PgConnection {
  pool: Pool;
  db: PgDb;
  /** Qual caminho de conexão funcionou: direta (IPv4) ou pooler. */
  via: "direto-ipv4" | "pooler";
  /** Host do pooler que funcionou (só quando via === "pooler"). */
  viaHost?: string;
}

/** Código de erro curto de um erro do `pg`/rede (ex.:
 * ECONNREFUSED, 28P01, ETIMEDOUT, ENOTFOUND). Vai para o log e para
 * a mensagem final — nunca inclui a string de conexão nem a senha. */
function errorCode(e: unknown): string {
  if (e && typeof e === "object" && "code" in e) {
    const code = (e as { code: unknown }).code;
    if (typeof code === "string" && code.length > 0) return code;
  }
  // Erros de TLS/rede do `pg` às vezes não trazem `.code`: procura o
  // token conhecido na mensagem (ex.: ECONNREFUSED aparece no texto
  // do erro de conexão). Sem token, fica "sem-codigo" — honesto.
  const msg = e instanceof Error ? e.message : String(e);
  const found = /(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|ENODATA|EAI_AGAIN|28P01|XX000|3D000|42P01)/.exec(msg);
  if (found?.[1]) return found[1];
  return "sem-codigo";
}

/** Primeira linha da mensagem de erro, sem quebras de linha. */
function errorLine(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.split("\n")[0]?.trim() || "erro desconhecido";
}

/** Tira a senha da DATABASE_URL de um texto (log/mensagem), para
 * nenhuma senha vazar nem por acidente numa mensagem de erro do
 * driver. A senha é extraída da própria URL e nunca é logada. */
function redactPassword(databaseUrl: string, text: string): string {
  let password = "";
  try {
    password = new URL(databaseUrl).password;
  } catch {
    return text;
  }
  if (!password) return text;
  let decoded = password;
  try {
    decoded = decodeURIComponent(password);
  } catch {
    // fica com a forma codificada
  }
  let out = text;
  for (const secret of [password, decoded]) {
    if (secret) out = out.split(secret).join("***");
  }
  return out;
}

/** Regiões candidatas do pooler, em ordem de probabilidade. A
 * primeira é us-west-2: o print das configurações do projeto dizia
 * essa região e o IPv6 do host direto (2600:1f14:359d:...) cai na
 * faixa AWS 2600:1f14::/34, que é us-west-2. As outras são as
 * regiões que o dono pode ter escolhido na criação (São Paulo foi
 * sugerida a ele) e as demais regiões dos EUA. */
const POOLER_REGIONS = [
  "us-west-2",
  "sa-east-1",
  "us-east-1",
  "us-west-1",
  "us-east-2",
] as const;

/** Índices de cluster do pooler. A base de conhecimento do Supabase
 * diz que o host parece `aws-1-<região>.pooler.supabase.com`, que o
 * número é um índice de cluster e que `aws-0` não é um padrão
 * seguro — por isso tentamos os dois, aws-1 primeiro. */
const POOLER_CLUSTERS = ["aws-1", "aws-0"] as const;

export interface PoolerCandidate {
  url: string;
  ref: string;
  host: string;
  region: string;
  cluster: string;
}

/** Deriva a URL do Session Pooler para um host específico a partir
 * da string direta do Supabase: mesmo ref, mesma senha, mesmo
 * banco; só mudam host (pooler), porta (6543) e usuário
 * (postgres.<ref>). Devolve null se a string não for a direta do
 * Supabase (banco local de teste, por exemplo). */
export function buildPoolerUrl(
  databaseUrl: string,
  host?: string,
): { url: string; ref: string; host: string } | null {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    return null;
  }
  const match = /^db\.([a-z0-9]+)\.supabase\.co$/i.exec(parsed.hostname);
  if (!match?.[1]) return null;
  const ref = match[1];
  const poolerHost =
    (host ?? "").trim() ||
    (process.env.SUPABASE_POOLER_HOST ?? "").trim() ||
    `aws-1-${POOLER_REGIONS[0]}.pooler.supabase.com`;
  parsed.hostname = poolerHost;
  parsed.port = "6543";
  parsed.username = `postgres.${ref}`;
  return { url: parsed.toString(), ref, host: poolerHost };
}

/** Extrai o ref do projeto da string direta do Supabase
 * (db.<ref>.supabase.co). Devolve null se não for essa string. */
function supabaseRef(databaseUrl: string): string | null {
  try {
    const match = /^db\.([a-z0-9]+)\.supabase\.co$/i.exec(
      new URL(databaseUrl).hostname,
    );
    return match?.[1] ?? null;
  } catch {
    return null;
  }
}

/** Lista de candidatos do Session Pooler a tentar, em ordem de
 * probabilidade. O host do pooler não dá para derivar da região
 * (base de conhecimento do Supabase), então tentamos os índices de
 * cluster aws-1 e aws-0 em cada região candidata — o primeiro que
 * conectar vence. Se o dono fixou o host exato com
 * SUPABASE_POOLER_HOST, só esse host é tentado; se fixou a string
 * completa com SUPABASE_POOLER_URL, só ela é tentada (primeiro
 * candidato). Devolve null quando a string não é a direta do
 * Supabase — nesse caso não há pooler para tentar. */
export function buildPoolerCandidates(databaseUrl: string): PoolerCandidate[] | null {
  const ref = supabaseRef(databaseUrl);
  if (!ref) return null;
  const fixedUrl = (process.env.SUPABASE_POOLER_URL ?? "").trim();
  if (fixedUrl) {
    let host = "";
    try {
      host = new URL(fixedUrl).hostname;
    } catch {
      return null;
    }
    return [{ url: fixedUrl, ref, host, region: "fixa", cluster: "fixa" }];
  }
  const fixedHost = (process.env.SUPABASE_POOLER_HOST ?? "").trim();
  if (fixedHost) {
    const built = buildPoolerUrl(databaseUrl, fixedHost);
    if (!built) return null;
    return [{ ...built, region: "fixa", cluster: "fixa" }];
  }
  const candidates: PoolerCandidate[] = [];
  for (const region of POOLER_REGIONS) {
    for (const cluster of POOLER_CLUSTERS) {
      const host = `${cluster}-${region}.pooler.supabase.com`;
      const built = buildPoolerUrl(databaseUrl, host);
      if (built) candidates.push({ ...built, region, cluster });
    }
  }
  return candidates;
}

/** Resolve o host da DATABASE_URL para IPv4 com consulta explícita
 * de registro A (resolve4) e reescreve a string com o IP literal,
 * devolvendo também o hostname original para usar como SNI no TLS.
 *
 * Por que resolve4 e não lookup/family 4: o host direto do
 * Supabase NÃO TEM registro A — só AAAA (confirmado por DNS em
 * 2026-12-07: `db.<ref>.supabase.co` devolve só o IPv6
 * 2600:1f14:359d:...). A correção anterior usava lookup com family
 * 4, que falha silenciosamente sem registro A e caía no fallback
 * da string original — o `pg` conectava no IPv6 e o Render
 * recusava (ECONNREFUSED). Com resolve4 a falta do registro A é
 * explícita no log (ENODATA) e fica claro que a direta IPv4 é
 * impossível e o pooler é o caminho.
 *
 * Segurança do fallback: qualquer problema (URL inválida, host já é
 * IP literal, sem registro A, DNS lento) devolve a string original
 * intacta — o servidor se comporta como antes, nunca pior. A senha
 * nunca vai para log: só o hostname e o IP resolvido. */
export async function resolveDatabaseUrlToIPv4(
  databaseUrl: string,
): Promise<{ url: string; originalHost: string | null }> {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    return { url: databaseUrl, originalHost: null };
  }
  const host = parsed.hostname;
  // Já é IP literal (v4 ou v6): nada a resolver. O hostname de um
  // IPv6 literal vem com colchetes ("[::1]") — tira antes do teste.
  const bareHost = host.replace(/^\[(.*)\]$/, "$1");
  if (!host || isIP(bareHost) !== 0) return { url: databaseUrl, originalHost: null };
  try {
    const addresses = await Promise.race([
      resolve4(host),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error("tempo esgotado (5s)")), 5_000),
      ),
    ]);
    const address = addresses[0];
    if (!address || isIP(address) !== 4 || address === host) {
      return { url: databaseUrl, originalHost: null };
    }
    parsed.hostname = address;
    console.log(
      `[gg-bilhar] DATABASE_URL: host ${host} resolvido para IPv4 ${address} (registro A)`,
    );
    return { url: parsed.toString(), originalHost: host };
  } catch (e) {
    const code = e && typeof e === "object" && "code" in e ? String((e as { code: unknown }).code) : "";
    console.warn(
      `[gg-bilhar] host ${host} não tem IPv4 (${code || (e instanceof Error ? e.message : "erro desconhecido")}) — o host direto do Supabase é IPv6-only; a conexão direta vai tentar o IPv6 da string original e o pooler é o caminho provável`,
    );
    return { url: databaseUrl, originalHost: null };
  }
}

/** Abre um pool para uma connection string e prova a conexão com
 * `select 1`. Se a prova falhar, o pool é fechado e o erro é
 * relançado — o chamador decide se tenta outro caminho. O
 * `timeoutMs` limita a tentativa inteira (útil no fallback do
 * pooler, onde vários candidatos são tentados em paralelo). */
async function openPool(
  databaseUrl: string,
  timeoutMs = 10_000,
): Promise<{ pool: Pool; db: PgDb }> {
  const sslDisabled = /sslmode=disable/i.test(databaseUrl);
  const { url, originalHost } = await resolveDatabaseUrlToIPv4(databaseUrl);
  const pool = new Pool({
    connectionString: url,
    max: 5,
    connectionTimeoutMillis: Math.min(timeoutMs, 10_000),
    idleTimeoutMillis: 30_000,
    ssl: sslDisabled
      ? undefined
      : originalHost
        ? { rejectUnauthorized: false, servername: originalHost }
        : { rejectUnauthorized: false },
  });
  pool.on("error", (err) => {
    console.error(
      "[gg-bilhar] erro no pool do Postgres:",
      redactPassword(databaseUrl, err.message),
    );
  });
  const attempt = (async () => {
    try {
      const client = await pool.connect();
      try {
        await client.query("select 1");
      } finally {
        client.release();
      }
    } catch (e) {
      await pool.end().catch(() => {});
      throw e;
    }
    const db = drizzle(pool, { schema: pgSchema });
    return { pool, db };
  })();
  try {
    return await Promise.race([
      attempt,
      new Promise<never>((_resolve, reject) =>
        setTimeout(
          () => reject(new Error(`tempo esgotado (${timeoutMs}ms)`)),
          timeoutMs,
        ),
      ),
    ]);
  } catch (e) {
    await pool.end().catch(() => {});
    throw e;
  }
}

/** Abre o pool do Postgres a partir da connection string, com
 * fallback automático para o Session Pooler do Supabase:
 *
 * 1) Conexão direta (host resolvido para IPv4 antes, ver
 *    resolveDatabaseUrlToIPv4) — o caminho de sempre. Na prática o
 *    host direto do Supabase não tem registro A (IPv6-only), então
 *    essa tentativa falha rápido no Render (ECONNREFUSED).
 * 2) Se a direta falhar, Session Pooler (Supavisor, porta 6543,
 *    usuário postgres.<ref>) com a MESMA senha da DATABASE_URL.
 *    Como o host do pooler não dá para derivar da região (o número
 *    é um índice de cluster — ver buildPoolerCandidates), todos os
 *    candidatos são tentados EM PARALELO (limite ~10s cada) e o
 *    primeiro que conectar vence. Só existe pooler quando a string
 *    é a direta do Supabase.
 *
 * Cada tentativa loga host e código exato do erro (sem senha nem
 * string). Se nada conectar, lança um erro com o motivo de cada
 * tentativa e o servidor morre no boot (fail-fast, em standalone.ts)
 * em vez de subir fingindo que o banco está ligado. */
export async function createPgConnection(databaseUrl: string): Promise<PgConnection> {
  try {
    const conn = await openPool(databaseUrl);
    console.log("[gg-bilhar] Postgres ligado via conexão direta (IPv4 resolvido)");
    return { ...conn, via: "direto-ipv4" };
  } catch (e) {
    const code = errorCode(e);
    const line = redactPassword(databaseUrl, errorLine(e));
    console.error(
      `[gg-bilhar] conexão direta com o Postgres falhou (${code}): ${line} — tentando os hosts do Session Pooler do Supabase em paralelo`,
    );
    const candidates = buildPoolerCandidates(databaseUrl);
    if (!candidates || candidates.length === 0) {
      throw new Error(
        `não consegui ligar no Postgres: a conexão direta falhou (${code}: ${line}) e a string não é a direta do Supabase, então não há pooler para tentar`,
      );
    }
    const results = await Promise.all(
      candidates.map(async (candidate) => {
        try {
          const conn = await openPool(candidate.url, 10_000);
          return { candidate, conn, error: null as unknown };
        } catch (error) {
          return { candidate, conn: null, error };
        }
      }),
    );
    // O vencedor é o primeiro da lista de candidatos entre os que
    // conectaram (ordem de probabilidade, não de chegada).
    const winner = results.find((r) => r.conn !== null);
    for (const r of results) {
      if (r.conn) continue; // vencedor: não loga falha
      const c = errorCode(r.error);
      const l = redactPassword(databaseUrl, errorLine(r.error));
      console.error(`[gg-bilhar] pooler ${r.candidate.host} falhou (${c}): ${l}`);
    }
    if (winner?.conn) {
      console.log(
        `[gg-bilhar] Postgres ligado via Session Pooler (Supavisor) em ${winner.candidate.host} — a conexão direta falhou (${code})`,
      );
      return { ...winner.conn, via: "pooler", viaHost: winner.candidate.host };
    }
    const failures = results
      .map((r) => `${r.candidate.host} (${errorCode(r.error)})`)
      .join("; ");
    const senhaErrada =
      code === "28P01" || results.some((r) => errorCode(r.error) === "28P01");
    throw new Error(
      `não consegui ligar no Postgres por nenhum caminho — direta falhou (${code}: ${line}); pooler falhou em todos os hosts tentados: ${failures}. ` +
        (senhaErrada
          ? "28P01 é senha errada: gere uma senha nova no Supabase (Settings → Database → Reset database password) e atualize a DATABASE_URL no Render."
          : "O host certo do pooler só existe no painel do Supabase (Connect → Session pooler): copie a string de lá e fixe com SUPABASE_POOLER_URL no Render, ou confira a DATABASE_URL e o status do projeto no Supabase."),
    );
  }
}

/** Aplica as migrations do Supabase (0001–0022) com um cliente do
 * pool. Idempotente: pode rodar toda vez que o servidor sobe. */
export async function applyPgMigrations(pool: Pool, root: string): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query("select 1");
    for (const file of PG_MIGRATION_FILES) {
      const sqlText = await readFile(join(root, "supabase", "migrations", file), "utf8");
      await client.query(sqlText);
      console.log(`[gg-bilhar] migration Postgres aplicada: ${file}`);
    }
  } finally {
    client.release();
  }
}

/** Quantas tabelas do jogo existem no banco (para o log da subida). */
export async function countPgGameTables(pool: Pool): Promise<number> {
  const { rows } = await pool.query<{ count: string }>(
    `select count(*)::text as count from information_schema.tables
     where table_schema = 'public'
     and table_name in ('profiles', 'inventory', 'ledger',
       'mission_progress', 'achievements', 'ad_claims', 'item_overrides',
       'game_settings', 'pass_progress', 'purchase_orders',
       'matchmaking_queue', 'game_invites', 'security_events',
       'match_history', 'friends', 'season_stats', 'season_rewards',
       'temp_items', 'roulette_state', 'tournaments', 'app_rewards',
       'live_sessions', 'sessions', 'punishments', 'ad_ssv_receipts',
       'admin_audit_log', 'pass_claims', 'tournament_stage_bonuses',
       'friend_messages', 'chest_history', 'cue_fragments',
       'broadcasts', 'broadcast_dismissals', 'chest_drops', 'chest_drop_claims')`,
  );
  return Number(rows[0]?.count ?? 0);
}
