> Superseded by [the corrected full 15-run benchmark](../corrected-full-run/RESULTS.md). Retained as historical pilot evidence.

# V0 vs V1: five-workflow pilot

One valid paired pilot per task; tasks 2 and 5 use final reports, not Notion publishing. Outreach pair rerun after adding missing fixture routes; other task pairs retained. Calibration and invalid runs excluded.

All optional flags were false. Every selected run has no unsupported simulator paths and all expected Langfuse observations were read back.

| Task | Architecture | LLM calls | MCP calls | Input tokens | Output tokens | Total tokens | Cost USD | LLM seconds | Tool errors | Rubric | Complete |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 1 | V0 | 5 | 4 | 541,852 | 454 | 542,306 | 0.006183 | 12.29 | 0 | 100.0% | Yes |
| 1 | V1 | 4 | 3 | 337,103 | 489 | 337,592 | 0.004002 | 9.45 | 0 | 100.0% | Yes |
| 2 | V0 | 2 | 1 | 212,546 | 236 | 212,782 | 0.002281 | 6.57 | 0 | 100.0% | Yes |
| 2 | V1 | 2 | 1 | 165,397 | 262 | 165,659 | 0.001822 | 4.01 | 0 | 100.0% | Yes |
| 3 | V0 | 5 | 10 | 539,504 | 912 | 540,416 | 0.006108 | 16.87 | 0 | 100.0% | Yes |
| 3 | V1 | 6 | 17 | 511,245 | 1,387 | 512,632 | 0.006377 | 21.36 | 0 | 100.0% | Yes |
| 4 | V0 | 6 | 18 | 673,809 | 3,561 | 677,370 | 0.009976 | 31.72 | 1 | 100.0% | Yes |
| 4 | V1 | 7 | 16 | 600,671 | 1,711 | 602,382 | 0.007575 | 20.94 | 0 | 85.7% | No |
| 5 | V0 | 3 | 10 | 327,164 | 1,517 | 328,681 | 0.004651 | 23.08 | 0 | 100.0% | Yes |
| 5 | V1 | 3 | 10 | 256,228 | 1,656 | 257,884 | 0.003988 | 13.24 | 0 | 81.8% | No |

## Interpretation

V0 completed all five fixture rubrics. V1 completed three: task 4 lacked recipient-specific message bindings; task 5 returned prose instead of the requested JSON/evidence fields despite selecting the correct opportunities and creating follow-ups. These are rubric results, not an independent semantic accuracy assessment.

Incorrect calls count MCP validation/execution errors. Identical repeated-call proxy was zero for every selected run; this does not establish that every call was necessary.

Tool services and their latency are simulated. LLM time excludes telemetry; full wall time is in the JSON artifacts. Cache hits and writes are recorded but not controlled, so costs/timings do not establish a causal architecture advantage. One run per task is insufficient for statistical conclusions.

All development/calibration/benchmark inference spend: $0.143827. This excludes the earlier catalogue-only feasibility probe.

## Langfuse traces

- Task 1 V0: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/430b8175801c4a3d9616cf7e0a26e7fe); [raw result](/workspace/scratch/max-sales-benchmark/run-20261130T100556Z/task-1-V0.json)
- Task 1 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/cc7d3db8f4854d97a6807a0163399b75); [raw result](/workspace/scratch/max-sales-benchmark/run-20261130T100556Z/task-1-V1.json)
- Task 2 V0: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/74cbf405ea85414ebfa5d8cd7eab3e48); [raw result](/workspace/scratch/max-sales-benchmark/run-20261130T100556Z/task-2-V0.json)
- Task 2 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e9b7ff26d941419fa378590dcffd3941); [raw result](/workspace/scratch/max-sales-benchmark/run-20261130T100556Z/task-2-V1.json)
- Task 3 V0: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/f6eb88e4534544b8ae307198e8cc8034); [raw result](/workspace/scratch/max-sales-benchmark/run-20261130T100556Z/task-3-V0.json)
- Task 3 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/0f39bfde85f54bb3b293f378207c4057); [raw result](/workspace/scratch/max-sales-benchmark/run-20261130T100556Z/task-3-V1.json)
- Task 4 V0: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5421fb20c13f468cb563a9d7c7cb1a42); [raw result](/workspace/scratch/max-sales-benchmark/run-20261130T101337Z/task-4-V0.json)
- Task 4 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/887aa3d1df0042ce83381d91e60dbfb1); [raw result](/workspace/scratch/max-sales-benchmark/run-20261130T101337Z/task-4-V1.json)
- Task 5 V0: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/12adad845e434221a48788198ec2c12b); [raw result](/workspace/scratch/max-sales-benchmark/run-20261130T100556Z/task-5-V0.json)
- Task 5 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/643b923fe47c4756974a81b022cc71df); [raw result](/workspace/scratch/max-sales-benchmark/run-20261130T100556Z/task-5-V1.json)
