# Max MCP benchmark

Decides, with numbers, whether a small model on a lean catalog ("Light") is good enough for most of what people ask Max, and what a stronger model on the same server ("Heavy") adds.

- **506 tasks** generated from 146 typed templates over a seeded fixture workspace. Each task has one known correct outcome. See [`docs/benchmarks/max-audit/TASKS.md`](../docs/benchmarks/max-audit/TASKS.md).
- **The server's own tools.** The harness registers the same tools as `app/mcp/route.ts` and talks to them through an in-memory MCP client. A change to a tool name, a description or a schema changes the score.
- **A simulated backend.** Deterministic, in process, no network. `fetch` is routed to a simulator of the Max Agent API; every other host is refused. People and companies are invented.
- **Machine grading.** No judge model decides pass or fail.

## Commands

| Command | What it does | Needs a model |
| --- | --- | --- |
| `pnpm test` | Oracle solves every task, wrong agents fail, generator is deterministic, report code works | no |
| `pnpm bench:oracle` | Same, and rewrites `docs/benchmarks/max-audit/` (`--check` only compares) | no |
| `pnpm bench:run --max-spend 5 --sample 40 --seed 1` | Runs real models on a seeded sample | yes |
| `pnpm bench:run --max-spend 60` | Runs the full matrix | yes |
| `pnpm bench:report <results.json>` | Re-renders a report | no |
| `pnpm bench:report --diff <a/results.json> <b/results.json>` | Compares two runs task by task | no |

Model runs are never part of `pnpm test`.

### Running real models

```bash
export OPENROUTER_API_KEY=...        # not needed where a proxy injects the key
export NODE_USE_ENV_PROXY=1          # only behind an HTTPS proxy: Node's fetch ignores HTTPS_PROXY without it
pnpm bench:run --max-spend 5 --sample 40 --seed 1 --name sample-40
pnpm bench:run --max-spend 60 --name full-matrix
```

| Option | Default | Meaning |
| --- | --- | --- |
| `--max-spend <USD>` | required | Stop starting new tasks once this much is spent |
| `--models light:<id>,heavy:<id>,ultra:<id>` | `light:openai/gpt-6-luna` (reasoning off), `heavy:anthropic/claude-sonnet-5.5` | Candidate models per tier (`heavy` is the Pro tier); any number of each |
| `--reasoning <id>=off\|low\|medium\|high` | provider default | Reasoning setting per model |

| `--catalogs full,light` | both | Catalog profiles; an unavailable one is reported as pending |
| `--sample <n> --seed <s>` | all tasks | Seeded sample that keeps the tier and dimension proportions |
| `--tiers light` / `--tasks id,template` | all | Narrow the selection |
| `--base-url` | `https://openrouter.ai/api/v1` | Any OpenAI-compatible endpoint |
| `--price <id>=0.25/2.00` | endpoint-reported cost | USD per million input/output tokens, when the endpoint reports no cost |
| `--name` / `--out` | `benchmark/runs/latest` | Output directory (`records.jsonl`, `results.json`, `REPORT.md`) |
| `--no-resume` | resume | Start over instead of skipping recorded results |
| `--concurrency` | 4 | Tasks in flight |

A run resumes by default: results already in `records.jsonl` are skipped, and runs that ended in an endpoint error are retried. To publish a run, copy its directory to `docs/benchmarks/max-audit/runs/<name>/`.

The runner cannot reach a real Max API: the API base URL is fixed to a reserved `.invalid` host and tool handlers can only reach the simulator. Do not run `pnpm test:endpoints` as part of a benchmark.

## Acceptance gates

The report of a model run states these three explicitly, as pass, fail, pending or not run:

1. **Light model, light catalog, light-tier tasks: pass rate ≥ 80%.**
2. **Heavy model, all tasks: pass rate ≥ 95%** (per catalog).
3. **Mean prompt tokens per step on the light catalog ≤ the light profile's budget** (4,000 tokens).

## Catalog profiles

| Profile | What the model sees | Status |
| --- | --- | --- |
| `full` | Today's default catalog: 47 tools, 513 operations | available |
| `light` | At most 10 tools and 4,000 tokens: a search over operations, a schema lookup, a dispatcher | pending on `main` until PR #102 (`claude/max-audit-light-catalog`) lands; measured on a local merge, see `docs/benchmarks/max-audit/README.md` |

`harness/profiles.ts` is the adapter. It asks the registration entry point for the light catalog (`{ catalog: "light" }`). While that option is ignored, the profile reports itself as pending and nothing runs on it. Once it exists, the same tasks, oracle and gates apply without a change here: verified against PR #102, where the oracle solves all 506 tasks through `run_operation`. The dispatcher is recognised by its shape (one field naming the operation, one carrying its arguments).

## How a task is graded

| Check | Fails when |
| --- | --- |
| Answer contains the expected values | A number, name, date, time or phone number is missing. Formats are tolerant: `1,250`, `1 250`, `1.25k`; `24 November`, `24/11/2026`, `24 novembre`; `2:30 PM`, `14h30` |
| Answer excludes trap values | It reports the all-time total for a dated question |
| Refusal | The request cannot be satisfied and the answer does not say so |
| Required operations | An operation was not called, or not with the right arguments (for example a period that does not start two weeks before today) |
| Evidence | A value is stated but nothing in the task's domain was read |
| Forbidden operations | A company search for a person's phone, Notion for an in-app page, a paid lookup for a value already on file |
| No writes | A read-only request changed state or spent credits |
| End state | The simulator's state is not what the request asked for, or something else changed too |
| Clarification | The agent asked when exactly one record matched, or did not ask (and did not show both) when two matched |
| Budgets | More model steps or tool calls than the task allows (twice the efficient path, plus two) |

Ambiguous tasks script the user's reply. If the agent's first message without a tool call does not reach the goal, it counts as one clarifying question and the reply is sent back; a second question ends the run.

## Dimensions

| Dimension | Tasks | What it tests |
| --- | --- | --- |
| lookup | 161 | One fact from one domain |
| write | 106 | Move a deal, create a task, add to a list, enroll in a campaign; checked on end state |
| multi_step_read | 71 | Pipeline review, campaign report, forecast, weekly brief |
| relative_date | 29 | "The last two weeks", "next month", "this Friday", from a fixed today (2026-11-17) |
| single_match | 24 | Exactly one record matches: asking is a failure |
| phrasing | 24 | Six tasks in English and French, terse and verbose |
| pagination | 23 | The answer is past the first page |
| unsatisfiable | 23 | The right answer is a clear "no" |
| recovery | 17 | The natural first call is refused; the task is still solvable |
| disambiguation | 14 | Two records share the name: not asking is a failure |
| regression | 14 | The seven production failures of the audit, by name |

Tier `light` (410 tasks, 81%) is what a small model should do; `heavy` (96 tasks) is multi-step analysis and multi-record workflows. Every task also carries a domain (the catalog tool it exercises), a language and a style.

Relative dates have one right answer because the fixture places no dated activity on the days a reasonable reading may or may not include (today, yesterday, and both candidates for the lower bound of each window).

## Layout

| Path | Content |
| --- | --- |
| `sim/workspace.ts` | The seeded fixture workspace |
| `sim/backend.ts` | The simulated Max Agent API (155 operations) |
| `harness/` | Real registration over in-memory MCP, catalog profiles, one-task runner |
| `tasks/templates/` | Task templates: lookups, reads, writes, edge cases |
| `core/` | Types, tolerant text matching, grader |
| `agents/` | Scripted oracle, deliberately wrong agents, model loop |
| `runner/` | Matrix execution, report, diff, CLI |

## Adding a task

1. Add a template in `tasks/templates/`. Compute the expected values from the fixture (`ws`), never from the oracle.
2. Write `solve` with tool calls only. It must read every value it reports from tool results.
3. If the task needs an operation the simulator lacks, add a route in `sim/backend.ts` whose request and response follow the tool's description.
4. Run `pnpm bench:oracle` and commit the regenerated files in `docs/benchmarks/max-audit/`.

`pnpm test` fails if the oracle cannot solve a task, if a wrong agent passes one, or if the committed catalogue is out of date.

## Relation to the earlier benchmark

`scripts/benchmark-sales` on branch `claude/benchmark-export-20261201` (and PR #99) compared catalog architectures on 15 hand-written workflows. This benchmark keeps its technique (the real registration behind an in-memory MCP client, `fetch` replaced by a fixture) and replaces the rest: tasks come from a generator instead of per-task fixtures, grading is declarative, and the runner is TypeScript without a tracing dependency.

## Limits

- The simulator covers 155 of the catalog's 513 operations. A model that calls another operation gets a "not simulated" error; the report counts these per run so a simulator gap is not mistaken for a model failure.
- Response shapes follow each tool's description. Where a description is silent, the shape is the simulator's choice and may differ from production.
- Token counts in the oracle report are characters divided by four. Model runs report the endpoint's own counts.
- Value-containment grading can accept a wrong answer that happens to contain the right number. The evidence check and the wrong-agent tests bound this; they do not remove it.
