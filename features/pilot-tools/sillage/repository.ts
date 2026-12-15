import { apiUrl, authHeaders, buildQuery, fetchWithRetry } from "../shared";

// Sillage buying signals: max-agent /api/v1/sillage/* (scopes campaigns:read /
// campaigns:write). A key acts as the member who created it: that member's
// role must allow Campaigns and they must have full workspace access.
// POST /sillage/connect and PATCH|DELETE /sillage/workspace need a signed-in
// workspace admin upstream, so they have no function here.

const BASE = "/api/v1/sillage";

type Body = Record<string, unknown>;

// Creating a setup or a persona, and launching a run, must happen once: a
// retry after a lost response could create a duplicate or launch (and bill) a
// second run, and every attempt counts against the workspace's daily caps.
const ONCE = { maxRetries: 0 };

function get(token: string, path: string, query: Body = {}): Promise<Response> {
  return fetchWithRetry(apiUrl(`${BASE}${path}${buildQuery(query)}`), {
    headers: authHeaders(token),
  });
}

function send(
  token: string,
  method: "POST" | "PATCH" | "DELETE",
  path: string,
  body?: Body,
  config?: Parameters<typeof fetchWithRetry>[2],
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`${BASE}${path}`),
    {
      method,
      headers: authHeaders(token),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    },
    config,
  );
}

const setupPath = (id: number) => `/setups/${encodeURIComponent(String(id))}`;

export const getStatus = (token: string) => get(token, "/status");

export const listTemplates = (token: string, query: Body) => get(token, "/templates", query);

export const listSetups = (token: string) => get(token, "/setups");

export const createSetup = (token: string, body: Body) =>
  send(token, "POST", "/setups", body, ONCE);

export const updateSetup = (token: string, id: number, body: Body) =>
  send(token, "PATCH", setupPath(id), body);

export const deleteSetup = (token: string, id: number) => send(token, "DELETE", setupPath(id));

// Upstream parses the body as a strict JSON object, so `{}` is sent even
// when no lookback is given.
export const runSetup = (token: string, id: number, body: Body) =>
  send(token, "POST", `${setupPath(id)}/run`, body, ONCE);

export const listRuns = (token: string) => get(token, "/runs");

export const getRun = (token: string, id: number) =>
  get(token, `/runs/${encodeURIComponent(String(id))}`);

// Searches: POST only because the filters travel in the body.
export const searchSignals = (token: string, body: Body) => send(token, "POST", "/signals", body);

export const searchLeads = (token: string, body: Body) => send(token, "POST", "/leads", body);

export const listPersonas = (token: string) => get(token, "/personas");

export const createPersona = (token: string, body: Body) =>
  send(token, "POST", "/personas", body, ONCE);
