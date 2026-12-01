> Superseded by [the corrected full 15-run benchmark](../corrected-full-run/RESULTS.md). Retained as historical pilot evidence.

> Audit correction: the selected V2 outreach run requested company research through bulk enrichment, but the simulator returned a completed job with `prospects: []` and no company research. The scorer marked research complete from an internal flag without checking that findings were retrieved. The model explicitly reported this limitation and saved generic templates. Task 4 is therefore not a clean architecture-failure observation; its comparison requires simulator/scoring correction and a rerun. The recorded numbers below are historical pilot measurements.

# V2 pilot results — 2026-11-30

V2: 34 domains, 473 operations, four initial MCP tools. All optional flags disabled. All selected runs have zero unsupported simulator paths and complete Langfuse observation readback.

Retain existing valid tasks 1,2,3,5 for V0/V1; use first valid V2 tasks 1,2,3,5; rerun task 4 in all three architectures after adding missing Claire fixture routes. Exclude invalid V2 task 4. Original V0/V1 report remains unchanged.

| Architecture | Completed rubrics | Total tokens | LLM calls | Discovery calls | Execution calls | Total MCP calls | Tool errors | Cost USD | LLM seconds |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| V0 | 4/5 | 2,063,098 | 19 | 0 | 39 | 39 | 0 | 0.025181 | 78.17 |
| V1 | 3/5 | 1,879,778 | 22 | 0 | 50 | 50 | 1 | 0.024504 | 71.06 |
| V2 | 4/5 | 317,325 | 38 | 30 | 30 | 60 | 4 | 0.011960 | 78.88 |

V2 passed tasks 1, 2, 3 and 5. Its outreach draft passed targeting, enrichment, research and draft checks, but failed the recipient-specific personalization check. V0 also missed that check on the new outreach run, despite passing it in the earlier pilot; this illustrates why the original single-run ranking is not definitive. V1 missed two outreach structural checks and the JSON report requirements in task 5.

V2 issued 30 discovery calls and 30 execution calls. Four errors were retained in the metrics, including two unsupported wildcard guesses during schema discovery. Schema responses and domain instructions are included in provider token usage. Smaller context did not imply fewer calls or universally lower latency.

Cached input was substantial and uncontrolled. Wall time includes trace export; LLM time excludes it. Backend latency is simulated. Do not interpret these numbers as production latency estimates or statistically reliable architecture rankings.

## V2 task details

| Task | Rubric | LLM calls | Discovery | Execution | Total tokens | Cost USD | Trace |
|---|---:|---:|---:|---:|---:|---:|---|
| 1 | 100.0% | 10 | 7 | 2 | 74,100 | 0.002488 | [Langfuse](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/644c2d995e304046b7ad17eb3ad49338) |
| 2 | 100.0% | 4 | 2 | 1 | 16,101 | 0.000519 | [Langfuse](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/9d89ac3edbe745a3bfeb5e157b61b56d) |
| 3 | 100.0% | 10 | 6 | 11 | 70,215 | 0.002279 | [Langfuse](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1f522dbb124f40b28a8dcc8432f0456b) |
| 4 | 85.7% | 9 | 9 | 7 | 106,502 | 0.003970 | [Langfuse](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/112383d680104aa1b096339e4ec31b8e) |
| 5 | 100.0% | 5 | 6 | 9 | 50,407 | 0.002704 | [Langfuse](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a4f0170973e248348b05978000334c07) |

## Limitations

- Single selected run per task/architecture; stochastic outcomes
- Simulator coverage extended for outreach; older unaffected tasks retained
- Uncontrolled caching; measured costs are not causal architecture savings
- Fixture-based structural scoring, not independent semantic accuracy
- Tasks 2/5 return final reports, not Notion publication
