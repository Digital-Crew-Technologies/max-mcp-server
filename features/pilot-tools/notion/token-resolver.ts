// Notion access-token resolver.
//
// max-agent owns the per-workspace Notion OAuth token. This resolver asks it for
// the token of the connection's workspace via
//   GET /api/v1/notion/access-token   (Authorization: Bearer <maxBearer>)
//
// NEVER CACHED, on purpose. The Notion tools then talk to api.notion.com
// directly, so this request is the only place where max-agent checks that the
// caller may still work in this workspace. With a cached token, someone removed
// from the workspace would keep reading its Notion until the entry expired.
// ⚠️ Server-only.

import { apiUrl, authHeaders, fetchWithRetry, responseBodyText } from "../shared";

/**
 * Resolve the workspace's current Notion access token. Call once per tool call.
 * Throws:
 *   - "NOTION_NOT_CONNECTED"            when max-agent returns 404
 *   - "NOTION_TOKEN_FETCH_FAILED: ..."  on any other non-2xx / network failure
 */
export async function getNotionAccessToken(maxBearer: string): Promise<string> {
  let res: Response;
  try {
    res = await fetchWithRetry(apiUrl("/api/v1/notion/access-token"), {
      method: "GET",
      headers: authHeaders(maxBearer),
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`NOTION_TOKEN_FETCH_FAILED: ${msg}`);
  }

  if (res.status === 404) {
    throw new Error("NOTION_NOT_CONNECTED");
  }
  if (!res.ok) {
    const body = await responseBodyText(res);
    throw new Error(`NOTION_TOKEN_FETCH_FAILED: ${res.status} ${body || res.statusText}`);
  }

  const body = await responseBodyText(res);
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    throw new Error("NOTION_TOKEN_FETCH_FAILED: invalid JSON from access-token endpoint");
  }

  const data = (parsed as { data?: { access_token?: unknown } })?.data;
  const accessToken = typeof data?.access_token === "string" ? data.access_token : null;
  if (!accessToken) {
    throw new Error("NOTION_TOKEN_FETCH_FAILED: no access_token in response");
  }
  return accessToken;
}
