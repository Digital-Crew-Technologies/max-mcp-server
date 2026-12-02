# Max tool discovery (V2M) vs Max today (V1): live benchmark, 2026-12-02

Same model (`openai/gpt-6.1-terra`, low reasoning, OpenAI-only routing), same 15 workflows, fixtures, scoring and call caps. All optional admin, simulator and purchase tools off; both expose 473 operations. One run per task, alternating which architecture goes first. Total spend $0.69.

- **V1**: what Max sends today: the 46-tool grouped catalog on every model call.
- **V2M**: Max's discovery behind `MAX_TOOL_TIERING` (max-agent PR #1570), run through max-agent's own module: `request_tools` → `get_operation_schema` → `invoke`, nothing preloaded.

| Metric | V1 (today) | V2M (discovery) | Change |
|---|---:|---:|---:|
| Workflows passed (valid) | 15/15 | 15/15 | same |
| Total tokens | 4,725,388 | 800,916 | -83.1% |
| Input tokens | 4,715,907 | 789,241 | -83.3% |
| Cached input tokens | 4,577,756 | 666,072 | -85.4% |
| Output tokens | 9,481 | 11,675 | +23.1% |
| Inference cost (USD) | 0.4489 | 0.2456 | -45.3% |
| Cost excluding task 1 (cache warm-up, see below) | 0.3383 | 0.2196 | -35.1% |
| LLM calls | 55 | 99 | +80.0% |
| MCP tool calls | 87 | 124 | +42.5% |
| — discovery / execution | 0 / 87 | 41 / 83 | |
| Tool errors | 2 | 0 | -100.0% |
| LLM seconds | 220.6 | 265.3 | +20.3% |
| Wall seconds incl. telemetry | 330.3 | 393.3 | +19.1% |

## Per task

| Task | V1 LLM/MCP | V2M LLM/MCP | V1 tokens | V2M tokens | V1 USD | V2M USD | V1 s | V2M s |
|---:|---|---|---:|---:|---:|---:|---:|---:|
| 1 | 2/1 | 10/9 | 167,177 | 94,562 | 0.1106 | 0.0260 | 9.6 | 33.5 |
| 2 | 2/1 | 4/3 | 166,033 | 13,892 | 0.0104 | 0.0042 | 10.6 | 14.3 |
| 3 | 5/15 | 7/14 | 424,789 | 42,556 | 0.0299 | 0.0136 | 36.1 | 28.2 |
| 4 | 6/17 | 9/20 | 521,425 | 112,684 | 0.0470 | 0.0389 | 52.6 | 54.5 |
| 5 | 3/11 | 5/12 | 257,635 | 43,404 | 0.0248 | 0.0221 | 30.9 | 30.0 |
| 6 | 2/1 | 4/3 | 165,520 | 14,885 | 0.0087 | 0.0035 | 8.9 | 12.4 |
| 7 | 2/1 | 4/3 | 165,832 | 17,326 | 0.0096 | 0.0055 | 9.8 | 11.2 |
| 8 | 2/1 | 5/4 | 166,090 | 20,899 | 0.0099 | 0.0058 | 8.9 | 12.8 |
| 9 | 2/1 | 4/3 | 166,203 | 14,009 | 0.0103 | 0.0045 | 11.0 | 14.7 |
| 10 | 4/8 | 9/11 | 335,981 | 64,707 | 0.0248 | 0.0194 | 26.9 | 35.2 |
| 11 | 3/2 | 5/7 | 248,945 | 24,756 | 0.0139 | 0.0081 | 12.0 | 17.3 |
| 12 | 4/3 | 6/5 | 334,279 | 37,706 | 0.0224 | 0.0153 | 22.3 | 24.6 |
| 13 | 3/9 | 6/10 | 250,832 | 29,225 | 0.0173 | 0.0094 | 21.8 | 23.0 |
| 14 | 8/7 | 11/10 | 761,858 | 188,970 | 0.0723 | 0.0521 | 36.5 | 48.7 |
| 15 | 7/9 | 10/10 | 592,789 | 81,335 | 0.0369 | 0.0172 | 32.4 | 33.0 |

## Reading the results

- **Tokens fall sharply; cost falls less.** The grouped catalog is mostly served from the provider's prompt cache (V1: 97% of input cached; V2M: 84%), so discounted cached tokens dominate V1's input. A model or provider without prompt caching would see a larger cost gap.
- **Task 1 is a cache warm-up outlier.** V1 ran first on task 1 and paid $0.1106 for it, about 10× its other single-step tasks, while the cache filled. Excluding task 1 the cost change is shown separately above.
- **More calls, modestly slower.** Discovery adds model calls; wall time rises less than the call count because each call carries far less input.
- **Fewer discovery calls than the benchmark-only V2.** Max's flow has no `list_domains` call (the index is in the `request_tools` description) and batches schema lookups.

## Limitations

- One run per task/architecture: not a statistical ranking. Caching was not controlled.
- Max's chat handler around the tools (persona, write-approval cards, step prepayment) is not exercised; writes run against the simulator for both architectures, so outcomes are comparable.
- Scoring is a deterministic structural rubric over simulator state and report fields, not an independent semantic judgment. Service latency is simulated.

## Langfuse traces

- Task 1 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a614ef1f656e43a5a5d0a2dfe747370b)
- Task 1 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/7838a0481c234b03b7391f350edcae51)
- Task 2 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1cda15249b9447f698d08cc9a8a33acb)
- Task 2 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/1a3cb92c95774f2aba04aadd06b7ac18)
- Task 3 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/524b48654a6a4ea48bad64b73b36781e)
- Task 3 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a1bdea8a8541455fb0b8c8b8db8ea222)
- Task 4 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/ce6df5de0e9e42e3bd848ba8570f249c)
- Task 4 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a223a9344f5b45a6931ffc07a8e56ac7)
- Task 5 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/26c2c4861db245258edb1aa8d0b3bbe1)
- Task 5 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/d6def58ede554d09bda0774beb16979c)
- Task 6 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/8bbc24eaec11405e9e26c08a456b75b6)
- Task 6 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b2d974aee15947538efa97948ac8cd16)
- Task 7 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/80a71581e04f4996bc3cdcf7e9543a68)
- Task 7 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/f212dbc3ec264f01898b7a3c3702bdd5)
- Task 8 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/4e38033f5d3f4c5ab1f0e58ea373c4f2)
- Task 8 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/efdbe489349a4b3f8ba2b384bcbdff84)
- Task 9 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/39b2089352b04cedbc211200c06cff34)
- Task 9 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b6ce1c4d5f8f4258929e71ebd5a5059f)
- Task 10 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/ad473768605744c89e4369143071b6e1)
- Task 10 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/50e60680c1934982a3610ea316fa1741)
- Task 11 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/22a2280146234ba397328189f8bd7743)
- Task 11 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/a1abbe65ce0f46689d31758060459548)
- Task 12 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/dab725e640cf4ee78934e609e6bf91f3)
- Task 12 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/3d823f9f7ed24f26a1f0643e0f381e2b)
- Task 13 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/04cd3f9f11e24c3594a41fe191658ef9)
- Task 13 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/b4fa64576a6843238925490153d5c2ba)
- Task 14 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/eb22b2a5ebc74c84a8653ac142112ced)
- Task 14 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/2257f11116bc4864b032f02e145a8628)
- Task 15 V1: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/dc6ecd438de04b438b2ec4b5568dac71)
- Task 15 V2M: [trace](https://cloud.langfuse.com/project/cmx3293ip00muad0lsz6v0nei/traces/45f345cfa0db4e69bbfe4684369d547a)
