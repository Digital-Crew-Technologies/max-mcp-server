// Admits a Max API key (`max_live_…`) at the MCP gateway: a workspace key, which
// belongs to one workspace, or a personal key, which reaches every workspace
// its owner is a member of.
//
// WHY: max-agent hands every workspace a ready-made MCP client config whose
// only credential is the workspace's "Max MCP" API key, sent as
// `Authorization: Bearer max_live_…`. Without this path the gateway only ever
// accepted `X-MCP-Gateway-Key`, so every pasted config was answered with 401
// and no external MCP client could connect.
//
// THREE SPELLINGS, ONE DOWNSTREAM HEADER. Besides the bearer, the key arrives:
//   - as `x-api-key: max_live_…` — Claude's "Add custom connector" dialog
//     reserves the `Authorization` header name for its own OAuth flow and greys
//     it out in the request-header picker, so a Claude app can only carry a
//     static key under a name from the picker's allowlist;
//   - as `?key=max_live_…` on the URL — ChatGPT's connector form offers OAuth
//     or "No authentication" and nothing in between, so the URL is the only
//     place a ChatGPT user can put a credential. The key shows up in request
//     logs for that path; middleware strips it before the route handler runs.
// Middleware normalises both back to `Authorization: Bearer` before the
// request reaches the tools, so everything downstream still reads one header.
//
// HOW: the key is validated by asking max-agent — the only service that can
// hash-match it against `api_keys` and honour revocation/expiry. Results are
// cached briefly so a chatty MCP session costs one round trip, not one per
// request.
//
// "INVALID" AND "UNREACHABLE" ARE DIFFERENT ANSWERS. Only a 401/403 from
// max-agent means the key is bad. A timeout, network error or 5xx means we
// could not ask. Both used to come back as 401, and a 401 tells an MCP client
// (Claude's connectors, ChatGPT) that the credential is dead: it drops the
// server's tools mid-conversation ("the Max connector disconnected"). A cold
// start or a slow deploy of max-agent took every open session down with it.
// Now an unreachable max-agent is reported as such — the middleware answers
// 503, which clients retry — and a key that verified recently keeps working
// through the blip. That grace cannot outlive a revocation for long: every
// tool call forwards the key to max-agent, which authenticates it again.
//
// THE WORKSPACE IS PART OF THE QUESTION. A connection to `/mcp/<workspace_id>`
// asks "may this key work in THAT workspace?", so verdicts and the outage grace
// are kept per (key, workspace). The answer is checked against what was asked:
// max-agent must reply with the same workspace_id. A max-agent older than
// `X-Active-Workspace-Id` ignores the header and replies with the key's own
// workspace, which must be a refusal and not data from the wrong tenant.
//
// RUNTIME: this module runs inside Next.js middleware on the Edge runtime, so
// it uses only Web APIs (crypto.subtle, fetch, AbortSignal.timeout).

import { appEnv, assertAllowedHost } from "@/shared/env/app-env";
import { ACTIVE_WORKSPACE_HEADER, parseWorkspaceId } from "@/shared/auth/active-workspace";

const KEY_PREFIX = "max_live_";
const VERIFY_PATH = "/api/v1/api-keys/verify";
const VERIFY_TIMEOUT_MS = 5_000;

/** Valid keys are re-checked every 5 min so a revocation takes effect quickly. */
const TTL_VALID_MS = 5 * 60_000;
/**
 * How long a key that max-agent last confirmed keeps being admitted while
 * max-agent cannot be reached to re-check it.
 */
const STALE_GRACE_MS = 60 * 60_000;
/**
 * Refusals are cached briefly: long enough to blunt brute-force probing, short
 * enough that joining a workspace takes effect within seconds.
 */
const TTL_REFUSED_MS = 30_000;
/** Bound the map so a flood of junk keys can't grow it without limit. */
const MAX_ENTRIES = 1_000;

type CacheEntry = { verdict: MaxApiKeyVerdict; expiresAt: number };

// Keyed by `<SHA-256 of the token>:<workspace or empty>`: the cache outlives
// the request, and raw credentials should not sit in a long-lived map.
const cache = new Map<string, CacheEntry>();
/**
 * When max-agent last confirmed each (key, workspace), and what it answered:
 * the basis for STALE_GRACE_MS.
 */
const lastConfirmed = new Map<string, { at: number; verdict: ValidVerdict }>();

const encoder = new TextEncoder();

async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(token));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function readCache(key: string, now: number): MaxApiKeyVerdict | undefined {
  const hit = cache.get(key);
  if (!hit) return undefined;
  if (hit.expiresAt <= now) {
    cache.delete(key);
    return undefined;
  }
  return hit.verdict;
}

function writeCache(key: string, verdict: MaxApiKeyVerdict, now: number): void {
  if (cache.size >= MAX_ENTRIES) {
    for (const [k, entry] of cache) {
      if (entry.expiresAt <= now) cache.delete(k);
    }
    // Still full of live entries — drop the oldest insertion to make room.
    if (cache.size >= MAX_ENTRIES) {
      const oldest = cache.keys().next();
      if (!oldest.done) cache.delete(oldest.value);
    }
  }
  cache.set(key, {
    verdict,
    expiresAt: now + (verdict.status === "valid" ? TTL_VALID_MS : TTL_REFUSED_MS),
  });
}

function rememberConfirmed(key: string, verdict: ValidVerdict, now: number): void {
  lastConfirmed.delete(key);
  lastConfirmed.set(key, { at: now, verdict });
  while (lastConfirmed.size > MAX_ENTRIES) {
    const oldest = lastConfirmed.keys().next();
    if (oldest.done) break;
    lastConfirmed.delete(oldest.value);
  }
}

/** A dead key is dead in every workspace: forget what was known about it. */
function forgetToken(tokenHash: string): void {
  for (const map of [cache, lastConfirmed]) {
    for (const key of map.keys()) {
      if (key.startsWith(`${tokenHash}:`)) map.delete(key);
    }
  }
}

/** Test seam: drop all memoised verdicts. */
export function resetMaxApiKeyCache(): void {
  cache.clear();
  lastConfirmed.clear();
}

/** Bearer tokens that are shaped like a Max API key (cheap pre-filter). */
export function looksLikeMaxApiKey(token: string): boolean {
  return token.startsWith(KEY_PREFIX) && token.length > KEY_PREFIX.length;
}

/** The bearer token on this request, or undefined when there isn't one. */
export function readBearerToken(headers: Headers): string | undefined {
  const header = headers.get("authorization")?.trim();
  if (!header?.toLowerCase().startsWith("bearer ")) return undefined;
  return header.slice(7).trim() || undefined;
}

/** Header Claude's connector dialog lets a user attach a static key under. */
export const API_KEY_HEADER = "x-api-key";

/** Query parameter a ChatGPT user can carry the key in: `/mcp?key=max_live_…`. */
export const API_KEY_QUERY_PARAM = "key";

/**
 * The Max API key carried on the URL, or undefined. Only ever consulted after
 * the header forms, and only on paths that admit API keys at all.
 */
export function readMaxApiKeyFromUrl(
  searchParams: URLSearchParams,
): string | undefined {
  const raw = searchParams.get(API_KEY_QUERY_PARAM)?.trim();
  return raw && looksLikeMaxApiKey(raw) ? raw : undefined;
}

/**
 * The Max API key presented on this request, whichever header carries it:
 * `Authorization: Bearer max_live_…` (config-file clients, Claude Code, the
 * Anthropic API) or `x-api-key: max_live_…` (Claude's connector dialog). A
 * pasted "Bearer " prefix on `x-api-key` is tolerated — people copy the whole
 * value — but the raw key is the documented form.
 */
export function readMaxApiKey(headers: Headers): string | undefined {
  const bearer = readBearerToken(headers);
  if (bearer && looksLikeMaxApiKey(bearer)) return bearer;

  const raw = headers.get(API_KEY_HEADER)?.trim();
  if (!raw) return undefined;
  const key = raw.toLowerCase().startsWith("bearer ")
    ? raw.slice(7).trim()
    : raw;
  return looksLikeMaxApiKey(key) ? key : undefined;
}

/** True when max-agent is reachable enough for API-key admission to work. */
export function isMaxApiKeyAuthConfigured(): boolean {
  return !!process.env.DIGITALCREW_API_BASE_URL?.trim();
}

export type WorkspaceRef = { id: string; name: string | null };

type ValidVerdict = {
  status: "valid";
  /**
   * The workspace to pin the request to: the one that was asked for, or the
   * only one a personal key reaches. Undefined for a workspace key on plain
   * `/mcp`, whose workspace max-agent derives from the key as it always has.
   */
  workspaceId?: string;
};

/**
 * - `valid`: max-agent confirmed the key for this workspace (now, or recently
 *   enough to ride out an outage — see STALE_GRACE_MS).
 * - `invalid`: max-agent refused the key itself. The only verdict that should
 *   reach a client as 401.
 * - `mismatch`: a workspace key of another workspace.
 * - `forbidden`: a personal key whose owner is not a member there.
 * - `workspace_required`: a personal key, no workspace named, and not exactly
 *   one to choose from. `workspaces` is what it reaches (possibly none).
 * - `unavailable`: max-agent could not be asked (timeout, network error, 5xx)
 *   and the key has no recent confirmation for this workspace. Not cached, so
 *   the next request asks again.
 */
export type MaxApiKeyVerdict =
  | ValidVerdict
  | { status: "invalid" | "mismatch" | "forbidden" | "unavailable" }
  | { status: "workspace_required"; workspaces: WorkspaceRef[] };

type VerifyData = { kind?: unknown; workspace_id?: unknown; workspaces?: unknown };

function readWorkspaces(raw: unknown): WorkspaceRef[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((w: { id?: unknown; name?: unknown } | null) => {
    const id = typeof w?.id === "string" ? parseWorkspaceId(w.id) : undefined;
    return id ? [{ id, name: typeof w?.name === "string" ? w.name : null }] : [];
  });
}

/** What a 200 from the verify route means for the workspace that was asked. */
function judge(data: VerifyData, asked: string | undefined): MaxApiKeyVerdict {
  const answered =
    typeof data.workspace_id === "string" ? parseWorkspaceId(data.workspace_id) : undefined;
  if (asked) {
    return answered === asked ? { status: "valid", workspaceId: asked } : { status: "mismatch" };
  }
  if (data.kind !== "personal") return { status: "valid" };
  return answered
    ? { status: "valid", workspaceId: answered }
    : { status: "workspace_required", workspaces: readWorkspaces(data.workspaces) };
}

/**
 * Which refusal a 403 is. Without a code we know, it is about the workspace
 * when one was asked for (the key may be fine elsewhere), else about the key.
 */
async function judgeForbidden(
  res: Response,
  asked: string | undefined,
): Promise<MaxApiKeyVerdict> {
  const body = (await res.json().catch(() => null)) as { code?: unknown } | null;
  if (body?.code === "workspace_mismatch") return { status: "mismatch" };
  if (body?.code === "workspace_forbidden") return { status: "forbidden" };
  return { status: asked ? "forbidden" : "invalid" };
}

/**
 * Ask max-agent whether this key is live and, when `workspaceId` is given,
 * whether it may work in that workspace.
 */
export async function checkMaxApiKey(
  token: string,
  workspaceId?: string,
): Promise<MaxApiKeyVerdict> {
  const base = process.env.DIGITALCREW_API_BASE_URL?.trim();
  if (!base) return { status: "unavailable" };

  const tokenHash = await hashToken(token);
  const cacheKey = `${tokenHash}:${workspaceId ?? ""}`;
  const now = Date.now();
  const cached = readCache(cacheKey, now);
  if (cached) return cached;

  const unreachable = (): MaxApiKeyVerdict => {
    const confirmed = lastConfirmed.get(cacheKey);
    return confirmed && now - confirmed.at <= STALE_GRACE_MS
      ? confirmed.verdict
      : { status: "unavailable" };
  };

  const url = `${base.replace(/\/$/, "")}${VERIFY_PATH}`;
  // Outside production, a production Max URL is refused (APP_ENV, STG-02.3i).
  // Middleware runs on the Edge runtime, so check here too, not only in the
  // global fetch guard. A redirect could still lead to production, so outside
  // production this call refuses redirects instead of following them.
  assertAllowedHost(url);
  let verdict: MaxApiKeyVerdict;
  try {
    const res = await fetch(url, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(workspaceId && { [ACTIVE_WORKSPACE_HEADER]: workspaceId }),
      },
      signal: AbortSignal.timeout(VERIFY_TIMEOUT_MS),
      redirect: appEnv() === "production" ? "follow" : "error",
    });

    // 401/403 is a real verdict; any other failure is max-agent's problem and
    // must not be memoised as "this key is bad".
    if (res.ok) {
      const body = (await res.json()) as { data?: VerifyData | null } | null;
      verdict = judge(body?.data ?? {}, workspaceId);
    } else if (res.status === 401) {
      verdict = { status: "invalid" };
    } else if (res.status === 403) {
      verdict = await judgeForbidden(res, workspaceId);
    } else {
      console.error(`[max-api-key] unexpected ${res.status} from max-agent ${VERIFY_PATH}`);
      return unreachable();
    }
  } catch (err) {
    console.error(
      "[max-api-key] verification request to max-agent failed:",
      err instanceof Error ? err.message : err,
    );
    return unreachable();
  }

  if (verdict.status === "valid") {
    rememberConfirmed(cacheKey, verdict, now);
  } else if (verdict.status === "invalid") {
    forgetToken(tokenHash);
  } else {
    // Refused for this workspace only: the key keeps its standing elsewhere.
    lastConfirmed.delete(cacheKey);
  }
  writeCache(cacheKey, verdict, now);
  return verdict;
}

/**
 * Boolean form of checkMaxApiKey: true only for `valid`. Fails closed — an
 * unreachable max-agent with no recent confirmation of this key is `false`.
 */
export async function verifyMaxApiKey(token: string, workspaceId?: string): Promise<boolean> {
  return (await checkMaxApiKey(token, workspaceId)).status === "valid";
}
