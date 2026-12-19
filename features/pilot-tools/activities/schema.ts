import { z } from "zod";
import { withToken } from "../shared";

// Mirrors max-agent src/features/activities/schemas/activity.schema.ts and
// constants.ts. Upstream also requires at least one parent id (and at least
// one field on update); the tool handlers check that, so the published input
// schemas stay plain objects.

export const ACTIVITY_TYPES = [
  "note",
  "call",
  "email",
  "linkedin",
  "whatsapp",
  "instagram",
  "meeting",
  "task",
  "stage_change",
  "system",
] as const;

export const CALL_DIRECTIONS = ["outbound", "inbound"] as const;
export const CALL_OUTCOMES = ["connected", "voicemail", "no_answer", "wrong_number"] as const;

const parents = {
  prospect_id: z.guid().optional().describe("Person (prospect) UUID the activity is on."),
  organization_id: z.guid().optional().describe("Company (organization) UUID the activity is on."),
  deal_id: z.guid().optional().describe("Deal UUID the activity is on."),
};

const activityId = z.guid().describe("Activity UUID (from list_activities).");

export const listActivitiesSchema = z.object({
  ...withToken,
  ...parents,
  type: z.enum(ACTIVITY_TYPES).optional().describe("Only activities of this type."),
  page: z.number().int().min(1).optional().describe("Page number (default 1)."),
  pageSize: z.number().int().min(1).max(100).optional().describe("Rows per page (default 30, max 100)."),
});

export const createActivityNoteSchema = z.object({
  ...withToken,
  ...parents,
  body: z.string().trim().min(1).max(50000).describe("Note text (rich text HTML allowed), 1 to 50000 characters."),
  subject: z.string().trim().max(200).optional().describe("Optional title, up to 200 characters."),
});

export const logActivityCallSchema = z.object({
  ...withToken,
  ...parents,
  outcome: z.enum(CALL_OUTCOMES).describe("How the call ended."),
  direction: z.enum(CALL_DIRECTIONS).optional().describe("Who called (default outbound)."),
  duration_seconds: z.number().int().min(0).max(86400).optional().describe("Call length in seconds (0 to 86400)."),
  body: z.string().trim().max(20000).optional().describe("Call notes, up to 20000 characters."),
  occurred_at: z
    .string()
    .optional()
    .describe("When the call took place: ISO datetime with a time zone, e.g. 2026-12-01T09:30:00Z (default now)."),
});

export const updateActivitySchema = z.object({
  ...withToken,
  activity_id: activityId,
  body: z.string().trim().min(1).max(50000).optional().describe("New note text (notes only)."),
  subject: z
    .string()
    .trim()
    .max(200)
    .nullable()
    .optional()
    .describe("New note title (notes only). null clears it."),
  is_pinned: z.boolean().optional().describe("Pin to the top of the timeline (true) or unpin (false). Any activity type."),
});

export const deleteActivitySchema = z.object({ ...withToken, activity_id: activityId });
