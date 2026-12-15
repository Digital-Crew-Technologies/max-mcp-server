import { z } from "zod";
import { withToken } from "../shared";
import { isoDateTime } from "../string-formats";

// Mirrors max-agent src/features/memory-graph: schemas/memory-graph.schema.ts,
// editing/core/editing-types.ts and the query parsing in
// server/memory-graph.handler.ts and editing/server/editing.handler.ts.

export const ACCOUNT_TYPES = [
  "customer",
  "prospect",
  "supplier",
  "partner",
  "investor",
  "competitor",
  "own_company",
  "unknown",
] as const;

// Upstream RECORD_REF / MEMORY_GRAPH_FOCUS: a company or a person, by UUID.
const RECORD_REF =
  /^(organization|person):[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const recordRef = (what: string) =>
  z
    .string()
    .regex(RECORD_REF, "Expected organization:<uuid> or person:<uuid>")
    .describe(`${what}, as organization:<uuid> or person:<uuid> (a node id of the graph).`);

const noteBody = z
  .string()
  .trim()
  .min(1)
  .max(10_000)
  .describe(
    "Note text (1 to 10000 characters). Name another record with [[person:<uuid>|Label]] or [[organization:<uuid>|Label]] (at most 30): each draws a 'mentions' line in the graph.",
  );

const historyDate = (what: string) =>
  isoDateTime({ offset: true })
    .optional()
    .describe(`${what} ISO datetime with seconds and a time zone, e.g. 2026-12-01T00:00:00Z.`);

export const emptySchema = z.object({ ...withToken });

export const getMemoryGraphSchema = z.object({
  ...withToken,
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .optional()
    .describe("Most recent records read per kind (1 to 100, default 40)."),
  focus: recordRef("Record to explore from").optional(),
  depth: z
    .number()
    .int()
    .min(1)
    .max(3)
    .optional()
    .describe("With focus: how many relation hops to follow from it (1 to 3, default 1)."),
  account_type: z
    .enum(ACCOUNT_TYPES)
    .optional()
    .describe("Only companies of this account type and what is attached to them. Ignored when focus is set."),
});

export const searchMemoryGraphSchema = z.object({
  ...withToken,
  q: z.string().trim().min(2).max(80).describe("Company or person name to look for (2 to 80 characters)."),
});

export const getMemoryGraphRecordSchema = z.object({
  ...withToken,
  record: recordRef("Record to read"),
});

export const listMemoryGraphHistorySchema = z.object({
  ...withToken,
  actor: z.guid().optional().describe("Only changes made by this member (user UUID)."),
  from: historyDate("Only changes at or after this"),
  to: historyDate("Only changes at or before this"),
  before: historyDate("Next page: the `next` value of the previous page. Only changes before this"),
});

export const undoMemoryGraphChangeSchema = z.object({
  ...withToken,
  change_id: z.guid().describe("History entry UUID (an entry with undoable: true)."),
});

export const createMemoryGraphNoteSchema = z.object({
  ...withToken,
  record: recordRef("Record the note is written on"),
  body: noteBody,
});

export const updateMemoryGraphNoteSchema = z.object({
  ...withToken,
  note_id: z.guid().describe("Note UUID (from get_memory_graph_record)."),
  body: noteBody,
});

export const deleteMemoryGraphNoteSchema = z.object({
  ...withToken,
  note_id: z.guid().describe("Note UUID (from get_memory_graph_record)."),
});

export const createMemoryGraphRelationSchema = z.object({
  ...withToken,
  type_id: z.guid().describe("Relation type UUID (from list_memory_graph_relation_types; not an archived one)."),
  source: recordRef("Record the relation reads from (e.g. the supplier in 'Supplier of')"),
  target: recordRef("Record the relation points to; must differ from source"),
  note: z.string().trim().max(500).optional().describe("Short comment on the relation (max 500 characters)."),
});

export const deleteMemoryGraphRelationSchema = z.object({
  ...withToken,
  relation_id: z.guid().describe("Relation UUID (relationId of a 'relation' edge in get_memory_graph)."),
});
