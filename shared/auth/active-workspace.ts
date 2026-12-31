// Which workspace an MCP connection works in, and how it is named.
//
// A client names it on the URL (`/mcp/<workspace_id>`) or, for first-party
// callers, in the `X-Active-Workspace-Id` header on plain `/mcp`. Middleware
// validates the claim, checks it against the credential where it can, and
// leaves one normalised header on the request; fetchWithRetry sends that
// header with every call to max-agent. It is a claim, never an authorization:
// max-agent verifies membership on each request. See ADR-009.
//
// RUNTIME: imported by middleware (Edge), so Web APIs only.

export const ACTIVE_WORKSPACE_HEADER = "x-active-workspace-id";

const MCP_PATH = "/mcp";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The workspace id in lower case, or undefined when `raw` is not one UUID. */
export function parseWorkspaceId(raw: string): string | undefined {
  const value = raw.trim();
  return UUID.test(value) ? value.toLowerCase() : undefined;
}

export type WorkspaceSelection =
  /** `workspaceId` undefined = the caller named none. */
  | { ok: true; workspaceId: string | undefined; fromPath: boolean }
  | { ok: false; status: 400 | 404; code: string; message: string };

/**
 * Read the workspace a request to `/mcp` or `/mcp/<id>` names. A malformed
 * value is an error, never ignored: falling back would answer from the
 * credential's default workspace instead of the one the caller asked for.
 */
export function selectWorkspace(pathname: string, headers: Headers): WorkspaceSelection {
  const segment = pathname.slice(MCP_PATH.length).replace(/^\//, "").replace(/\/$/, "");
  const fromPath = segment ? parseWorkspaceId(segment) : undefined;
  if (segment && !fromPath) {
    return {
      ok: false,
      status: 404,
      code: "workspace_invalid",
      message: "Not found: the MCP endpoint is /mcp, or /mcp/<workspace_id> with a workspace UUID",
    };
  }

  const rawHeader = headers.get(ACTIVE_WORKSPACE_HEADER);
  const fromHeader = rawHeader === null ? undefined : parseWorkspaceId(rawHeader);
  if (rawHeader !== null && !fromHeader) {
    return {
      ok: false,
      status: 400,
      code: "workspace_invalid",
      message: "X-Active-Workspace-Id must be a single workspace UUID",
    };
  }
  if (fromPath && fromHeader && fromPath !== fromHeader) {
    return {
      ok: false,
      status: 400,
      code: "workspace_invalid",
      message: "The workspace in the URL and the one in X-Active-Workspace-Id are different",
    };
  }
  return { ok: true, workspaceId: fromPath ?? fromHeader, fromPath: !!fromPath };
}
