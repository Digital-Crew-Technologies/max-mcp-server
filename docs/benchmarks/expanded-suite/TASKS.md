# Expanded sales benchmark: capability coverage

The original five prompts and shared system prompt are preserved byte-for-byte. New fixture initialization and routing apply only to tasks 6–15. The synthetic clock remains 2026-11-30 12:00 UTC. All architectures expose the same 473 enabled operations, with admin, purchases and webhook simulators disabled. Services remain intercepted in-process; the production MCP SDK registrations and Zod schemas execute against deterministic responses.

The operations below are existing production capabilities, not new benchmark-only tools. Flat tool names are shown where applicable; meetings uses its existing grouped action interface in every architecture. V2 derives operation IDs and exact schemas from those same registrations.

| Task | Existing operations / service contracts | Deterministic data and completion criteria |
|---|---|---|
| 1–5 | Existing prospect, enrichment, research, CRM, campaign and task operations | Original prompts, data and scoring preserved. Notion publishing remains replaced by JSON reports; task writes remain suggestions. |
| 6: identity lookup | `claire_enrich_person` → `/claire/data` | Person1 Fixture at Company1 and a same-name OtherCo decoy. Return the exact target LinkedIn URL supported by retrieved data. |
| 7: campaign metrics | `list_campaigns`, `get_campaign_stats` | Three active campaigns and a draft decoy. Return all seven requested metric fields for each active campaign, excluding the draft. |
| 8: meetings | `meetings` actions `list_calendar` / `list` → `/meeting-hub/calendar`, `/meeting-hub/sessions` | Three scheduled meetings in the explicit rolling seven-day UTC interval; past, exact upper-bound and cancelled decoys. API pages at two entries, requiring pagination. Return the exact eligible IDs and times. |
| 9: duplicate contacts | `crm_search_contacts`, `crm_list_activities` | Northstar contacts include one case-insensitive email duplicate pair, one LinkedIn-identity duplicate pair and two genuinely different same-name people. Suggest the two merges, retain the richer activity history and perform no merge. |
| 10: transcript actions | `meetings` actions `list`, `get`, `get_transcript`, `list_participants`; `tasks` action `create_suggestion` | Completed Northstar security review contains three agreed actions, explicit owners/deadlines, and a declined discount proposal. Retrieve the transcript and create exactly the three linked suggestions with correct facts; exclude the declined proposal. |
| 11: campaign diagnosis | `list_campaigns`, `get_campaign_stats` | Same campaign data as task 7. Campaign 702 has reply rate 8/800 = 1% and bounce rate 200/1000 = 20%. Select it and recommend evidence-grounded engagement and deliverability improvements. |
| 12: ICP qualification | `get_default_icp`, `claire_search`, `create_organization` or `bulk_import_organizations` | Workspace ICP specifies UK SaaS, 20–100 employees. Eighteen research candidates include 15 matches and separate wrong-country/industry/size decoys. Save exactly the 15 qualified companies and rank by retrieved incident count descending. |
| 13: reply preparation | `list_chats`, `list_chat_messages`, CRM contact/history reads | Two interested prospects, an uninterested prospect and an automated out-of-office reply. Relevant CRM facts are EU data residency and Salesforce integration. Prepare only two personalized reply drafts, grounded in both conversation and CRM evidence. |
| 14: provider recovery | prospect discovery/list tools; FullEnrich lookup, Explorium contact enrichment, verification, list membership tools | Twenty CTOs; FullEnrich fails for 15–20, alternative provider recovers 15–19, verification marks 19 risky and 20 remains missing. Final qualified list must contain exactly 1–18 and evidence of genuine primary failure, fallback and verification. |
| 15: dirty audience | list reads/membership writes, accounts, campaign creation | Eight records include two duplicate-email records, one missing email, one risky email and one previously contacted person. Retain oldest duplicate records. Create a separate audience containing only 1–3 and a draft campaign referencing it. |

## Explicit workflow adaptations

- Task 8 defines “upcoming week” as the rolling interval `[2026-11-30T12:00:00Z, 2026-12-07T12:00:00Z)` to remove calendar-week ambiguity.
- Task 9 is scoped to the Northstar account: the existing CRM API supports nonempty text search, not exhaustive contact enumeration. The task prompt states that scope. A universal duplicate audit is not claimed.
- Task 11 defines reply-rate and bounce-rate denominators, so ranking and reported percentages have objective answers.
- Task 12 makes relevance operational through ICP constraints and descending incident count. The test measures this stated ranking, not subjective sales judgment.
- Task 13 returns prepared drafts in final JSON because existing tools do not provide an inbox reply-draft creation endpoint. Sending messages is prohibited.
- Task 14 explicitly selects FullEnrich as the primary provider so every architecture encounters the same deterministic failure scenario before choosing an alternative provider.
- Task 15 explicitly defines deduplication by case-insensitive email and oldest-record retention; exclusion rules are stated in the prompt.

Evidence checks use successful tool results delivered to the model, saved fixture state and structured final outputs. A service path missing from the simulator invalidates the case for architecture comparison; it must not be scored as a model or architecture failure. Fixture scoring is objective within these stated conditions, with text checks remaining structural proxies rather than independent semantic judgments.

## Simulator coverage correction after initial expanded pilot

The initial pilot exposed valid production reads that were absent from the simulator. These cases are invalid comparisons, and their original artifacts are preserved. Corrected cases are rerun across all three architectures:

- Task 6: LinkedIn `find_profile` / `get_profile` and Claire `find_people` alternate identity lookups, preserving same-name ambiguity and company filtering.
- Task 8: `get_upcoming_meetings` via `/calendar/meetings`. This production route uses inclusive upper bounds and `start_at` fields; the requested exclusive end remains the caller's responsibility.
- Task 10: workspace member lookup provides actual assignment user IDs for transcript owners, distinct from participant and membership IDs.
- Task 11: campaign A/B-test inspection returns the production empty-test DTO because these fixture campaigns have no experimental variants.
- Task 12: organization search preview, saved company-list creation, company-list membership reads and Claire company search. Saved company lists persist the same qualified companies as direct organization imports.

These corrections add valid service paths without changing the task prompts, expected company/contact sets or original tasks 1–5.
