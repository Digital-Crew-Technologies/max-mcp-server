import { apiUrl, authHeaders, buildQuery, fetchWithRetry } from "../shared";

// Contact classification and prospect ranking: max-agent
// /api/v1/contact-classification/* and /api/v1/prospect-ranking/*.
// Reads need workspace:read or prospects:read; writes need prospects:write
// (organizations:write for account types). Deal suggestions need deals:read
// to list and deals:write to validate or reject. A key acts as the member who
// created it, so that member's role and field rules apply.

const CC = "/api/v1/contact-classification";
const RANKING = "/api/v1/prospect-ranking";

type Body = Record<string, unknown>;

function get(token: string, path: string, query: Body = {}): Promise<Response> {
  return fetchWithRetry(apiUrl(`${path}${buildQuery(query)}`), { headers: authHeaders(token) });
}

function post(
  token: string,
  path: string,
  body: Body,
  config?: Parameters<typeof fetchWithRetry>[2],
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(path),
    { method: "POST", headers: authHeaders(token), body: JSON.stringify(body) },
    config,
  );
}

// classify and rank queue people for a model that spends credits when it
// runs. A retry after a lost response could queue (and bill) them twice.
const QUEUE_ONCE = { maxRetries: 0 };

export const getClassificationSummary = (token: string) => get(token, `${CC}/summary`);
export const listOwnDomains = (token: string) => get(token, `${CC}/own-domains`);
export const getPlacementSettings = (token: string) => get(token, `${CC}/placement`);

export const classifyProspects = (token: string, body: Body) =>
  post(token, `${CC}/classify`, body, QUEUE_ONCE);

export const setProspectsRelationship = (token: string, body: Body) =>
  post(token, `${CC}/relabel`, body);

export const setOrganizationsAccountType = (token: string, body: Body) =>
  post(token, `${CC}/account-types`, body);

export const listPlacementSuggestions = (token: string, query: Body) =>
  get(token, `${CC}/suggestions`, query);

export const decidePlacementSuggestions = (token: string, body: Body) =>
  post(token, `${CC}/suggestions/decide`, body);

export const undoPlacementSuggestions = (token: string, body: Body) =>
  post(token, `${CC}/suggestions/undo`, body);

export const listDealSuggestions = (token: string, query: Body) =>
  get(token, `${CC}/deal-suggestions`, query);

// Validating opens, wins, loses or moves a deal. Never replay it.
export const validateDealSuggestion = (token: string, body: Body) =>
  post(token, `${CC}/deal-suggestions/validate`, body, { maxRetries: 0 });

export const rejectDealSuggestions = (token: string, body: Body) =>
  post(token, `${CC}/deal-suggestions/reject`, body);

export const listRankingChecks = (token: string) => get(token, `${RANKING}/checks`);

export const rankProspects = (token: string, body: Body) =>
  post(token, `${RANKING}/rank`, body, QUEUE_ONCE);

export const listProspectRankings = (token: string, query: Body) =>
  get(token, `${RANKING}/rankings`, query);
