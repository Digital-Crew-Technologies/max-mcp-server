import { callApi, strip, toolHints, type McpServer } from "../shared";
import * as repo from "./repository";
import * as S from "./schema";

// The timeline of a person, a company or a deal (max-agent
// /api/v1/activities/*): notes and call logs written by hand, next to the
// emails, messages, meetings, tasks and stage changes Max records itself.
// Upstream has no activities scope: the key needs the scope of the parent
// record (prospects, organizations or deals; :read to list, :write to change),
// and the role of the member who created the key must allow that object.

type Result = { content: Array<{ type: "text"; text: string }>; isError?: boolean };

function inputError(text: string): Result {
  return { content: [{ type: "text", text: `Error: ${text}` }], isError: true };
}

const NO_PARENT = "Give at least one of prospect_id, organization_id or deal_id.";

function hasParent(input: Record<string, unknown>): boolean {
  return Boolean(input.prospect_id || input.organization_id || input.deal_id);
}

export function registerActivityTools(server: McpServer): void {
  server.registerTool(
    "list_activities",
    {
      title: "List timeline activities",
      description:
        "Timeline of one person, company or deal: notes, calls, emails, LinkedIn, WhatsApp and Instagram messages, meetings, tasks and stage changes, pinned first then newest first. Give at least one of prospect_id, organization_id, deal_id (several narrow the list); needs the matching scope for each (prospects:read, organizations:read, deals:read). Returns {data: Activity[], count, page, pageSize}; each has id, type, subject, body, occurred_at, actor_type, metadata, is_pinned and its parent ids. 404 when a parent is not in the workspace.",
      inputSchema: S.listActivitiesSchema,
      ...toolHints.readOnly,
    },
    async (input) => {
      if (!hasParent(input)) return inputError(NO_PARENT);
      return callApi(input.bearer_token, (t) =>
        repo.listActivities(t, strip(input, "bearer_token")),
      );
    },
  );

  server.registerTool(
    "create_activity_note",
    {
      title: "Add a note to a timeline",
      description:
        "Write a note on a person, company or deal (at least one id; a note on a person also shows on that person's company). Needs the :write scope of each record named (prospects, organizations, deals). Adds a new note on every call, so do not repeat it. Returns {data: Activity}. 404 when a parent is not in the workspace, or when organization_id is not the person's own company.",
      inputSchema: S.createActivityNoteSchema,
    },
    async (input) => {
      if (!hasParent(input)) return inputError(NO_PARENT);
      return callApi(input.bearer_token, (t) => repo.createNote(t, strip(input, "bearer_token")));
    },
  );

  server.registerTool(
    "log_activity_call",
    {
      title: "Log a phone call on a timeline",
      description:
        "Record a call that already took place (outcome, direction, duration, notes) on a person, company or deal (at least one id). It places no call. Needs the :write scope of each record named. Adds a new entry on every call, so do not repeat it. Returns {data: Activity} with direction, outcome and duration_seconds in metadata.",
      inputSchema: S.logActivityCallSchema,
    },
    async (input) => {
      if (!hasParent(input)) return inputError(NO_PARENT);
      return callApi(input.bearer_token, (t) => repo.logCall(t, strip(input, "bearer_token")));
    },
  );

  server.registerTool(
    "update_activity",
    {
      title: "Edit a note or pin an activity",
      description:
        "Change a note's body or subject, or pin/unpin any activity. Only notes can be edited (400 otherwise); other activities are history. Needs the :write scope of every record the activity is on; without it, or for an unknown id, 404. Returns {data: Activity}.",
      inputSchema: S.updateActivitySchema,
      ...toolHints.idempotent,
    },
    async (input) => {
      const body = strip(input, "bearer_token", "activity_id");
      if (Object.values(body).every((v) => v === undefined)) {
        return inputError("Give at least one of body, subject or is_pinned.");
      }
      return callApi(input.bearer_token, (t) => repo.updateActivity(t, input.activity_id, body));
    },
  );

  server.registerTool(
    "delete_activity",
    {
      title: "Delete a note or a logged call",
      description:
        "Permanently delete a note or a manually logged call. Other activity types cannot be deleted (400). Needs the :write scope of every record the activity is on; without it, or for an unknown id, 404. Returns {success: true}.",
      inputSchema: S.deleteActivitySchema,
      ...toolHints.destructive,
    },
    async (input) => callApi(input.bearer_token, (t) => repo.deleteActivity(t, input.activity_id)),
  );
}
