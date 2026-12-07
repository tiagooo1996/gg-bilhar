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
//   conexão direta falhar (o Render recusou o IPv6 em 2026-12-07 e
//   o deploy da correção IPv4 também falhou), o servidor tenta o
//   pooler — host aws-0-us-west-2.pooler.supabase.com, porta 6543,
//   usuário postgres.<ref> — com a MESMA senha da DATABASE_URL, sem
//   o dono precisar mexer em nada no Supabase/Render. O ref é
//   derivado do host direto (db.<ref>.supabase.co); a região padrão
//   é us-west-2 (a do projeto dele) e o host do pooler pode ser
//   trocado por SUPABASE_POOLER_HOST. O log de boot diz qual caminho
//   funcionou e, se ambos falharem, o código exato de cada tentativa
//   (ECONNREFUSED, 28P01, timeout...) — sem senha nem string.
// - IPv4 forçado (resolveDatabaseUrlToIPv4): o DNS do Render devolve
//   o host db.<ref>.supabase.co com endereço IPv6 primeiro e o `pg`
//   conecta nesse único endereço — que o Supabase recusa
//   (ECONNREFUSED, errno -111, visto no log do deploy de 2026-12-07).
//   Por isso o host da string é resolvido para IPv4 (family 4) e a
//   string é reescrita com o IP literal antes de abrir o pool. O
//   hostname original vai como SNI (ssl.servername) para o TLS
//   continuar identificando o servidor certo — importante também
//   para a string do pooler (Supavisor), cujo host vira SNI. Se a resolução IPv4
//   falhar, a string original é usada como antes (o comportamento
//   antigo é o fallback, nunca um erro novo).
// - Pool pequeno (máx. 5 conexões): o plano free do Render tem 512 MB
//   de RAM e o Supabase free limita conexões simultâneas. O jogo faz
//   uma consulta por ação; 5 conexões sobram.
// - Timeouts curtos: se o banco não responder em 10s na subida, o
//   servidor morre com erro claro no log em vez de ficar no ar sem
//   banco (toda ação falharia do mesmo jeito, mas sem explicar nada).
//
// Migrations: na subida, o servidor aplica supabase/migrations/
// 0001–0004.sql na ordem, com UM cliente do pool. Os arquivos são
// idempotentes (IF NOT EXISTS / ADD COLUMN IF NOT EXISTS), então
// rodar de novo com o banco pronto não muda nada — é só uma rede de
// segurança: se o dono já rodou a migration no SQL Editor do
// Supabase, aqui não acontece nada; se não rodou, o servidor cria as
// 21 tabelas sozinho na primeira subida. RLS é ativado pelos arquivos,
// sem policies: o servidor conecta como dono das tabelas e não é
// afetado pelo RLS.
//
// Nenhum segredo vai para arquivo ou log: a string de conexão só
// existe na variável de ambiente e no objeto Pool em memória.

import { lookup } from "node:dns/promises";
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
] as const;

export interface PgConnection {
  pool: Pool;
  db: PgDb;
  /** Qual caminho de conexão funcionou: direta (IPv4) ou pooler. */
  via: "direto-ipv4" | "pooler";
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
  const found = /(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|28P01|3D000|42P01)/.exec(msg);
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

/** Host padrão do Session Pooler (Supavisor) do projeto do Tiago.
 * Região us-west-2, vista nas configurações do projeto no Supabase
 * (print de 2026-12-07). Pode ser trocado por SUPABASE_POOLER_HOST. */
const DEFAULT_POOLER_HOST = "aws-0-us-west-2.pooler.supabase.com";

/** Deriva a URL do Session Pooler a partir da string direta do
 * Supabase: mesmo ref, mesma senha, mesmo banco; só mudam host
 * (pooler), porta (6543) e usuário (postgres.<ref>). Devolve null se
 * a string não for a direta do Supabase (banco local de teste, por
 * exemplo) — nesse caso não há pooler para tentar. */
export function buildPoolerUrl(
  databaseUrl: string,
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
  const host = (process.env.SUPABASE_POOLER_HOST ?? "").trim() || DEFAULT_POOLER_HOST;
  parsed.hostname = host;
  parsed.port = "6543";
  parsed.username = `postgres.${ref}`;
  return { url: parsed.toString(), ref, host };
}

/** Resolve o host da DATABASE_URL para IPv4 (family 4) e reescreve a
 * string com o IP literal, devolvendo também o hostname original para
 * usar como SNI no TLS.
 *
 * Por que: o `pg` resolve o host com um único `dns.lookup` sem
 * family — no Render, db.<ref>.supabase.co resolve primeiro para
 * IPv6 e o `pg` conecta só nesse endereço, que o Supabase recusa
 * (ECONNREFUSED, errno -111). Forçar IPv4 elimina o caminho IPv6.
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
    const lookupWithTimeout = Promise.race([
      lookup(host, { family: 4 }),
      new Promise<never>((_resolve, reject) =>
        setTimeout(() => reject(new Error("tempo esgotado (5s)")), 5_000),
      ),
    ]);
    const { address } = await lookupWithTimeout;
    if (!address || isIP(address) !== 4 || address === host) {
      return { url: databaseUrl, originalHost: null };
    }
    parsed.hostname = address;
    console.log(
      `[gg-bilhar] DATABASE_URL: host ${host} resolvido para IPv4 ${address} (evita o ECONNREFUSED no IPv6 do Render)`,
    );
    return { url: parsed.toString(), originalHost: host };
  } catch (e) {
    console.warn(
      `[gg-bilhar] não consegui resolver ${host} para IPv4 (${e instanceof Error ? e.message : "erro desconhecido"}) — usando a string original`,
    );
    return { url: databaseUrl, originalHost: null };
  }
}

/** Abre um pool para uma connection string e prova a conexão com
 * `select 1`. Se a prova falhar, o pool é fechado e o erro é
 * relançado — o chamador decide se tenta outro caminho. */
async function openPool(databaseUrl: string): Promise<{ pool: Pool; db: PgDb }> {
  const sslDisabled = /sslmode=disable/i.test(databaseUrl);
  const { url, originalHost } = await resolveDatabaseUrlToIPv4(databaseUrl);
  const pool = new Pool({
    connectionString: url,
    max: 5,
    connectionTimeoutMillis: 10_000,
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
}

/** Abre o pool do Postgres a partir da connection string, com
 * fallback automático para o Session Pooler do Supabase:
 *
 * 1) Conexão direta (host resolvido para IPv4 antes, ver
 *    resolveDatabaseUrlToIPv4) — o caminho de sempre.
 * 2) Se a direta falhar, Session Pooler (Supavisor, porta 6543,
 *    usuário postgres.<ref>) com a MESMA senha da DATABASE_URL —
 *    derivado por buildPoolerUrl; só existe quando a string é a
 *    direta do Supabase. O Render recusou a direta em IPv6 e o
 *    deploy da correção IPv4 também falhou, então o pooler é a
 *    segunda chance sem o dono precisar mexer em nada.
 *
 * Cada tentativa loga o código exato do erro (sem senha nem string).
 * Se nada conectar, lança um erro com o motivo de cada tentativa e
 * o servidor morre no boot (fail-fast, em standalone.ts) em vez de
 * subir fingindo que o banco está ligado. */
export async function createPgConnection(databaseUrl: string): Promise<PgConnection> {
  try {
    const conn = await openPool(databaseUrl);
    console.log("[gg-bilhar] Postgres ligado via conexão direta (IPv4 resolvido)");
    return { ...conn, via: "direto-ipv4" };
  } catch (e) {
    const code = errorCode(e);
    const line = redactPassword(databaseUrl, errorLine(e));
    console.error(
      `[gg-bilhar] conexão direta com o Postgres falhou (${code}): ${line} — tentando o Session Pooler do Supabase`,
    );
    const pooler = buildPoolerUrl(databaseUrl);
    if (!pooler) {
      throw new Error(
        `não consegui ligar no Postgres: a conexão direta falhou (${code}: ${line}) e a string não é a direta do Supabase, então não há pooler para tentar`,
      );
    }
    try {
      const conn = await openPool(pooler.url);
      console.log(
        `[gg-bilhar] Postgres ligado via Session Pooler (Supavisor) em ${pooler.host} — a conexão direta falhou (${code})`,
      );
      return { ...conn, via: "pooler" };
    } catch (e2) {
      const code2 = errorCode(e2);
      const line2 = redactPassword(databaseUrl, errorLine(e2));
      const senhaErrada = code === "28P01" || code2 === "28P01";
      throw new Error(
        `não consegui ligar no Postgres por nenhum caminho — direta falhou (${code}: ${line}); pooler falhou (${code2}: ${line2}). ` +
          (senhaErrada
            ? "28P01 é senha errada: gere uma senha nova no Supabase (Settings → Database → Reset database password) e atualize a DATABASE_URL no Render."
            : "Confira a DATABASE_URL no painel do Render e o status do projeto no Supabase."),
      );
    }
  }
}

/** Aplica as migrations do Supabase (0001–0004) com um cliente do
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
       'temp_items', 'roulette_state', 'tournaments', 'app_rewards')`,
  );
  return Number(rows[0]?.count ?? 0);
}
