import { apiUrl, authHeaders, buildQuery, fetchWithRetry } from "../shared";

// All enrichment calls go through max-agent's /api/v1/enrichment/* routes. That
// layer holds the Claire X-Service-Secret + X-On-Behalf-Of pair and enforces
// the per-workspace daily quota, so the MCP server only needs the user's
// standard bearer token — same auth model as prospects, Claire, Explorium, etc.
//
// enrich_prospect / enrich_organization are SYNCHRONOUS on max-agent (it submits
// the Claire job and polls up to ~180s before responding), so fetchWithRetry's
// timeout window must accommodate that — bulk/status/credits are fast.

const ENRICH_TIMEOUT_MS = 290_000;

// Single-enrich is a synchronous, billable Claire call. Disable retries so a
// transient blip never triggers a second deep-research run (and double spend);
// max-agent's claimForRun CAS would return 'busy' anyway, but not retrying is
// the cleaner guarantee. The long timeout covers Claire's polling window.
const ENRICH_CONFIG = { timeoutMs: ENRICH_TIMEOUT_MS, maxRetries: 0 };

export async function enrichProspect(
  token: string,
  id: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`/api/v1/enrichment/prospect/${id}`),
    {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    },
    ENRICH_CONFIG,
  );
}

export async function enrichOrganization(
  token: string,
  id: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`/api/v1/enrichment/organization/${id}`),
    {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    },
    ENRICH_CONFIG,
  );
}

export async function bulkEnrich(
  token: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetchWithRetry(apiUrl(`/api/v1/enrichment/bulk`), {
    method: "POST",
    headers: authHeaders(token),
    body: JSON.stringify(body),
  });
}

export async function getEnrichmentStatus(
  token: string,
  params: Record<string, unknown>,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`/api/v1/enrichment/status${buildQuery(params)}`),
    { headers: authHeaders(token) },
  );
}

export async function getEnrichmentCredits(token: string): Promise<Response> {
  return fetchWithRetry(apiUrl(`/api/v1/enrichment/credits`), {
    headers: authHeaders(token),
  });
}

// ── Contact enrichment + email verification (supplier waterfall) ────────────
// POST /contact-enrichment/enrich and /email-verification/verify page through
// whole lists and submit several provider batches (maxDuration=300 upstream),
// and both charge credits — long timeout, NO retries (a retry could double-bill).

const CONTACT_RUN_CONFIG = { timeoutMs: ENRICH_TIMEOUT_MS, maxRetries: 0 };

// Preview is read-only (spends nothing) but pages through a whole list
// (maxDuration=60 upstream), so it only needs a longer timeout.
const PREVIEW_CONFIG = { timeoutMs: 60_000 };

export async function enrichContactDetails(
  token: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`/api/v1/contact-enrichment/enrich`),
    {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    },
    CONTACT_RUN_CONFIG,
  );
}

export async function getContactEnrichmentJob(
  token: string,
  jobId: string,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`/api/v1/contact-enrichment/jobs/${encodeURIComponent(jobId)}`),
    { headers: authHeaders(token) },
  );
}

export async function verifyEmails(
  token: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`/api/v1/email-verification/verify`),
    {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    },
    CONTACT_RUN_CONFIG,
  );
}

export async function getEmailVerificationJob(
  token: string,
  jobId: string,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`/api/v1/email-verification/jobs/${encodeURIComponent(jobId)}`),
    { headers: authHeaders(token) },
  );
}

export async function previewEnrichment(
  token: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`/api/v1/enrichment/preview`),
    {
      method: "POST",
      headers: authHeaders(token),
      body: JSON.stringify(body),
    },
    PREVIEW_CONFIG,
  );
}

export async function getClaireEnrichQuote(token: string): Promise<Response> {
  return fetchWithRetry(apiUrl(`/api/v1/claire/enrich-quote`), { headers: authHeaders(token) });
}

export async function listEmailVerificationJobs(
  token: string,
  prospectId: string,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(`/api/v1/email-verification/jobs${buildQuery({ prospect_id: prospectId })}`),
    { headers: authHeaders(token) },
  );
}

// ── Company research review (staged result of enrich_organization) ──────────
// GET, POST and DELETE on one route. Every method, the read included, needs
// prospects:write and a key whose creator has full Organization access.

function reviewUrl(organizationId: string): string {
  return apiUrl(`/api/v1/enrichment/organization/${encodeURIComponent(organizationId)}/review`);
}

export async function getCompanyResearchReview(
  token: string,
  organizationId: string,
): Promise<Response> {
  return fetchWithRetry(reviewUrl(organizationId), { headers: authHeaders(token) });
}

// Approval consumes the draft: a replay after a lost answer would get 409
// "already saved" for a save that worked, so it is sent once.
export async function approveCompanyResearchReview(
  token: string,
  organizationId: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetchWithRetry(
    reviewUrl(organizationId),
    { method: "POST", headers: authHeaders(token), body: JSON.stringify(body) },
    { maxRetries: 0 },
  );
}

export async function discardCompanyResearchReview(
  token: string,
  organizationId: string,
  draftId: string,
): Promise<Response> {
  return fetchWithRetry(reviewUrl(organizationId), {
    method: "DELETE",
    headers: authHeaders(token),
    body: JSON.stringify({ draft_id: draftId }),
  });
}

// ── Contact suppliers a saved step can use (read-only price list) ───────────
// `fields` is ONE comma-separated query value upstream, not a repeated key.
export async function listEnrichmentSuppliers(
  token: string,
  fields?: string[],
): Promise<Response> {
  const query = buildQuery({ fields: fields?.length ? fields.join(",") : undefined });
  return fetchWithRetry(apiUrl(`/api/v1/enrichment/suppliers${query}`), {
    headers: authHeaders(token),
  });
}
