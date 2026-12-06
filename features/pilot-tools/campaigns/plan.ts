import { z } from "zod";
import {
  apiUrl,
  authHeaders,
  buildQuery,
  callApi,
  fetchWithRetry,
  strip,
  toolHints,
  withToken,
  type McpServer,
} from "../shared";

// Campaign architect plan, follow-on links and per-step drill-down:
// max-agent /api/v1/campaigns/{id}/plan, /follow-ons, /links and /steps/*.
// Every route runs authenticateWorkspaceWithScope(campaigns:read|write) and
// accepts a scoped workspace API key, which acts as the member who created it.
// Link and follow-on writes also need that member's `pipeline` and
// `pipeline_manage` permissions.
//
// Mirrors max-agent src/features/campaigns/architect/blueprint.ts and
// src/features/campaigns/core/handlers/campaign-step.handler.ts.

// ── Schemas ────────────────────────────────────────────────────────────────

const campaignId = z.guid().describe("Campaign UUID");

const linkScenario = z.enum([
  "no_reply",
  "not_now",
  "bounced",
  "meeting_booked",
  "job_change",
  "company_signal",
]);

const automatedScenario = z
  .enum(["no_reply", "not_now", "bounced"])
  .describe("What happened in this campaign that sends the person on to the next one.");

const shape = z
  .enum(["linkedin_first", "email_first", "linkedin_only", "email_only"])
  .describe("Channel order. Max recomputes it from which tracks have touches.");

const touch = z.object({
  move: z
    .enum(["opener", "give", "proof", "ask", "close_loop"])
    .describe("What this message does in the sequence."),
  label: z.string().trim().min(1).max(60).describe("Short step name."),
  prompt: z
    .string()
    .trim()
    .min(20)
    .max(1500)
    .describe("Instructions Max follows to write this message (20 to 1500 characters)."),
  subject: z.string().trim().max(120).optional().describe("Email subject (email touches only)."),
  wait_days: z
    .number()
    .int()
    .min(1)
    .max(14)
    .optional()
    .describe("Days to wait before this touch (default 4)."),
});

const blueprint = z
  .object({
    campaign_name: z.string().trim().min(1).max(80),
    campaign_description: z.string().trim().max(400).optional(),
    strategy: z.object({
      audience: z.string().trim().min(1).max(600).describe("Who the campaign is for."),
      why_now: z.string().trim().max(600).optional().describe("Why they should care now."),
      relationship: z.string().trim().max(600).optional().describe("What links us to them."),
      offer: z.string().trim().min(1).max(600).describe("What we ask or offer."),
      principles: z
        .array(
          z.object({
            principle: z.enum([
              "privileged_moment",
              "reciprocity",
              "unity",
              "liking",
              "social_proof",
              "authority",
              "commitment",
              "scarcity",
            ]),
            how: z.string().trim().min(1).max(300).describe("How the campaign uses it."),
          }),
        )
        .max(5)
        .optional(),
    }),
    shape,
    warm_up: z.boolean().optional().describe("Warm up on LinkedIn before the first message (default true)."),
    accept_wait_days: z
      .number()
      .int()
      .min(3)
      .max(21)
      .optional()
      .describe("Days to wait for a LinkedIn connection to be accepted (default 7)."),
    enrich_missing_emails: z.boolean().optional().describe("Look up missing emails (default false; costs credits when the campaign runs)."),
    linkedin: z.array(touch).max(4).optional().describe("LinkedIn messages, in order (max 4)."),
    email: z.array(touch).max(4).optional().describe("Emails, in order (max 4)."),
    follow_ons: z
      .array(
        z.object({
          scenario: linkScenario,
          after_days: z.number().int().min(0).max(180),
          name: z.string().trim().min(1).max(80),
          angle: z.string().trim().min(1).max(600).describe("What this follow-on says differently."),
          shape,
          linkedin: z.array(touch).max(3).optional(),
          email: z.array(touch).max(3).optional(),
        }),
      )
      .max(3)
      .optional()
      .describe("Planned follow-on campaigns, one per scenario (max 3). A follow-on with no touches is dropped."),
  })
  .describe("The full plan. It REPLACES the stored one.");

export const campaignPlanIdSchema = z.object({ ...withToken, id: campaignId });

export const saveCampaignPlanSchema = z.object({ ...withToken, id: campaignId, blueprint });

export const createCampaignFollowOnsSchema = z.object({
  ...withToken,
  id: campaignId,
  scenarios: z
    .array(linkScenario)
    .min(1)
    .optional()
    .describe("Which planned follow-ons to create. Omit to create every follow-on of the plan."),
});

export const createCampaignLinkSchema = z.object({
  ...withToken,
  id: campaignId.describe("Source campaign UUID (people leave this one)."),
  scenario: automatedScenario,
  to_campaign_id: z.guid().describe("Target campaign UUID. Must differ from the source."),
  after_days: z.number().int().min(0).max(90).describe("Days to wait before enrolling the person in the target."),
  stage_key: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .optional()
    .describe("Pipeline stage that counts as 'not now' (not_now only; default not_interested)."),
});

export const deleteCampaignLinkSchema = z.object({
  ...withToken,
  id: campaignId.describe("Source campaign UUID."),
  link_id: z.string().min(1).describe("The link's automation_id, from list_campaign_links."),
});

const nodeId = z
  .string()
  .min(1)
  .max(200)
  .describe("Workflow node id of the step (see get_campaign).");

const page = z.number().int().min(1).optional().describe("Page number (default 1).");
const pageSize = z.number().int().min(1).max(100).optional().describe("Rows per page (default 25, max 100).");
const search = z.string().trim().max(100).optional().describe("Filter people by name, email or company.");

export const campaignStepSchema = z.object({ ...withToken, id: campaignId, node_id: nodeId });

export const campaignStepHistorySchema = z.object({
  ...withToken,
  id: campaignId,
  node_id: nodeId,
  page,
  pageSize,
  search,
  status: z
    .enum(["pending", "running", "completed", "failed", "skipped", "waiting", "paused"])
    .optional()
    .describe("Only runs with this status."),
});

export const campaignStepQueueSchema = z.object({
  ...withToken,
  id: campaignId,
  node_id: nodeId,
  page,
  pageSize,
  search,
  filter: z
    .enum([
      "schedule_window",
      "provider_cooldown",
      "sender_availability",
      "sender_capacity",
      "sender_busy",
      "sender_configuration",
      "followup_delay",
      "wait_for_event",
      "enrichment_pending",
      "billing",
      "retry",
      "prospect_saturation",
      "unrecorded",
      "processing",
    ])
    .optional()
    .describe("Only people waiting for this reason."),
});

// ── Repository ─────────────────────────────────────────────────────────────

// Follow-ons and links create campaigns and switch on automations. Upstream
// guards a repeat (already-created scenarios are skipped; a second link for a
// scenario is a 409), but a blind retry after a timeout would still race the
// first call, so these never retry.
const WRITE_ONCE = { timeoutMs: 60_000, maxRetries: 0 };

const enc = encodeURIComponent;
const campaignPath = (id: string, suffix: string) => `/api/v1/campaigns/${enc(id)}${suffix}`;

function get(token: string, path: string): Promise<Response> {
  return fetchWithRetry(apiUrl(path), { headers: authHeaders(token) });
}

export function getCampaignPlan(token: string, id: string): Promise<Response> {
  return get(token, campaignPath(id, "/plan"));
}

export function saveCampaignPlan(token: string, id: string, plan: unknown): Promise<Response> {
  return fetchWithRetry(apiUrl(campaignPath(id, "/plan")), {
    method: "PUT",
    headers: authHeaders(token),
    body: JSON.stringify({ blueprint: plan }),
  });
}

export function createCampaignFollowOns(
  token: string,
  id: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(campaignPath(id, "/follow-ons")),
    { method: "POST", headers: authHeaders(token), body: JSON.stringify(body) },
    WRITE_ONCE,
  );
}

export function listCampaignLinks(token: string, id: string): Promise<Response> {
  return get(token, campaignPath(id, "/links"));
}

export function createCampaignLink(
  token: string,
  id: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return fetchWithRetry(
    apiUrl(campaignPath(id, "/links")),
    { method: "POST", headers: authHeaders(token), body: JSON.stringify(body) },
    WRITE_ONCE,
  );
}

export function deleteCampaignLink(token: string, id: string, linkId: string): Promise<Response> {
  return fetchWithRetry(apiUrl(campaignPath(id, `/links/${enc(linkId)}`)), {
    method: "DELETE",
    headers: authHeaders(token),
  });
}

const stepPath = (id: string, node: string, suffix = "") =>
  campaignPath(id, `/steps/${enc(node)}${suffix}`);

export function getCampaignStep(token: string, id: string, node: string): Promise<Response> {
  return get(token, stepPath(id, node));
}

export function listCampaignStepHistory(
  token: string,
  id: string,
  node: string,
  params: Record<string, unknown>,
): Promise<Response> {
  return get(token, `${stepPath(id, node, "/history")}${buildQuery(params)}`);
}

export function listCampaignStepQueue(
  token: string,
  id: string,
  node: string,
  params: Record<string, unknown>,
): Promise<Response> {
  return get(token, `${stepPath(id, node, "/queue")}${buildQuery(params)}`);
}

// ── Tools ──────────────────────────────────────────────────────────────────

export function registerCampaignPlanTools(server: McpServer): void {
  server.registerTool(
    "get_campaign_plan",
    {
      title: "Get campaign plan",
      description:
        "Read the plan the campaign architect saved for a campaign: strategy, channel shape, touches and planned follow-ons, each with whether its campaign exists and is linked. Returns {data: {plan, saved_at, follow_ons}}; plan is null when the campaign has none.",
      inputSchema: campaignPlanIdSchema,
      ...toolHints.readOnly,
    },
    async (input) => callApi(input.bearer_token, (t) => getCampaignPlan(t, input.id)),
  );

  server.registerTool(
    "save_campaign_plan",
    {
      title: "Save campaign plan",
      description:
        "Replace a campaign's architect plan and the strategy in its memory. It does NOT change the campaign's workflow steps (use update_campaign for those). Returns {data: {saved_at, stored}}.",
      inputSchema: saveCampaignPlanSchema,
      ...toolHints.idempotent,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => saveCampaignPlan(t, input.id, input.blueprint)),
  );

  server.registerTool(
    "create_campaign_follow_ons",
    {
      title: "Create follow-on campaigns",
      description:
        "Create the follow-on campaigns of a campaign's plan as DRAFTS (same senders, schedule and exclusions). For no_reply, not_now and bounced it also creates and SWITCHES ON an automation that will later enroll people into the follow-on; confirm with the user first. Follow-ons that already exist are skipped. 404 when the campaign has no plan. Returns {data: {created: [{scenario, campaign_id, campaign_name, linked, link_error?}]}}.",
      inputSchema: createCampaignFollowOnsSchema,
    },
    async (input) =>
      callApi(input.bearer_token, (t) =>
        createCampaignFollowOns(t, input.id, strip(input, "bearer_token", "id")),
      ),
  );

  server.registerTool(
    "list_campaign_links",
    {
      title: "List campaign links",
      description:
        "List the follow-on links of a campaign: outgoing (people leave it for another campaign) and incoming. Each link has scenario, from/to campaign ids and names, after_days, automation_id and automation_status. Returns {data: {outgoing, incoming}}.",
      inputSchema: campaignPlanIdSchema,
      ...toolHints.readOnly,
    },
    async (input) => callApi(input.bearer_token, (t) => listCampaignLinks(t, input.id)),
  );

  server.registerTool(
    "create_campaign_link",
    {
      title: "Link a campaign to a follow-on",
      description:
        "Send people from one campaign to another after an outcome (no reply, not now, bounced). This creates and SWITCHES ON an automation: people are enrolled in the target campaign, which messages them if it is running. Confirm with the user first. One link per scenario per source campaign (409 otherwise). Returns {data: Link}.",
      inputSchema: createCampaignLinkSchema,
    },
    async (input) =>
      callApi(input.bearer_token, (t) =>
        createCampaignLink(t, input.id, strip(input, "bearer_token", "id")),
      ),
  );

  server.registerTool(
    "delete_campaign_link",
    {
      title: "Delete campaign link",
      description:
        "Remove a follow-on link and delete its automation. People already enrolled in the target campaign stay there. Returns {data: {deleted: true}}.",
      inputSchema: deleteCampaignLinkSchema,
      ...toolHints.destructive,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => deleteCampaignLink(t, input.id, input.link_id)),
  );

  server.registerTool(
    "get_campaign_step",
    {
      title: "Get campaign step status",
      description:
        "Summary of one workflow step: how many people wait at it (total, due now, processing, and why they wait) and how its runs went (total, last 24 h, by status). Returns {node_id, queue, history}.",
      inputSchema: campaignStepSchema,
      ...toolHints.readOnly,
    },
    async (input) =>
      callApi(input.bearer_token, (t) => getCampaignStep(t, input.id, input.node_id)),
  );

  server.registerTool(
    "list_campaign_step_history",
    {
      title: "List campaign step history",
      description:
        "People a workflow step already ran for, newest first: status, time, sender, error message, and whether they connected or replied. Returns {data, count, page, pageSize}.",
      inputSchema: campaignStepHistorySchema,
      ...toolHints.readOnly,
    },
    async (input) =>
      callApi(input.bearer_token, (t) =>
        listCampaignStepHistory(t, input.id, input.node_id, strip(input, "bearer_token", "id", "node_id")),
      ),
  );

  server.registerTool(
    "list_campaign_step_queue",
    {
      title: "List campaign step queue",
      description:
        "People waiting at a workflow step, next check first: why each one waits (wait_reason), when Max checks again, and attempts so far. Use it to explain why a campaign is not sending. Returns {data, count, page, pageSize}.",
      inputSchema: campaignStepQueueSchema,
      ...toolHints.readOnly,
    },
    async (input) =>
      callApi(input.bearer_token, (t) =>
        listCampaignStepQueue(t, input.id, input.node_id, strip(input, "bearer_token", "id", "node_id")),
      ),
  );
}
