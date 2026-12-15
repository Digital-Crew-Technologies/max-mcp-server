import { apiUrl, authHeaders, buildQuery, fetchWithRetry } from "../shared";

// Memory graph: max-agent /api/v1/memory-graph/* (the records Max knows, what
// ties them, members' relations and notes, and the history of those changes).
// Every route needs workspace:read plus organizations:read or prospects:read;
// a change also needs organizations:write / prospects:write for each kind of
// record it touches. A key acts as the member who created it: a key with no
// recorded creator, or whose creator is a restricted member, gets 403.
// Not wrapped: POST/PATCH relation-types (signed-in admin only) and /views
// (a member's personal display settings).

const BASE = "/api/v1/memory-graph";

type Body = Record<string, unknown>;

// A create that is retried after a lost response would add a second note or
// answer 409 for a relation that was in fact drawn.
const NO_RETRY = { maxRetries: 0 };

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
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
    config,
  );
}

const id = (value: string) => encodeURIComponent(value);

export const getGraph = (token: string, query: Body) => get(token, "", query);
export const searchGraph = (token: string, query: Body) => get(token, "/search", query);
export const getRecord = (token: string, query: Body) => get(token, "/records", query);
export const listHistory = (token: string, query: Body) => get(token, "/history", query);
export const listRelationTypes = (token: string) => get(token, "/relation-types");

export const undoChange = (token: string, changeId: string) =>
  send(token, "POST", `/history/${id(changeId)}/undo`, undefined, NO_RETRY);

export const createNote = (token: string, body: Body) =>
  send(token, "POST", "/notes", body, NO_RETRY);
export const updateNote = (token: string, noteId: string, body: Body) =>
  send(token, "PATCH", `/notes/${id(noteId)}`, body);
export const deleteNote = (token: string, noteId: string) =>
  send(token, "DELETE", `/notes/${id(noteId)}`);

export const createRelation = (token: string, body: Body) =>
  send(token, "POST", "/relations", body, NO_RETRY);
export const deleteRelation = (token: string, relationId: string) =>
  send(token, "DELETE", `/relations/${id(relationId)}`);
