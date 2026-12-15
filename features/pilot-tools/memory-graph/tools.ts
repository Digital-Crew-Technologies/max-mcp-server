import { callApi, strip, toolHints, type McpServer } from "../shared";
import * as repo from "./repository";
import * as S from "./schema";

// The memory graph (max-agent /api/v1/memory-graph/*): the companies and
// people Max knows as nodes, what ties them (employer, parent company, deals,
// lists, campaigns, relations and note mentions members added) as edges, plus
// the notes on a record and the history of every change, with undo.
//
// A key acts as the member who created it. A key with no recorded creator, or
// whose creator is a restricted member, is refused (403) on every route.
// Creating or editing relation types needs a signed-in admin in Max, and the
// graph's saved views are a member's personal display settings: neither has a
// tool here. Unrelated to get_campaign_memory / update_campaign_memory.

const KEY_NOTE =
  "Needs an API key created by a member with full access to the workspace, with scope workspace:read plus organizations:read or prospects:read; other keys get 403.";
const WRITE_NOTE =
  "Also needs organizations:write (for a company) or prospects:write (for a person), and the key creator's right to edit that record; else 403.";

export function registerMemoryGraphTools(server: McpServer): void {
  server.registerTool(
    "get_memory_graph",
    {
      title: "Get the memory graph",
      description:
        `The graph of companies and people Max knows and what ties them. Without arguments: the most recent records of each kind. With focus: that record and what is around it, up to depth relation hops. Returns {nodes: [{id: '<kind>:<uuid>', kind: organization|person|deal|list|campaign, label, category?, detail?, href}], edges: [{id, source, target, kind: works_at|subsidiary_of|deal_account|deal_contact|list_member|campaign_member|relation|mentions, relationId?, label?, inverseLabel?, note?}], truncated, excluded, unavailable, updatedAt, can}. Kinds the key may not read are listed in excluded. 404 when focus is not in the workspace. ${KEY_NOTE}`,
      inputSchema: S.getMemoryGraphSchema,
      ...toolHints.readOnly,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => repo.getGraph(t, strip(input, "bearer_token"))),
  );

  server.registerTool(
    "search_memory_graph",
    {
      title: "Search the memory graph",
      description:
        `Find companies and people by name across the whole workspace, to get a node id to pass as focus or record. Returns {results: [{id: 'organization:<uuid>' | 'person:<uuid>', kind, label, detail?, category?, href}]}. ${KEY_NOTE}`,
      inputSchema: S.searchMemoryGraphSchema,
      ...toolHints.readOnly,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => repo.searchGraph(t, strip(input, "bearer_token"))),
  );

  server.registerTool(
    "get_memory_graph_record",
    {
      title: "Get a record's notes and history",
      description:
        `The notes written on one company or person and the last 50 changes that touched it. Returns {notes: [{id, record, body, mentions: [{ref, label}], author, createdAt, updatedAt}], history: [{id, at, action, actor, actorKind, record, other, before, after, undoOf, undoable}]}. 404 code NOT_FOUND when the record is not in the workspace. ${KEY_NOTE}`,
      inputSchema: S.getMemoryGraphRecordSchema,
      ...toolHints.readOnly,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => repo.getRecord(t, strip(input, "bearer_token"))),
  );

  server.registerTool(
    "list_memory_graph_history",
    {
      title: "List memory graph changes",
      description:
        `Every change made to the memory graph (relations, notes, relation types, company types), newest first, 50 per page. Returns {entries: [{id, at, action, actor, actorKind: user|agent|system|api_key, record: {ref, label} | null, other, before, after, undoOf, undoable}], next}; pass next as before for the following page (null on the last). ${KEY_NOTE}`,
      inputSchema: S.listMemoryGraphHistorySchema,
      ...toolHints.readOnly,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => repo.listHistory(t, strip(input, "bearer_token"))),
  );

  server.registerTool(
    "undo_memory_graph_change",
    {
      title: "Undo a memory graph change",
      description:
        `Revert one history entry marked undoable: a relation added or removed, or a note added, edited or removed (the opposite change is made and logged as a new entry). Returns {success: true}. 409 code NOT_UNDOABLE when it was already undone or can no longer be reverted. Undoing a relation type change needs a signed-in admin in Max: any API key gets 403. ${KEY_NOTE} ${WRITE_NOTE}`,
      inputSchema: S.undoMemoryGraphChangeSchema,
    },
    async (input) => callApi(input.bearer_token, (t) => repo.undoChange(t, input.change_id)),
  );

  server.registerTool(
    "create_memory_graph_note",
    {
      title: "Add a note to a record",
      description:
        `Write a note on a company or person in the memory graph; every call adds a new note. Records named in the text as [[person:<uuid>|Label]] are linked to it. Returns {note: {id, record, body, mentions, author, createdAt, updatedAt}}. 404 code NOT_FOUND when the record or a named record is not in the workspace; 409 code LIMIT_REACHED at 200 notes on the record. ${KEY_NOTE} ${WRITE_NOTE}`,
      inputSchema: S.createMemoryGraphNoteSchema,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => repo.createNote(t, strip(input, "bearer_token"))),
  );

  server.registerTool(
    "update_memory_graph_note",
    {
      title: "Edit a memory graph note",
      description:
        `Replace the text of a note (its mentions are recomputed from the new text). The former text stays in the history and can be restored with undo_memory_graph_change. Returns {note}. 404 code NOT_FOUND for an unknown note. ${KEY_NOTE} ${WRITE_NOTE}`,
      inputSchema: S.updateMemoryGraphNoteSchema,
      ...toolHints.idempotent,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => repo.updateNote(t, input.note_id, { body: input.body })),
  );

  server.registerTool(
    "delete_memory_graph_note",
    {
      title: "Delete a memory graph note",
      description:
        `Remove a note from its record. It can be restored from its history entry with undo_memory_graph_change. Returns {success: true}. 404 code NOT_FOUND for an unknown note. ${KEY_NOTE} ${WRITE_NOTE}`,
      inputSchema: S.deleteMemoryGraphNoteSchema,
      ...toolHints.destructive,
    },
    async (input) => callApi(input.bearer_token, (t) => repo.deleteNote(t, input.note_id)),
  );

  server.registerTool(
    "list_memory_graph_relation_types",
    {
      title: "List relation types",
      description:
        `The workspace's vocabulary for relations between records (e.g. Supplier of / Supplied by, Partner of, Reports to). Returns {types: [{id, name, inverseName, color, archived}], canManage}. Empty until an admin has opened the memory graph in Max; an admin adds and edits types there. ${KEY_NOTE}`,
      inputSchema: S.emptySchema,
      ...toolHints.readOnly,
    },
    async (input) => callApi(input.bearer_token, (t) => repo.listRelationTypes(t)),
  );

  server.registerTool(
    "create_memory_graph_relation",
    {
      title: "Relate two records",
      description:
        `Draw a typed relation from one company or person to another (source 'Supplier of' target). Returns {relation: {id}}. 400 when source and target are the same; 404 code NOT_FOUND for an unknown or archived type or a record not in the workspace; 409 code ALREADY_EXISTS when that relation is already drawn. ${KEY_NOTE} Also needs write scope and edit rights for both records (organizations:write for a company, prospects:write for a person); else 403.`,
      inputSchema: S.createMemoryGraphRelationSchema,
    },
    async (input) =>
      callApi(input.bearer_token, (t) =>
        repo.createRelation(t, {
          typeId: input.type_id,
          source: input.source,
          target: input.target,
          ...(input.note !== undefined ? { note: input.note } : {}),
        }),
      ),
  );

  server.registerTool(
    "delete_memory_graph_relation",
    {
      title: "Remove a relation",
      description:
        `Remove a relation a member drew between two records (not the links that come from the CRM itself, such as employer or deal). It can be restored from its history entry with undo_memory_graph_change. Returns {success: true}. 404 code NOT_FOUND for an unknown relation. ${KEY_NOTE} Also needs write scope and edit rights for both records; else 403.`,
      inputSchema: S.deleteMemoryGraphRelationSchema,
      ...toolHints.destructive,
    },
    async (input) => callApi(input.bearer_token, (t) => repo.deleteRelation(t, input.relation_id)),
  );
}
