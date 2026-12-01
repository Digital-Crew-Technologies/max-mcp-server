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
//  2. A workspace's Max API key (`max_live_…`), verified against max-agent.
//     The documented header is `x-api-key: max_live_…` — the one every
//     max-agent setup recipe names, because it works in every client.
//     `Authorization: Bearer max_live_…` is accepted too. /mcp ONLY. This is what max-agent's "Connect Max to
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
  readBearerToken,
  readMaxApiKey,
  readMaxApiKeyFromUrl,
} from "@/shared/auth/max-api-key";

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
): NextResponse {
  return NextResponse.json(
    { jsonrpc: "2.0", error: { code: -32001, message }, id: null },
    { status, headers },
  );
}

/** /chat accepts the shared secret only — see "TWO WAYS IN" above. */
function allowsApiKeyAuth(pathname: string): boolean {
  return pathname === "/mcp" || pathname.startsWith("/mcp/");
}

export async function middleware(req: NextRequest): Promise<NextResponse> {
  if (req.method === "OPTIONS") return NextResponse.next();

  const expected = process.env.MCP_GATEWAY_SECRET?.trim();
  const apiKeyAuthAvailable =
    allowsApiKeyAuth(req.nextUrl.pathname) && isMaxApiKeyAuthConfigured();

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
      const verdict = await checkMaxApiKey(key);
      if (verdict === "unavailable") {
        // We could not ask max-agent, which says nothing about the key. A 401
        // here makes MCP clients discard the connector's tools mid-chat; a 503
        // is retried. See "INVALID AND UNREACHABLE" in max-api-key.ts.
        return deny(
          "Max is temporarily unreachable while verifying your API key. Retry in a few seconds.",
          503,
          { "Retry-After": "5" },
        );
      }
      authorized = verdict === "valid";
      if (authorized) admittedKey = key;
    }
  }

  if (!authorized) {
    return deny(
      apiKeyAuthAvailable
        ? `Unauthorized: send your Max API key as \`${API_KEY_HEADER}: max_live_…\` (also accepted: \`Authorization: Bearer max_live_…\` or \`?${API_KEY_QUERY_PARAM}=max_live_…\`), or the shared secret as \`X-MCP-Gateway-Key\``
        : "Unauthorized: missing or invalid X-MCP-Gateway-Key",
      401,
    );
  }

  // ── Hermes caller identity (Contract 3) ──────────────────────────────────
  // Always strip any client-supplied VERIFIED header first, so it can only ever
  // be set by us after a real signature check (prevents identity spoofing).
  const forwardHeaders = new Headers(req.headers);
  forwardHeaders.delete(VERIFIED_HERMES_CALLER_HEADER);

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

  if (keyCameFromUrl) {
    // Same route, same headers — minus the credential in the query string, so
    // the handler's own logging and any error that echoes the URL stay clean.
    const clean = req.nextUrl.clone();
    clean.searchParams.delete(API_KEY_QUERY_PARAM);
    return NextResponse.rewrite(clean, { request: { headers: forwardHeaders } });
  }

  return NextResponse.next({ request: { headers: forwardHeaders } });
}
