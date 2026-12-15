// Helpers for COMPOSITE read operations — one MCP call that fans out over
// several existing repository reads and returns a ranked, bounded summary.
//
// Why these exist: a "review my pipeline" question used to cost a client five
// to ten tool calls. The Max chat client has a small step budget per turn and
// truncates each tool result to 16,000 characters, so the answer came back
// shallow or not at all. A composite does the fan-out here, on the server.
//
// Three rules every composite follows, and that these helpers encode:
//   1. Only existing repository calls. No new Max Agent API routes.
//   2. A failed read costs its SECTION, not the call: the section carries
//      `error` and everything else is still returned.
//   3. The response is bounded (COMPOSITE_CHAR_BUDGET). Lists are ranked and
//      cut, every cut is reported in `notes`, and totals are always explicit.
// ⚠️ Server-only.

import { resolveBearerToken, responseBodyText } from "./shared";
import { sanitizeUpstreamError } from "@/shared/http/response";

export type McpEnvelope = {
  content: Array<{ type: "text"; text: string }>;
  isError?: boolean;
};

/**
 * Target size of a composite response. The Max chat client cuts a tool result
 * at 16,000 characters; staying well under leaves room for its own framing.
 */
export const COMPOSITE_CHAR_BUDGET = 12_000;

/** The outcome of one read inside a composite. */
export type Section<T> = { ok: true; data: T } | { ok: false; error: string };

/**
 * Run one repository read and parse its JSON body. Never throws: a network
 * error, a non-2xx status or a non-JSON body all become `{ ok: false }` so the
 * caller can report the section and carry on.
 */
export async function readSection<T = unknown>(
  fn: () => Promise<Response>,
): Promise<Section<T>> {
  try {
    const res = await fn();
    const text = await responseBodyText(res);
    if (!res.ok) {
      const detail = text ? sanitizeUpstreamError(text, 200) : res.statusText;
      return { ok: false, error: `API error (${res.status}): ${detail}` };
    }
    try {
      return { ok: true, data: JSON.parse(text) as T };
    } catch {
      return { ok: false, error: "Upstream returned a non-JSON body" };
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: sanitizeUpstreamError(msg, 200) };
  }
}

/** Resolve the caller's token, or the MCP error envelope explaining why not. */
export function resolveToken(
  tokenOverride: string | undefined,
): { token: string } | { error: McpEnvelope } {
  try {
    return { token: resolveBearerToken(tokenOverride) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { error: errorEnvelope(`Error: ${msg}`) };
  }
}

export function errorEnvelope(text: string): McpEnvelope {
  return { content: [{ type: "text", text }], isError: true };
}

/** One way to make a payload smaller, applied only while it is over budget. */
export type Shrink<T> = {
  /** Reduce `payload` in place. Return false when there is nothing left to cut. */
  apply: (payload: T) => boolean;
  /** What to tell the reader was cut. */
  note: string;
};

/**
 * Serialize `payload`, applying `shrinks` in order until it fits `budget`.
 * Each shrink runs repeatedly until it reports nothing left to cut, then the
 * next one starts. Every shrink that fired adds its note to `payload.notes`,
 * so a reader always knows what is missing.
 */
export function toBoundedEnvelope<T extends { notes: string[] }>(
  payload: T,
  shrinks: ReadonlyArray<Shrink<T>> = [],
  budget: number = COMPOSITE_CHAR_BUDGET,
): McpEnvelope {
  let text = JSON.stringify(payload);
  for (const shrink of shrinks) {
    let fired = false;
    while (text.length > budget) {
      if (!shrink.apply(payload)) break;
      if (!fired) {
        payload.notes.push(shrink.note);
        fired = true;
      }
      text = JSON.stringify(payload);
    }
    if (text.length <= budget) break;
  }
  return { content: [{ type: "text", text }] };
}

// ── Small value helpers shared by the composites ───────────────────────────

export function asRecord(v: unknown): Record<string, unknown> {
  return v !== null && typeof v === "object" && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

export function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}

export function asString(v: unknown): string | null {
  return typeof v === "string" && v.trim() !== "" ? v : null;
}

export function asNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "" && Number.isFinite(Number(v))) {
    return Number(v);
  }
  return null;
}

/** Cut a free-text value so one long name cannot eat the response budget. */
export function clip(v: unknown, max = 80): string | null {
  const s = asString(v);
  if (s === null) return null;
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

/** `part / whole` as a percentage with one decimal, or null when undefined. */
export function pct(part: number, whole: number): number | null {
  if (!Number.isFinite(part) || !Number.isFinite(whole) || whole <= 0) return null;
  return Math.round((part / whole) * 1000) / 10;
}

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * The calendar date (YYYY-MM-DD) of an instant in an IANA time zone. Falls
 * back to UTC when the zone is unknown to the runtime.
 */
export function localDate(ms: number, timeZone: string | undefined): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}
