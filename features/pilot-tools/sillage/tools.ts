import { callApi, strip, toolHints, type McpServer } from "../shared";
import * as repo from "./repository";
import * as S from "./schema";

// Sillage buying signals (max-agent /api/v1/sillage/*): signals a workspace
// sets up from Sillage's templates, the runs that look for them, and the
// companies and people they detect. Not the `intent` monitors and proposals,
// which are Max's own.
//
// Upstream (sillage.handler.ts `gated`): scope campaigns:read|write, then the
// key creator's role must allow Campaigns and they must have full workspace
// access (403 otherwise). Caps per workspace: 120 calls a minute, 100 changes
// a day (setups and personas together), 30 runs a day; over a cap the answer
// is 429 SILLAGE_RATE_LIMITED. Sillage bills Digital Crew's partner account,
// not the workspace's Max credits.
//
// Connecting, pausing and disconnecting the workspace need a signed-in
// workspace admin upstream, so they have no tool here.

type Result = { content: Array<{ type: "text"; text: string }>; isError?: boolean };

function inputError(text: string): Result {
  return { content: [{ type: "text", text: `Error: ${text}` }], isError: true };
}

const SETUP_SHAPE =
  "{id, name, status, parameters, is_auto_run, cadence, persona_id, signal_template, last_detected_at, billed_signals_this_week, is_weekly_max_reached, weekly_max_resets_at}";

export function registerSillageTools(server: McpServer): void {
  server.registerTool(
    "get_sillage_status",
    {
      title: "Get Sillage buying-signals status",
      description:
        "Whether Sillage buying signals can be used: {data: {configured, workspace, setup_state}}. configured false = this deployment has no Sillage key (every other Sillage tool answers 503 SILLAGE_NOT_CONFIGURED). workspace null = not connected yet; a workspace admin connects it in Max (Signals page), not through a tool. setup_state.checklist says what is missing (persona, accounts, signal_setups, contents). Needs a key whose creator's role allows Campaigns with full workspace access, else 403.",
      inputSchema: S.emptySchema,
      ...toolHints.readOnly,
    },
    async (input) => callApi(input.bearer_token, (t) => repo.getStatus(t)),
  );

  server.registerTool(
    "list_sillage_templates",
    {
      title: "List Sillage signal templates",
      description:
        "The Sillage buying signals the workspace can set up. Returns {data: Template[]} with id, key, name, description, category, status (live, coming_soon), cadence (daily, weekly), scopes, pricing (Sillage credits per signal found) and setup.fields, the JSON Schema of the parameters create_sillage_setup expects. 503 SILLAGE_NOT_CONFIGURED without a Sillage key; 404 SILLAGE_NOT_FOUND when the workspace is not connected.",
      inputSchema: S.listSillageTemplatesSchema,
      ...toolHints.readOnly,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => repo.listTemplates(t, strip(input, "bearer_token"))),
  );

  server.registerTool(
    "list_sillage_setups",
    {
      title: "List Sillage signal setups",
      description: `The Sillage buying signals this workspace has set up (not Max's intent triggers). Returns {data: Setup[]}, each ${SETUP_SHAPE}. 503 SILLAGE_NOT_CONFIGURED without a Sillage key.`,
      inputSchema: S.emptySchema,
      ...toolHints.readOnly,
    },
    async (input) => callApi(input.bearer_token, (t) => repo.listSetups(t)),
  );

  server.registerTool(
    "create_sillage_setup",
    {
      title: "Create Sillage signal setup",
      description:
        "Set up a Sillage buying signal from a template (list_sillage_templates gives signal_template_id and the parameters schema). With is_auto_run it then runs daily or weekly on its own, and Sillage bills Digital Crew's partner account for what each run finds. Counts toward 100 Sillage changes a day per workspace (429 SILLAGE_RATE_LIMITED). Returns {data: Setup}. 422 SILLAGE_INVALID (detail, reason, errors) on bad parameters, 409 SILLAGE_CONFLICT, 503 SILLAGE_NOT_CONFIGURED.",
      inputSchema: S.createSillageSetupSchema,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => repo.createSetup(t, strip(input, "bearer_token"))),
  );

  server.registerTool(
    "update_sillage_setup",
    {
      title: "Update Sillage signal setup",
      description:
        "Pause (status disabled), resume, rename, re-parameter or switch automatic runs of one Sillage signal setup. Give at least one field. Counts toward 100 Sillage changes a day per workspace (429 SILLAGE_RATE_LIMITED). Returns {data: Setup}. 404 SILLAGE_NOT_FOUND, 422 SILLAGE_INVALID.",
      inputSchema: S.updateSillageSetupSchema,
      ...toolHints.idempotent,
    },
    async (input) => {
      const body = strip(input, "bearer_token", "setup_id");
      if (Object.values(body).every((v) => v === undefined)) {
        return inputError("Give at least one of name, status, parameters, is_auto_run.");
      }
      return callApi(input.bearer_token, (t) => repo.updateSetup(t, input.setup_id, body));
    },
  );

  server.registerTool(
    "delete_sillage_setup",
    {
      title: "Delete Sillage signal setup",
      description:
        "Remove one Sillage signal setup; it stops running. To pause it instead, use update_sillage_setup with status disabled. Counts toward 100 Sillage changes a day per workspace. Returns {data: {id, deleted: true}}. 404 SILLAGE_NOT_FOUND.",
      inputSchema: S.sillageSetupIdSchema,
      ...toolHints.destructive,
    },
    async (input) => callApi(input.bearer_token, (t) => repo.deleteSetup(t, input.setup_id)),
  );

  server.registerTool(
    "run_sillage_setup",
    {
      title: "Run a Sillage signal now (billed)",
      description:
        "Launch one run of a Sillage signal setup now. Sillage bills Digital Crew's partner account for what the run finds (see the template's pricing); Max has no way to cancel a run. Max 30 runs a day per workspace, refused attempts included (429 SILLAGE_RATE_LIMITED). Returns {data: Run[]} with id and status pending; follow with get_sillage_run, then search_sillage_signals. 402 SILLAGE_INSUFFICIENT_CREDITS when the partner credit pool is empty (do not retry), 409 SILLAGE_CONFLICT or 422 SILLAGE_INVALID with Sillage's detail and reason, 503 SILLAGE_NOT_CONFIGURED.",
      inputSchema: S.runSillageSetupSchema,
      ...toolHints.destructive,
    },
    async (input) =>
      callApi(input.bearer_token, (t) =>
        repo.runSetup(t, input.setup_id, strip(input, "bearer_token", "setup_id")),
      ),
  );

  server.registerTool(
    "list_sillage_runs",
    {
      title: "List Sillage runs in flight",
      description:
        "Sillage signal runs still pending or in progress (ended runs are not listed; use get_sillage_run). Returns {data: Run[]}, each {id, signal_setup_id, status, label, created_at, updated_at, companies}.",
      inputSchema: S.emptySchema,
      ...toolHints.readOnly,
    },
    async (input) => callApi(input.bearer_token, (t) => repo.listRuns(t)),
  );

  server.registerTool(
    "get_sillage_run",
    {
      title: "Get Sillage run",
      description:
        "One Sillage signal run, in flight or ended. Returns {data: {id, signal_setup_id, status (pending, in_progress, completed, failed), label, created_at, updated_at, companies}}. 404 SILLAGE_NOT_FOUND.",
      inputSchema: S.getSillageRunSchema,
      ...toolHints.readOnly,
    },
    async (input) => callApi(input.bearer_token, (t) => repo.getRun(t, input.run_id)),
  );

  server.registerTool(
    "search_sillage_signals",
    {
      title: "Search Sillage detections",
      description:
        "Buying signals Sillage detected for this workspace, most recent first (not Max's intent signals: those are list_intent_signals). Filter by setup, time, signal type or company domain. Returns {data: Detection[], meta: {cursor: {next, has_more}}}; each detection has id, signal_type, detected_at, signal_date, company {id, name, domain, linkedin_url}, lead (name, position, linkedin_url) or null, author, excerpt, source_url, signal_setup_id. No email or phone. Read-only, free.",
      inputSchema: S.searchSillageSignalsSchema,
      ...toolHints.readOnly,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => repo.searchSignals(t, strip(input, "bearer_token"))),
  );

  server.registerTool(
    "search_sillage_leads",
    {
      title: "Search Sillage leads at companies",
      description:
        "The people Sillage found at given companies, newest first. Give company_ids or company_domains (max 20 each). Returns {data: Lead[], meta: {cursor: {next, has_more}}}; each lead has id, full_name, first_name, last_name, position, linkedin_url, linkedin_headline, avatar_url, company {name, domain}. No email or phone. Read-only, free.",
      inputSchema: S.searchSillageLeadsSchema,
      ...toolHints.readOnly,
    },
    async (input) => {
      if (input.company_ids === undefined && input.company_domains === undefined) {
        return inputError("Give company_ids or company_domains.");
      }
      return callApi(input.bearer_token, (t) => repo.searchLeads(t, strip(input, "bearer_token")));
    },
  );

  server.registerTool(
    "list_sillage_personas",
    {
      title: "List Sillage personas",
      description:
        "Who the workspace targets in Sillage. Returns {data: Persona[]}, each {id, name, job_titles, locations}.",
      inputSchema: S.emptySchema,
      ...toolHints.readOnly,
    },
    async (input) => callApi(input.bearer_token, (t) => repo.listPersonas(t)),
  );

  server.registerTool(
    "create_sillage_persona",
    {
      title: "Create Sillage persona",
      description:
        "Add a target persona (job titles and locations) to the workspace's Sillage account. Personas cannot be edited or deleted through the API. Counts toward 100 Sillage changes a day per workspace (429 SILLAGE_RATE_LIMITED). Returns {data: {created: true}} without the id: read it with list_sillage_personas. 422 SILLAGE_INVALID, 503 SILLAGE_NOT_CONFIGURED.",
      inputSchema: S.createSillagePersonaSchema,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => repo.createPersona(t, strip(input, "bearer_token"))),
  );
}
