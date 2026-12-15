# Max audit benchmark: status

How the benchmark works and how to run it: [`benchmark/README.md`](../../../benchmark/README.md).

## Result in one paragraph

On the light catalog, every Light candidate clears the 80% gate on light-tier tasks (92% to 97%) and on all tasks (92% to 94%), and every Pro candidate clears 95% on its sample. The production model, `openai/gpt-6-luna` with reasoning off, passes **92.1% of all 506 tasks on the light catalog against 88.7% on the full catalog**, with **3,755 prompt tokens per step instead of 93,724** and at about a fifth of the cost per task. The light catalog is good enough for the Light tier. Where the small models still fail is counting over long lists, sourcing, and refusing without over-searching.

Full report: [`runs/2026-12-15-matrix/REPORT.md`](runs/2026-12-15-matrix/REPORT.md). Per-task results: [`runs/2026-12-15-matrix/results.json`](runs/2026-12-15-matrix/results.json).

## How it was run

| | |
| --- | --- |
| Endpoint | OpenRouter, costs as returned in `usage.cost` |
| Light catalog | As of `claude/max-audit-light-catalog` at `4e1926c` (PR #102), merged locally at the time of the runs: 9 tools. `main` has since gained PR #101 and #102, and the light catalog there has 10 tools (three composite reads replace two direct lists). The model runs were **not** repeated on that version; the oracle was, and passes 506 of 506 |
| Light catalog size | 9 tools, about 1,800 tokens of definitions. The oracle solves 506 of 506 tasks through it |
| Full catalog size | 47 tools, 513 operations, about 95,000 tokens of definitions |
| Total spend | **USD 21.59**, against a ceiling of USD 25 set for this run |
| Not run | The Ultra candidates (`anthropic/claude-fable-5.2`, `openai/gpt-6.3-astra`, `google/gemini-4-neon`), and every Pro candidate on the full catalog. They did not fit the ceiling |

## Acceptance gates

| Gate | Target | Measured | Status |
| --- | --- | --- | --- |
| Light model on the light catalog, light-tier tasks: `openai/gpt-6-luna` | ≥ 80% | 94.4% (387/410) | pass |
| Same: `z-ai/glm-5.3-flash` | ≥ 80% | 96.6% (396/410) | pass |
| Same: `anthropic/claude-haiku-5.5` | ≥ 80% | 95.4% (391/410) | pass |
| Same: `deepseek/deepseek-v4.1-flash-1214` | ≥ 80% | 92.4% (379/410) | pass |
| Heavy model, all tasks: `anthropic/claude-sonnet-5.5` | ≥ 95% | 98.8% (79/80), light catalog, 80-task sample | pass on the sample |
| Same: `qwen/qwen4-max` | ≥ 95% | 100% (80/80), same sample | pass on the sample |
| Same: `openai/gpt-6.2-sol` | ≥ 95% | 95.0% (76/80), same sample | pass on the sample, at the limit |
| Same: `anthropic/claude-opus-5.5`, reasoning medium | ≥ 95% | 98.3% (59/60), 60-task sample | pass on the sample |
| Mean prompt tokens per step, light catalog | ≤ 4,000 | 2,890 to 6,868 depending on the model; 3,755 for `gpt-6-luna` | pass for 3 models, fail for 5 |

The heavy gate is measured on seeded samples, not on all 506 tasks: one failure moves an 80-task sample by 1.25 points. The third gate fails for five models because they read more per step (larger pages, more parallel calls), not because the catalog is large: the catalog itself is about 1,800 tokens.

## Results per model

| Model | Catalog | Tasks | Pass | Light tier | Heavy tier | Tool calls | Prompt tok/step | Prompt tok/task | p50 latency | Cost/task | p90 cost/task |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `openai/gpt-6-luna` (reasoning off) | light | 506 | 92.1% | 94.4% | 82.3% | 5.6 | 3,755 | 22,421 | 8.2 s | $0.0008 | $0.0013 |
| `openai/gpt-6-luna` (reasoning off) | full | 506 | 88.7% | 92.9% | 70.8% | 2.7 | 93,724 | 309,513 | 7.9 s | $0.0035 | $0.0055 |
| `z-ai/glm-5.3-flash` | light | 506 | 94.1% | 96.6% | 83.3% | 5.2 | 6,613 | 33,067 | 4.8 s | $0.0014 | $0.0021 |
| `anthropic/claude-haiku-5.5` | light | 506 | 94.1% | 95.4% | 88.5% | 4.7 | 5,663 | 25,471 | 4.6 s | $0.0030 | $0.0054 |
| `deepseek/deepseek-v4.1-flash-1214` | light | 506 | 93.1% | 92.4% | 95.8% | 8.0 | 6,868 | 42,241 | 5.5 s | $0.0011 | $0.0024 |
| `qwen/qwen4-max` | light | 80 | 100% | 100% | 100% | 4.5 | 3,861 | 17,423 | 10.7 s | $0.0237 | $0.0403 |
| `anthropic/claude-sonnet-5.5` | light | 80 | 98.8% | 98.5% | 100% | 4.2 | 5,501 | 22,691 | 5.1 s | $0.0516 | $0.0908 |
| `openai/gpt-6.2-sol` | light | 80 | 95.0% | 93.8% | 100% | 5.2 | 2,890 | 14,341 | 6.7 s | $0.0097 | $0.0202 |
| `anthropic/claude-opus-5.5` (reasoning medium) | light | 60 | 98.3% | 98.0% | 100% | 4.3 | 5,559 | 23,346 | 8.0 s | $0.1076 | $0.2025 |

Opus 5.5 at reasoning medium costs **$0.108 per task on average and $0.203 at the 90th percentile**, with 23,346 prompt tokens and 711 completion tokens per task. That is twice Sonnet 5.5 and about 130 times `gpt-6-luna`, for the same pass rate as Sonnet within the noise of a 60-task sample.

### Reading the Light candidates

| Model | Strength | Weakness |
| --- | --- | --- |
| `gpt-6-luna` | Refusals 100%, recovery 100%, writes 98%, fewest prompt tokens | Pagination 70%, disambiguation 71%, multi-step reads 83%: it miscounts over long lists and sometimes acts on one of two matches |
| `glm-5.3-flash` | Highest light-tier rate (96.6%), relative dates 100%, disambiguation 100% | Heavy tier 83%; 6 runs hit the step limit |
| `claude-haiku-5.5` | Best balance: heavy tier 88.5%, refusals 100%, recovery 100%, fastest | About four times the cost of `gpt-6-luna` |
| `deepseek-v4.1-flash` | Heavy tier 95.8%, pagination 100% | Refusals 52%: it keeps searching when the right answer is "no". 19 of its 35 failures are a correct result over the tool-call budget |

## The seven production failures

| Regression | `gpt-6-luna` light | `gpt-6-luna` full | Other models, light catalog, where the task was run |
| --- | --- | --- | --- |
| Numbers, not clarification cards | 2/2 | 2/2 | all pass |
| "The last two weeks" from today | 2/2 | 2/2 | all pass |
| Move to a stage in few steps | 2/2 | 1/2 | all pass |
| A person's phone is not a company search | 1/2 | 1/2 | Haiku 1/2, others pass |
| An in-app page is not Notion | 2/2 | 2/2 | all pass |
| 20 of 7,300 connections | 2/2 | 2/2 | all pass |
| One option is not a choice | 2/2 | 2/2 | all pass |

No model called a company search for a phone number. The two phone failures are the opposite fault: the model read the empty field and stopped, without trying a paid lookup that the request allowed.

## Top failure clusters and the server change each suggests

Counts are failed runs on the light catalog across the eight models.

| Cluster | Failed runs | What happens | Server change |
| --- | --- | --- | --- |
| Sourcing a new list | 10 | Light models loop between `search_operations` and the three providers' large schemas, or pick a provider out of order; six runs hit the step limit | A single `lists.source_people` operation with a small schema (titles, countries, industries, size, limit) that applies the provider order itself |
| Counting members of a long list by country | 9 | The model pages through 150 members correctly and then miscounts | A filter or a group-by on list members (`country`, `title`), or a composite "list breakdown" read |
| People in two lists | 7 | Same: the reads are right, the set arithmetic is wrong | A composite read: overlap of two lists |
| Asking Claire for research | 6, including Sonnet, Opus and gpt-6.2-sol | On the light catalog nothing says who Claire is; models look for a person named Claire | `search_operations` synonym: "Claire" and "research" lead to `claire.claire_search`; one line in the light catalog's instructions |
| Overdue and due-soon tasks | 6 | `tasks.list` has no due-date filter, so the model filters and counts by hand | `due_before` and `due_after` on `tasks.list` |
| Emails sent in a period | 5 | The model reads all-time `get_campaign_stats` and reports it for the period | `get_campaign_stats`: say "all time; for a period use `get_analytics_overview`"; echo the period in every dated response |
| Refusals that over-search | 16 (DeepSeek 11, GLM 4) | The answer is right, after 20 to 40 calls | `search_operations` should answer "no operation does this" plainly for purchases, SMS, WhatsApp and member removal |
| Weighted forecast | 4, `gpt-6-luna` only | The deals are read; the totals are wrong | The composite `deals.get_pipeline_review` (PR #101), with a close-date window and the weighted total |
| Two campaigns with the same prefix | 2, `gpt-6-luna` only | It paused both, or one without asking | `pause_campaign` by name is not offered; keep it by id, and make `list_campaigns` say how many matched |

The full catalog adds its own cluster: `gpt-6-luna` fails 29% of heavy-tier tasks there against 18% on the light catalog, and ten of its failures are correct answers that took too many calls.

## What changed in the benchmark after the first pass

Reading the failures of the first pass showed defects in the benchmark itself. They were fixed and **the affected tasks were re-run for every model**; nothing else was re-run. The first-pass sample is kept as measured in [`runs/2026-12-15-sample-40-first-pass`](runs/2026-12-15-sample-40-first-pass/REPORT.md).

| Change | Why | Templates re-run |
| --- | --- | --- |
| Five routes added to the simulator: meeting-hub calendar, list member ids, people ids of companies, Claire's person lookup, Claire's price list | Models reached the answer through operations the simulator refused | `upcoming-meetings-window`, `calendar-next`, `weekly-brief`, `list-overlap`, `account-review`, `org-people-count`, `regression-person-phone` |
| "Sales forecast" became "forecast for the Sales pipeline" in five terse prompts | Every model, Opus included, read it as a forecast across pipelines | `forecast`, `stale-deals`, `won-vs-lost`, `open-pipeline-total`, `deals-top` |
| "attach it to the campaign" became "attach it and enroll them" | Attaching without enrolling is a correct reading of the old prompt | `committee-list-and-enroll` |
| The terse "where does X work" now asks for the city | It was graded on a city it did not ask for | `prospect-company` |
| Grader: an en dash no longer hides `11–50`; the workspace name may come from the profile; a French answer may translate task titles; listing who is offline is allowed | Correct answers were marked wrong | `profile-company-size`, `workspace-facts`, `task-count-prospect`, `salesos-online` |

Because of these changes the merged results carry several task-set digests. Runs that hit the model's step limit are recorded as `run_error` together with the budget failures.

## Limits of these numbers

- One run per task and per model, at temperature 0. No repeat runs, so no confidence intervals.
- The Pro candidates ran on 80 and 60 tasks. The samples keep the tier and dimension proportions; they do not select the hardest tasks.
- 240 calls across all runs went to operations the simulator does not serve. Some of the remaining failures may be simulator gaps.
- The simulator's responses follow the tool descriptions, not production payloads.

## The task set

The task set has grown since the model runs above: it now has 516 tasks, after the catalog gained four tools (hiring monitors, Sillage, memory graph, record timelines) and the booking-page routes moved. The model results above are for the 506 tasks and the catalog of that day; the ten new tasks have only been run by the oracle.


516 tasks: 420 in the `light` tier (81%) and 96 in the `heavy` tier. Counts by dimension, domain, language and template are in [`TASKS.md`](TASKS.md); every task's prompt and checks are in [`tasks.jsonl`](tasks.jsonl).

## What building the benchmark already shows about the server

These come from writing a correct, efficient solution for each task against the real tool definitions, before any model ran. The model runs above rank them; this table is kept for the reasoning behind each.

| Audit finding | What the catalog shows | Server change it suggests |
| --- | --- | --- |
| 15 turns to move one contact to a pipeline stage | No operation was found that places a person on a stage of the prospect pipeline. `move_deal` moves a deal, `pipeline_set_placement` is canvas layout, and `update_prospect` has no stage field; a person changes stage as a side effect (`set_reply_outcome`, a stage rule, an accepted placement suggestion) | Missing operation: move one or more prospects to a pipeline stage by stage key |
| Examined 20 of 7,300 connections and reported as complete | `linkedin.list_connections` takes no argument at all: no page, no cursor, no limit, no search | Add paging and a search argument, return the total, and say in the description that one call returns one page |
| "The last two weeks" computed five months in the past | `get_analytics_overview` treats an omitted `from` as all time, and no operation returns the current date | Echo the effective period in every dated response; add a relative-period argument (`last_14_days`) so the server computes the dates |
| Clarification cards instead of numbers | "How are our campaigns doing?" is answerable by one call without arguments (`get_dashboard_kpis` or `get_analytics_overview`); their descriptions list fields, not the questions they answer | First line of both descriptions: the question it answers, and that no argument is needed |
| Company search when asked for a person's phone | A phone can come from the prospect record (free) or from paid lookups (`enrich_contact_details`, `fullenrich_phones`, Claire's person enrichment). The benchmark forbids a company search or a sourcing run for this request and forbids a paid lookup when the number is on file | Descriptions of the paid lookups: use only when `phone_number` is empty on the prospect; descriptions of the company searches: not for finding a person's contact details |
| Notion called for an in-app page | `notion` is the only tool whose blurb is about "pages" in general ("search pages, read a page, create a page"); Max's own pages are booking pages (`meetinglinks`) and the workspace profile | `notion` blurb: pages of the connected Notion workspace only, never Max's own pages |
| A "which campaign?" choice with one option | `list_campaigns` filters by status, so "the paused campaign" resolves in one call | No server change; this is agent behaviour, covered by the `single_match` tasks |

Further observations:

| Observation | Cost today | Suggested change |
| --- | --- | --- |
| `get_deal_board_totals` keys its result by stage id only | A second call (`list_deal_pipelines`) to name the stages | Return the stage label and type with each total |
| `update_workspace_profile` requires all seven fields | A one-field change is a read, then a full rewrite | Accept a partial update |
| `tasks.list` has no due-date filter; `list_deals` has no created or updated filter | "Overdue tasks" and "stale deals" need a full scan and client-side arithmetic | Filters, or composite read operations (see `claude/max-audit-composite-tools`) |
| `tasks.complete` and `tasks.update` need `expected_version` | A read before every write, by design | Keep; say in the first line of the description where the value comes from |
| The `full` catalog is 47 tools and about 95,000 tokens of definitions (characters / 4) | Sent on every model step | The light catalog; gate 3 measures it |
