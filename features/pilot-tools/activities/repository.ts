import { apiUrl, authHeaders, buildQuery, fetchWithRetry } from "../shared";

// Timeline activities: max-agent /api/v1/activities/*. There is no single
// scope: each call needs the scope of the record the activity hangs on
// (prospects, organizations or deals, :read to list and :write to change).

const BASE = "/api/v1/activities";

type Body = Record<string, unknown>;

// A note or a call log is a new timeline row. A retry after a lost response
// would add it twice.
const CREATE_ONCE = { maxRetries: 0 };

export async function listActivities(token: string, query: Body): Promise<Response> {
  return fetchWithRetry(apiUrl(`${BASE}${buildQuery(query)}`), { headers: authHeaders(token) });
}

export async function createNote(token: string, body: Body): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`${BASE}/notes`),
    { method: "POST", headers: authHeaders(token), body: JSON.stringify(body) },
    CREATE_ONCE,
  );
}

export async function logCall(token: string, body: Body): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`${BASE}/calls`),
    { method: "POST", headers: authHeaders(token), body: JSON.stringify(body) },
    CREATE_ONCE,
  );
}

export async function updateActivity(token: string, id: string, body: Body): Promise<Response> {
  return fetchWithRetry(apiUrl(`${BASE}/${encodeURIComponent(id)}`), {
    method: "PATCH",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
}

export async function deleteActivity(token: string, id: string): Promise<Response> {
  return fetchWithRetry(apiUrl(`${BASE}/${encodeURIComponent(id)}`), {
    method: "DELETE",
    headers: authHeaders(token),
  });
}
