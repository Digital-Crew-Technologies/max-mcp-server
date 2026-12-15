import { apiUrl, authHeaders, buildQuery, fetchWithRetry } from "../shared";

// Hiring signals: max-agent /api/v1/hiring/* (job-posting monitors on one
// company, used as buying signals; collection and analysis run in Claire).
// Reads need campaigns:read, writes campaigns:write, plus icp:read when the
// body's intent carries icp_id. A key acts as the member who created it: that
// member's role must allow campaigns, and a restricted member is refused.

const BASE = "/api/v1/hiring";

type Body = Record<string, unknown>;
type Config = Parameters<typeof fetchWithRetry>[2];

const monitorPath = (id: string) => `${BASE}/${encodeURIComponent(id)}`;
const signalPath = (id: string) => `${BASE}/signals/${encodeURIComponent(id)}`;

function get(token: string, path: string, query: Body = {}): Promise<Response> {
  return fetchWithRetry(apiUrl(`${path}${buildQuery(query)}`), { headers: authHeaders(token) });
}

function send(
  token: string,
  method: "POST" | "PATCH",
  path: string,
  body: Body,
  config?: Config,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(path),
    { method, headers: authHeaders(token), body: JSON.stringify(body) },
    config,
  );
}

// prepare, create and scan start paid provider/model work in Claire. Never
// repeat them automatically; the caller retries with the same request_id.
// prepare waits for the model (upstream allows it 220 s), create validates the
// plan, creates the monitor and queues its first scan (three Claire calls).
const PREPARE_ONCE = { maxRetries: 0, timeoutMs: 240_000 };
const CREATE_ONCE = { maxRetries: 0, timeoutMs: 120_000 };
const SCAN_ONCE = { maxRetries: 0, timeoutMs: 60_000 };
// list and get sync with Claire (several calls) before answering.
const SLOW_READ = { timeoutMs: 90_000 };

export const getHiringConnection = (token: string) => get(token, `${BASE}/connection`);

export const listHiringMonitors = (token: string) =>
  fetchWithRetry(apiUrl(BASE), { headers: authHeaders(token) }, SLOW_READ);

export const getHiringMonitor = (token: string, id: string) =>
  fetchWithRetry(apiUrl(monitorPath(id)), { headers: authHeaders(token) }, SLOW_READ);

export const prepareHiringMonitor = (token: string, body: Body) =>
  send(token, "POST", `${BASE}/prepare`, body, PREPARE_ONCE);

export const createHiringMonitor = (token: string, body: Body) =>
  send(token, "POST", BASE, body, CREATE_ONCE);

export const updateHiringMonitor = (token: string, id: string, body: Body) =>
  send(token, "PATCH", monitorPath(id), body, { timeoutMs: 120_000 });

export const scanHiringMonitor = (token: string, id: string, body: Body) =>
  send(token, "POST", `${monitorPath(id)}/scan`, body, SCAN_ONCE);

export const getHiringEvaluation = (token: string, id: string, query: Body) =>
  get(token, `${monitorPath(id)}/evaluation`, query);

export const listHiringSignalJobs = (token: string, signalId: string, query: Body) =>
  get(token, `${signalPath(signalId)}/jobs`, query);

export const listHiringSignalEvents = (token: string, signalId: string, query: Body) =>
  get(token, `${signalPath(signalId)}/events`, query);
