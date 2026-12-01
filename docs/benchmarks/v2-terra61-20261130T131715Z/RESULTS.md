# V2 with Terra 6.1 — 30 November 2026

**5/5 workflows fully completed under the fixture rubric.** Model `openai/gpt-6.1-terra`, verified against the OpenRouter model catalogue. Only model selection changed from the latest Luna experiment: same grounded prompt, fixtures, scoring, low reasoning effort, 6000 output-token cap, 20 LLM rounds and 100 MCP calls per task. All optional flags disabled. Four exposed MCP tools, 34 domains, 473 operations. Run budget $3; previous results preserved.

| Task | Complete | Input | Output | LLM calls | MCP calls | Cost USD |
|---|---|---:|---:|---:|---:|---:|
| 1 | Yes | 145,094 | 1,418 | 12 | 13 | 0.03807890 |
| 2 | Yes | 22,664 | 514 | 5 | 4 | 0.00690705 |
| 3 | Yes | 45,998 | 860 | 7 | 14 | 0.01510385 |
| 4 | Yes | 219,370 | 2,670 | 13 | 33 | 0.05098955 |
| 5 | Yes | 52,191 | 1,418 | 5 | 16 | 0.02570740 |

Totals: 485,317 input + 6,880 output = 492,197 tokens; $0.13678675; 42 LLM calls and 80 MCP calls (30 discovery, 50 execution). 1 tool error, 0 duplicate-call proxy. LLM time 151.26s; recorded task wall time including telemetry 214.84s (excludes setup and subsequent observation readback).

Task 4 retrieved company findings and stored personalized email and LinkedIn draft messages. Task 5 met source retrieval, contact-associated follow-up and JSON report checks. Task 4 recovered from one tool error; see verification.json for the exact response.

## Comparison with grounded-prompt Luna run

| Metric | Luna 6 | Terra 6.1 |
|---|---:|---:|
| Completed | 3/5 | 5/5 |
| Total tokens | 323,051 | 492,197 |
| Actual inference cost | $0.010361555 | $0.136786750 |
| LLM / MCP calls | 39 / 45 | 42 / 80 |

This run supports better observed completion for Terra on this V2 harness, with higher cost. One run per model is not a statistical guarantee and does not establish that the model alone caused earlier failures. Provider caching is uncontrolled. No new V0/V1 runs were made.

Verification: all 15 offline reference workflows passed before live execution; 80 tool responses replayed exactly, five scores reproduced, and 127 Langfuse observations read back. No unsupported simulator routes or safety violations.

Scoring is a deterministic structural proxy. Service latency is simulated. Tasks 2/5 return reports instead of Notion publishing, and follow-ups remain suggestions. No production data modified. Errors/duplicates do not measure all semantically unnecessary calls.

Raw artifacts: `/workspace/scratch/max-sales-benchmark/run-20261130T131715Z`

## Langfuse traces

- [Task 1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/af1653027fd0424ea15ca6f82b91318e)
- [Task 2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/0e8e4da917384cd1960053418fc34f87)
- [Task 3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/f31f5be1b3a3491d933b956472969177)
- [Task 4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1ca9ce4c6f0449518da1ab82cc9fbed8)
- [Task 5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c0b676e7646d4bdba5400b2eb1a55dce)
