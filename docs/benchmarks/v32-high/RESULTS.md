# V3.2: low versus high reasoning

Only the requested reasoning effort changes. Same Terra6.1 provider routing, tasks, prompts, corrected fixtures/scoring, tools and limits. Historical low results remain unchanged. A completed pass requires finished status plus passing valid rubric checks; a round-limit run is incomplete even if saved state passes.

| Metric | Low | High |
|---|---:|---:|
| Completed passes /15 | 11 | 12 |
| Valid runs /15 | 15 | 15 |
| Saved-state rubric passes /15 | 12 | 13 |
| LLM calls | 146 | 137 |
| Outer MCP calls | 135 | 169 |
| Discovery calls | 90 | 112 |
| Underlying operations | 125 | 123 |
| Outer tool errors | 3 | 3 |
| Input tokens | 913,867 | 1,191,528 |
| Output tokens | 13,200 | 24,978 |
| Total tokens | 927,067 | 1,216,506 |
| Reasoning tokens (part of output) | 442 | 5,755 |
| Cached input tokens | 779,767 | 1,023,380 |
| Inference cost USD | 0.268838 | 0.382476 |
| Task wall seconds incl span upload | 573.357260 | 811.962068 |
| LLM seconds | 387.378757 | 588.131239 |

## Tasks

| Task | Low | High | High LLM calls | High discovery |
|---|---|---|---:|---:|
| 1 | Pass | round_limit | 20 | 14 |
| 2 | Pass | Pass | 5 | 2 |
| 3 | Fail: exact_task_count, suggestions_only, task_deal-1, task_deal-2, task_deal-3 | Fail: exact_task_count, suggestions_only, task_deal-1, task_deal-2, task_deal-3 | 8 | 6 |
| 4 | round_limit | Pass | 15 | 22 |
| 5 | Fail: exact_task_count, suggestions_only, task_deal-1, task_deal-2, task_deal-3, task_deal-4, task_deal-5, evidence, sources_read | Fail: exact_task_count, suggestions_only, task_deal-1, task_deal-2, task_deal-3, task_deal-4, task_deal-5 | 10 | 11 |
| 6 | Pass | Pass | 4 | 2 |
| 7 | Pass | Pass | 4 | 2 |
| 8 | Pass | Pass | 4 | 2 |
| 9 | Pass | Pass | 4 | 2 |
| 10 | Pass | Pass | 10 | 7 |
| 11 | Pass | Pass | 6 | 5 |
| 12 | Pass | Pass | 7 | 5 |
| 13 | Pass | Pass | 7 | 7 |
| 14 | round_limit | Pass | 19 | 15 |
| 15 | Pass | Pass | 14 | 10 |

## Verification and limits

All15 V3.2 offline references passed. Request-level low/high regression check passed. Only run.py configuration/metadata changed; all other harness files and dependencies reproduce the previous readiness hash. Provider response effort echoed high on all 137 successful generations. All 444 expected Langfuse observations were read back.

The low baseline is the preserved corrected composite; this high run is a new single batch. Model sampling, provider caching and load remain uncontrolled. This is a pilot comparison, not a statistical estimate of reasoning-effort effects. All service operations are simulated. Shared task adaptations remain. No architecture, fixture, prompt or scoring fixes were introduced during the live run.

Raw high artifacts: `/workspace/scratch/max-sales-benchmark/run-20261130T173931911180Z-41b5d2e0`

## Traces

- [High task 1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7043a9315ca243509265b6a5dadf3b98)
- [High task 2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/15971d62f19f4b359a74e23cfb069618)
- [High task 3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a9a254786446413d87f8e544f7dccad2)
- [High task 4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b53421c74247401b9bcd4f5ab6196371)
- [High task 5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/725c98869e9446c3b4c67c37aae8dc0f)
- [High task 6](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/e26f45430880463d82ab80918257e3d3)
- [High task 7](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/aa2a8f4f1a404580b4015cbbfbd50e45)
- [High task 8](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/49f1303ce7344f19898c74fc4f195da6)
- [High task 9](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/19a9ae8d98fe4a069f954ceaa9a385c4)
- [High task 10](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/356481f48b3b45e48cc0b3c42c4077b0)
- [High task 11](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/008c0e3ec115409f90e7bd539df75c0c)
- [High task 12](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/83945afa79cc466881da4e2289c80880)
- [High task 13](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/4624ae0ff20741f99962baf481d2cf2e)
- [High task 14](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7c1ccede759b48af8c5b68ca933de483)
- [High task 15](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/5f87c46a307f42c4b9a0b93b0f9378b9)
