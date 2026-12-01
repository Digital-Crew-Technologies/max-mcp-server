# V3.2 fresh six-architecture benchmark

All versions use the same corrected fixtures/scoring, unchanged task prompts, Terra6.1 low reasoning and disabled optional flags. The first batch was followed by uniform calibration reruns for tasks4,10,12; the other72 cases replayed exactly and were rescored with the shared corrected rubric. Historical reports remain unchanged. See ARCHITECTURE.md for changes and limits.

| Metric | V0 | V1 | V2 | V3 | V3.1 | V3.2 |
|---|---:|---:|---:|---:|---:|---:|
| Valid rubric passes /15 | 15 | 15 | 15 | 15 | 13 | 11 |
| Valid runs /15 | 15 | 15 | 15 | 15 | 15 | 15 |
| LLM calls | 58 | 55 | 105 | 109 | 78 | 146 |
| Outer MCP calls | 89 | 85 | 156 | 117 | 63 | 135 |
| Discovery calls | 0 | 0 | 67 | 67 | 21 | 90 |
| Underlying operations | 89 | 85 | 89 | 167 | 130 | 125 |
| Input tokens | 6,335,336 | 4,714,076 | 1,011,344 | 1,125,434 | 2,333,605 | 913,867 |
| Output tokens | 9,810 | 10,135 | 13,475 | 11,192 | 9,002 | 13,200 |
| Total tokens | 6,345,146 | 4,724,211 | 1,024,819 | 1,136,626 | 2,342,607 | 927,067 |
| Cache read tokens | 6,171,091 | 4,574,308 | 867,120 | 963,751 | 1,786,212 | 779,767 |
| Cache write tokens | 164,071 | 139,603 | 143,909 | 161,356 | 534,565 | 118,999 |
| Inference USD | $0.562867 | $0.454059 | $0.290932 | $0.306170 | $0.815355 | $0.268838 |
| Wall seconds incl telemetry | 431.5 | 373.9 | 466.5 | 520.8 | 447.6 | 573.4 |
| LLM seconds | 313.3 | 268.1 | 332.5 | 339.7 | 289.6 | 387.4 |

## Task outcomes

| Task | V0 | V1 | V2 | V3 | V3.1 | V3.2 |
|---|---|---|---|---|---|---|
| 1 | Pass | Pass | Pass | Pass | Pass | Pass |
| 2 | Pass | Pass | Pass | Pass | Pass | Pass |
| 3 | Pass | Pass | Pass | Pass | Pass | Fail: exact_task_count, suggestions_only, task_deal-1, task_deal-2, task_deal-3 |
| 4 | Pass | Pass | Pass | Pass | Fail: personalization | Round limit |
| 5 | Pass | Pass | Pass | Pass | Fail: exact_task_count, suggestions_only, task_deal-1, task_deal-2, task_deal-3, task_deal-4, task_deal-5 | Fail: exact_task_count, suggestions_only, task_deal-1, task_deal-2, task_deal-3, task_deal-4, task_deal-5, evidence, sources_read |
| 6 | Pass | Pass | Pass | Pass | Pass | Pass |
| 7 | Pass | Pass | Pass | Pass | Pass | Pass |
| 8 | Pass | Pass | Pass | Pass | Pass | Pass |
| 9 | Pass | Pass | Pass | Pass | Pass | Pass |
| 10 | Pass | Pass | Pass | Pass | Pass | Pass |
| 11 | Pass | Pass | Pass | Pass | Pass | Pass |
| 12 | Pass | Pass | Pass | Pass | Pass | Pass |
| 13 | Pass | Pass | Pass | Pass | Pass | Pass |
| 14 | Pass | Pass | Pass | Pass | Pass | Round limit |
| 15 | Pass | Pass | Pass | Pass | Pass | Pass |

## Verification and limits

104 automated tests, TypeScript and ESLint passed.90 scripted reference cases plus three native recovery workflows passed before live execution. All 1708 expected Langfuse observations were read back, including nested operations.

One run per task/version. Independent architecture batches ran concurrently, while the operation broker remained serial. Provider cache/load and real service latency are not controlled; service data and latency are simulated. Accuracy is an objective fixture rubric with documented semantic proxies, not an independent human assessment. Source task adaptations (including reports instead of Notion writes) remain. Inspect failures and simulator validity before drawing conclusions.

## Calibration rerun sources

- V0: `/workspace/scratch/max-sales-benchmark/run-20261130T171153872289Z-174e045a`
- V1: `/workspace/scratch/max-sales-benchmark/run-20261130T171153845573Z-b7a01d47`
- V2: `/workspace/scratch/max-sales-benchmark/run-20261130T171153848109Z-e322ee3e`
- V3: `/workspace/scratch/max-sales-benchmark/run-20261130T171153847634Z-fa008a4d`
- V3.1: `/workspace/scratch/max-sales-benchmark/run-20261130T171153825664Z-2e38dff5`
- V3.2: `/workspace/scratch/max-sales-benchmark/run-20261130T171153868899Z-983f56af`

The original batch sources and retained artifact paths are recorded in results.json and retained-results.json. Only explicitly audited handler-generated transport idempotency keys differ in replay; model outputs, operation arguments/results and usage/cost remain unchanged. Langfuse readback429 recovery repeated no inference. See ARCHITECTURE.md for calibration details.

## Traces

- [V0 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1478785db5324d2b94f8f6318a85cc67)
- [V0 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/f873c7ee13ca455ba0b374cc0c0237f5)
- [V0 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/9a0a7593cab0412a993c8717b352854c)
- [V0 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/d2fc878fc45b45fd842ab5b1ef63395c)
- [V0 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1ecab2d451194c60a8bc9cc91b4b26a8)
- [V0 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/fcb5499ec6a045d3ae7452881fe6d60b)
- [V0 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/95bdb5d1151949d88163b75436a0c435)
- [V0 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2dc28ea8e03341e58551256eb3cf9d2a)
- [V0 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/944d396ca24542ab83c1d016c764d3a3)
- [V0 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/791bf6731dd24b8dbc940b19339175a0)
- [V0 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/77d1cdefd5b44a20829b0c3121acaee2)
- [V0 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/376d5701140542e9b5d246f0c72d3b28)
- [V0 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b3b03dfc51304f57b65ed3e4ea5594a9)
- [V0 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/57daf793a13548259c96ae4945e6a259)
- [V0 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/260104d0e50045f28ea0c03daf75e37c)
- [V1 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b1b6228e7fa54de28bd745d1658228f7)
- [V1 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/970a66f24a88462c9be4e6d99cbfb3f8)
- [V1 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/230d629b1d994b7793986fcf24d3426c)
- [V1 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/889d47f703574791af17393422c7bfc5)
- [V1 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/70ccfae335704cf19b3795a9aeaf840a)
- [V1 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1407e56e12e7470891868896e1c277c0)
- [V1 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2410510635dc4011a4e74820adf596e7)
- [V1 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/92ffadcd438b427294e015fe80f89000)
- [V1 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2294c6b367bd4157a0a819273f9dacd3)
- [V1 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1a7d780dbcbd45ea882768a31088f704)
- [V1 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/48efa5c82f46407a935fd722f052c8c2)
- [V1 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c339f3c3b93941b5973366dfbd6979b9)
- [V1 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/cd930d1d934e47028c7d22913292d570)
- [V1 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5828387a02cf4bbca1ff214bb707b182)
- [V1 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/0e47183789f247e38d282b2a31e06f79)
- [V2 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/dd7d1a4c70c141d48f6c263408a51b5d)
- [V2 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/92e680b4f33649ee804113c2bd7a69ae)
- [V2 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1198530171e442e6a2b3a11f40e50dd6)
- [V2 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/4dc4073664504c4ca6a4aa73cbb9fa02)
- [V2 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/303c9da9b0f946d480f920b3bc70da03)
- [V2 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/369c9518ccc940aa9c099f47027f2037)
- [V2 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b2326fba4dad41a59ec28a91a7c21fcc)
- [V2 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/434b275a98e5415f90cd1f7c59888aa1)
- [V2 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2c028296cf80493185cfa13eadd718f3)
- [V2 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/159c8ef78d6d4c04a9ea359f5d25dd61)
- [V2 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/f719cef5b3fd4ef19c6cf5848ba0c14c)
- [V2 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a9ede4d9d351468ea4d6a12b345fd56d)
- [V2 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7fc20cbc04fa4ef2b8081dd7383b7d55)
- [V2 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/0379690e8d354c2da3e140825dc42b43)
- [V2 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/9bfc743e8ecf45088f45bae88982bc34)
- [V3 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c833669780a04dec9bb1a4d299a19b0a)
- [V3 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e363e1ad026f42f3abfb282cd4ad8061)
- [V3 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/ca17347ebd054e24b79a3fddafd92d95)
- [V3 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/56fed45d169a4cb5b89aa35111687385)
- [V3 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a55d575750ed489ab492e5b5d6a87d97)
- [V3 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/608f67ac359e47c4abb7705950cf2f87)
- [V3 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/94469aceffa44a9ab8c3d3e5c87ffdfb)
- [V3 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/89bb846dd17749fdac5ed5350e8c2e36)
- [V3 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/273472447d9e49f6844561c6d7ae96ba)
- [V3 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1bcb3fac002841b2807987d3070f7556)
- [V3 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/967acfcfbb5547e4bfa622f800ce583b)
- [V3 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b931d7cf431d49adab44a2b7aa4c6ba4)
- [V3 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/50b82fc6c21540c6b809618fbc5bf4ad)
- [V3 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1242a4a2e4b347fdaeecb0272cda50b8)
- [V3 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1a95b95f11b34e50846ab00448230ba3)
- [V3.1 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1947b01bd454412c9f1dcce034cc3223)
- [V3.1 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/3a8b3897f8994585b02786699a8f3890)
- [V3.1 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/592cb392828c4553bd875fbc215c99c7)
- [V3.1 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/529cb0ca4c804c23960d73730e117daf)
- [V3.1 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b77d01766dba4532ae2154cab2ac7988)
- [V3.1 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/31bcf57db8d6426e8c3f238fcb61985f)
- [V3.1 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/3c8c931782a747b690f02c084cad5159)
- [V3.1 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e3737038bbcf46da9569cf9c2c8bef57)
- [V3.1 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/43c87cb7180448918e2295b0017dabbe)
- [V3.1 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e938414772e4462e9797a568c5f06e10)
- [V3.1 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b6a1f5677d37448f9aa40c9346a57c69)
- [V3.1 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/3224c9c5748e433ab16b5838a3e0144e)
- [V3.1 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e2f820e6b5d94b77b8406a88f3766e67)
- [V3.1 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/4ec703f48bb144efa1224ad65e201b5a)
- [V3.1 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/4479b0732ee64caabdca783dfadfda7f)
- [V3.2 task1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7d28d0f244a74b0a85d0e4478570bf70)
- [V3.2 task2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/766a5c1348ba4794bc6eeb432a8874c1)
- [V3.2 task3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a2d69bb067b64ece915153b86beabde4)
- [V3.2 task4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e57d1b56bec940f1924234410f370c59)
- [V3.2 task5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/14530347aae548c4ba93e795d7ec33db)
- [V3.2 task6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/04aa33625990428bb8a5ab08d708cf60)
- [V3.2 task7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/75d9ce3e97b845ddb15d89ea442bfe87)
- [V3.2 task8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/853b694144154ba49b81bbce41776d1f)
- [V3.2 task9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5b15ce08d7e349b8af9d989e3f8f43bc)
- [V3.2 task10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5a633d2650a14c8eacec1570072c3fcf)
- [V3.2 task11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/fa43a632554846fd9f9845df9bc14be6)
- [V3.2 task12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7d65d8544c654b32846f3c2f105c7dd9)
- [V3.2 task13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/4ce855aa63d24a43a0dad79a19cd3f1b)
- [V3.2 task14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7c45bca8d21641ba9b4a923e5e5039c6)
- [V3.2 task15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a23f397939924c1ebe95d18a8d614194)

## Diagnosis and decision

V3.2 keeps all473 operations and two exposed tools. All selected run payloads respect the code-enforced limits: largest metadata response3,854 bytes, schema response10,325 bytes, execution response14,378 bytes. It returned72 full-schema entries across41 selective schema requests, plus49 metadata searches. These are raw JSON payload sizes, not provider-token estimates.

Correctness takes priority: V3.2 finishes11/15 tasks, compared with15/15 for V0,V1,V2,V3 and13/15 for V3.1. No selected run has an unsupported simulator path.

- Task3: finds the correct deals/contacts but writes suggestions in prose instead of persisting task suggestions.
- Task4:20 model rounds consumed by15 discovery calls and5 code executions. All operations succeed, but no draft campaign is created before the limit.
- Task5: omits persisted task suggestions and the required recent inbox-conversation evidence.
- Task14: primary/fallback enrichment, verification and the correct saved18 contacts pass the state rubric, but the run hits20 rounds without a final answer. One schema prerequisite error and two oversized raw execution returns contribute extra recovery steps.

The context limits work; workflow completion does not yet meet the baseline. Lower total cost includes incomplete work and must not be treated as an unqualified efficiency gain. V3.2 required146 LLM calls versus78 for V3.1 and105 for V2.

On the11 tasks completed by both V3.1 and V3.2, V3.2 used450,310 tokens and$0.154488 versus V3.1's1,135,617 tokens and$0.442228. V2 completed those same tasks for$0.143866. This post-hoc subset confirms lower context relative to V3.1 without erasing failures; it is not a statistical causal estimate.

Recommendation: retain V2 for the correctness-first choice in this benchmark. V3.2 should remain experimental. Future experiments should reduce discovery round trips and improve end-to-end task planning/completion checks; do not equate a tool-error-free run with a completed task, or silently raise only V3.2's round budget. No parallel operation execution or persistent result cache was added.
