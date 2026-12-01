# V2 grounded-prompt test — 30 November 2026

All five V2 workflows rerun with the new shared grounding rules and V2 discovery instructions. Model: `openai/gpt-6-luna` via OpenRouter, unchanged settings and fixtures. All three optional-tool flags disabled. Four exposed tools, 34 domains, 473 operations. Prior results preserved.

**Full completion: 3/5 (60%).**

| Task | Complete | Rubric score | Input | Output | LLM calls | MCP calls | Cost USD |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | True | 100.0% | 29,984 | 297 | 5 | 4 | 0.00162361 |
| 2 | True | 100.0% | 17,436 | 313 | 4 | 4 | 0.00062726 |
| 3 | True | 100.0% | 50,374 | 876 | 8 | 11 | 0.00171049 |
| 4 | False | 14.3% | 160,113 | 1,080 | 14 | 13 | 0.00393235 |
| 5 | False | 27.3% | 61,209 | 1,369 | 8 | 13 | 0.00246784 |

Totals: 319,116 input + 3,935 output = 323,051 tokens; $0.01036155; 39 LLM calls; 45 MCP calls (23 discovery, 22 execution); 1 tool errors; 0 duplicate-call proxy. LLM request time 114.51s; recorded task wall time including telemetry 164.45s (excludes setup and subsequent trace readback).

## Failure analysis

- Task 4 sourced and enriched a list, but did not create a campaign. Its campaign-based rubric consequently reports target/enrichment checks false despite that intermediate work. It guessed `campaigns.configure_campaign`, causing a batched schema request (which also included organization retrieval) to fail. It recovered other schemas but never retrieved company findings or connected accounts. It stopped after queuing research and explicitly reported incomplete work. No unsupported simulator path was encountered.
- Task 5 created five suggestions and identified the same five target deals, but did not retrieve unibox conversations, did not associate suggestions with contacts, and returned Markdown instead of required JSON. Structured report checks do not imply all selected deals were wrong. Missing conversation data left its reasoning less complete.

## Comparison and verification

Previous V2 rerun: 3/5, 346,801 tokens, $0.012210345, 43 LLM calls, 56 MCP calls, 3 tool errors. This revised prompt did not improve full completion in this single rerun. Tasks 4/5 had lower rubric scores; fewer validation errors do not imply better workflow completion. Do not attribute changes causally to the prompt based on one stochastic run. Old V0/V1 results used the previous prompt.

Verified 89 Langfuse observations; exactly replayed all 45 tool responses and reproduced all five scores. Frozen source fingerprint matched throughout. No production writes, unsupported simulator routes or safety violations.

Fixture scoring is a structural proxy, not independent semantic assessment. Backend latency is simulated, caching uncontrolled, and duplicate/error counts do not identify all unnecessary calls. Notion publication remains replaced by a report; follow-ups remain suggestions.

Raw artifacts: `/workspace/scratch/max-sales-benchmark/run-20261130T130328Z`

## Traces

- [Task 1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/0c9ac84346824d6fba6906e7018bfc4f)
- [Task 2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/74c9dae0526f441c8e352c721715b829)
- [Task 3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/80f415de5b384cc8b11b9830df230285)
- [Task 4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7e8dbb959ca84ed2aa217c1bd09e7fa1)
- [Task 5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/bfe32b2aa1c64d799c7c9eb65ba154b2)
