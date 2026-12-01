# V3.1 programmable discovery benchmark

All 15 tasks use Terra 6.1, unchanged shared prompts, fixtures and scoring. V3.1 replaces tree discovery with programmable search and exposes the catalogue inside search/execute. Execution remains serial, with no result caching. Existing V3 reports are byte-for-byte preserved.

| Metric | V2 | V3 | V3.1 |
|---|---:|---:|---:|
| Valid completed tasks | 15/15 | 15/15 | 12/15 |
| LLM calls | 99 | 104 | 79 |
| Outer MCP calls | 149 | 113 | 64 |
| Discovery calls | 62 | 68 | 20 |
| Underlying operations | 87 | 117 | 140 |
| Code executions | — | 45 | 44 |
| Input tokens | 950,968 | 1,123,103 | 2,558,197 |
| Output tokens | 12,090 | 10,635 | 8,822 |
| Total tokens | 963,058 | 1,133,738 | 2,567,019 |
| Cached input tokens | 824,583 | 943,844 | 1,984,994 |
| Inference cost USD | $0.259586 | $0.324363 | $0.856652 |
| Wall seconds including telemetry | 484.5 | 550.1 | 540.5 |
| LLM seconds | 354.4 | 365.5 | 378.6 |

V3.1: 14/15 runs valid for comparison; 2 outer tool errors, 1 underlying operation errors, and 15 identical successful underlying repeats (excluding job polling). Repeats are a conservative proxy, not a minimum-operation oracle.

Task 1 completed the rubric but is excluded from a clean comparison after manual audit found a simulator search-route collision. Raw scorer validity was too optimistic; see comparison-audit.json. All-batch totals below include this calibration case and are descriptive only.

## Accuracy audit

The unchanged raw scorer reports **13/15 completed**. Excluding Task 1's simulator gap leaves **12/14 recorded passes**. The two recorded failures need rubric review before being treated as capability failures:

- Task 13 retrieves the correct inbox/CRM evidence and writes grounded drafts, but paraphrases “EU data residency” as “EU hosting details, given your data residency requirement.” The scorer requires the exact phrase.
- Task 14 retrieves all 20 source prospects and correctly saves the 18 deliverable contacts after primary/fallback enrichment. The scorer additionally requires a saved 20-person sourcing list, which is not explicitly requested in the prompt.

No scores, fixtures or prompts were changed to erase these failures. Details are in comparison-audit.json.

## Task outcomes

| Task | Valid | Complete | LLM | Search | Execute | Operations | Repeats |
|---|---|---|---:|---:|---:|---:|---:|
| 1 | False | True | 7 | 1 | 5 | 5 | 0 |
| 2 | True | True | 3 | 1 | 1 | 1 | 0 |
| 3 | True | True | 5 | 1 | 3 | 11 | 0 |
| 4 | True | True | 9 | 2 | 6 | 55 | 12 |
| 5 | True | True | 5 | 1 | 3 | 17 | 0 |
| 6 | True | True | 3 | 1 | 1 | 1 | 0 |
| 7 | True | True | 3 | 1 | 1 | 1 | 0 |
| 8 | True | True | 3 | 1 | 1 | 1 | 0 |
| 9 | True | True | 3 | 1 | 1 | 1 | 0 |
| 10 | True | True | 7 | 2 | 4 | 9 | 0 |
| 11 | True | True | 4 | 1 | 2 | 5 | 0 |
| 12 | True | True | 5 | 1 | 3 | 4 | 1 |
| 13 | True | False | 5 | 2 | 2 | 9 | 0 |
| 14 | True | False | 8 | 1 | 6 | 14 | 2 |
| 15 | True | True | 9 | 3 | 5 | 6 | 0 |

## Verification and limits

94 automated tests, TypeScript and ESLint passed. All 75 scripted reference workflows and both code-native task 14 recovery checks passed before live execution. All 298 expected Langfuse observations were read back, including nested operations.

V2/V3 are preserved historical comparisons, including documented calibration reruns. V3.1 is a fresh single batch. Shared fixtures and scoring were checked against the pre-change snapshot. Architecture instructions necessarily differ. Provider caching and load are uncontrolled; single runs do not establish statistical cost or latency causation. Wall time includes synchronous telemetry. Service latency is simulated, and accuracy is a structural fixture proxy. Tasks 2/5 return reports instead of publishing to Notion; the prior task adaptations remain in force. No production services were invoked.

Raw artifacts: `/workspace/scratch/max-sales-benchmark/run-20261130T154718977920Z-abaf696f`

## Traces

- [Task 1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/be9e86c796b9451d9ce2a15275e8019f)
- [Task 2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e696a82f7a654f9b98f4a7f3b353888d)
- [Task 3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a6abf21c9fb0466d88d056db1f6aa64e)
- [Task 4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/ffb21d29647349c0bd94b9bdd2bbe3c1)
- [Task 5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/95aa2878b74540cb878f3d96077225ab)
- [Task 6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/8cc8dfb44be1493f9bb548223e30987e)
- [Task 7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/89408185e74742c1937b3c401e144dab)
- [Task 8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c542650a03634fbf90bd91709140d231)
- [Task 9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2d2da7625dda46caa18dd9868c7c4993)
- [Task 10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/568be4b37fa0476bb4f2bbbb5ff108ea)
- [Task 11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/36148905eb3b44f786fbdb8493f7b065)
- [Task 12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/d85d48c017944a16909f7f2a6fd9d17e)
- [Task 13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/627cc0243e8c4850b8eb4d35f2fe5a5d)
- [Task 14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/38402f39987147a88c1b9831fd9cd93a)
- [Task 15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/543582dc2efa49fda42228514bc56b26)

## Matched valid-task comparison

Tasks: 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15. Excluded: 1. This subset avoids counting simulator-induced work as an architectural effect.

| Metric | V2 | V3 | V3.1 |
|---|---:|---:|---:|
| LLM calls | 95 | 92 | 72 |
| Outer MCP calls | 146 | 100 | 58 |
| Discovery calls | 60 | 61 | 19 |
| Underlying operations | 86 | 107 | 135 |
| Total tokens | 945,703 | 973,265 | 2,207,008 |
| Inference USD | $0.249744 | $0.281342 | $0.760426 |
| Wall seconds including telemetry | 461.1 | 479.5 | 495.5 |
| Identical successful underlying repeats | — | 12 | 15 |

## Findings and next experiment

Programmable search reduced model round trips but returned too many full schemas. Task 1 returned 190 schemas, Task 6 returned 73 for a one-operation lookup, and Task 14 returned 192. Task 15 initially exceeded the 256 KiB output limit, then recovered by narrowing discovery. Search capability alone does not guarantee selective retrieval.

On the matched 14 tasks, discovery calls fell from 61 to 19 and LLM calls from 92 to 72, but total tokens increased from 973,265 to 2,207,008 and observed cost from $0.281342 to $0.760426. Recorded wall time increased from 479.5 to 495.5 seconds. These are single-run observations with uncontrolled provider caching/load.

Underlying work also increased: 107 to 135 operations, with identical successful repeats rising from 12 to 15. Task 4 accounts for 55 operations and 12 repeats: repeated prospect/member retrieval plus re-reading ten organization records. It also used individual organization/prospect enrichments and contact enrichment, instead of the prior workflow. No caching or parallelism was introduced.

A sensible next experiment is to encourage or bound metadata-first search, returning full schemas only for selected IDs. First repair the simulator route collision and make the two completion checks reflect requested outcomes, then re-evaluate all affected architectures under the same rubric. Keep those calibration changes and subsequent data-reuse/parallelism experiments separately versioned. No such changes were implemented in this run.
