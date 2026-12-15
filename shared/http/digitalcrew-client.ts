import { getAuthorizationBearerFromMcpRequest } from "@/shared/auth/request-context";
import { assertAllowedHost } from "@/shared/env/app-env";

export function getDigitalCrewBaseUrl(): string {
  const base = process.env.DIGITALCREW_API_BASE_URL?.trim();
  if (!base) {
    throw new Error("DIGITALCREW_API_BASE_URL is not set");
  }
  // Outside production, a production Max URL is refused (APP_ENV, STG-02.3i).
  assertAllowedHost(base);
  return base.replace(/\/$/, "");
}

/**
 * Thrown when a tool call names a credential other than the one this
 * connection was admitted with.
 */
export class BearerTokenMismatchError extends Error {
  constructor() {
    super(
      "bearer_token does not match the credential on this MCP connection. " +
        "A connection acts as the key it was opened with: drop bearer_token, " +
        "or reconnect with the other key.",
    );
    this.name = "BearerTokenMismatchError";
  }
}

/** Length-independent comparison, so a mismatch does not time the secret. */
function sameToken(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

/**
 * Token order: MCP Authorization header -> tool arg `bearer_token`.
 * Env fallback is opt-in only (ALLOW_ENV_TOKEN_FALLBACK=true) for legacy scripts.
 *
 * ONE CONNECTION, ONE IDENTITY. The gateway admits a request on the
 * credential in its headers (a Max API key, or the first-party secret plus the
 * signed-in member's token). Once a connection carries a credential, a
 * `bearer_token` argument may only repeat it. Tool arguments are written by
 * the model, and a model can be steered by text it reads (an email, a web
 * page, a prospect's profile): if an argument could replace the caller, one
 * injected sentence could make it create records in a stranger's workspace
 * with this workspace's data. The argument still works on a connection that
 * carries no credential of its own (the manual scripts under scripts/, which
 * authenticate to the gateway with the shared secret alone).
 */
export function resolveBearerToken(override?: string | null): string {
  const fromConnection = getAuthorizationBearerFromMcpRequest();
  const fromArgument = override?.trim() || undefined;
  if (fromConnection && fromArgument && !sameToken(fromConnection, fromArgument)) {
    throw new BearerTokenMismatchError();
  }

  let token = fromConnection || fromArgument;

  if (!token && process.env.ALLOW_ENV_TOKEN_FALLBACK === "true") {
    token =
      process.env.DIGITALCREW_API_TOKEN?.trim() ||
      process.env.DIGITALCREW_BEARER_TOKEN?.trim() ||
      undefined;
  }

  if (!token) {
    throw new Error(
      "Bearer token missing: send Authorization: Bearer on the MCP request or pass bearer_token on the tool",
    );
  }
  return token;
}
