# Max audit benchmark: status

How the benchmark works and how to run it: [`benchmark/README.md`](../../../benchmark/README.md).

## What has been run

| Run | Status |
| --- | --- |
| Scripted oracle, `full` catalog, 506 tasks | **506 of 506 pass** ([`ORACLE.md`](ORACLE.md), [`oracle-results.json`](oracle-results.json)) |
| Deliberately wrong agents (5), `full` catalog | **None passes a task** it should fail ([`ORACLE.md`](ORACLE.md)) |
| Scripted oracle, `light` catalog | Pending: the light catalog (`claude/max-audit-light-catalog`) is not in this tree |
| Light model `openai/gpt-6-luna` (reasoning off) | **Not run** |
| Heavy model `anthropic/claude-sonnet-5.5` | **Not run** |

**No model run has happened.** The environment this benchmark was built in has no OpenRouter key: a minimal chat completion to `openrouter.ai` was refused with HTTP 401 ("User not found"). There are therefore no measured pass rates, token counts or costs for any model, and the three acceptance gates are unverified.

To produce the results, with a key in `OPENROUTER_API_KEY` (or in an environment whose proxy injects one):

```bash
pnpm bench:run --max-spend 5 --sample 40 --seed 1 --name sample-40     # seeded sample first
pnpm bench:run --max-spend 60 --name full-matrix                       # then the full matrix
```

Copy `benchmark/runs/<name>/` to `docs/benchmarks/max-audit/runs/<name>/` to publish a run. The spend ceilings above are starting points, not measurements: at about 95,000 tokens of tool definitions per step on the `full` catalog, the cost of a run is dominated by the catalog and depends on the model's input price.

## Acceptance gates

| Gate | Target | Status |
| --- | --- | --- |
| Light model, light catalog, light-tier tasks | pass rate ≥ 80% | not run (light catalog pending, no model key) |
| Heavy model, all tasks | pass rate ≥ 95% | not run (no model key) |
| Mean prompt tokens per step, light catalog | ≤ 4,000 | not run (light catalog pending, no model key) |

## The task set

506 tasks: 410 in the `light` tier (81%) and 96 in the `heavy` tier. Counts by dimension, domain, language and template are in [`TASKS.md`](TASKS.md); every task's prompt and checks are in [`tasks.jsonl`](tasks.jsonl).

## What building the benchmark already shows about the server

These come from writing a correct, efficient solution for each task against the real tool definitions. They are observations about the catalog, not model results; a model run will rank them.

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
