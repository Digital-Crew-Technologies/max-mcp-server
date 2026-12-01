# Terra 6.1: V0, V1 and V2 comparison

All architectures completed all five workflows under the deterministic fixture rubric. Same `openai/gpt-6.1-terra`, updated shared grounding prompt, fixtures, scoring, low reasoning effort, 6000 output-token cap and call limits. All admin, purchase and webhook-simulator flags disabled; all expose 473 operations. Source fingerprints match exactly. V2 uses the previously completed Terra batch; V0/V1 were run subsequently.

| Metric | V0 flat | V1 grouped | V2 discovery |
|---|---:|---:|---:|
| Exposed tools | 447 | 46 | 4 |
| Fully completed | 5/5 | 5/5 | 5/5 |
| Input tokens | 2,060,840 | 1,527,236 | 485,317 |
| Output tokens | 5,037 | 4,837 | 6,880 |
| Total tokens | 2,065,877 | 1,532,073 | 492,197 |
| Cached input tokens | 1,934,780 | 1,425,210 | 420,190 |
| LLM calls | 19 | 18 | 42 |
| MCP calls | 42 | 41 | 80 |
| Discovery calls | 0 | 0 | 30 |
| Execution calls | 42 | 41 | 50 |
| Tool errors | 1 | 1 | 1 |
| Duplicate-call proxy | 0 | 0 | 0 |
| Actual cost USD | $0.27948475 | $0.22296450 | $0.13678675 |
| LLM request seconds | 107.29 | 115.40 | 151.26 |
| Recorded wall seconds incl telemetry | 152.43 | 154.47 | 214.84 |

## Interpretation

- V1 vs V0: 25.8% fewer total tokens and 20.2% lower observed inference cost.
- V2 vs V0: 76.2% fewer total tokens and 51.1% lower observed inference cost.
- V2 vs V1: 67.9% fewer total tokens and 38.7% lower observed inference cost.

V2 reduced catalogue-related token consumption while requiring more model-issued discovery calls. All three attained the same full-completion score in these samples. Cost depends on provider caching; latency includes changing provider response time and simulated service latency. These single runs do not establish statistical significance or a universal architecture winner.

## Per-task results

| Task | V0 calls LLM/MCP | V1 calls LLM/MCP | V2 calls LLM/MCP |
|---|---:|---:|---:|
| 1 | 4/3 | 4/3 | 12/13 |
| 2 | 2/1 | 2/1 | 5/4 |
| 3 | 4/11 | 4/11 | 7/14 |
| 4 | 6/17 | 5/16 | 13/33 |
| 5 | 3/10 | 3/10 | 5/16 |

## Verification and limits

All 257 expected Langfuse observations were read back. All new V0/V1 tool responses replayed exactly and scores reproduced; the V2 batch was independently replayed and verified in its saved report. No unsupported simulator routes or safety violations occurred. Prior results remain intact.

Accuracy is a deterministic structural proxy, not independent semantic judgment. Tool errors and duplicate-call proxies do not identify every unnecessary call. Notion publishing is replaced by structured reports; follow-ups remain suggestions. No production data was changed. Recorded wall time excludes setup and subsequent trace readback.

## Traces

- [Task 1 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/508a7f90bb784608bacd120d0a51d651)
- [Task 1 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7b174890899f4d3384e0f5095f004672)
- [Task 1 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/af1653027fd0424ea15ca6f82b91318e)
- [Task 2 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/3511bd436bf94cb2a72fdb2f47a714c3)
- [Task 2 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/d87ecdb616794e27aa13cf4a118acc91)
- [Task 2 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/0e8e4da917384cd1960053418fc34f87)
- [Task 3 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/77f960bb32204c62a66f22c9d0371869)
- [Task 3 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/eff424847f2b4c6299755b577157f59f)
- [Task 3 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/f31f5be1b3a3491d933b956472969177)
- [Task 4 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/fec9fe5d0991457c9391c6b90a8f4ba5)
- [Task 4 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/d494a8d1ccf44479a62a80018558b0c5)
- [Task 4 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1ca9ce4c6f0449518da1ab82cc9fbed8)
- [Task 5 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1b5d2799b62c4be684671a81f5c62f46)
- [Task 5 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/556c3edfda7949e49870cafe46a84e23)
- [Task 5 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c0b676e7646d4bdba5400b2eb1a55dce)
