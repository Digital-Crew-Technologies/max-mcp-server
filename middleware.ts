// Gateway authentication for MCP and chat endpoints.
//
// WHY: app/mcp/route.ts exposes ~100 powerful tools with no inbound auth.
// This middleware puts an authentication gate in front of /mcp and /chat.
// (OWASP API2:2023 — Broken Authentication.)
//
// RUNTIME: On Vercel this runs on the Edge runtime, so we use Web Crypto
// (crypto.subtle) — node:crypto.timingSafeEqual is NOT available on Edge.
//
// TWO WAYS IN:
//  1. `X-MCP-Gateway-Key: <MCP_GATEWAY_SECRET>` — the shared secret used by
//     first-party callers (max-agent's chat), which forward the end user's own
//     token in `Authorization` so upstream attribution stays exact. This is
//     the ONLY credential accepted on /chat.
//  2. `Authorization: Bearer max_live_…` — a Max API key (a workspace's, or a
//     person's own), verified against max-agent. /mcp ONLY. This is what max-agent's "Connect Max to
//     your tools" panel hands out, so a pasted client config works with no
//     shared secret to distribute. /chat stays secret-only because it relays
//     to a paid LLM and rate-limits per gateway key.
//     The same key is also accepted as `x-api-key: max_live_…` (Claude's
//     connector dialog reserves the `Authorization` header name for OAuth)
//     and as `?key=max_live_…` on the URL (ChatGPT's connector form has no
//     header field at all). Once verified it is re-issued downstream as
//     `Authorization: Bearer`, so the tools keep reading a single header, and
//     a URL-borne key is stripped from the URL the route handler sees.
//
// WHICH WORKSPACE (ADR-009): `/mcp/<workspace_id>` names it on the URL,
// `X-Active-Workspace-Id` in a header. This file is the one place that reads
// the claim: it refuses a malformed or contradictory one, asks max-agent
// whether a Max API key may work there, and hands the route one normalised
// header. `/mcp/<workspace_id>` is rewritten to `/mcp` because mcp-handler
// serves exact pathnames only. A member's token sent with the shared secret
// is NOT checked here: max-agent verifies membership on every call.
//
// TRUST BOUNDARIES: MCP_GATEWAY_SECRET (this gate) and DIGITALCREW_API_TOKEN
// (upstream credential) are DIFFERENT secrets — never reuse one for the other.
// A Max API key is a tenant credential, never an admin one: admin tools key
// off X-MCP-Gateway-Key (see shared/auth/gateway-scope.ts), so path 2 can
// never reach them.

import { NextResponse, type NextRequest } from "next/server";
import {
  RAW_HERMES_CALLER_HEADER,
  VERIFIED_HERMES_CALLER_HEADER,
  verifyHermesCaller,
  HermesCallerError,
} from "@/shared/auth/hermes-caller";
import {
  API_KEY_HEADER,
  API_KEY_QUERY_PARAM,
  checkMaxApiKey,
  isMaxApiKeyAuthConfigured,
  looksLikeMaxApiKey,
  readBearerToken,
  readMaxApiKey,
  readMaxApiKeyFromUrl,
  type MaxApiKeyVerdict,
} from "@/shared/auth/max-api-key";
import { ACTIVE_WORKSPACE_HEADER, selectWorkspace } from "@/shared/auth/active-workspace";

export const config = {
  matcher: ["/mcp", "/mcp/:path*", "/chat", "/chat/:path*"],
};

const encoder = new TextEncoder();

async function sha256(input: string): Promise<Uint8Array> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(input));
  return new Uint8Array(digest);
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function secretMatches(provided: string, expected: string): Promise<boolean> {
  const [p, e] = await Promise.all([sha256(provided), sha256(expected)]);
  return constantTimeEqual(p, e);
}

function deny(
  message: string,
  status: number,
  headers?: Record<string, string>,
  data?: Record<string, unknown>,
): NextResponse {
  return NextResponse.json(
    { jsonrpc: "2.0", error: { code: -32001, message, ...(data && { data }) }, id: null },
    { status, headers },
  );
}

/** The host the client used, which behind a proxy is not the one we listen on. */
function publicOrigin(req: NextRequest): string {
  // A chain of proxies appends to these: the first value is the client's.
  const first = (name: string) => req.headers.get(name)?.split(",")[0].trim() || undefined;
  const host = first("x-forwarded-host") ?? first("host");
  const proto = first("x-forwarded-proto") ?? req.nextUrl.protocol.replace(/:$/, "");
  return host ? `${proto}://${host}` : req.nextUrl.origin;
}

/** The answer to a key that may not proceed, or undefined for `valid`/`invalid`. */
function refuse(verdict: MaxApiKeyVerdict, req: NextRequest): NextResponse | undefined {
  switch (verdict.status) {
    case "unavailable":
      // We could not ask max-agent, which says nothing about the key. A 401
      // here makes MCP clients discard the connector's tools mid-chat; a 503
      // is retried. See "INVALID AND UNREACHABLE" in max-api-key.ts.
      return deny(
        "Max is temporarily unreachable while verifying your API key. Retry in a few seconds.",
        503,
        { "Retry-After": "5" },
      );
    case "mismatch":
      return deny(
        "This Max API key belongs to another workspace. Use a key of the workspace in the URL, or a personal API key, which works in every workspace you are a member of.",
        403,
        undefined,
        { code: "workspace_mismatch" },
      );
    case "forbidden":
      return deny(
        "The owner of this personal API key is not an active member of this workspace.",
        403,
        undefined,
        { code: "workspace_forbidden" },
      );
    case "workspace_required": {
      if (verdict.workspaces.length === 0) {
        return deny(
          "The owner of this personal API key is not an active member of any workspace.",
          403,
          undefined,
          { code: "workspace_forbidden" },
        );
      }
      const query = new URLSearchParams(req.nextUrl.searchParams);
      query.delete(API_KEY_QUERY_PARAM);
      const suffix = query.size > 0 ? `?${query}` : "";
      const workspaces = verdict.workspaces.map((w) => ({
        ...w,
        url: `${publicOrigin(req)}/mcp/${w.id}${suffix}`,
      }));
      const list = workspaces.map((w) => `${w.name ?? w.id}: ${w.url}`).join("\n");
      return deny(
        `This personal API key works in several workspaces. Connect to the URL of the one you want, with the same key:\n${list}`,
        400,
        undefined,
        { code: "workspace_required", workspaces },
      );
    }
    default:
      return undefined;
  }
}

/** /chat accepts the shared secret only — see "TWO WAYS IN" above. */
function allowsApiKeyAuth(pathname: string): boolean {
  return pathname === "/mcp" || pathname.startsWith("/mcp/");
}

export async function middleware(req: NextRequest): Promise<NextResponse> {
  // /chat relays to a language model and never calls Max: no workspace there.
  const isMcp = allowsApiKeyAuth(req.nextUrl.pathname);
  const selection = isMcp ? selectWorkspace(req.nextUrl.pathname, req.headers) : undefined;
  if (selection && !selection.ok) {
    return deny(selection.message, selection.status, undefined, { code: selection.code });
  }
  let workspaceId = selection?.workspaceId;

  // The URL the route handler sees: `/mcp`, without a credential.
  const target = req.nextUrl.clone();
  if (selection?.fromPath) target.pathname = "/mcp";

  if (req.method === "OPTIONS") {
    return selection?.fromPath ? NextResponse.rewrite(target) : NextResponse.next();
  }

  const expected = process.env.MCP_GATEWAY_SECRET?.trim();
  const apiKeyAuthAvailable = isMcp && isMaxApiKeyAuthConfigured();

  if (!expected && !apiKeyAuthAvailable) {
    return deny("MCP gateway is not configured (set MCP_GATEWAY_SECRET)", 503);
  }

  const provided = req.headers.get("x-mcp-gateway-key")?.trim();
  let authorized =
    !!expected && !!provided && (await secretMatches(provided, expected));

  let admittedKey: string | undefined;
  let keyCameFromUrl = false;
  if (!authorized && apiKeyAuthAvailable) {
    let key = readMaxApiKey(req.headers);
    if (!key) {
      key = readMaxApiKeyFromUrl(req.nextUrl.searchParams);
      keyCameFromUrl = !!key;
    }
    if (key) {
      const verdict = await checkMaxApiKey(key, workspaceId);
      const refusal = refuse(verdict, req);
      if (refusal) return refusal;
      if (verdict.status === "valid") {
        authorized = true;
        admittedKey = key;
        // A personal key with one workspace is pinned to it, so the calls of
        // this request cannot change workspace if the person joins another.
        workspaceId = verdict.workspaceId;
      }
    }
  } else if (authorized && apiKeyAuthAvailable && workspaceId) {
    // The shared secret admits the caller, but a Max API key sent as the bearer
    // still has to match the workspace that was named (see ADR-009).
    const bearer = readBearerToken(req.headers);
    if (bearer && looksLikeMaxApiKey(bearer)) {
      const verdict = await checkMaxApiKey(bearer, workspaceId);
      const refusal = refuse(verdict, req);
      if (refusal) return refusal;
      authorized = verdict.status === "valid";
    }
  }

  if (!authorized) {
    return deny(
      apiKeyAuthAvailable
        ? `Unauthorized: send your Max API key as \`Authorization: Bearer max_live_…\`, \`${API_KEY_HEADER}: max_live_…\` or \`?${API_KEY_QUERY_PARAM}=max_live_…\`, or the shared secret as \`X-MCP-Gateway-Key\``
        : "Unauthorized: missing or invalid X-MCP-Gateway-Key",
      401,
    );
  }

  // ── Hermes caller identity (Contract 3) ──────────────────────────────────
  // Always strip any client-supplied VERIFIED header first, so it can only ever
  // be set by us after a real signature check (prevents identity spoofing).
  const forwardHeaders = new Headers(req.headers);
  forwardHeaders.delete(VERIFIED_HERMES_CALLER_HEADER);
  // Same for the workspace: the route only ever sees the value settled above.
  forwardHeaders.delete(ACTIVE_WORKSPACE_HEADER);
  if (workspaceId) forwardHeaders.set(ACTIVE_WORKSPACE_HEADER, workspaceId);

  // A key that arrived as `x-api-key` or on the URL is re-issued as the bearer
  // every tool reads (see request-context.ts), so admitting another spelling
  // never means teaching the tools another spelling.
  if (admittedKey && readBearerToken(req.headers) !== admittedKey) {
    forwardHeaders.set("authorization", `Bearer ${admittedKey}`);
  }

  const rawCaller = req.headers.get(RAW_HERMES_CALLER_HEADER)?.trim();
  if (rawCaller) {
    const callerSecret = process.env.HERMES_CALLER_SECRET?.trim();
    if (callerSecret) {
      // A present envelope MUST verify — a bad/expired one is a hard 401 (don't
      // silently drop it: the caller intended to assert an identity).
      try {
        const caller = await verifyHermesCaller(rawCaller, callerSecret, Date.now());
        forwardHeaders.set(
          VERIFIED_HERMES_CALLER_HEADER,
          JSON.stringify(caller),
        );
      } catch (err) {
        const reason = err instanceof HermesCallerError ? err.reason : "invalid";
        return deny(`Unauthorized: invalid X-Hermes-Caller (${reason})`, 401);
      }
    }
    // If HERMES_CALLER_SECRET is unset the feature is off: we can't verify, so we
    // leave the verified header stripped and continue. The envelope has no effect.
  }

  if (keyCameFromUrl || selection?.fromPath) {
    // Same route, same headers — minus the credential in the query string, so
    // the handler's own logging and any error that echoes the URL stay clean.
    target.searchParams.delete(API_KEY_QUERY_PARAM);
    return NextResponse.rewrite(target, { request: { headers: forwardHeaders } });
  }

  return NextResponse.next({ request: { headers: forwardHeaders } });
}
