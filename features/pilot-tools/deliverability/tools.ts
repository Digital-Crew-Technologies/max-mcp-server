import { callApi, strip, toolHints, type McpServer } from "../shared";
import * as repo from "./repository";
import * as S from "./schema";

// start_warmup, resume_warmup and create_mailpool_order spend real money
// (accounts:purchase), carry no idempotency key upstream, and a Mailpool order
// is a non-reversible supplier purchase. Workspace "Max MCP" keys are minted
// with every scope, so the scope alone does not keep a model from buying
// mailboxes on its own initiative. They are therefore opt-in per deployment.
export function purchaseToolsEnabled(): boolean {
  return process.env.ENABLE_PURCHASE_TOOLS === "true";
}

export function registerDeliverabilityTools(server: McpServer): void {
  const purchases = purchaseToolsEnabled();

  // ── Deliverability ────────────────────────────────────────────────────────
  server.registerTool("list_inbox_placements", {
    title: "List inbox placement checks",
    description: "List inbox placement (spam) checks run on the workspace's done-for-you mailboxes, newest first: status, score, inbox/spam/promotions counts. `results` inlines the full result of the N latest completed checks.",
    inputSchema: S.listInboxPlacementsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.listInboxPlacements(t, strip(input, "bearer_token"))));

  server.registerTool("get_inbox_placement", {
    title: "Get inbox placement check",
    description: "Get one inbox placement check: {check, result} with placement per provider and per seed inbox once completed (result null until then).",
    inputSchema: S.getInboxPlacementSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getInboxPlacement(t, input.id)));

  server.registerTool("get_warmup_deliverability", {
    title: "Get warm-up deliverability",
    description: "Warm-up health of every done-for-you mailbox, read live from Mailpool: status, health score, inbox rate, landed-inbox/spam totals and a daily series.",
    inputSchema: S.getWarmupDeliverabilitySchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getWarmupDeliverability(t)));

  // ── Warm-up ───────────────────────────────────────────────────────────────
  server.registerTool("list_warmups", {
    title: "List warm-ups",
    description: "List the workspace's email warm-ups, the mailboxes eligible for warm-up (with a reason when not), and current pricing: {data, eligible, pricing}.",
    inputSchema: S.listWarmupsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.listWarmups(t)));

  server.registerTool("get_warmup_pricing", {
    title: "Get warm-up pricing",
    description: "Warm-up price per mailbox (daily credits/USD, monthly USD) and whether purchasing is enabled.",
    inputSchema: S.getWarmupPricingSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getWarmupPricing(t)));

  if (purchases) {
    server.registerTool("start_warmup", {
      title: "Start warm-up (charges credits)",
      description: "CHARGES THE WORKSPACE: buys email warm-up for each mailbox, billed the first day now and then daily until cancel_warmup. Confirm the mailboxes and price (get_warmup_pricing) with the user first. Returns {started, failed, tokens_charged}; 402 when credits are short, 422 when none started.",
      inputSchema: S.startWarmupSchema,
    }, async (input) => callApi(input.bearer_token, (t) =>
      repo.startWarmup(t, strip(input, "bearer_token"))));
  }

  server.registerTool("update_warmup", {
    title: "Update warm-up settings",
    description: "Change a warm-up's daily target and ramp-up days. Returns the updated warm-up.",
    inputSchema: S.updateWarmupSchema,
    ...toolHints.idempotent,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.updateWarmup(t, input.id, strip(input, "bearer_token", "id"))));

  server.registerTool("cancel_warmup", {
    title: "Cancel warm-up",
    description: "Stop a warm-up at the end of its paid period (no refund; ends immediately if unpaid). resume_warmup undoes a pending cancellation.",
    inputSchema: S.cancelWarmupSchema,
    ...toolHints.destructive,
  }, async (input) => callApi(input.bearer_token, (t) => repo.cancelWarmup(t, input.id)));

  if (purchases) {
    server.registerTool("resume_warmup", {
      title: "Resume warm-up (may charge credits)",
      description: "MAY CHARGE THE WORKSPACE: undoes a pending cancellation (free), or pays a past-due warm-up's next day now and re-enables it. Confirm with the user first. 402 when credits are short.",
      inputSchema: S.resumeWarmupSchema,
    }, async (input) => callApi(input.bearer_token, (t) => repo.resumeWarmup(t, input.id)));
  }

  server.registerTool("sync_warmup", {
    title: "Sync one warm-up",
    description: "Refresh one warm-up's status and stats from Mailpool and return it.",
    inputSchema: S.syncWarmupSchema,
    ...toolHints.idempotent,
  }, async (input) => callApi(input.bearer_token, (t) => repo.syncWarmup(t, input.id)));

  server.registerTool("sync_all_warmups", {
    title: "Sync all warm-ups",
    description: "Refresh every live warm-up from Mailpool. Returns {data, unmanaged (warm-ups Mailpool runs that Max doesn't track), errors}.",
    inputSchema: S.syncAllWarmupsSchema,
    ...toolHints.idempotent,
  }, async (input) => callApi(input.bearer_token, (t) => repo.syncAllWarmups(t)));

  // ── Mailpool (done-for-you domains + mailboxes) ───────────────────────────
  server.registerTool("list_mailpool_domains", {
    title: "List Mailpool domains",
    description: "List domains this workspace already bought through done-for-you setup, with Mailpool status, so new mailboxes can reuse them.",
    inputSchema: S.listMailpoolDomainsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.listMailpoolDomains(t)));

  server.registerTool("search_mailpool_domains", {
    title: "Search Mailpool domains",
    description: "Check availability and annual price of a domain name across TLDs, plus suggestions and mailbox pricing. Read-only; buys nothing.",
    inputSchema: S.searchMailpoolDomainsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.searchMailpoolDomains(t, strip(input, "bearer_token"))));

  server.registerTool("get_mailpool_pricing", {
    title: "Get Mailpool mailbox pricing",
    description: "Monthly price per done-for-you mailbox (USD and credits) for Google and Microsoft, and whether purchasing is enabled.",
    inputSchema: S.getMailpoolPricingSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getMailpoolPricing(t)));

  server.registerTool("list_mailpool_orders", {
    title: "List Mailpool orders",
    description: "List the workspace's done-for-you email setup orders: domains, mailboxes, provisioning status and billing.",
    inputSchema: S.listMailpoolOrdersSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.listMailpoolOrders(t)));

  if (purchases) {
    server.registerTool("create_mailpool_order", {
      title: "Buy domains + mailboxes (charges credits)",
      description: "CHARGES THE WORKSPACE: buys domains and pre-configured sending mailboxes from Mailpool (real supplier purchase; not reversible). Confirm domains, mailboxes and price with the user first (search_mailpool_domains, get_mailpool_pricing). Never retry blindly: on an error or timeout check list_mailpool_orders first. Returns {order_id, status, tokens_charged, warning}.",
      inputSchema: S.createMailpoolOrderSchema,
    }, async (input) => callApi(input.bearer_token, (t) =>
      repo.createMailpoolOrder(t, strip(input, "bearer_token"))));
  }

  server.registerTool("sync_mailpool_order", {
    title: "Sync Mailpool order",
    description: "Refresh an order's domain/mailbox provisioning and DNS status from Mailpool, auto-connecting newly active mailboxes. Returns the order.",
    inputSchema: S.syncMailpoolOrderSchema,
    ...toolHints.idempotent,
  }, async (input) => callApi(input.bearer_token, (t) => repo.syncMailpoolOrder(t, input.id)));

  // ── Spam checks + warm-up readiness (read only) ───────────────────────────
  server.registerTool("list_spam_checks", {
    title: "List spam checks",
    description: "List the content spam checks run on done-for-you mailboxes, with each report, plus which mailboxes can run one now (can_run, reason). Read only: a signed-in member starts a check in Max. Returns {data, mailboxes, fetched_at}.",
    inputSchema: S.listSpamChecksSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.listSpamChecks(t)));

  server.registerTool("get_spam_check", {
    title: "Get spam check",
    description: "Get one spam check with its report: {data: {id, email, state, provider_state, created_at, test_email: {sent, subject}, report}}. test_email.sent is true once the test inbox received the test email; report is null until the check completes.",
    inputSchema: S.getSpamCheckSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getSpamCheck(t, input.id)));

  server.registerTool("list_warmup_ready_mailboxes", {
    title: "List mailboxes that finished warm-up",
    description: "Mailboxes whose warm-up reached 45 warmed days in the last 14 days, so they are ready to send campaigns: {data: [{id, email, account_id, ready_at}]}. Empty when none, or when the key's owner has restricted access.",
    inputSchema: S.listWarmupReadyMailboxesSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.listWarmupReadyMailboxes(t)));

  // ── Mailpool domain + mailbox reads and buy-flow lookups ──────────────────
  // Reads and lookups only, so none sits behind ENABLE_PURCHASE_TOOLS. Renewing
  // a domain, changing its DNS / DMARC / redirect / registrant and requesting a
  // transfer auth code have no tool here.
  server.registerTool("list_mailpool_domain_renewals", {
    title: "List Mailpool domain renewals",
    description: "The workspace's done-for-you domains with expiry and renewal state: {data: {domains: [{domain, mailpool_domain_id, order_id, status, expires_at, days_until_expiry, auto_renew, auto_renew_eligible, ineligible_reason, renewal, quote: {tokens, usd}, requires_manual_renewal, can_renew_now}], window_days, manual_window_days, renewals_enabled}}. Read only: renewing is done in Max. 503 when email setup is not configured.",
    inputSchema: S.listMailpoolDomainRenewalsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.listMailpoolDomainRenewals(t)));

  server.registerTool("get_mailpool_domain_dns", {
    title: "Get Mailpool domain DNS records",
    description: "DNS records of a domain the workspace bought: {data: {domain_id, domain, status, redirect_url, dmarc: {policy, report_email}, records: [{type, key, value, editable, protected_reason}], version, can_edit}}. Read only: records are changed by a signed-in owner or admin in Max. 404 when the domain is not the workspace's; 409 code domain_transferred_out; 502 when the provider call fails.",
    inputSchema: S.getMailpoolDomainDnsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getMailpoolDomainDns(t, input.domain_id)));

  server.registerTool("get_mailpool_domain_transfer_status", {
    title: "Get Mailpool domain transfer-out status",
    description: "Whether one of the workspace's domains can be transferred to another registrar: {data: {domain, mailpool_domain_id, status, registered_at, expires_at, eligible, eligible_from, blockers: [{code, message}], transfer_out_requested_at, transferred_out_at, registrant_updated_at, live_mailboxes, ownership_verified, can_manage}}. Returns no transfer code and no registrant details; the transfer itself is done by the signed-in workspace owner in Max. 404 when the domain is not the workspace's.",
    inputSchema: S.getMailpoolDomainTransferStatusSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.getMailpoolDomainTransferStatus(t, input.domain_id)));

  server.registerTool("list_mailpool_mailbox_subscriptions", {
    title: "List Mailpool mailbox billing",
    description: "Billing state of every done-for-you mailbox the workspace bought: {data: [{order_id, mailbox_mailpool_id, email, billing (recurring|not_billed), status (active|past_due|deletion_scheduled|deleted), next_renewal_at, past_due_since, cancels_if_unpaid_at, scheduled_deletion_at, deletion_reason, monthly_tokens, monthly_usd}]}.",
    inputSchema: S.listMailpoolMailboxSubscriptionsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.listMailpoolMailboxSubscriptions(t)));

  server.registerTool("check_mailpool_domain_availability", {
    title: "Check Mailpool domain availability",
    description: "Availability and annual price (USD) of up to 25 exact domains. Free; buys and reserves nothing. Returns {data: [{domain, available, price, currency}], unchecked: string[]}; unchecked lists domains the provider did not answer for (not the same as taken). 429 code RATE_LIMITED after 40 checks in 10 minutes.",
    inputSchema: S.checkMailpoolDomainAvailabilitySchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.checkMailpoolDomainAvailability(t, strip(input, "bearer_token"))));

  server.registerTool("suggest_mailpool_domain_alternatives", {
    title: "Suggest sending-domain alternatives (AI, may cost credits)",
    description: "Generate up to 100 candidate sending domains for a brand (get-acme.com, acmehq.com, whole-name ideas). May spend a small amount of credits on one AI call, billed to the member who created the key; with no credits it falls back to standard prefixes and suffixes for free. Nothing is checked, reserved or bought: pass the candidates to check_mailpool_domain_availability. Returns {data: {base, source (ai|curated), notice, candidates: [{domain, kind (prefix|suffix|idea), affix}]}}. 429 code RATE_LIMITED after 10 calls in 10 minutes.",
    inputSchema: S.suggestMailpoolDomainAlternativesSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.suggestMailpoolDomainAlternatives(t, strip(input, "bearer_token"))));

  server.registerTool("suggest_mailpool_sender_names", {
    title: "Suggest mailbox sender names (AI, may cost credits)",
    description: "Suggest realistic sender names for new mailboxes that fit a country, gender and age range. May spend a small amount of credits on one AI call, billed to the member who created the key; with no credits it falls back to common names for free. Nothing is stored. Returns {data: {source (ai|curated), notice, names: [{first_name, last_name, gender}]}}. 429 code RATE_LIMITED after 20 calls in 10 minutes.",
    inputSchema: S.suggestMailpoolSenderNamesSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.suggestMailpoolSenderNames(t, strip(input, "bearer_token"))));

  // ── Prospect saturation rule (read only) ──────────────────────────────────
  server.registerTool("get_prospect_saturation", {
    title: "Get prospect saturation rule",
    description: "How many campaigns may work on one person at a time and the rest days between two of them, plus how many people are waiting now because another campaign holds them: {data: {settings: {prospect_max_active_campaigns, prospect_cooldown_days, updated_at}, waiting_now}}. Read only: a signed-in admin changes the rule in Max.",
    inputSchema: S.getProspectSaturationSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getProspectSaturation(t)));
}
