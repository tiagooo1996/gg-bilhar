// GG Bilhar — privileged host handlers (Versão 2.39 + 2.42).
//
// Host-only code: this bundle runs outside the action sandbox, so it may
// read the process environment and call external APIs. Action code never
// sees the secret values — the contracts below return only booleans,
// public checkout URLs and payment verdicts, never a key:
//
// - DATABASE_URL: the Supabase Postgres connection string. It contains
//   the database password, so it exists only in the hosting platform's
//   environment — never in code, never in the client, never returned by
//   any action. Until it is set, the game runs on its local/test store.
// - SUPABASE_SERVICE_ROLE_KEY: the optional Supabase secret key, likewise
//   env-only; nothing in the game uses it yet.
// - INFINITE_PAY_API_KEY (Versão 2.42): the InfinitePay Checkout API key
//   (starts with "inchk_"). Server only: it creates per-order checkout
//   links (POST /links) and confirms payments (POST /payment_check) at
//   api.checkout.infinitepay.io. The key itself never leaves this file —
//   actions learn only whether it is configured, the checkout URL the
//   API created and whether payment_check says the order was paid. When
//   the variable is absent, both InfinitePay handlers answer
//   "not configured" and the game falls back to the owner's manual
//   payment links plus manual Admin confirmation, exactly as before.

import { definePrivilegedContracts, definePrivilegedHandlers, z } from "@hatch/space-sdk";

const INFINITE_PAY_API_BASE = "https://api.checkout.infinitepay.io";

function infinitePayApiKey(): string {
  return (process.env.INFINITE_PAY_API_KEY ?? "").trim();
}

async function infinitePayPost(
  path: string,
  body: Record<string, unknown>,
): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const res = await fetch(`${INFINITE_PAY_API_BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Api-Key": infinitePayApiKey(),
    },
    body: JSON.stringify(body),
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  const text = await res.text();
  let json: Record<string, unknown> | null = null;
  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object") json = parsed as Record<string, unknown>;
  } catch {
    // a non-JSON answer is reported through the status code alone
  }
  return { status: res.status, json };
}

function asRecord(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
}

function pickString(obj: Record<string, unknown> | null, keys: string[]): string {
  if (!obj) return "";
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.trim()) return v.trim();
  }
  return "";
}

function pickNumber(obj: Record<string, unknown> | null, keys: string[]): number | null {
  if (!obj) return null;
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "number" && Number.isFinite(v)) return v;
  }
  return null;
}

export const Privileged = definePrivilegedContracts({
  readDatabaseEnv: {
    request: z.object({}),
    response: z.object({
      databaseUrlConfigured: z.boolean(),
      serviceRoleConfigured: z.boolean(),
    }),
  },
  infinitePayStatus: {
    request: z.object({}),
    response: z.object({
      apiKeyConfigured: z.boolean(),
    }),
  },
  infinitePayCreateLink: {
    request: z.object({
      handle: z.string().min(1).max(80),
      orderNsu: z.string().min(1).max(120),
      description: z.string().min(1).max(200),
      amountCents: z.number().int().min(50).max(100000000),
      webhookUrl: z.string().max(500),
      redirectUrl: z.string().max(500),
    }),
    response: z.object({
      ok: z.boolean(),
      url: z.string(),
      error: z.string(),
    }),
  },
  infinitePayCheckPayment: {
    request: z.object({
      handle: z.string().min(1).max(80),
      orderNsu: z.string().min(1).max(120),
      transactionNsu: z.string().max(120),
      slug: z.string().max(200),
    }),
    response: z.object({
      ok: z.boolean(),
      paid: z.boolean(),
      amountCents: z.number().nullable(),
      captureMethod: z.string(),
      transactionNsu: z.string(),
      error: z.string(),
    }),
  },
});

export const PrivilegedHandlers = definePrivilegedHandlers(Privileged, {
  readDatabaseEnv: () => ({
    databaseUrlConfigured: (process.env.DATABASE_URL ?? "").trim().length > 0,
    serviceRoleConfigured: (process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").trim().length > 0,
  }),

  infinitePayStatus: () => ({
    apiKeyConfigured: infinitePayApiKey().length > 0,
  }),

  infinitePayCreateLink: async (args) => {
    if (!infinitePayApiKey()) return { ok: false, url: "", error: "not-configured" };
    try {
      const body: Record<string, unknown> = {
        handle: args.handle,
        order_nsu: args.orderNsu,
        items: [{ quantity: 1, price: args.amountCents, description: args.description }],
      };
      // webhook_url / redirect_url only go out when the owner configured
      // a real public URL — no domain is ever invented here.
      if (args.webhookUrl.trim()) body.webhook_url = args.webhookUrl.trim();
      if (args.redirectUrl.trim()) body.redirect_url = args.redirectUrl.trim();
      const { status, json } = await infinitePayPost("/links", body);
      const data = asRecord(json?.data) ?? json;
      const url = pickString(data, ["url", "link", "checkout_url", "payment_url"]);
      if (status >= 200 && status < 300 && url) return { ok: true, url, error: "" };
      const message = pickString(json, ["message", "error"]) || `HTTP ${status}`;
      return { ok: false, url: "", error: message.slice(0, 200) };
    } catch (e) {
      return { ok: false, url: "", error: e instanceof Error ? e.message.slice(0, 200) : "network-error" };
    }
  },

  infinitePayCheckPayment: async (args) => {
    const fail = (error: string) => ({
      ok: false,
      paid: false,
      amountCents: null,
      captureMethod: "",
      transactionNsu: "",
      error,
    });
    if (!infinitePayApiKey()) return fail("not-configured");
    try {
      const body: Record<string, unknown> = {
        handle: args.handle,
        order_nsu: args.orderNsu,
      };
      if (args.transactionNsu.trim()) body.transaction_nsu = args.transactionNsu.trim();
      if (args.slug.trim()) body.slug = args.slug.trim();
      const { status, json } = await infinitePayPost("/payment_check", body);
      if (status < 200 || status >= 300 || !json) {
        const message = pickString(json, ["message", "error"]) || `HTTP ${status}`;
        return fail(message.slice(0, 200));
      }
      const data = asRecord(json.data) ?? json;
      const paid = data.paid === true;
      return {
        ok: true,
        paid,
        amountCents: pickNumber(data, ["paid_amount", "amount"]),
        captureMethod: pickString(data, ["capture_method"]),
        transactionNsu: pickString(data, ["transaction_nsu", "transaction_id"]),
        error: "",
      };
    } catch (e) {
      return fail(e instanceof Error ? e.message.slice(0, 200) : "network-error");
    }
  },
});
