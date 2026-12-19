/**
 * Minimal structured logger with request-id correlation.
 *
 * - Every request should call `withRequestContext` (via middleware) to get a
 *   stable `request_id` for its handler chain; inside, `log()` tags events.
 * - Output is single-line JSON, friendly to both local `tail` and Loki/Datadog.
 * - When SENTRY_DSN is set we also forward error-level events to Sentry via
 *   a tiny HTTP envelope, avoiding the SDK's weight (the official SDK is
 *   fine too — swap `sentryCapture` for `@sentry/nextjs` when needed).
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";

type Level = "debug" | "info" | "warn" | "error";

interface Context {
  request_id: string;
  organization_id?: string;
  user_id?: string;
  route?: string;
}

const als = new AsyncLocalStorage<Context>();

export function currentContext(): Context | undefined {
  return als.getStore();
}

export function requestIdFromHeader(h: Headers): string {
  return h.get("x-request-id") ?? randomUUID();
}

/** Run `fn` with a request context; nested log calls inherit it. */
export function withRequestContext<T>(ctx: Context, fn: () => Promise<T>): Promise<T> {
  return als.run(ctx, fn);
}

export function patchContext(partial: Partial<Context>) {
  const cur = als.getStore();
  if (!cur) return;
  Object.assign(cur, partial);
}

export function log(level: Level, msg: string, fields?: Record<string, unknown>) {
  const ctx = als.getStore();
  const entry = {
    t: new Date().toISOString(),
    lvl: level,
    msg,
    ...ctx,
    ...fields,
  };
  const line = JSON.stringify(entry, replacer);
  // eslint-disable-next-line no-console
  (level === "error" ? console.error : console.log)(line);
  if (level === "error" && process.env.SENTRY_DSN) void sentryCapture(entry);
}

export const logger = {
  debug: (m: string, f?: Record<string, unknown>) => log("debug", m, f),
  info: (m: string, f?: Record<string, unknown>) => log("info", m, f),
  warn: (m: string, f?: Record<string, unknown>) => log("warn", m, f),
  error: (m: string, f?: Record<string, unknown>) => log("error", m, f),
};

function replacer(_k: string, v: unknown) {
  if (v instanceof Error) return { name: v.name, message: v.message, stack: v.stack };
  return v;
}

// ---- Sentry (envelope API, no SDK) ----

async function sentryCapture(entry: Record<string, unknown>) {
  try {
    const dsn = process.env.SENTRY_DSN!;
    const m = dsn.match(/^(https?):\/\/([^@]+)@([^/]+)\/(\d+)$/);
    if (!m) return;
    const [, scheme, publicKey, host, projectId] = m;
    const envelopeUrl = `${scheme}://${host}/api/${projectId}/envelope/`;

    const event = {
      event_id: randomUUID().replace(/-/g, ""),
      timestamp: Date.now() / 1000,
      platform: "node",
      level: "error",
      logger: "workforce-web",
      message: { formatted: String(entry.msg ?? "error") },
      tags: {
        request_id: entry.request_id,
        organization_id: entry.organization_id,
        route: entry.route,
      },
      extra: entry,
    };
    const envelopeHeader = JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString() });
    const itemHeader = JSON.stringify({ type: "event" });
    const body = `${envelopeHeader}\n${itemHeader}\n${JSON.stringify(event)}\n`;

    await fetch(envelopeUrl, {
      method: "POST",
      headers: {
        "content-type": "application/x-sentry-envelope",
        "x-sentry-auth": `Sentry sentry_version=7, sentry_client=workforce-tiny/0.1, sentry_key=${publicKey}`,
      },
      body,
    }).catch(() => {});
  } catch { /* never let telemetry take down the request */ }
}
