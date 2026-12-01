# Terra 6.1 expanded benchmark: 15 tasks × 3 architectures

Fresh runs using identical shared prompt, deterministic fixtures, scoring and low-reasoning model settings. All optional tools disabled. Original five task prompts and reference workflows preserved. V0/V1/V2 retain 447/46/4 exposed tools and 473 capabilities. Runs used parallel architecture processes; concurrency/cache/provider contention can affect timing.

| Metric | V0 | V1 | V2 |
|---|---:|---:|---:|
| Completed /15 | 14 | 12 | 13 |
| Valid /15 | 11 | 12 | 10 |
| Original five passed | 5 | 5 | 5 |
| New ten passed | 9 | 7 | 8 |
| LLM calls | 60 | 60 | 109 |
| MCP calls | 94 | 88 | 158 |
| Discovery calls | 0 | 0 | 68 |
| Execution calls | 94 | 88 | 90 |
| Tool errors | 7 | 8 | 7 |
| Duplicate-call proxy | 0 | 0 | 0 |
| input tokens | 6,540,279 | 5,122,910 | 1,029,306 |
| output tokens | 10,273 | 8,926 | 11,725 |
| total tokens | 6,550,552 | 5,131,836 | 1,041,031 |
| cached_input tokens | 6,376,281 | 4,986,363 | 893,034 |
| Actual inference USD | 0.575132 | 0.464587 | 0.273535 |
| LLM seconds | 383.253536 | 276.301177 | 358.670082 |
| Recorded wall seconds incl telemetry | 492.606569 | 374.825297 | 493.696383 |

## Task outcomes

| Task | V0 | V1 | V2 |
|---|---|---|---|
| 1 | PASS (4 LLM / 3 MCP) | PASS (4 LLM / 3 MCP) | PASS (4 LLM / 3 MCP) |
| 2 | PASS (2 LLM / 1 MCP) | PASS (2 LLM / 1 MCP) | PASS (4 LLM / 3 MCP) |
| 3 | PASS (4 LLM / 14 MCP) | PASS (4 LLM / 11 MCP) | PASS (7 LLM / 15 MCP) |
| 4 | PASS (5 LLM / 17 MCP) | PASS (5 LLM / 16 MCP) | PASS (16 LLM / 34 MCP) |
| 5 | PASS (3 LLM / 10 MCP) | PASS (3 LLM / 11 MCP) | PASS (5 LLM / 16 MCP) |
| 6 | INVALID (5 LLM / 4 MCP) | INVALID (4 LLM / 3 MCP) | INVALID (8 LLM / 9 MCP) |
| 7 | PASS (2 LLM / 1 MCP) | PASS (2 LLM / 1 MCP) | PASS (4 LLM / 3 MCP) |
| 8 | INVALID (4 LLM / 3 MCP) | PASS (3 LLM / 2 MCP) | INVALID (8 LLM / 7 MCP) |
| 9 | PASS (2 LLM / 1 MCP) | PASS (2 LLM / 1 MCP) | PASS (4 LLM / 3 MCP) |
| 10 | INVALID (4 LLM / 7 MCP) | INVALID (4 LLM / 6 MCP) | INVALID (10 LLM / 11 MCP) |
| 11 | PASS (3 LLM / 4 MCP) | PASS (3 LLM / 3 MCP) | INVALID (5 LLM / 6 MCP) |
| 12 | INVALID (5 LLM / 5 MCP) | INVALID (6 LLM / 5 MCP) | INVALID (9 LLM / 10 MCP) |
| 13 | PASS (3 LLM / 9 MCP) | PASS (3 LLM / 9 MCP) | PASS (5 LLM / 13 MCP) |
| 14 | PASS (8 LLM / 7 MCP) | PASS (8 LLM / 7 MCP) | PASS (11 LLM / 13 MCP) |
| 15 | PASS (6 LLM / 8 MCP) | PASS (7 LLM / 9 MCP) | PASS (9 LLM / 12 MCP) |

## Misses and traces

- Task 6 V0: status=finished; failed checks: ; unsupported: [{'method': 'GET', 'path': '/linkedin/find-profile'}, {'method': 'POST', 'path': '/claire/data', 'operation': 'find_people'}]
- Task 8 V0: status=finished; failed checks: ; unsupported: [{'method': 'GET', 'path': '/calendar/meetings'}]
- Task 10 V0: status=finished; failed checks: tasks_grounded; unsupported: [{'method': 'GET', 'path': '/workspace/members'}]
- Task 12 V0: status=finished; failed checks: ; unsupported: [{'method': 'POST', 'path': '/organizations/search'}]
- Task 6 V1: status=finished; failed checks: correct_profile, profile_lookup; unsupported: [{'method': 'GET', 'path': '/linkedin/find-profile'}, {'method': 'POST', 'path': '/claire/data', 'operation': 'find_people'}]
- Task 10 V1: status=finished; failed checks: tasks_grounded; unsupported: [{'method': 'GET', 'path': '/workspace/members'}]
- Task 12 V1: status=finished; failed checks: fifteen_qualified, correct_ranking, saved_qualified_only, company_evidence_read; unsupported: [{'method': 'POST', 'path': '/organizations/search'}, {'method': 'POST', 'path': '/organizations/search/create-list'}, {'method': 'POST', 'path': '/claire/data', 'operation': 'find_companies'}]
- Task 6 V2: status=finished; failed checks: ; unsupported: [{'method': 'GET', 'path': '/linkedin/find-profile'}]
- Task 8 V2: status=finished; failed checks: ; unsupported: [{'method': 'GET', 'path': '/calendar/meetings'}]
- Task 10 V2: status=finished; failed checks: exact_actions; unsupported: [{'method': 'GET', 'path': '/workspace/members'}]
- Task 11 V2: status=finished; failed checks: ; unsupported: [{'method': 'GET', 'path': '/campaigns/00000000-0000-4000-8000-000000000702/ab-tests'}]
- Task 12 V2: status=finished; failed checks: fifteen_qualified, correct_ranking, saved_qualified_only, company_evidence_read; unsupported: [{'method': 'POST', 'path': '/organizations/search'}, {'method': 'POST', 'path': '/claire/data', 'operation': 'find_companies'}]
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
- [Task 6 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/6582c957241b48bab6cf11b575dd8041)
- [Task 6 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2589bebbb2c64cf588fc29462e6c80a1)
- [Task 6 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/15096a01c8134a1aabe21d5c300d3081)
- [Task 7 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b6c9078df1284b83a3f583cb4b6721da)
- [Task 7 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a1132ac8bc5d4ef5a9681394e2e766e8)
- [Task 7 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/348d4779d25848b3a1f061d9e8b7d2e4)
- [Task 8 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/63be9a64452d40bf97320301906d9e6e)
- [Task 8 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/06630c7d698f43feb4a35a7a57bc4462)
- [Task 8 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a5a738a0e48f462a8a559b5dd8e2c236)
- [Task 9 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/21f863e9189f4a2f9005c2174ae3f656)
- [Task 9 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/65705dae026d47cd9410e6a6cf939dab)
- [Task 9 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/01c9a31037ce49da875cbc4fb820679d)
- [Task 10 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/0991d4b1e71f444ab24a4ae814284ccc)
- [Task 10 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/05329bb862c947ae8c1546a7d790a12f)
- [Task 10 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/912a503c2b044447902ed8c375d4cdc9)
- [Task 11 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c8035d41d240455ba1410c46497fdb45)
- [Task 11 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/988729d3cb5b406492a6f7c282d977fe)
- [Task 11 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/89cfb03877e749b081a3d47646dff185)
- [Task 12 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/50cca379604a4ec2a443191b00a57fe1)
- [Task 12 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/f37805e8894f4cf6b319eec515f83d3d)
- [Task 12 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/89dee2d317f8430da01753f6688a0021)
- [Task 13 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/39e37a124bf845c1ae571a573b8b6008)
- [Task 13 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/328b2abb835f4060b837b037669b0f9b)
- [Task 13 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c3530a1782ca4864ae9e374c684d2fbf)
- [Task 14 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/d7a549213e864720aeb1cb04f76cd02d)
- [Task 14 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/6c0a987cde30466bacd57c19f688d0c4)
- [Task 14 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5721bc5b20ad40778c41aa55a7c987f1)
- [Task 15 V0](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/fd13bf21c21c42b2a7a2e3a1b3adf3e3)
- [Task 15 V1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/25df3127754249369ba8f193d98415e7)
- [Task 15 V2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/82200b6d547447e794efa0b5c98e93b4)

## Verification and scope

45/45 offline reference cases passed before live execution. TypeScript and automated tests passed. All 614 expected Langfuse observations read back. No production services called. See TASKS.md for exact support and criteria.

Tasks9 is scoped to Northstar contacts because exposed CRM search requires a query. Task13 prepares reply drafts in the final report because no inbox-create-draft tool exists. Tasks2/5 return reports instead of Notion publishing; task suggestions stay unapproved. Task14 injects provider failures as job results, which do not necessarily increment MCP tool-error counts.

Single runs with structural fixture rubrics are not statistical reliability estimates or independent semantic evaluations. Unsupported simulator routes invalidate comparison for affected cases. Cached usage is uncontrolled; costs are actual reported costs. Recorded wall time excludes setup and trace readback. Successful duplication and error proxies do not identify all unnecessary calls.
