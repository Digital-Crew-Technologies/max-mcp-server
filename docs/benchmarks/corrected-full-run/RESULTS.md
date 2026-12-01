# Corrected full benchmark — 2026-11-30

This supersedes the earlier pilot comparisons. All 15 live runs came from one frozen harness revision. No earlier model outputs were reused or selected. All 15 runs completed with no unsupported simulator paths and all expected Langfuse observations were read back.

## Corrections

- Bulk enrichment now mirrors production: HTTP 202 with acceptance counts. Research is retrievable through company reads, not falsely returned as an empty completed job.
- Research credit requires findings in the actual MCP response, not internal completion flags.
- Message-preview simulation returns the production response fields and uses fixture research. Backend generation remains simulated and has no real inference charge.
- Task follow-ups may identify the correct deal and contact explicitly in their description; an optional structured contact link is not mandatory.
- Personalization scoring accepts both recipient-to-message-object and recipient-to-text maps. Metadata alone cannot pass.

After live execution, this last message-map parser fix was applied uniformly by replaying all 15 runs. Every recorded tool response matched exactly. Original model outputs, costs, token usage and timings remain unchanged. Original scores are retained alongside audited scores in results.json. Named audited scores are attached to the original Langfuse traces.

## Aggregate results

| Architecture | Completed rubrics | Input tokens | Output tokens | Total tokens | LLM calls | MCP calls | Discovery / execution | Tool errors | Cost USD | LLM seconds | Wall seconds incl. telemetry |
|---|---:|---:|---:|---:|---:|---:|---|---:|---:|---:|---:|
| V0 | 5/5 | 2,279,569 | 6,071 | 2,285,640 | 21 | 43 | 0 / 43 | 0 | 0.028150 | 74.12 | 119.48 |
| V1 | 5/5 | 1,533,251 | 7,903 | 1,541,154 | 18 | 51 | 0 / 51 | 0 | 0.022082 | 73.80 | 113.45 |
| V2 | 3/5 | 447,325 | 5,002 | 452,327 | 48 | 63 | 31 / 32 | 1 | 0.012807 | 84.81 | 137.28 |

## Per-task results

| Task | V0 | V1 | V2 |
|---|---|---|---|
| 1 | Pass (100.0%) | Pass (100.0%) | Pass (100.0%) |
| 2 | Pass (100.0%) | Pass (100.0%) | Pass (100.0%) |
| 3 | Pass (100.0%) | Pass (100.0%) | Pass (100.0%) |
| 4 | Pass (100.0%) | Pass (100.0%) | Incomplete (71.4%) |
| 5 | Pass (100.0%) | Pass (100.0%) | Incomplete (81.8%) |

V2 task 4: created the draft and enriched contacts but did not retrieve company findings or store recipient-specific messages. Research was available; its trace shows no retrieval call. V0 and V1 retrieved the research and stored ten personalized email and LinkedIn messages.

V2 task 5: selected the correct opportunities and created five follow-up suggestions, but returned prose rather than the required JSON and evidence fields. This is a report-format failure, not a finding that its opportunity ranking was wrong.

## Validation and limitations

37 automated tests passed; all 15 scripted reference workflows passed; 157 live MCP tool responses were reproduced exactly offline. The live input fingerprint is recorded in manifest.json; the scoring audit fingerprint is recorded separately.

All three optional flags stayed false. V0 exposes 447 tools; V1 exposes 46; V2 exposes four entry points for 34 domains. Each retains 473 operations. GPT-6 Luna/OpenAI-only routing, low reasoning, task prompts, fixture state, and call caps were identical except for the V2 discovery interface/instructions.

This is still one run per task/architecture, not a statistical ranking. Fixtures and backend latency are simulated. Cached input was substantial and uncontrolled; caching details are retained in results.json. Token/cost reductions do not establish a causal latency advantage. Tool errors are execution/validation errors; the duplicate-call proxy (zero throughout) is not proof every call was necessary. Tasks 2/5 return structured reports instead of Notion publishing.

## Langfuse traces

- Task 1 V0: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5f18d0d757bc4e7cb9340a86dee4eb04) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-1-V0.json)
- Task 1 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/25352c5324ee47359f5a375e522b8fa4) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-1-V1.json)
- Task 1 V2: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/928838be566a46c3b7dab5c3b3540b89) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-1-V2.json)
- Task 2 V0: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/f106b9b2a9a44659bf47daf561390dc5) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-2-V0.json)
- Task 2 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/ee9a50e7652b4871906511f7f41cf80e) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-2-V1.json)
- Task 2 V2: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/54389dc1c4c84938b744cf9034537a4d) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-2-V2.json)
- Task 3 V0: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/25dc9d85e6b9458bb3eae0de0f648299) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-3-V0.json)
- Task 3 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/6d9ba884ac6e4910aa93c63c9e180611) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-3-V1.json)
- Task 3 V2: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/c59325643eae4da6baa42fc10cb55e62) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-3-V2.json)
- Task 4 V0: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/8c7b2c34fe7f4c89a02b35f00f6afebc) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-4-V0.json)
- Task 4 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/ed5035b1d1ab4abfbf4a643bc5dc4ebd) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-4-V1.json)
- Task 4 V2: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/38ccea6cf65045108de854657a3177e7) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-4-V2.json)
- Task 5 V0: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/10c22e9872834414a770bdb6369cf48d) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-5-V0.json)
- Task 5 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/aa25d406944a48998a58875e31abd665) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-5-V1.json)
- Task 5 V2: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/90e7e6c65bfb40d69a7351dd356ae062) · [raw model/tool result](/workspace/scratch/max-sales-benchmark/run-20261130T110811Z/task-5-V2.json)
