# V3 Code Mode live benchmark

Terra6.1 with same15tasks/shared prompt/fixtures and optional flags disabled. V3 uses discovery plus sandboxed JavaScript, with original Zod validation and operation handlers. See ARCHITECTURE.md for isolation and limits.

| Metric | V0 | V1 | V2 | V3 |
|---|---:|---:|---:|---:|
| Valid completed tasks | 15/15 | 15/15 | 15/15 | 13/15 |
| LLM calls | 54 | 56 | 99 | 105 |
| Outer MCP calls | 87 | 84 | 149 | 113 |
| Discovery calls | 0 | 0 | 62 | 65 |
| Underlying operations | 87 | 84 | 87 | 121 |
| Code executions | — | — | — | 48 |
| Total tokens | 5,908,407 | 4,804,857 | 963,058 | 1,128,864 |
| Inference USD | $0.535968 | $0.452615 | $0.259586 | $0.327992 |
| Recorded wall seconds incl telemetry | 451.6 | 382.0 | 484.5 | 553.0 |

V3 tokens: 1,118,022 input, 10,842 output. Outer tool errors 2; underlying operation errors 4. Underlying calls are additional to model-issued outer calls and are traced separately. Discovery/schema tokens and returned code summaries contribute to model input; internal data remains in nested tool traces.

## Task outcomes

| Task | Valid | Complete | LLM | Discovery | Code | Underlying operations |
|---|---|---|---:|---:|---:|---:|
| 1 | True | True | 12 | 7 | 6 | 10 |
| 2 | True | True | 5 | 2 | 2 | 2 |
| 3 | True | True | 7 | 3 | 3 | 11 |
| 4 | True | True | 9 | 11 | 5 | 31 |
| 5 | True | True | 5 | 5 | 2 | 10 |
| 6 | True | True | 6 | 6 | 1 | 1 |
| 7 | True | True | 5 | 3 | 1 | 1 |
| 8 | True | True | 5 | 3 | 1 | 1 |
| 9 | True | True | 5 | 2 | 2 | 5 |
| 10 | True | True | 8 | 5 | 3 | 9 |
| 11 | False | True | 7 | 2 | 4 | 9 |
| 12 | True | True | 6 | 3 | 3 | 4 |
| 13 | True | True | 6 | 4 | 2 | 7 |
| 14 | True | True | 10 | 5 | 7 | 11 |
| 15 | False | True | 9 | 4 | 6 | 9 |

## Verification and limits

60/60 offline reference cases and one code-native recovery workflow passed before live execution.83 automated tests passed. All 354 expected Langfuse observations read back, including every underlying operation.

V0–V2 numbers come from the prior corrected composite comparison; V3 is a new batch with added runtime/interface instructions. Shared tasks/fixtures/scoring retained. Single runs, uncontrolled caching and different concurrency/provider load do not establish statistical latency or cost causation. Scores are structural fixture proxies. All services are synthetic; source-task adaptations from TASKS.md remain in force. No production deployment or writes.

Raw artifacts: `/workspace/scratch/max-sales-benchmark/run-20261130T145631121545Z-b3ec35aa`

## Traces

- [Task 1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/55b55be5b8d049ffaf94476fcba5e57c)
- [Task 2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2bb707c79a69481085ce0a58e7423ea2)
- [Task 3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a0ba85c62afd472b8c86709dd3a87df1)
- [Task 4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/0b2f06fd81f440ac8271b5330c50aeb3)
- [Task 5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b7fa72c981d14076b4755c165c8715d1)
- [Task 6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/cb02f617f5024462868b2b0600455bdd)
- [Task 7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/22aac3e6d289454cb966c3ec19bad99a)
- [Task 8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a0ce945dd4b94baa93e333f70b9494fa)
- [Task 9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/fefabfea61af4194a2d04a426f5da381)
- [Task 10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/421769f9e29d4de4bc56440cd3a588d3)
- [Task 11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/45cf01e249df4fe59e30206755af3476)
- [Task 12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/8fc6f4fd4c284ca695bfb72a2aab826f)
- [Task 13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/8db32dd477314352a67208a5a22c177f)
- [Task 14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7912b1ba42fc490290509a9ea99ce776)
- [Task 15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/6b5e05f47ce84feaa2cf2d72854c3fb2)
