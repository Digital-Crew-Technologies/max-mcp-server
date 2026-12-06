# Endpoint coverage: max-agent API → MCP tools

Last verified against max-agent `main` on 2026-09-29; the 2026-12-06 additions
below were verified against max-agent `main` at `2b930325` on 2026-12-06.

This is the current answer to "which max-agent endpoints can an MCP client
reach, and which ones are left out on purpose". It replaces
[`ENDPOINT_CHECKLIST.md`](ENDPOINT_CHECKLIST.md), a snapshot from the 64-tool era.
The machine-generated list of every tool is [`tools.json`](tools.json).

**Counts:** 499 tools carrying 525 operations with every flag on; 513 operations
with the flags off. By default they are published as 47 tools (see
[ADR-006](adr/006-grouped-by-default-and-client-cap.md)).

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
| webhooks/outbound/* | `requireWorkspaceAdmin` without `allowApiKey`, so every API key gets 403 (the `webhooks:*` scopes do not help) |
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

## One key, one workspace

A Max API key is bound to a single workspace, and max-agent refuses
`X-Workspace-Id` from API keys. No tool can therefore act in another
workspace. `get_current_workspace` tells the model which workspace it is
connected to, so it can say so instead of guessing. To move a prospect list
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

- **Key-capable endpoints with no tool yet.** These accept an API key but are
  not wrapped: organizations/ids · organizations/search/linkedin/create-list ·
  prospect-lists/getleads/count, /preview, /linkedin/search-accounts,
  /linkedin/connections/create-list · enrichment/organization/{id}/review ·
  meeting-hub/sessions/{id}/chapters/{index} (legacy-workspace
  sessions only). Not yet checked for API-key support: mailpool domain
  management (DNS, renewals, transfers, mailbox profile), integrations/*/status,
  api-integrations/*, csv-imports/*, onboarding/*, max-settings/voice,
  workspace-ai-models, workspace-ai-usage and the remaining workspace reads.
- **Legal registry (Pappers): what the API itself does not offer.** No tool can
  do these because max-agent has no route for them: remove a saved record
  (fetching the right number replaces a wrong one), search by anything other
  than the company's saved name, enrich several companies in one call, refresh
  records on a schedule, or filter and page the events list (it returns the 100
  newest). max-agent's Pappers client can also read filed annual accounts and
  search BODACC notices and filed documents, with no route in front of them.
