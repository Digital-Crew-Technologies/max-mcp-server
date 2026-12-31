import { AsyncLocalStorage } from "async_hooks";
import {
  parseVerifiedCaller,
  VERIFIED_HERMES_CALLER_HEADER,
  type HermesCaller,
} from "./hermes-caller";
import { ACTIVE_WORKSPACE_HEADER, parseWorkspaceId } from "./active-workspace";

const mcpRequestStore = new AsyncLocalStorage<Request>();

/**
 * Run MCP HTTP handler with Request context available to tools.
 */
export function runWithMcpRequest<T>(request: Request, fn: () => T): T {
  return mcpRequestStore.run(request, fn);
}

export function getMcpRequest(): Request | undefined {
  return mcpRequestStore.getStore();
}

/**
 * Reads Bearer token from incoming MCP connection Authorization header.
 */
export function getAuthorizationBearerFromMcpRequest(): string | undefined {
  const req = mcpRequestStore.getStore();
  const header = req?.headers.get("Authorization")?.trim();
  if (!header?.toLowerCase().startsWith("bearer ")) {
    return undefined;
  }

  const token = header.slice(7).trim();
  return token || undefined;
}

/**
 * The VERIFIED Hermes caller identity for the current MCP request, or undefined if
 * the caller presented no (valid) X-Hermes-Caller envelope. Trustworthy because
 * middleware only sets the verified header after checking the signature + expiry
 * and strips any client-supplied copy first. Tool handlers use this to know which
 * company/agent is calling and (later) to enforce the capability allowlist.
 */
export function getHermesCaller(): HermesCaller | undefined {
  const req = mcpRequestStore.getStore();
  const raw = req?.headers.get(VERIFIED_HERMES_CALLER_HEADER);
  if (!raw) return undefined;
  return parseVerifiedCaller(raw);
}

/**
 * The RAW verified caller header value (canonical JSON) for the current MCP
 * request, or undefined if none. Forwarded verbatim on outbound calls to
 * max-agent so it can run its own tenant cross-check + capability allowlist.
 * We forward the exact string middleware set (already signature-verified) rather
 * than re-serializing, to preserve byte-for-byte fidelity.
 */
export function getVerifiedHermesCallerHeader(): string | undefined {
  const req = mcpRequestStore.getStore();
  const raw = req?.headers.get(VERIFIED_HERMES_CALLER_HEADER)?.trim();
  return raw || undefined;
}

/**
 * The workspace this MCP request works in, or undefined when it named none (a
 * workspace key on plain `/mcp`: max-agent derives it from the key). Middleware
 * has already validated the value; a malformed one can only mean the request
 * bypassed it, and must not silently become "no workspace".
 */
export function getActiveWorkspaceId(): string | undefined {
  const raw = mcpRequestStore.getStore()?.headers.get(ACTIVE_WORKSPACE_HEADER);
  if (raw === null || raw === undefined) return undefined;
  const id = parseWorkspaceId(raw);
  if (!id) throw new Error("X-Active-Workspace-Id must be a single workspace UUID");
  return id;
}
