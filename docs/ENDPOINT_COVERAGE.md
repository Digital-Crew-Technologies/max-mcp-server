# Endpoint coverage: max-agent API → MCP tools

Last verified against max-agent `main` at `abcbdd3` on 2026-12-15: every
`/api/v1` route and method was compared with what the tools call, and the
handler behind each route without a tool was read to see whether an API key
gets through.

This is the current answer to "which max-agent endpoints can an MCP client
reach, and which ones are left out on purpose". It replaces
[`ENDPOINT_CHECKLIST.md`](ENDPOINT_CHECKLIST.md), a snapshot from the 64-tool era.
The machine-generated list of every tool is [`tools.json`](tools.json).

**Counts:** 582 tools carrying 610 operations with every flag on; 598 operations
with the flags off. By default they are published as 51 tools (see
[ADR-006](adr/006-grouped-by-default-and-client-cap.md)). max-agent serves
1,153 route-methods under `/api/v1`; about 545 are reached by a tool, 544 refuse
API keys (signed-in member or admin only), and 121 are infrastructure.

## What "available" means

MCP clients authenticate to max-agent with a **workspace API key**
(`max_live_…`). The Max web chat forwards the signed-in user's JWT instead. An
endpoint is exposed as a tool when it accepts a scoped workspace API key:
`authenticateWorkspaceWithScope(request, "<scope>")`, with no later check that
turns API keys away.

Endpoints are left out when they:

- reject API keys (JWT-only, signed-in admin only, `human_review_required`);
- are infrastructure, such as cron, provider webhooks, the campaign worker,
  internal service-secret routes, public share/signing links and OAuth callbacks;
- move files (signed upload URLs, upload completion, raw file/PDF/attachment bytes);
- return a credential (tokens, mailbox passwords), or take a third-party API
  key as input.

## Sourcing order

Tools for finding new people or companies are ordered by cost, and every
description says so:

1. **`auto_create_prospect_list`** (in `lists`), plus **`preview_organization_search`**
   and **`auto_create_organization_list`** (in `organizations`). max-agent runs
   the chain on its own: GetLeads first, Explorium for buyer intent, website
   keywords, extra enrichments or (companies) number of locations, and GetLeads
   again without those only if Explorium can't run. Apollo is never part of
   this chain.
2. **`getleads`**: the first choice when a provider is pinned. It is about 100×
   cheaper than Explorium and billed only per contact returned.
3. **`explorium`**: the second choice. Use it for buyer intent, website
   keywords or enrichments (and number of locations for companies), or when
   GetLeads finds nothing. GetLeads filters on departments, revenue,
   technologies, company HQ country and company age itself.
4. **`apollo`**: the last resort. max-agent's own chat drops these tools.

The three provider groups are registered next to each other in that order.
`features/pilot-tools/getleads/tools.test.ts` checks the order.

## Added in this change

Paths are relative to `/api/v1`.

| Domain (group) | Tools → endpoints |
|---|---|
| Sourcing (`lists`, `organizations`, `getleads`) | `auto_create_prospect_list` → POST prospect-lists/auto/create-list · `preview_organization_search` → POST organizations/search · `auto_create_organization_list` → POST organizations/search/create-list · `getleads_create_list` → POST getleads/people/create-list · `getleads_add_more` → POST getleads/people/add-more |
| Campaigns (`campaigns`) | A/B tests (GET/PATCH …/ab-tests) · audience (GET …/audience, GET/POST …/audience/prospects, POST …/audience/prospects/remove, POST …/audience/lists, DELETE …/audience/lists/{listId}, POST …/audience/sync) · conversations · duplicate · feed · launch/preflight · bulk node-run-counts · share link (GET/POST/DELETE) · attachment library (GET …/campaigns/attachments, POST …/attachments/upload-url + signed PUT + POST …/attachments/complete via `upload_campaign_attachment`, DELETE …/attachments/{attachmentId}); step files set through PATCH …/campaigns/{id} by `set_campaign_step_attachments` |
| Prospects (`prospects`) | campaigns · qualification · profile-activities · profile hooks (CRUD + run) · claire-enrich · intelligence-watch · refresh-images · social-profiles/refresh · share link · workspace/people-share-link · global `search` |
| Prospect lists (`lists`) | {id}/organizations · {id}/prospects/ids · share link · linkedin/create-list |
| Organizations (`organizations`) | geo-stats · geo-points · share link |
| Calendar (`calendar`) | meetings/{id}/confirm, /decline, /reschedule, /attendance, /cancel-series · team-availability · calendar-sync accounts (list, disconnect), events (create, update, delete), sync-now |
| Meeting links (`meetinglinks`, new) | Max's own booking pages: meeting-links (GET list, POST create) · meeting-links/{id} (GET, PATCH, DELETE) · meeting-links/{id}/submissions (the leads a page captured) · meeting-links/slug-suggestion. `create_meeting_link` never retries (a retry could publish a second page). Every page returned carries `booking_url`. |
| Meeting hub (`meetings`) | calendar · coaching-library (read) · conversation-configuration (read) · conversation-intelligence (read) · feedback (read) · live-transcript · notes (list, add text, delete) · segments (batch correct) · summary/regenerate · POST sessions (manual meeting) · share link (revoke only) · Vexa bots (activity, meetings, transcripts, stop) |
| Deals (`deals`, new) | deals CRUD, board-totals, move/win/lose, stage-events, deal prospects · deal pipelines, stages, reorder, stage rules · attachment metadata (list, delete) · sales-workspace · sales-catalog items, fields, deal line items |
| Pipeline (`pipeline`, new) | pipelines, stages (+ reorder), stage rules (+ assignment preview), links, placements, campaign routes, canvas, journey, canvas drafts (CRUD, diff, validate, rebase, publish, publications, rollback) |
| Automations (`automations`, new) | list/get/create/update/delete · draft save/discard · activate/deactivate/resume · run · runs (list, get, cancel) · versions. A webhook token returned on activation is redacted. |
| Webhooks (`webhooks`, new) | pipeline/webhooks CRUD, rotate, test, deliveries, replay · pipeline/webhook-routes CRUD + reorder |
| ICP (`icp`, new) | icp CRUD · default (read, ensure — Max drafts one when there is none) · fill targeting with Max · links (list, create, delete, reverse lookup) · generate |
| Saved views (`views`, new) | views CRUD |
| Sales OS (`salesos`, new) | sales-os/crew (GET roster) · sales-os/crew/check-in (POST, always `client: "mcp"`, never retried) · sales-os/items (GET listing, POST add, never retried). The items routes need a personal API key with `sales_os:*`; the shared "Max MCP" key gets 403. See [`sales-os-tools.md`](sales-os-tools.md). |
| Workspace (`workspace`, new) | `get_current_workspace` → GET api-keys/verify (which workspace this key reaches, with its name) · custom-fields (read) · data-suppliers (list, config, disconnect) · data-quality duplicates (list, dismiss, scan) and settings (read) · workspace-agents (read) · workspace-intel/generate · members, roles, crew-rates, digital-workers (read) · billing/workspace-wallet, budgets, consumption, gifts (read) · agent/sessions and their messages |
| Accounts (`accounts`) | accounts/sync · workspace/account-shares (read) |
| Deliverability (`deliverability`, new) | inbox placements · warm-up health · warm-up (list, pricing, update, cancel, sync) · Mailpool domains (list, search), pricing, orders (list, sync). **Behind `ENABLE_PURCHASE_TOOLS=true`:** POST warmup, POST warmup/{id}/resume, POST mailpool/orders |
| Social (`social`, new) | all 17 operations of `/social/{action}` (LinkedIn/Instagram as a chosen account) |
| Unibox (`unibox`) | channels · channel sync rules (get/set) · reply-suggestions · messages/{id} (read) · sync · sync/progress |
| Enrichment (`enrichment`) | contact-enrichment/enrich + jobs · email-verification/verify + jobs · enrichment/preview |
| Intent (`intent`) | triggers/bulk · triggers/attach-campaign. `create_intent_trigger` now takes every frequency, target type and platform the API accepts, plus `campaign_ids`. |
| Tasks (`tasks`) | `get_thread` → GET tasks/{id}/thread |
| AI (`generate`) | ai-agent/suggest-campaign-ideas |
| Analytics (`analytics`) | analytics/overview · analytics/conversations · analytics/entity |
| CRM (`crm`) | `crm_status`, `crm_search_contacts`, `crm_get_contact`, `crm_upsert_contact`, `crm_upsert_company` now call max-agent's scoped CRM routes (GET crm/status, POST crm/search-contacts, …/get-contact, …/upsert-contact, …/upsert-company). Before, they fetched a HubSpot token from `crm/access-token`, a route max-agent no longer serves. `crm_export_import_csv` dedups through crm/get-contact for the same reason. `crm_list_deals`, `crm_get_deal`, `crm_list_activities`, `crm_list_owners`, `crm_list_pipeline_stages` and the tools built on them (`crm_pipeline_risk_scan`, `crm_weekly_brief_compose`, `crm_detect_forecast_changes`, `crm_assign_prospects`) call crm/list-deals, …/get-deal, …/list-activities, GET …/list-owners and …/list-pipeline-stages. |

## Added on 2026-12-06

40 operations that accept a scoped workspace API key and had no tool. Paths are
relative to `/api/v1`.

| Domain (group) | Tools → endpoints |
|---|---|
| Campaigns (`campaigns`) | `get_campaign_plan`, `save_campaign_plan` → GET/PUT campaigns/{id}/plan · `create_campaign_follow_ons` → POST …/follow-ons · `list_campaign_links`, `create_campaign_link`, `delete_campaign_link` → GET/POST …/links, DELETE …/links/{linkId} · `get_campaign_step`, `list_campaign_step_history`, `list_campaign_step_queue` → GET …/steps/{nodeId}, …/history, …/queue. Follow-ons and links switch on an automation, so they never retry. |
| Classification (`classification`, new) | contact-classification: summary, own-domains (read), placement (read), classify, relabel and account-types (by id list), suggestions (list, decide, undo) · prospect-ranking: checks (read), rank (ids or `scope: "replied"`), rankings. `classify_prospects` and `rank_prospects` spend credits later and never retry. |
| Prospects (`prospects`) | `list_prospect_duplicates` → GET prospects/{id}/duplicates · `lookup_prospects_by_linkedin` → POST prospects/lookup (30 calls a minute per key) |
| Organizations (`organizations`) | `add_organizations_to_list` → POST organizations/add-to-list · `find_people_at_organizations` → POST organizations/find-people (costs credits; `idempotency_key` is required by the tool) · `list_organization_people_ids` → POST organizations/people-ids |
| Deliverability (`deliverability`) | `list_spam_checks`, `get_spam_check` → GET deliverability/spam-checks, …/{id} · `list_warmup_ready_mailboxes` → GET warmup/ready |
| Unibox (`unibox`) | `set_reply_label` → PATCH unibox/chats/{id}/reply-label · `set_reply_outcome` → POST …/reply-outcome (`not_interested` opts the person out of every campaign; marked destructive) |
| Analytics (`analytics`) | `get_funnel_stage_leads` → GET analytics/funnel-stage |
| Enrichment (`enrichment`) | `list_email_verification_jobs` → GET email-verification/jobs · `get_claire_enrich_quote` → GET claire/enrich-quote (reference prices with an API key) |
| Legal registry (`enrichment`) | Pappers, France plus nine European countries: `get_registry_status` → GET enrichment/registry/status · `get_organization_registry` → GET enrichment/registry/organization/{id} (free read) · `search_organization_registry` → the same GET with `?search=1` (billed per result) · `enrich_organization_from_registry` → POST enrichment/registry/organization/{id} (billed per record) · `list_registry_events` → GET enrichment/registry/events. The read and the billed search share one route upstream; they are two tools so a read can never bill, and the two billed calls never retry. |
| AI (`generate`) | `generate_step_prompt` → POST ai-agent/generate-step-prompt (costs credits; never retried) |

## Added on 2026-12-15

82 operations that accept a scoped workspace API key and had no tool. Paths are
relative to `/api/v1`.

| Domain (group) | Tools → endpoints |
|---|---|
| Hiring signals (`hiring`, new) | hiring (GET list, POST create) · hiring/{id} (GET, PATCH: pause, resume, archive) · hiring/prepare · hiring/{id}/scan · hiring/{id}/evaluation · hiring/signals/{id}/jobs, /events · hiring/connection. `campaigns:read` / `campaigns:write`. Prepare, create and scan never retry. |
| Sillage signals (`sillage`, new) | sillage/status · templates · setups (GET, POST), setups/{id} (PATCH, DELETE), setups/{id}/run · runs, runs/{id} · signals · leads · personas (GET, POST). Sillage bills the partner account per run; 30 runs and 100 changes a day per workspace. |
| Memory graph (`memory`, new) | memory-graph (GET) · search · records · history, history/{id}/undo · notes (POST), notes/{id} (PATCH, DELETE) · relations (POST), relations/{id} (DELETE) · relation-types (GET) |
| Activities (`activities`, new) | activities (GET) · activities/notes (POST) · activities/calls (POST) · activities/{id} (PATCH, DELETE). The scope follows the parent record: prospects, organizations or deals. |
| Classification (`classification`) | `list_deal_suggestions`, `validate_deal_suggestion`, `reject_deal_suggestions` → contact-classification/deal-suggestions, /validate, /reject. Max never accepts one on its own: the description says to validate only what the user asked for. |
| Campaigns (`campaigns`) | `list_campaign_senders`, `add_campaign_sender`, `remove_campaign_sender` → GET/POST campaigns/{id}/senders, DELETE …/senders/{accountId} · `get_campaign_home` → GET campaigns/{id}/home |
| Booking pages (`meetinglinks`) | Now calls `booking-links` (max-agent keeps `meeting-links` as a deprecated alias). Added: options (GET, PUT) · {id}/duplicate · {id}/email-draft (one AI call, billed) · {id}/share-link (DELETE only) |
| Meeting hub (`meetings`) | `get_coaching_trend` → GET meeting-hub/coaching-trend · `correct_chapter` → PATCH sessions/{id}/chapters/{index}. A key reaches workspace-visible meetings only. |
| Deliverability (`deliverability`) | mailpool/domains/renewals · domains/{id}/dns (GET) · domains/{id}/transfer-out (GET) · mailbox-subscriptions · domains/availability · domains/alternatives · sender-names · deliverability/saturation. Reads only: none sits behind `ENABLE_PURCHASE_TOOLS`. |
| Enrichment (`enrichment`) | enrichment/organization/{id}/review (GET, POST, DELETE) · enrichment/suppliers |
| CRM (`crm`) | `crm_list_deal_page` → POST crm/list-deal-page |
| Workspace (`workspace`) | `get_integration_status` → GET integrations/{hubspot,notion,lob}/status · `get_onboarding_progress` → GET onboarding · `parse_icp_brief` → POST onboarding/parse-icp (one AI call, billed) |
| Sourcing (`organizations`, `lists`) | `list_organization_ids` → GET organizations/ids · `create_linkedin_organization_list` → POST organizations/search/linkedin/create-list · `count_getleads_prospects` → POST prospect-lists/getleads/count · `preview_prospect_search` → POST prospect-lists/preview · `list_linkedin_search_accounts` → GET prospect-lists/linkedin/search-accounts · `create_linkedin_connections_prospect_list` → POST prospect-lists/linkedin/connections/create-list |
| Outbound webhooks (`webhooks`) | webhooks/outbound (GET) · {id} (GET, PATCH, DELETE) · {id}/deliveries · deliveries/{deliveryId}/replay · {id}/test. Personal key only, see below. The tool cannot change `target_url`. |

## Which key can do what

A request with no valid credential gets nothing: the gateway answers 401
before any tool is listed. Past the gateway, a key acts as the member who
created it, so max-agent applies that member's role and record access to every
call. Three kinds of key behave differently:

| Key | Reaches |
|---|---|
| The workspace's shared **Max MCP** key | Everything above except admin-gated routes |
| A **personal key created by a workspace admin** (no custom role) | The same, plus: `update_workspace_profile`, `list_wallet_budgets`, `list_wallet_consumption`, `list_wallet_gifts`, `generate_workspace_intel`, the `outbound_webhook_*` tools, and the Sales OS desktop items |
| A key whose creator has Limited access or a custom role | Only the objects that role allows; several domains (memory graph, company-research review, CRM deal pages) answer 403 |

`set_inbox_autopilot` and `connect_calendar` work for a signed-in admin through
Max's own chat only: no API key can call them. Each of these tools says so in
its description.

A connection acts as one credential. A `bearer_token` tool argument that names
a different credential than the connection's is refused
(`shared/http/digitalcrew-client.ts`): tool arguments are written by the
model, and a model steered by text it read must not be able to write this
workspace's data into another one.

## Not exposed, by design

| Endpoint(s) | Why |
|---|---|
| tasks/{id}/approve, /reject | `human_review_required`: agents propose, humans approve or reject |
| tasks/{id}/run, tasks/prefill, tasks/suggestions, analytics/synthesis | JWT-only |
| agent-drafts/{id}/approve, /edit, /reject | Human approval of an agent's own drafts |
| meeting-hub participants/{pid} (PATCH), feedback (POST/DELETE, ask-max), conversation-intelligence (POST) | JWT-only or human review |
| meeting-hub coaching-library and conversation-configuration writes | Signed-in admin only |
| meeting-hub share-link GET/POST | Returns or creates a public access token; only revoke is exposed |
| meeting-hub notes upload-url/complete/file, recordings/{id}/signed-url | File flows |
| vexa/bots (POST), vexa/capture-identity | Need a signed-in user with an email; API keys get 401 |
| vexa/token, vexa/browser-session*, vexa/orchestrator/* | Credential or infrastructure |
| webhooks/outbound POST, {id}/rotate | Return the signing secret in plaintext. The other outbound routes are exposed for a personal admin key |
| webhooks/outbound/{id} PATCH `target_url` | Decides where whole records are exported: the tool drops the field, so moving it stays a signed-in action |
| sales-os/pages/*, crew-messenger/*, memory/* (library, ask, search), csv-imports/*, api-integrations/*, sales-agents/*, privacy/*, translations | Browser session or signed-in admin only |
| sillage/connect, sillage/workspace, memory-graph/relation-types writes | Signed-in admin only |
| memory-graph/views | Personal UI state of the key's creator |
| prospects/{id}/relationship, organizations/{id}/account-type | Same service call as `set_prospects_relationship` / `set_organizations_account_type` with one id |
| onboarding PATCH, voice-sample, voice-presets, extract-icp, scrape, competitors | PATCH notifies the workspace and can start a billed ICP draft; the others are file flows, need a signed-in user, or only serve the onboarding screen |
| mailpool domain writes (DNS, DMARC, redirect, auto-renew, renew), mailbox profile | Change live sending infrastructure or spend money; reads are exposed |
| organizations/talk, booking-links/{id}/share-link GET/POST, booking-links/{id}/media/upload-url | Streaming, a public access token, a file flow |
| webhooks/ingest/*, webhooks/automations/*, automations/{id}/webhook-token/rotate | Inbound receivers, or return a plaintext credential |
| calendar event-types, schedules, team, team-event-types | Signed-in admin only |
| booking/{slug}, /lead, /answers, /slots, /book | A booking page's public visitor flow: no key, per-network rate limits, and later steps authorized by the visitor's own token. An agent never fills a page in on a lead's behalf |
| calendar/overlay, integrations/google-calendar/connect, integrations/microsoft-calendar/connect | JWT-only / browser OAuth |
| custom-fields writes, data-quality settings PUT, workspace members/roles/digital-workers writes, crew-rates PUT | Signed-in admin only |
| data-quality/merge, workspace-agents writes, workspace-agents/me, workspace-intel GET | JWT-only, or `can_edit=false` for API keys |
| data-suppliers/{provider}/connect-key | Takes a raw third-party API key as input |
| billing/* except the workspace-wallet reads | JWT-only or signed-in admin |
| accounts/{id}/conversation-sharing, accounts/{id}/data (DELETE), workspace/account-shares writes | Need a signed-in user |
| unibox/messages/{id} PATCH | Owner-only; always 403 for API keys |
| unibox/messages/{id}/attachments/{attachmentId} | File bytes |
| mailpool/orders/{id}/mailboxes/{mailboxId} | Returns mailbox passwords and 2FA secrets |
| deals attachments upload-url/complete/POST/GET bytes | File flows |
| icp/import, icp/import/upload-url | File flow (uploaded PDF) |
| documents/* (documents, authored, templates, connections, settings) | `documentGate` refuses every API key ("Sign in to Max to access documents"): a key must not inherit its owner's contract access |
| sales-agents/*, sign/*, shared/* | JWT-only or public token routes |
| pipeline/transfer-destinations | Browser session only |
| sales-os (GET/PUT whole desktop) | Personal keys can call it, but a read is up to 256 KiB and a save replaces the whole document; sales-os/items is the compact, one-item-at-a-time way in |
| sales-os/presence, sales-os/presence/token, sales-os/files*, sales-os/shared-folders* | Browser session only; the token is a Realtime credential and the file routes move bytes |
| agent/chat, agent/chat/stream, bridge/*, hermes/chat, onboarding chat/runs, prospect-lists/talk | Max chat itself: streaming, and calling it from Max's own toolbox would recurse |
| api-keys/*, notifications/*, workspace membership/invitation/switch/share routes, auth/* | JWT-only |
| deliverability/spam-checks POST, /bulk, DELETE | Signed-in member only; the two reads are exposed |
| contact-classification own-domains writes, placement PATCH, and the `group` form of relabel / account-types | Signed-in admin only; the id-list forms are exposed |
| prospect-ranking checks writes, rank with `scope: "all"` | Signed-in admin only |
| organizations/{id}/claire-enrich | Needs a signed-in member session |
| meeting-hub/dashboard, sessions/{id}/outcome | JWT-only |
| `*/cron/*`, `unipile/webhook/*`, `worker/*`, `internal/*`, `extension/telemetry`, `test/*` | Infrastructure |

## One connection, one workspace

A connection works in a single workspace: the one in its URL
(`/mcp/<workspace_id>`), or on plain `/mcp` the one its key belongs to. A
personal key reaches every workspace its owner is a member of, one connection
per workspace. The gateway sends the workspace to max-agent as
`X-Active-Workspace-Id` on every call and no tool argument can change it, so no
tool can act in another workspace ([ADR-009](adr/009-workspace-in-the-url.md)).
`get_current_workspace` tells the model which workspace it is connected to, and
for a personal key which others exist, so it can say so instead of guessing. To move a prospect list
elsewhere, the model creates a share link and the user imports it from that
link while signed into the target workspace. The import itself stays
signed-in only (`shared/{token}/import`).

## Gateway availability

When max-agent cannot be reached to verify a key, the gateway answers 503 with
`Retry-After` instead of 401, and keeps admitting a key it confirmed within the
last hour. A 401 made MCP clients treat the key as revoked and drop every Max
tool mid-conversation. See `shared/auth/max-api-key.ts`.

## Known gaps

- **`connect_calendar`** posts to `calendar/connection`, which is signed-in-admin
  only. It works from the web chat but not with an API key.

- **Key-capable endpoints with no tool yet.** integrations/wechat/status and
  integrations/workchat/status (they report server configuration only) ·
  workspace (GET), workspace/branding, max-settings/voice (overlap
  `get_current_workspace` or carry little) · campaigns/{id}/home POST and
  sales-os/folder-activity (personal key, desktop state).
- **Booking page fields.** `update_meeting_link` does not yet take the newer
  upstream fields (`flow`, `style`, six more locales, `google_meet` as a
  location), so an email drafted by `draft_meeting_link_email` cannot be saved
  on the page through a tool.
- **`update_workspace_profile`** requires `industry`, `company_size`,
  `main_products_services` and `key_customer_pain_points`, which the upstream
  PUT ignores; it stores the company name, website, description and agent
  settings only.
- **Legal registry (Pappers): what the API itself does not offer.** No tool can
  do these because max-agent has no route for them: remove a saved record
  (fetching the right number replaces a wrong one), search by anything other
  than the company's saved name, enrich several companies in one call, refresh
  records on a schedule, or filter and page the events list (it returns the 100
  newest). max-agent's Pappers client can also read filed annual accounts and
  search BODACC notices and filed documents, with no route in front of them.
