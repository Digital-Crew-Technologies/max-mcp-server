import { apiUrl, authHeaders, fetchWithRetry } from "../shared";

// The managed (Digital Crew credits) search surface. max-agent runs the
// provider chain itself — GetLeads first, Explorium as the fallback — so these
// calls never name Apollo.

export async function autoCreateProspectList(token: string, body: Record<string, unknown>): Promise<Response> {
  return fetchWithRetry(apiUrl(`/api/v1/prospect-lists/auto/create-list`), {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
}

// The preview is a real, billed provider run with no idempotency key; it can
// walk the whole chain synchronously, so give it room and never retry it.
export async function previewOrganizationSearch(token: string, body: Record<string, unknown>): Promise<Response> {
  return fetchWithRetry(apiUrl(`/api/v1/organizations/search`), {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  }, { timeoutMs: 120_000, maxRetries: 0 });
}

export async function autoCreateOrganizationList(token: string, body: Record<string, unknown>): Promise<Response> {
  return fetchWithRetry(apiUrl(`/api/v1/organizations/search/create-list`), {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
}

// Creates a pending company list that the LinkedIn cron runs on the chosen
// account. No credits, but a blind retry without an idempotency key would
// create a second list, so it is sent once.
export async function createLinkedInOrganizationList(token: string, body: Record<string, unknown>): Promise<Response> {
  return fetchWithRetry(apiUrl(`/api/v1/organizations/search/linkedin/create-list`), {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  }, { maxRetries: 0 });
}

// GetLeads' free count: nothing stored, nothing charged, but max-agent allows
// only a few a minute per workspace (429 RATE_LIMITED) and one can take ~50s,
// so it is not retried either.
export async function countGetleadsProspects(token: string, body: Record<string, unknown>): Promise<Response> {
  return fetchWithRetry(apiUrl(`/api/v1/prospect-lists/getleads/count`), {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  }, { timeoutMs: 60_000, maxRetries: 0 });
}

// Can fall back to one PAID GetLeads page, or spend one unit of a LinkedIn
// account's search quota: never retried. Upstream budget is 150s.
export async function previewProspectSearch(token: string, body: Record<string, unknown>): Promise<Response> {
  return fetchWithRetry(apiUrl(`/api/v1/prospect-lists/preview`), {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  }, { timeoutMs: 150_000, maxRetries: 0 });
}
