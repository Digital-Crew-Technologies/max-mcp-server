# V3.2 fresh six-architecture benchmark

All versions use the same corrected fixtures/scoring, unchanged task prompts, Terra6.1 low reasoning and disabled optional flags. These are fresh runs; historical reports remain unchanged. See ARCHITECTURE.md for changes and limits.

| Metric | V0 | V1 | V2 | V3 | V3.1 | V3.2 |
|---|---:|---:|---:|---:|---:|---:|
| Valid rubric passes /15 | 15 | 13 | 15 | 15 | 14 | 10 |
| Valid runs /15 | 15 | 14 | 15 | 15 | 15 | 14 |
| LLM calls | 57 | 54 | 103 | 105 | 79 | 144 |
| Outer MCP calls | 88 | 100 | 156 | 111 | 64 | 133 |
| Discovery calls | 0 | 0 | 67 | 64 | 21 | 88 |
| Underlying operations | 88 | 100 | 89 | 129 | 138 | 100 |
| Input tokens | 6,228,697 | 4,628,644 | 997,656 | 1,026,644 | 2,464,715 | 843,384 |
| Output tokens | 9,839 | 10,625 | 13,520 | 11,071 | 9,287 | 12,613 |
| Total tokens | 6,238,536 | 4,639,269 | 1,011,176 | 1,037,715 | 2,474,002 | 855,997 |
| Cache read tokens | 6,064,383 | 4,487,369 | 850,002 | 864,473 | 1,911,159 | 715,790 |
| Cache write tokens | 164,143 | 141,113 | 147,345 | 161,856 | 540,725 | 112,499 |
| Inference USD | $0.557764 | $0.454047 | $0.294590 | $0.301214 | $0.830730 | $0.254573 |
| Wall seconds incl telemetry | 435.4 | 374.1 | 461.0 | 500.1 | 471.8 | 568.1 |
| LLM seconds | 318.3 | 264.2 | 332.4 | 337.9 | 313.8 | 392.4 |

## Task outcomes

| Task | V0 | V1 | V2 | V3 | V3.1 | V3.2 |
|---|---|---|---|---|---|---|
| 1 | Pass | Pass | Pass | Pass | Pass | Pass |
| 2 | Pass | Pass | Pass | Pass | Pass | Pass |
| 3 | Pass | Pass | Pass | Pass | Pass | Fail: exact_task_count, suggestions_only, task_deal-1, task_deal-2, task_deal-3 |
| 4 | Pass | Pass | Pass | Pass | Pass | Invalid fixture path |
| 5 | Pass | Pass | Pass | Pass | Fail: exact_task_count, suggestions_only, task_deal-1, task_deal-2, task_deal-3, task_deal-4, task_deal-5 | Fail: exact_task_count, suggestions_only, task_deal-1, task_deal-2, task_deal-3, task_deal-4, task_deal-5, evidence, sources_read |
| 6 | Pass | Pass | Pass | Pass | Pass | Pass |
| 7 | Pass | Pass | Pass | Pass | Pass | Pass |
| 8 | Pass | Pass | Pass | Pass | Pass | Pass |
| 9 | Pass | Pass | Pass | Pass | Pass | Pass |
| 10 | Pass | Pass | Pass | Pass | Pass | Fail: transcript_read |
| 11 | Pass | Pass | Pass | Pass | Pass | Pass |
| 12 | Pass | Invalid fixture path | Pass | Pass | Pass | Pass |
| 13 | Pass | Fail: grounded_drafts | Pass | Pass | Pass | Pass |
| 14 | Pass | Pass | Pass | Pass | Pass | Round limit |
| 15 | Pass | Pass | Pass | Pass | Pass | Pass |

## Verification and limits

102 automated tests, TypeScript and ESLint passed.90 scripted reference cases plus three native recovery workflows passed before live execution. All 1651 expected Langfuse observations were read back, including nested operations.

One run per task/version. Independent architecture batches ran concurrently, while the operation broker remained serial. Provider cache/load and real service latency are not controlled; service data and latency are simulated. Accuracy is an objective fixture rubric with documented semantic proxies, not an independent human assessment. Source task adaptations (including reports instead of Notion writes) remain. Inspect failures and simulator validity before drawing conclusions.

## Raw sources

- V0: `/workspace/scratch/max-sales-benchmark/run-20261130T164940075450Z-e4dd67f8`
- V1: `/workspace/scratch/max-sales-benchmark/run-20261130T164939775844Z-15cfeb28`
- V2: `/workspace/scratch/max-sales-benchmark/run-20261130T164939961672Z-195b1e0a`
- V3: `/workspace/scratch/max-sales-benchmark/run-20261130T164939872907Z-7b08a603`
- V3.1: `/workspace/scratch/max-sales-benchmark/run-20261130T164939776097Z-a3ad4b75`
- V3.2: `/workspace/scratch/max-sales-benchmark/run-20261130T164939849450Z-dd5ddd47`

## Traces

- [V0 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1478785db5324d2b94f8f6318a85cc67)
- [V0 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/f873c7ee13ca455ba0b374cc0c0237f5)
- [V0 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/9a0a7593cab0412a993c8717b352854c)
- [V0 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/3d2a5ad90e8f4862a6bcd5bcb8f51fdc)
- [V0 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1ecab2d451194c60a8bc9cc91b4b26a8)
- [V0 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/fcb5499ec6a045d3ae7452881fe6d60b)
- [V0 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/95bdb5d1151949d88163b75436a0c435)
- [V0 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2dc28ea8e03341e58551256eb3cf9d2a)
- [V0 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/944d396ca24542ab83c1d016c764d3a3)
- [V0 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/6df4996e2c664296becfb919f410b37c)
- [V0 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/77d1cdefd5b44a20829b0c3121acaee2)
- [V0 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/61e811ce79804e2fba2ad7ba648bb5b1)
- [V0 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b3b03dfc51304f57b65ed3e4ea5594a9)
- [V0 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/57daf793a13548259c96ae4945e6a259)
- [V0 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/260104d0e50045f28ea0c03daf75e37c)
- [V1 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b1b6228e7fa54de28bd745d1658228f7)
- [V1 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/970a66f24a88462c9be4e6d99cbfb3f8)
- [V1 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/230d629b1d994b7793986fcf24d3426c)
- [V1 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/77b4ab41ede84d9481d950a66f9f3aa4)
- [V1 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/70ccfae335704cf19b3795a9aeaf840a)
- [V1 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1407e56e12e7470891868896e1c277c0)
- [V1 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2410510635dc4011a4e74820adf596e7)
- [V1 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/92ffadcd438b427294e015fe80f89000)
- [V1 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2294c6b367bd4157a0a819273f9dacd3)
- [V1 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/8a9e6d6276964cfbb5d7250cbe5e699b)
- [V1 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/48efa5c82f46407a935fd722f052c8c2)
- [V1 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/d50657fad2814327b414a5ba7cf29f34)
- [V1 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/cd930d1d934e47028c7d22913292d570)
- [V1 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5828387a02cf4bbca1ff214bb707b182)
- [V1 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/0e47183789f247e38d282b2a31e06f79)
- [V2 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/dd7d1a4c70c141d48f6c263408a51b5d)
- [V2 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/92e680b4f33649ee804113c2bd7a69ae)
- [V2 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1198530171e442e6a2b3a11f40e50dd6)
- [V2 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a6d198d2bf744702b2b9bc30053a8d33)
- [V2 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/303c9da9b0f946d480f920b3bc70da03)
- [V2 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/369c9518ccc940aa9c099f47027f2037)
- [V2 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b2326fba4dad41a59ec28a91a7c21fcc)
- [V2 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/434b275a98e5415f90cd1f7c59888aa1)
- [V2 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2c028296cf80493185cfa13eadd718f3)
- [V2 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/f91be990d3044d69af414bd4795e9d5e)
- [V2 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/f719cef5b3fd4ef19c6cf5848ba0c14c)
- [V2 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1ee8debf96f241e091f6ba1aa98b35ea)
- [V2 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7fc20cbc04fa4ef2b8081dd7383b7d55)
- [V2 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/0379690e8d354c2da3e140825dc42b43)
- [V2 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/9bfc743e8ecf45088f45bae88982bc34)
- [V3 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c833669780a04dec9bb1a4d299a19b0a)
- [V3 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e363e1ad026f42f3abfb282cd4ad8061)
- [V3 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/ca17347ebd054e24b79a3fddafd92d95)
- [V3 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a364befb393441f19a9a5e0a5c43f4fe)
- [V3 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a55d575750ed489ab492e5b5d6a87d97)
- [V3 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/608f67ac359e47c4abb7705950cf2f87)
- [V3 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/94469aceffa44a9ab8c3d3e5c87ffdfb)
- [V3 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/89bb846dd17749fdac5ed5350e8c2e36)
- [V3 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/273472447d9e49f6844561c6d7ae96ba)
- [V3 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/9e840a2f888248409832a5ab45d08070)
- [V3 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/967acfcfbb5547e4bfa622f800ce583b)
- [V3 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/835e14237890496baaa1188cb1490ac0)
- [V3 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/50b82fc6c21540c6b809618fbc5bf4ad)
- [V3 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1242a4a2e4b347fdaeecb0272cda50b8)
- [V3 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1a95b95f11b34e50846ab00448230ba3)
- [V3.1 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1947b01bd454412c9f1dcce034cc3223)
- [V3.1 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/3a8b3897f8994585b02786699a8f3890)
- [V3.1 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/592cb392828c4553bd875fbc215c99c7)
- [V3.1 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/804539f2e069412397ce6230808d8436)
- [V3.1 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b77d01766dba4532ae2154cab2ac7988)
- [V3.1 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/31bcf57db8d6426e8c3f238fcb61985f)
- [V3.1 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/3c8c931782a747b690f02c084cad5159)
- [V3.1 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e3737038bbcf46da9569cf9c2c8bef57)
- [V3.1 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/43c87cb7180448918e2295b0017dabbe)
- [V3.1 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/47f105ddff494fea97447a8a0b0658c0)
- [V3.1 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b6a1f5677d37448f9aa40c9346a57c69)
- [V3.1 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e7b4b70ef88f46d789c033f0a675d698)
- [V3.1 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e2f820e6b5d94b77b8406a88f3766e67)
- [V3.1 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/4ec703f48bb144efa1224ad65e201b5a)
- [V3.1 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/4479b0732ee64caabdca783dfadfda7f)
- [V3.2 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7d28d0f244a74b0a85d0e4478570bf70)
- [V3.2 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/766a5c1348ba4794bc6eeb432a8874c1)
- [V3.2 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a2d69bb067b64ece915153b86beabde4)
- [V3.2 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/fc62a4760eca48e4bc930fcb2e1bbaf3)
- [V3.2 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/14530347aae548c4ba93e795d7ec33db)
- [V3.2 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/04aa33625990428bb8a5ab08d708cf60)
- [V3.2 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/75d9ce3e97b845ddb15d89ea442bfe87)
- [V3.2 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/853b694144154ba49b81bbce41776d1f)
- [V3.2 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5b15ce08d7e349b8af9d989e3f8f43bc)
- [V3.2 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/cdc4905c637a464e987bc2ea53118d13)
- [V3.2 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/fa43a632554846fd9f9845df9bc14be6)
- [V3.2 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/434392f644744dd48b86f6b28d0f78cb)
- [V3.2 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/4ce855aa63d24a43a0dad79a19cd3f1b)
- [V3.2 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7c45bca8d21641ba9b4a923e5e5039c6)
- [V3.2 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a23f397939924c1ebe95d18a8d614194)
