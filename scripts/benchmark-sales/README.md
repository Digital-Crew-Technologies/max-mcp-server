# V0 / V1 / V2 / V3 / V3.1 sales benchmark

This harness uses the real MCP SDK and production tool registrations. V0 publishes
447 tools and V1 publishes 46; no tool filtering or max-agent client cap is applied.
Both expose 473 operations. The worker explicitly disables admin, purchase and
webhook-simulator tools. These simulator fixtures are independent of that last flag.

## Run

From the repository root:

```sh
python scripts/benchmark-sales/preflight.py
python scripts/benchmark-sales/run.py --live --budget 3
```

Optional `--task 1` runs that task in the selected architectures; `--tasks 6 7 8`
runs a subset. The default runs all 15 tasks in V0 and V1,
alternating architecture order between tasks. Live execution requires
`OPENROUTER_API_KEY`, `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, and
`LANGFUSE_BASE_URL` in the process environment. No production service credentials
are needed. Do not commit credentials. The runner does not load `.env` files.

`preflight.py` runs scripted reference workflows against actual MCP handlers in
all five architecture variants, verifies scoring, and writes a readiness marker. Changes to Python or
TypeScript harness files invalidate the marker. These are setup checks, not LLM
accuracy measurements. Artifacts are under `/workspace/scratch/max-sales-benchmark`.

## Isolation and comparability

Each task/architecture gets a fresh worker and identical synthetic state. The worker
removes inherited secret/token variables and replaces `fetch` permanently with a
fixture router: unknown hosts/routes are rejected, never forwarded. Python makes
the only external calls, to OpenRouter and the configured Langfuse instance.
The fixture's time is fixed to November 30, 2026. Company, contact, and pricing
records are synthetic and must not be interpreted as current market research.

All tool definitions are supplied on every inference request. The model is
`openai/gpt-6.1-terra` with OpenAI-only routing, no provider fallback, low reasoning,
and 6,000 output tokens per response. Each task has a limit of 20 LLM calls and
100 MCP calls. The spend limit is checked between requests, so one request can
exceed the remaining budget. Cache usage is recorded; cold/warm caching is not
controlled. The runner does not claim a statistically significant speedup from a
single paired run.

**Task adjustments:** tasks 2 and 5 return structured JSON reports instead of
publishing to Notion, because production MCP permanently disables Notion writes.
Tasks 3 and 5 create task suggestions, matching the production review requirement.
Neither production safeguard is bypassed.

The fixture supports the reference workflows, not every possible path through all
473 operations. Every tool remains visible. A model choosing an unsupported
simulator path makes that run `valid_for_comparison=false`; it must not be counted
as an architecture failure. Extend the simulator and rerun both architectures
before comparing affected tasks.

## Metrics and trace interpretation

Every LLM request and MCP invocation has an OTLP observation in Langfuse. Generation
observations contain the complete submitted definitions and provider usage/cost.
Tool spans include arguments, results, grouped action, and simulated HTTP requests.
The runner reads observations back after each run. Results include input/output,
total, reasoning, cache-read/write tokens, actual inference cost, LLM calls, MCP
calls, tool errors, and elapsed time. Wall time includes telemetry; LLM and tool
durations are also recorded separately. Service latency is simulated.

`incorrect_calls` means MCP validation/execution errors, not a complete semantic
assessment. `duplicate_call_proxy` counts identical successful requests/results,
excluding job polling. It is not proof a call was unnecessary. Fixture scoring
checks saved state and structured report fields; wording/personalization checks
are deterministic proxies, not an independent semantic accuracy judgment.
Inspect the individual checks and trace when interpreting partial scores.

## Local checks

```sh
./node_modules/.bin/vitest run scripts/benchmark-sales/fixtures.test.ts test/contract
./node_modules/.bin/tsc --noEmit
python -m py_compile scripts/benchmark-sales/run.py scripts/benchmark-sales/preflight.py
```

The live runner uses Python's proxy-aware standard-library HTTP client. V3 and
V3.1 additionally use the pinned QuickJS development dependency for code execution.

## V2: hierarchical discovery

V2 is implemented in the benchmark harness. `discovery.ts` derives **34 domains
and 473 operations** from the enabled production registrations: workspace profile
tools join `workspace`, list-specific meeting/task tools join their corresponding
domains, and the nine FullEnrich tools form `fullenrich`.

The model sees four MCP tools: `list_domains`, `list_operations`,
`get_operation_schema` (batched), and `execute_operation`. Short domain descriptions
are supplied upfront in the architecture-specific instructions. Operation lists
contain descriptions but no schemas. Requested schemas retain per-action required
fields and are kept in conversation history. Execution validates the original Zod
schema and delegates through the original grouped MCP handler, preserving its
authorization and business restrictions. No production server mode was changed.

```sh
python scripts/benchmark-sales/preflight.py
python scripts/benchmark-sales/run.py --live --architectures V2 --budget 1
```

Preflight checks all **45 task/architecture combinations**. Use
`--architectures V0 V1 V2` for a fresh three-way pilot. The same model, reasoning,
task prompts, fixtures, scoring and caps apply to all architectures. Only V2's
discovery instructions and tool exposure differ.

Metrics distinguish discovery calls from execution calls. Their sum is the total
model-issued MCP calls; the internal dispatch to an existing handler is not
counted twice. All schema-response tokens remain in subsequent model input, so
discovery overhead is included in provider usage and cost. Domain listings and
schemas have Langfuse tool spans just like execution calls.

## Research-response correction

Bulk enrichment mirrors production's HTTP 202 acknowledgement:
`{data: {accepted, skipped_missing_website}}`. Simulated background processing
completes immediately, but acknowledgement/status alone does not award research
credit. The model must retrieve company findings through organization reads or a
research tool. The worker records research evidence from the actual MCP response.
An internal completion flag, an empty result, or a campaign write echo cannot pass
that check. Personalization requires recipient-associated message text containing
the retrieved company signal; research hidden only in metadata does not count.

The corrected full comparison runs all 15 task/architecture combinations afresh.
Its manifest freezes the harness fingerprint; the runner refuses to mix revisions
mid-batch. Earlier results remain historical and must not be merged into this run.

## Grounded tool-use prompt revision

The shared V0/V1/V2 prompt now explicitly forbids invented operation names, fields,
enum values, resource IDs, factual data and success claims. Requested creative
content remains allowed when its factual claims are grounded in retrieved data.
Queued research must be retrieved before it is used. V2 additionally requires
operation IDs from discovery and schemas before execution. Zod validates operation
arguments before dispatch; it does not establish factual truth or enforce final
report JSON. This prompt revision changes the harness fingerprint; historical
results remain results of the previous prompt, not evidence for this revision.

The current runner uses Terra 6.1 for the requested V2 model comparison. Earlier
Luna results retain their original model in their manifests. Prompts, fixtures,
scoring, reasoning effort and call limits are unchanged for this comparison.

## Parallel architecture runs

After all 45 offline reference cases pass, separate processes may run concurrently:

```sh
python scripts/benchmark-sales/run.py --live --architectures V0 --budget 3
python scripts/benchmark-sales/run.py --live --architectures V1 --budget 3
python scripts/benchmark-sales/run.py --live --architectures V2 --budget 3
```

Each process gets a unique artifact directory and its own budget. Launch these in
separate terminals for parallel execution. The readiness marker must cover every
selected task/architecture pair with a successful reference run. Freeze the harness
before starting; changes invalidate the marker and stop a live batch. Concurrent
runs may contend for provider capacity and affect cache reuse; report their timing
and cache usage as observed, without attributing differences solely to architecture.
Tasks 1–5 retain their original prompts, fixtures and completion criteria.

## V3 Code Mode

`--architectures V3` exposes three discovery tools plus `execute_code`. Generated
JavaScript runs in QuickJS WASM with only `tools.call`, `print` and `console.log`
provided by the host. Each call uses original operation schemas/handlers. The
runner records code executions and underlying operation counts/errors separately,
and emits a Langfuse child span for every underlying operation. See
`docs/benchmarks/v3/ARCHITECTURE.md` for limits and scope.

Preflight now checks all 60 task/architecture combinations and a code-native
multi-step task14 recovery workflow. Use:

```sh
python scripts/benchmark-sales/preflight.py
python scripts/benchmark-sales/run.py --live --architectures V3 --budget 3
```

## V3.1: programmable search

`--architectures V3.1` exposes exactly `search` and `execute`. Both receive the
complete immutable operation catalogue inside their isolated JavaScript guest.
Search returns selected metadata/schemas and cannot invoke operations. Execute
uses the existing validated, serial operation broker. There is no tool-result
caching or persistent guest state. See `docs/benchmarks/v31/ARCHITECTURE.md`.

Current preflight covers all **75** task/variant combinations plus code-native
task 14 recovery checks for V3 and V3.1. Existing V3 artifacts remain historical.

```sh
python scripts/benchmark-sales/preflight.py
python scripts/benchmark-sales/run.py --live --architectures V3.1 --budget 3
```

New V3/V3.1 runs also record `underlying_duplicate_call_proxy`, comparing successful
nested operation arguments and results within each task, excluding job polling.
This adds measurement only; it does not suppress repeated calls.

## V3.2: bounded search and execution results

`--architectures V3.2` keeps two tools. `search` metadata mode runs model-generated
filtering and relevance sorting over short descriptions and IDs, returning eight
candidates by default with pagination/additional searches. Schemas mode returns
complete schemas only for selected candidate IDs (two per call,24KiB maximum).
`execute` processes intermediate results inside the existing serial sandbox and
bounds model-visible output to16KiB. See `docs/benchmarks/v32/ARCHITECTURE.md` for
limits, receipts, and shared simulator/scoring corrections.

Current preflight covers90 reference cases and three native code recovery checks.
Historical artifacts are preserved; final comparison uses fresh runs with the
same corrected fixtures and scoring across all six versions.

## Reasoning-effort comparison

The runner defaults to `--reasoning-effort low`. To test only the model reasoning
setting while preserving V3.2's interfaces, prompts, fixtures and limits:

```sh
python scripts/benchmark-sales/run.py --live --architectures V3.2 --reasoning-effort high --budget 3
```

Readiness must match the current harness. The effort is recorded in actual model
requests, Langfuse metadata, task results and manifests. High-effort trace names
have a `-high` suffix. Results are written to a fresh run directory; existing low
benchmarks are not overwritten. A round-limit run is not a completed task even
when its saved-state rubric passes.

## V2M: discovery as implemented in Max

`--architectures V2M` measures the hierarchical discovery Max ships behind
`MAX_TOOL_TIERING`, rather than the benchmark-only V2 interface. The worker
imports max-agent's own discovery module (`mcp-tool-tiering.ts`,
`mcp-tool-schema.ts`) from `MAX_AGENT_DIR` (default `../max-agent`) and
exposes Max's three tools: `request_tools`, `get_operation_schema` and
`invoke`, with Max's exact descriptions and instruction note. Exact schemas
come from the grouped tools' `_meta` (ADR-007). The model sees no preloaded
domains, which is Max's pure-discovery default.

Compare it with V1, which is what Max sends today (the grouped catalog):

```sh
MAX_AGENT_DIR=/path/to/max-agent python scripts/benchmark-sales/run.py --live --architectures V1 V2M --budget 3
```

Not measured: max-agent's chat handler around these tools (persona, write
approval cards, step prepayment). As for every architecture here, writes run
against the simulator, so outcomes are comparable.
