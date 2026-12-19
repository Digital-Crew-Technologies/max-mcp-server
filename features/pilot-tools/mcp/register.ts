import type { McpServer } from "../shared";
import { registerAsGroup } from "./group-adapter";
import { registerCampaignTools } from "../campaigns/tools";
import { registerCampaignReportTools } from "../campaigns/report";
import { registerProspectTools } from "../prospects/tools";
import { registerContactLookupTools } from "../prospects/lookup";
import { registerProspectListTools } from "../prospect-lists/tools";
import { registerOrganizationTools } from "../organizations/tools";
import { registerAccountTools } from "../accounts/tools";
import { registerUniboxTools } from "../unibox/tools";
import { registerAiAgentTools } from "../ai-agent/tools";
import { registerGetleadsTools } from "../getleads/tools";
import { registerExploriumTools } from "../explorium/tools";
import { registerApolloTools } from "../apollo/tools";
import {
  registerAutoProspectSourcingTools,
  registerOrganizationSearchTools,
} from "../sourcing/tools";
import { registerClaireTools } from "../claire/tools";
import { registerEnrichmentTools } from "../enrichment/tools";
import { registerFullenrichTools } from "../fullenrich/tools";
import { registerIntentTools } from "../intent/tools";
import { registerInboxTools } from "../inbox/tools";
import { registerCrmTools } from "../crm/tools";
import { registerCalendarTools } from "../calendar/tools";
import { registerMeetingLinkTools } from "../meeting-links/tools";
import { registerMeetingTools } from "../meetings/tools";
import { registerTaskTools } from "../tasks/tools";
import { registerEmailAnalyticsTools } from "../email-analytics/tools";
import { registerCrmLeadDispatchTools } from "../crm/lead-dispatch";
import { registerCrmComposerTools } from "../crm/composers";
import { registerCrmForecastTools } from "../crm/forecast";
import { registerNotionTools } from "../notion/tools";
import { registerNotionComposerTools } from "../notion/composers";
import { registerAgentDraftTools } from "../agent-drafts/tools";
import {
  registerLinkedinTools,
  registerLinkedinToolsGrouped,
} from "../linkedin/tools";
import { registerDashboardTools } from "../dashboard/tools";
import { registerIcpTools } from "../icp/tools";
import { registerDeliverabilityTools } from "../deliverability/tools";
import { registerSocialTools } from "../social/tools";
import { registerDealTools } from "../deals/tools";
import { registerPipelineReviewTools } from "../deals/pipeline-review";
import { registerPipelineTools } from "../pipeline/tools";
import { registerAutomationTools } from "../automations/tools";
import { registerPipelineWebhookTools } from "../pipeline-webhooks/tools";
import { registerViewTools } from "../views/tools";
import { registerClassificationTools } from "../classification/tools";
import { registerWorkspaceAdminTools } from "../workspace-admin/tools";
import { registerSalesOsTools } from "../sales-os/tools";
import { registerHiringTools } from "../hiring/tools";
import { registerSillageTools } from "../sillage/tools";
import { registerMemoryGraphTools } from "../memory-graph/tools";
import { registerActivityTools } from "../activities/tools";
import { registerAdminTools } from "../admin/tools";
import { registerWebhookTools } from "../webhooks/tools";
import { registerWorkspaceProfileTools } from "../../workspace-profile/mcp/register";
import { registerLightCatalog } from "./light/tools";
import type { CatalogProfile } from "./light/profile";

/**
 * Tool registration entry point.
 *
 * ── WHY GROUPED IS THE DEFAULT ────────────────────────────────────────────
 * The flat catalog does not fit in the client's request. max-agent caps the
 * merged tool catalog at 128 entries (OpenAI's hard limit, used as the floor
 * every provider accepts — src/features/agent/utils/model-tool-cap.ts) and
 * reserves slots for its own local tools (see client-cap.ts), leaving fewer
 * than 100 for MCP. Flat mode
 * registers 154 tools in the default configuration, so **30 are silently
 * dropped on every turn** — and because the cap tiers by name (`_` in the name
 * = flat = droppable) and then by registration order, the tools that go are
 * whatever registers last. That was all 19 `linkedin_*` tools, all 5
 * `notion_*`, all 3 `agent_draft_*`, 2 `crm_*` and `get_dashboard_kpis` —
 * while max-agent's own system prompt still instructed the model to call
 * `get_profile` / `find_profile`, tools that were not in the catalog.
 *
 * Grouping is therefore not an optimization, it is the fix: a grouped domain
 * tool has no underscore in its name, so it sorts to tier 0 and survives the
 * cap. `test/contract/tool-inventory.test.ts` now fails the build if the
 * default catalog would not fit.
 *
 * ── MODES (env `GROUPED_TOOLS`) ───────────────────────────────────────────
 *   unset | "true" | "all"  → group every domain (DEFAULT, fits the cap)
 *   "linkedin"              → legacy: group LinkedIn only, rest flat
 *   "false" | "off"         → fully flat. Does NOT fit the cap; kept as an
 *                             escape hatch and for the contract test that
 *                             proves the cliff is real.
 *
 * ── BREAKING CHANGE FOR MCP CLIENTS ───────────────────────────────────────
 * Under the default, `list_chats` is now `unibox` with `action: "list_chats"`.
 * Real MCP clients re-list tools per session and adapt automatically; only
 * hand-written prompts that name a tool need updating. `GROUPED_TOOLS=false`
 * restores the old names.
 */

type ToolMode = "grouped" | "linkedin-only" | "flat";

export function resolveToolMode(
  raw: string | undefined = process.env.GROUPED_TOOLS,
): ToolMode {
  const v = (raw ?? "").trim().toLowerCase();
  if (v === "" || v === "true" || v === "all") return "grouped";
  if (v === "linkedin") return "linkedin-only";
  if (v === "false" || v === "off") return "flat";
  // An unrecognized value must not silently fall back to the mode that
  // overflows the client's cap — default to the safe one and say so.
  console.warn(
    `[mcp] Unrecognized GROUPED_TOOLS="${raw}". Expected one of: ` +
      `all | linkedin | false. Defaulting to "all".`,
  );
  return "grouped";
}

/**
 * One entry per grouped domain. `name` becomes the MCP tool name and MUST NOT
 * contain an underscore (see registerAsGroup). `register` may call several
 * flat registrars — that is how the four CRM registrars and the two Notion
 * registrars collapse into one tool each.
 */
type GroupDef = {
  name: string;
  blurb: string;
  register: (server: McpServer) => void;
};

const GROUPS: GroupDef[] = [
  {
    name: "campaigns",
    blurb:
      "Outreach campaigns: create, configure, duplicate and run multi-step sequences (email, LinkedIn, WhatsApp, Instagram DMs); lifecycle (launch/pause/resume/stop/archive/restore) and launch preflight; the architect plan, follow-on campaigns and links between campaigns; per-step queue and history (why a step is not sending); audience (lists and people: add/remove/sync); A/B tests; which connected accounts send it (list, add, remove); stats, activity feed, conversations and per-campaign memory; reusable sending schedules; public share links. For a performance report across campaigns, start with get_campaign_report (one call).",
    // The composite goes first so it leads the group's action list: a model
    // scanning for "report" should meet it before the per-campaign reads.
    register: (s) => {
      registerCampaignReportTools(s);
      registerCampaignTools(s);
    },
  },
  {
    name: "prospects",
    blurb:
      "Individual people in the workspace. To find someone by name (phone, email, stage, owner) start with lookup_contact (one call). Also: list, read, create, update, delete, bulk import/delete; per-prospect campaigns, activity, qualification, profile hooks, Claire enrichment and intelligence watchers; possible duplicates and lookup by LinkedIn URL; public share links; and a global workspace search.",
    register: (s) => {
      registerContactLookupTools(s);
      registerProspectTools(s);
    },
  },
  {
    name: "lists",
    blurb:
      "Prospect lists: find people or companies in one call (find_leads: the LinkedIn → Treg → GetLeads → Explorium waterfall, 1,000 people by default), find new leads into a list (auto_create_prospect_list, or a LinkedIn search), preview a people search and count GetLeads matches before buying, create and manage lists, build a list from a LinkedIn account's connections, add/remove members, list member ids and organizations, search, CSV import, public share links, and wait for an in-progress list build to finish.",
    register: (s) => {
      registerProspectListTools(s);
      registerAutoProspectSourcingTools(s);
    },
  },
  {
    name: "organizations",
    blurb:
      "Companies in the workspace: list, read, create, update, delete, bulk import/delete, geographic stats and map points, public share links, adding companies to a company list, finding people at chosen companies (costs credits), the ids of their people, the ids of every company matching filters, a company list from a LinkedIn company search, and search for new companies (Treg → GetLeads → Explorium; find_leads in lists builds a company list in one call).",
    register: (s) => {
      registerOrganizationTools(s);
      registerOrganizationSearchTools(s);
    },
  },
  // ── Sourcing providers, in the order to try them ────────────────────────
  // GetLeads → Explorium → Apollo. The order is cost-driven (GetLeads is ~100×
  // cheaper than Explorium) and matches max-agent's managed chain
  // (AUTO_PROVIDER_ORDER). Keep these three adjacent and in this order: the
  // catalog order is what the model reads, and it is the tie-breaker when a
  // client caps the catalog.
  {
    name: "getleads",
    blurb:
      "GetLeads data supplier — the FIRST choice for sourcing new people (cheapest; billed per contact returned): build a people list from job titles, seniority, departments, locations, industries, company domains, technologies, company HQ country, revenue or founding year, and add more people to it. Fall back to explorium only for buyer intent, website keywords or enrichments, or when it finds nothing.",
    register: registerGetleadsTools,
  },
  {
    name: "explorium",
    blurb:
      "Explorium data supplier — the SECOND choice, after getleads: buyer intent, website keywords and enrichments (and number of locations for companies) at a much higher cost. Build a people list, add more people to it, and build a company list.",
    register: registerExploriumTools,
  },
  {
    name: "apollo",
    blurb:
      "Apollo data supplier — the LAST resort, after getleads and explorium: create a people list and add more people to an existing one.",
    register: registerApolloTools,
  },
  {
    name: "icp",
    blurb:
      "Ideal Customer Profiles: list, read, create, update, archive/delete ICPs; read or ensure the workspace default (Max drafts one from the company profile when there is none) and fill an ICP's empty targeting with Max; link them to deals, companies and prospects; reverse lookup; draft one with Max (costs credits); and run one as a people search (costs credits).",
    register: registerIcpTools,
  },
  {
    name: "accounts",
    blurb:
      "Connected sending accounts (email, LinkedIn, WhatsApp, Instagram via Unipile): list, read, update, disconnect, read and set per-account rate limits, mint a hosted auth link to connect a new one, run a Unipile account sync, and list which workspaces an account is shared with.",
    register: registerAccountTools,
  },
  {
    name: "deliverability",
    blurb:
      "Email deliverability and done-for-you mailboxes: inbox placement checks, spam checks (read) and warm-up health; mailboxes that finished warm-up; email warm-up (list, price, settings, cancel, sync); Mailpool domains and orders (search, price, list, sync), domain availability and name suggestions, DNS records, renewals, transfer status and mailbox subscriptions; and how saturated the workspace's prospects are with outreach. Buying warm-up or mailboxes is only exposed when the deployment sets ENABLE_PURCHASE_TOOLS=true.",
    register: registerDeliverabilityTools,
  },
  {
    name: "unibox",
    blurb:
      "Unified inbox: list and read email, LinkedIn, WhatsApp and Instagram conversations, update or archive a chat, read and send messages, send a new email; per-account channels and history-import (sync) rules, run and track a history sync, read one full message, AI reply suggestions (costs 1 credit), and correcting a reply label or marking a reply interested / not interested (not interested opts the person out of every campaign).",
    register: registerUniboxTools,
  },
  {
    name: "social",
    blurb:
      "Act as a specific connected LinkedIn or Instagram account (account_id): invitations (send, list, withdraw, accept/decline), connection status, follow, endorse a skill, InMail and InMail balance, posts (list, read, react, comment, publish, list comments/reactions). Writes are public.",
    register: registerSocialTools,
  },
  {
    name: "inbox",
    blurb:
      "Inbox autopilot: read and set the autopilot configuration, list AI-drafted replies, and approve or reject a draft. Autopilot never auto-sends — a human approves every reply.",
    register: registerInboxTools,
  },
  {
    name: "intent",
    blurb:
      "Buying-intent monitoring: create and manage signal triggers (one at a time or in bulk from a list or companies), attach campaigns to triggers, read fired signals, and review, approve, reject or modify the outreach proposals they generate.",
    register: registerIntentTools,
  },
  {
    name: "enrichment",
    blurb:
      "Contact and company enrichment: Claire research on one prospect/organization or in bulk; paid email/phone/LinkedIn lookup and email verification (async jobs — poll status), a free cost preview, the Claire price list, the suppliers available per field, status and remaining quota; reviewing a company-research draft (read, approve, discard); and the legal company registry (Pappers: France plus nine European countries) — read a company's saved record, search the register by name and fetch a record (both cost credits), and list registry events such as insolvency proceedings or filed accounts.",
    register: registerEnrichmentTools,
  },
  {
    name: "calendar",
    blurb:
      "Scheduling: Cal.com booking (connect, availability, propose times, book, booking link, list meetings, confirm/decline/reschedule/cancel/cancel-series, no-show attendance) plus synced Google/Outlook calendars (list/disconnect accounts, sync now, create/update/delete events, team free/busy). Max's own booking pages are meetinglinks.",
    register: registerCalendarTools,
  },
  {
    name: "meetinglinks",
    blurb:
      "Max's own booking pages — meeting links, also called booking links or the scheduler, public at <app>/book/<slug>; no Cal.com needed (that is calendar): list, read, create, update, unpublish and delete pages (weekly hours in the host's time zone, duration, notice, qualifying questions, hosts booked together or dispatched by round robin / least busy / AI), duplicate a page, read and set the workspace booking options, draft an invitation email with AI (costs credits), revoke a page's public share link, and list the leads each page captured with their time zone. Every page carries booking_url to share.",
    register: registerMeetingLinkTools,
  },
  {
    name: "crm",
    blurb:
      "HubSpot CRM: contacts and companies (search, read, upsert), deals (filtered, or every deal page by page), pipelines, owners and activities; plus prospect scoring, assignment, CSV export/import, pipeline risk scanning, forecast-change detection and the weekly brief composer.",
    register: (s) => {
      registerCrmTools(s);
      registerCrmLeadDispatchTools(s);
      registerCrmComposerTools(s);
      registerCrmForecastTools(s);
    },
  },
  {
    name: "deals",
    blurb:
      "Max's native sales pipeline (not HubSpot — that is crm). For a pipeline review or health check start with get_pipeline_review (one call: stage totals, deals needing attention, overdue tasks, prospect pipelines). Also: deals CRUD, move/win/lose, contacts, stage history, board totals; pipelines, stages and stage entry-automation rules; deal attachment metadata; products/services catalog, catalog fields and deal line items; read-only sales-workspace map.",
    register: (s) => {
      registerPipelineReviewTools(s);
      registerDealTools(s);
    },
  },
  {
    name: "pipeline",
    blurb:
      "Prospect pipelines: funnels and their columns, on-enter stage rules (enroll/assign/notify/move/create deal/set field), pipeline links and auto-move handoffs, campaign outcome routes, the journey canvas and per-prospect journey, and reviewed Production change sets (draft → ready → publish, rollback).",
    register: registerPipelineTools,
  },
  {
    name: "automations",
    blurb:
      "Automation workflows (trigger → action/filter/delay steps): list, read, create, edit the draft, activate/pause/resume, run once now, and inspect or cancel runs. Activation and runs execute real actions.",
    register: registerAutomationTools,
  },
  {
    name: "webhooks",
    blurb:
      "Webhooks, both directions. Inbound lead capture: create and configure endpoints that turn posted JSON into prospects, route them to pipeline columns by filter, test payloads, read and replay the delivery log, and rotate credentials. Outbound subscriptions (Max posts record changes to your URL): list, read, rename, enable or disable, delete, read deliveries, replay and test; these need a personal API key created by a workspace admin.",
    register: registerPipelineWebhookTools,
  },
  {
    name: "notion",
    blurb:
      "Notion workspace: search pages, read a page, create a page, append blocks, and publish the weekly brief.",
    register: (s) => {
      registerNotionTools(s);
      registerNotionComposerTools(s);
    },
  },
  {
    name: "claire",
    blurb:
      "Claire research and data: web search, deep research, market watch, competitor finding, prospect extraction from a URL; and paid people / company data lookups (enrich a person or a company, find people or companies, similar companies, company news and jobs, email verification, LinkedIn profiles and posts) with an optional price cap. These cost credits per call.",
    register: registerClaireTools,
  },
  {
    name: "analytics",
    blurb:
      "Reporting: email tracking events, per-prospect engagement timeline, link-click detail, campaign engagement summary, the people behind each funnel stage, workspace overview, conversation intelligence, 360° analytics for one person or organization, and workspace dashboard KPIs.",
    register: (s) => {
      registerEmailAnalyticsTools(s);
      registerDashboardTools(s);
    },
  },
  {
    name: "drafts",
    blurb:
      "Agent action drafts — the propose/approve queue. Create a draft for a human to review, list drafts, and read one.",
    register: registerAgentDraftTools,
  },
  {
    name: "generate",
    blurb:
      "AI generation helpers: generate a campaign workflow from a brief, preview a generated message for a prospect, write the prompt of a campaign step, and suggest campaign ideas for an audience.",
    register: registerAiAgentTools,
  },
  {
    name: "views",
    blurb:
      "Saved list views: named filter/sort/column presets per surface (prospects, organizations, campaigns, accounts, prospect-lists, pipeline, deals) — list, read, create, update, delete.",
    register: registerViewTools,
  },
  {
    name: "classification",
    blurb:
      "Who people and companies are to the workspace, and how hot they are: relationship labels (client, prospect, supplier...) and company account types, set by hand or classified by Max (costs credits); the workspace's own domains; Max's suggestions for placing people in the pipeline (list, accept, reject, undo) and for deals to open or close (list, validate on the user's say-so, reject); and prospect ranking (checks, rank people, read rankings by tier).",
    register: registerClassificationTools,
  },
  {
    name: "workspace",
    blurb:
      "Workspace: WHICH workspace this connection is bound to (a Max API key reaches exactly one — check before writing when the user names a workspace), plus settings and admin reads: custom-field definitions, BYO data suppliers, duplicate detection, agent config, members/roles/crew rates/digital workers, wallet balances and spend, Max chat history, whether HubSpot, Notion or Lob is connected, onboarding progress (read), turning a written brief into ICP criteria (costs credits), and generating workspace intel (costs credits).",
    register: registerWorkspaceAdminTools,
  },
  {
    name: "salesos",
    blurb:
      "Sales OS team and desktop: who on the crew (people, Max, digital workers, connected agents) is active now vs inactive, checking this agent in so the team sees what it is doing, and listing or adding notes, shortcuts and folders on the member's own desktop.",
    register: registerSalesOsTools,
  },
  {
    name: "hiring",
    blurb:
      "Hiring signals: monitors that watch one company's job postings as a buying signal. Prepare a draft, create, pause or archive a monitor, scan it now, and read its vacancies, changes and relevance evaluation. Scans can cost credits.",
    register: registerHiringTools,
  },
  {
    name: "sillage",
    blurb:
      "Sillage buying signals (a partner service, separate from Max's own intent triggers): set up signals from Sillage's templates, run them, and read the companies and people they detect. Runs are billed by Sillage and capped per day.",
    register: registerSillageTools,
  },
  {
    name: "memory",
    blurb:
      "The memory graph: the companies and people Max knows and what ties them (employers, deals, lists, campaigns, relations drawn by members). Read the graph around a record, search it, add or edit notes, add or remove relations, and read or undo the change history.",
    register: registerMemoryGraphTools,
  },
  {
    name: "activities",
    blurb:
      "Timeline of a person, company or deal: read its history (notes, calls, emails, messages, meetings, stage changes), add a note, log a call, edit or pin an entry, delete a note or a logged call.",
    register: registerActivityTools,
  },
];

/** Register every domain flat — the pre-grouping catalog. */
function registerAllFlat(server: McpServer): void {
  for (const g of GROUPS) g.register(server);
  registerLinkedinTools(server);
}

/**
 * `catalog: "light"` registers the WHOLE light catalog instead (a handful of
 * tools over the same operations, workspace profile included — do not also
 * call registerWorkspaceProfileTools). Omitted or "full" is the catalog below,
 * unchanged. A connection picks one with `?catalog=` / `X-MCP-Catalog`; see
 * ./catalog.ts and ADR-008.
 */
export type RegisterOptions = { catalog?: CatalogProfile };

export function registerPilotMcpTools(
  server: McpServer,
  options: RegisterOptions = {},
): void {
  if (options.catalog === "light") {
    // Light indexes the grouped catalog whatever GROUPED_TOOLS says, so its
    // operation ids do not depend on a deployment's packaging choice.
    registerLightCatalog(server, registerWorkspaceProfileTools, registerGroupedCatalog);
    return;
  }
  registerFullCatalog(server, resolveToolMode());
}

/** One stable function: the light index is cached per registrar. */
const registerGroupedCatalog = (server: McpServer): void =>
  registerFullCatalog(server, "grouped");

function registerFullCatalog(server: McpServer, mode: ToolMode): void {
  if (mode === "flat") {
    registerAllFlat(server);
  } else if (mode === "linkedin-only") {
    for (const g of GROUPS) g.register(server);
    registerLinkedinToolsGrouped(server);
  } else {
    for (const g of GROUPS) {
      registerAsGroup(server, g.name, g.blurb, g.register);
    }
    // LinkedIn keeps its own hand-written grouped registrar rather than going
    // through the adapter: its actions are short names (`get_profile`, not
    // `linkedin_get_profile`) and max-agent's LinkedIn fast path calls
    // `linkedin` with `action: "get_profile"` literally
    // (src/features/agent/utils/linkedin-chat-orchestration.ts). Routing it
    // through the adapter would rename those actions and break that path.
    registerLinkedinToolsGrouped(server);
  }

  // Meeting hub + shared task system are grouped in their own registrars in
  // every mode — they were written that way from the start, so there is no
  // flat back-compat name to preserve.
  registerMeetingTools(server);
  registerTaskTools(server);

  // Category lookups intentionally remain individual in every mode. Provider
  // credentials live in Max's backend; these tools only proxy caller auth.
  registerFullenrichTools(server);

  if (process.env.ENABLE_ADMIN_TOOLS === "true") {
    if (mode === "flat") registerAdminTools(server);
    else
      registerAsGroup(
        server,
        "admin",
        "Operational diagnostics (admin gateway key required): list and clear dead-lettered failed requests, and read circuit-breaker status.",
        registerAdminTools,
      );
  }
  if (process.env.ENABLE_WEBHOOK_SIMULATORS === "true") {
    if (mode === "flat") registerWebhookTools(server);
    else
      registerAsGroup(
        server,
        "simulators",
        "Test-only webhook simulators: replay Unipile account, email and LinkedIn events against this workspace.",
        registerWebhookTools,
      );
  }
}
