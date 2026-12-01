# V2 rerun — 30 November 2026

Fresh V2-only rerun of all five workflows using `openai/gpt-6-luna` through OpenRouter. Prior results are preserved. Four discovery/execute tools expose 34 domains and 473 operations. Admin, webhook simulator and purchase flags remained disabled. Prompts, fixtures, scoring and model settings were unchanged.

**Full completion: 3/5 (60%).** This is deterministic fixture scoring, not independent semantic evaluation.

| Task | Completed | Rubric | Input tokens | Output tokens | LLM calls | MCP calls | Cost (USD) |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | Yes | 100.0% | 55,975 | 661 | 8 | 7 | $0.00226310 |
| 2 | Yes | 100.0% | 15,916 | 274 | 4 | 3 | $0.00053472 |
| 3 | Yes | 100.0% | 49,903 | 1,407 | 8 | 16 | $0.00207375 |
| 4 | No | 71.4% | 133,513 | 1,772 | 14 | 15 | $0.00406226 |
| 5 | No | 81.8% | 85,850 | 1,530 | 9 | 15 | $0.00327652 |

Total: 341,157 input + 5,644 output = **346,801 tokens**, **$0.01221034**, 43 LLM calls and 56 MCP calls (26 discovery, 30 execution). 3 tool errors; 0 identical successful duplicate calls.

LLM request time: 73.57s. Task wall time including telemetry: 128.82s (sum of recorded task durations, excluding setup and subsequent trace readback).

## Observed failures

- Task 3 recovered from an unknown operation ID (`tasks`) and completed.
- Task 4 made two schema requests containing guessed operation IDs, then recovered. It queued bulk research but never retrieved company findings. The saved draft uses generic first-name/company templates rather than research-based messages. The final answer explicitly admits the remaining work.
- Task 5 selected the correct five deals, cited evidence IDs and created all five follow-up suggestions. It returned a Markdown table instead of required JSON; the two structured report checks failed. This is output-format noncompliance, not an observed ranking error.

## Verification and limitations

All five V2 offline reference checks passed before live execution. All 56 recorded MCP responses replayed exactly, and all five scores reproduced. All 104 expected Langfuse observations were read back. No unsupported simulator routes or safety violations occurred. Source fingerprint stayed fixed.

One new run per task; stochastic variance and provider caching remain uncontrolled. Backend service latency is simulated. Tool errors and duplicate-call counts do not capture every semantically unnecessary call. Tasks 2/5 produce reports instead of Notion publishing; follow-ups remain suggestions. No production data was changed.

Raw artifacts: `/workspace/scratch/max-sales-benchmark/run-20261130T124024Z`

## Langfuse traces

- [Task 1](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b3f0746c7f674095acf72ab8254b1d4d)
- [Task 2](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a18efecc6e42427bb228da0cae26468d)
- [Task 3](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2a996e3646f2445ba6b7b79c1e1fcb98)
- [Task 4](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/32fa8cc09d0b4efa8a6ef6d512f3ea0d)
- [Task 5](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7258bb93d11745929da6e2ca9f35155a)
