// Data that shapes the light catalog. Everything here is keyed by operation id
// and tolerant of absence: an id that is not registered (a flag is off, a
// branch has not merged yet) is skipped, never an error.

/** Hard limits, enforced by test/contract/light-catalog.test.ts. */
export const LIGHT_MAX_TOOLS = 10;
export const LIGHT_MAX_TOKENS = 4000;

/** Same estimate as scripts/measure-catalog.mts: ~3.7 chars per token. */
export const CHARS_PER_TOKEN = 3.7;
export const estimateTokens = (chars: number): number => Math.round(chars / CHARS_PER_TOKEN);

/** Names of the core light tools. See ADR-008 for why they are spelled so. */
export const LIGHT_TOOL = {
  search: "search_operations",
  schemas: "get_operation_schemas",
  read: "get_data",
  run: "run_operation",
} as const;

/**
 * Operations published as DIRECT tools, highest value first: the model calls
 * them without the search → schema → dispatch round trip. Each entry is used
 * only if the operation is registered, is a read, and still fits the tool and
 * token budgets once added — so listing an operation that lands later (the
 * composite reads) or that grows cannot break the catalog. Every one of them
 * stays reachable through get_data either way.
 *
 * `tool` is the published name. It must read as a READ to a client that
 * classifies by name (a read verb such as get/list/search/find/lookup, and no
 * write verb), since these skip the approval the dispatcher gets.
 */
export const DIRECT_OPERATIONS: ReadonlyArray<{ operation: string; tool: string }> = [
  { operation: "get_workspace_profile", tool: "get_workspace_profile" },
  // Composite reads (branch claude/max-audit-composite-tools). Several
  // spellings are listed because that branch was not published when this was
  // written; absent ids are skipped and the first that exists per tool wins.
  { operation: "deals.get_pipeline_review", tool: "get_pipeline_review" },
  { operation: "deals.pipeline_review", tool: "get_pipeline_review" },
  { operation: "campaigns.get_campaign_report", tool: "get_campaign_report" },
  { operation: "campaigns.campaign_report", tool: "get_campaign_report" },
  { operation: "analytics.get_campaign_report", tool: "get_campaign_report" },
  { operation: "prospects.lookup_contact", tool: "lookup_contact" },
  { operation: "prospects.contact_lookup", tool: "lookup_contact" },
  { operation: "prospects.get_contact_lookup", tool: "lookup_contact" },
  // The everyday reads, after the composites so those take the slots first.
  { operation: "prospects.search_workspace", tool: "search_workspace" },
  { operation: "campaigns.list_campaigns", tool: "list_campaigns" },
  { operation: "deals.list_deals", tool: "list_deals" },
  { operation: "unibox.list_chats", tool: "list_chats" },
];

/**
 * Operations that ARE reads but carry no readOnlyHint in their registration,
 * so the annotation alone would send them to the write dispatcher. Adding the
 * hint at the source would change the full catalog's `_meta`, which this
 * profile must not do; the classification lives here instead.
 *
 * The bar for this list: the operation only issues GET requests to the Max API
 * (asserted for every entry by light/config.test.ts with a recording fetch)
 * and its description announces no credit cost. Live provider lookups that
 * spend credits (claire_*, fullenrich_*) are deliberately absent, and so are
 * the HubSpot lookups that query by POST (crm_list_deals, crm_get_deal,
 * crm_get_contact, crm_list_activities, crm_search_contacts): they are reads,
 * but they do not meet the bar a test can hold, so they go through
 * run_operation until their registration says readOnlyHint.
 */
export const EXTRA_READ_OPERATIONS: readonly string[] = [
  "inbox.get_inbox_autopilot_status",
  "inbox.list_inbox_drafts",
  "intent.list_intent_signals",
  "intent.get_signal_history",
  "intent.list_signal_proposals",
  "intent.get_signal_proposal",
  "enrichment.get_enrichment_status",
  "enrichment.get_enrichment_credits",
  "crm.crm_status",
  "crm.crm_list_owners",
  "crm.crm_list_pipeline_stages",
  "analytics.get_email_tracking_events",
  "analytics.get_prospect_engagement_timeline",
  "analytics.get_link_click_details",
  "analytics.get_campaign_engagement_summary",
  "drafts.agent_draft_list",
  "drafts.agent_draft_get",
  "linkedin.get_profile",
  "linkedin.get_own_profile",
  "linkedin.get_company_profile",
  "linkedin.list_connections",
  "linkedin.list_invitations_received",
  "linkedin.list_invitations_sent",
  "linkedin.list_conversations",
  "linkedin.get_conversation_messages",
  "linkedin.get_all_messages",
  "linkedin.get_user_posts",
  "meetings.list",
  "meetings.get",
  "meetings.get_transcript",
  "meetings.get_summary",
  "meetings.list_participants",
  "tasks.list",
  "tasks.get",
];

/** Lists are cut to this many items; `_page` says how to get the rest. */
export const LIST_CAP = 25;
/** Lists of plain values (ids, emails) are cheap: a higher cap. */
export const SCALAR_LIST_CAP = 200;
