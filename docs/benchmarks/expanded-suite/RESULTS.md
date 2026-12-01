# Terra 6.1 expanded benchmark: 15 tasks × 3 architectures

Fresh runs using identical shared prompt, deterministic fixtures, scoring and low-reasoning model settings. All optional tools disabled. Original five task prompts and reference workflows preserved. V0/V1/V2 retain 447/46/4 exposed tools and 473 capabilities. Runs used parallel architecture processes; concurrency/cache/provider contention can affect timing.

| Metric | V0 | V1 | V2 |
|---|---:|---:|---:|
| Completed /15 | 15 | 15 | 15 |
| Valid /15 | 15 | 15 | 15 |
| Original five passed | 5 | 5 | 5 |
| New ten passed | 10 | 10 | 10 |
| LLM calls | 54 | 56 | 99 |
| MCP calls | 87 | 84 | 149 |
| Discovery calls | 0 | 0 | 62 |
| Execution calls | 87 | 84 | 87 |
| Tool errors | 2 | 2 | 1 |
| Duplicate-call proxy | 0 | 0 | 0 |
| input tokens | 5,899,096 | 4,795,348 | 950,968 |
| output tokens | 9,311 | 9,509 | 12,090 |
| total tokens | 5,908,407 | 4,804,857 | 963,058 |
| cached_input tokens | 5,737,014 | 4,657,561 | 824,583 |
| Actual inference USD | 0.535968 | 0.452615 | 0.259586 |
| LLM seconds | 347.427624 | 281.498651 | 354.409404 |
| Recorded wall seconds incl telemetry | 451.644673 | 381.979401 | 484.523753 |

## Task outcomes

| Task | V0 | V1 | V2 |
|---|---|---|---|
| 1 | PASS (4 LLM / 3 MCP) | PASS (4 LLM / 3 MCP) | PASS (4 LLM / 3 MCP) |
| 2 | PASS (2 LLM / 1 MCP) | PASS (2 LLM / 1 MCP) | PASS (4 LLM / 3 MCP) |
| 3 | PASS (4 LLM / 14 MCP) | PASS (4 LLM / 11 MCP) | PASS (7 LLM / 15 MCP) |
| 4 | PASS (5 LLM / 17 MCP) | PASS (5 LLM / 16 MCP) | PASS (16 LLM / 34 MCP) |
| 5 | PASS (3 LLM / 10 MCP) | PASS (3 LLM / 11 MCP) | PASS (5 LLM / 16 MCP) |
| 6 | PASS (2 LLM / 1 MCP) | PASS (2 LLM / 1 MCP) | PASS (6 LLM / 6 MCP) |
| 7 | PASS (2 LLM / 1 MCP) | PASS (2 LLM / 1 MCP) | PASS (4 LLM / 3 MCP) |
| 8 | PASS (2 LLM / 1 MCP) | PASS (3 LLM / 2 MCP) | PASS (5 LLM / 4 MCP) |
| 9 | PASS (2 LLM / 1 MCP) | PASS (2 LLM / 1 MCP) | PASS (4 LLM / 3 MCP) |
| 10 | PASS (4 LLM / 7 MCP) | PASS (4 LLM / 6 MCP) | PASS (8 LLM / 12 MCP) |
| 11 | PASS (3 LLM / 4 MCP) | PASS (3 LLM / 3 MCP) | PASS (5 LLM / 6 MCP) |
| 12 | PASS (4 LLM / 3 MCP) | PASS (4 LLM / 3 MCP) | PASS (6 LLM / 6 MCP) |
| 13 | PASS (3 LLM / 9 MCP) | PASS (3 LLM / 9 MCP) | PASS (5 LLM / 13 MCP) |
| 14 | PASS (8 LLM / 7 MCP) | PASS (8 LLM / 7 MCP) | PASS (11 LLM / 13 MCP) |
| 15 | PASS (6 LLM / 8 MCP) | PASS (7 LLM / 9 MCP) | PASS (9 LLM / 12 MCP) |

## Misses and traces

- [Task 1 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1786cc9211014d22afb6aaefa274d7e4)
- [Task 1 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7c8c62b6da2b4a4480fdb6db77cb201e)
- [Task 1 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/6db2641a4ede47a08b1008023cc949e2)
- [Task 2 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5e1e212b0e5e4189b58aa0676a0aa43b)
- [Task 2 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a0f8f1adff3842d38d7a12a45e64d68e)
- [Task 2 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5fd8488dac2b47c5841d4cff8f74afc7)
- [Task 3 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e0148a9c96fd4a9faf476ed1b6cffdee)
- [Task 3 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b1a587de893c4ddbb15093460d8628e8)
- [Task 3 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/bae5e12b2a98487eb3a40f3db82e1df2)
- [Task 4 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c9f3d592a969441881bd4811568e7813)
- [Task 4 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b0422b9ed91343c39ebdea8ed1fb0450)
- [Task 4 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5c068229607141cd856e8b3f176162eb)
- [Task 5 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/831f3812e9f941f4bc3f2f49d6de49cd)
- [Task 5 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c059f89e3f69462289b5b5f45034eec0)
- [Task 5 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/6d068ddacc674825911eeead1c1e8918)
- [Task 6 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/83469ede5ba941c7ac8cf12066ede7a6)
- [Task 6 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/914f5faacfcf46088aae6d31699a237f)
- [Task 6 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5f27e0bbf6d741bb903640f35e4e8ad2)
- [Task 7 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b6c9078df1284b83a3f583cb4b6721da)
- [Task 7 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a1132ac8bc5d4ef5a9681394e2e766e8)
- [Task 7 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/348d4779d25848b3a1f061d9e8b7d2e4)
- [Task 8 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/46a66ec0f1624fbf8bf6f014fb1da318)
- [Task 8 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/07320fd90479403a807b6442761123af)
- [Task 8 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/6537d780c08048d49597ef921f0512bf)
- [Task 9 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/21f863e9189f4a2f9005c2174ae3f656)
- [Task 9 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/65705dae026d47cd9410e6a6cf939dab)
- [Task 9 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/01c9a31037ce49da875cbc4fb820679d)
- [Task 10 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/821acc05883442ecb5ed342da4a795d3)
- [Task 10 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/48b34b7298de4d6194772a6ba6b05243)
- [Task 10 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/d728c7b95b714b918e9a9e3966adf426)
- [Task 11 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/536b287bf7fc41e88d9df810de1aa091)
- [Task 11 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/dcaf1667400c412e9f2b96d21b641eaa)
- [Task 11 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/d6640812ed944e0683d07c9756f5c11b)
- [Task 12 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/404474957b7f41b6bd5160fbb9f13257)
- [Task 12 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/340dc361ddc143a48002bb049632c5ca)
- [Task 12 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7167884988a24f0088fbf46a43bf48cc)
- [Task 13 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/39e37a124bf845c1ae571a573b8b6008)
- [Task 13 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/328b2abb835f4060b837b037669b0f9b)
- [Task 13 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c3530a1782ca4864ae9e374c684d2fbf)
- [Task 14 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/d7a549213e864720aeb1cb04f76cd02d)
- [Task 14 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/6c0a987cde30466bacd57c19f688d0c4)
- [Task 14 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5721bc5b20ad40778c41aa55a7c987f1)
- [Task 15 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/fd13bf21c21c42b2a7a2e3a1b3adf3e3)
- [Task 15 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/25df3127754249369ba8f193d98415e7)
- [Task 15 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/82200b6d547447e794efa0b5c98e93b4)

## Correction provenance and verification

45/45 offline reference cases passed before live execution and again after corrections. The first live batch exposed simulator gaps. Tasks 6,8,10,11,12 were rerun uniformly for all architectures after corrections; these rows replace the calibration rows. The 30 retained rows replayed exactly with unchanged scores under the corrected harness. This is a composite comparison across documented revisions, not one frozen full batch. Calibration runs and their costs remain separate in calibration-results.json. TypeScript and automated tests passed. All 574 expected Langfuse observations read back. No production services called. See TASKS.md for exact support and criteria.

Task 9 is scoped to Northstar contacts because exposed CRM search requires a query. Task13 prepares reply drafts in the final report because no inbox-create-draft tool exists. Tasks2/5 return reports instead of Notion publishing; task suggestions stay unapproved. Task14 injects provider failures as job results, which do not necessarily increment MCP tool-error counts.

Single runs with structural fixture rubrics are not statistical reliability estimates or independent semantic evaluations. Unsupported simulator routes invalidate comparison for affected cases. Cached usage is uncontrolled; costs are actual reported costs. Recorded wall time excludes setup and trace readback. Successful duplication and error proxies do not identify all unnecessary calls.
