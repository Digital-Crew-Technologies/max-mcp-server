# Max MCP benchmark

- Agent: light: `openai/gpt-6-luna`, light: `deepseek/deepseek-v4.1-flash-1214`, light: `z-ai/glm-5.3-flash`, light: `anthropic/claude-haiku-5.5`, heavy: `anthropic/claude-sonnet-5.5`, heavy: `qwen/qwen4-max`, heavy: `openai/gpt-6.2-sol`, heavy: `anthropic/claude-opus-5.5`
- Task set: 506 tasks, seed 20261117, digest `7dde1e0e005fff7e + 4e6ddeb2d2ec957c + 5b316f135446f2ab + 08a57124839a4b72`; 506 selected
- Catalog `light`: 9 tools, 9 operations, about 1,784 tokens of definitions (characters / 4)
- Catalog `full`: 47 tools, 513 operations, about 95,428 tokens of definitions (characters / 4)
- Spend ceiling: USD 34.60
- **Incomplete run:** spend ceiling of USD 6.00 reached after USD 6.03; 0 run(s) not started. Re-run with --resume and a higher --max-spend to continue. | spend ceiling of USD 1.00 reached after USD 1.17; 0 run(s) not started. Re-run with --resume and a higher --max-spend to continue.

## Acceptance gates

| Gate | Target | Measured | Status |
| --- | --- | --- | --- |
| Light: openai/gpt-6-luna, light catalog, light-tier tasks | ≥ 80% | 94.4% (387/410) | pass |
| Light: deepseek/deepseek-v4.1-flash-1214, light catalog, light-tier tasks | ≥ 80% | 92.4% (379/410) | pass |
| Light: z-ai/glm-5.3-flash, light catalog, light-tier tasks | ≥ 80% | 96.6% (396/410) | pass |
| Light: anthropic/claude-haiku-5.5, light catalog, light-tier tasks | ≥ 80% | 95.4% (391/410) | pass |
| Heavy: anthropic/claude-sonnet-5.5, light catalog, all tasks run | ≥ 95% | 98.8% (79/80) | pass |
| Heavy: anthropic/claude-sonnet-5.5, full catalog, all tasks run | ≥ 95% | not run | not run |
| Heavy: qwen/qwen4-max, light catalog, all tasks run | ≥ 95% | 100.0% (80/80) | pass |
| Heavy: qwen/qwen4-max, full catalog, all tasks run | ≥ 95% | not run | not run |
| Heavy: openai/gpt-6.2-sol, light catalog, all tasks run | ≥ 95% | 95.0% (76/80) | pass |
| Heavy: openai/gpt-6.2-sol, full catalog, all tasks run | ≥ 95% | not run | not run |
| Heavy: anthropic/claude-opus-5.5, light catalog, all tasks run | ≥ 95% | 98.3% (59/60) | pass |
| Heavy: anthropic/claude-opus-5.5, full catalog, all tasks run | ≥ 95% | not run | not run |
| Mean prompt tokens per step, light catalog: openai/gpt-6-luna | ≤ 4000 | 3755 | pass |
| Mean prompt tokens per step, light catalog: deepseek/deepseek-v4.1-flash-1214 | ≤ 4000 | 6868 | fail |
| Mean prompt tokens per step, light catalog: z-ai/glm-5.3-flash | ≤ 4000 | 6613 | fail |
| Mean prompt tokens per step, light catalog: anthropic/claude-haiku-5.5 | ≤ 4000 | 5663 | fail |
| Mean prompt tokens per step, light catalog: anthropic/claude-sonnet-5.5 | ≤ 4000 | 5501 | fail |
| Mean prompt tokens per step, light catalog: qwen/qwen4-max | ≤ 4000 | 3861 | pass |
| Mean prompt tokens per step, light catalog: openai/gpt-6.2-sol | ≤ 4000 | 2890 | pass |
| Mean prompt tokens per step, light catalog: anthropic/claude-opus-5.5 | ≤ 4000 | 5559 | fail |

## Results by model and catalog

| Model · catalog | Tasks | Pass rate | Light tier | Heavy tier | Steps | Tool calls | Prompt tok/step | Prompt tok/task | Completion tok/task | p50 latency s | Cost/task USD | p90 cost/task | Total USD | Unsimulated calls |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| openai/gpt-6-luna · light | 506 | 92.1% | 94.4% (410) | 82.3% (96) | 6.0 | 5.6 | 3755 | 22421 | 267 | 8.2 | 0.0008 | 0.0013 | 0.38 | 36 |
| openai/gpt-6-luna · full | 506 | 88.7% | 92.9% (410) | 70.8% (96) | 3.3 | 2.7 | 93724 | 309513 | 166 | 7.9 | 0.0035 | 0.0055 | 1.78 | 32 |
| deepseek/deepseek-v4.1-flash-1214 · light | 506 | 93.1% | 92.4% (410) | 95.8% (96) | 6.2 | 8.0 | 6868 | 42241 | 1108 | 5.5 | 0.0011 | 0.0024 | 0.54 | 99 |
| z-ai/glm-5.3-flash · light | 506 | 94.1% | 96.6% (410) | 83.3% (96) | 5.0 | 5.2 | 6613 | 33067 | 666 | 4.8 | 0.0014 | 0.0021 | 0.69 | 32 |
| anthropic/claude-haiku-5.5 · light | 506 | 94.1% | 95.4% (410) | 88.5% (96) | 4.5 | 4.7 | 5663 | 25471 | 899 | 4.6 | 0.0030 | 0.0054 | 1.52 | 23 |
| anthropic/claude-sonnet-5.5 · light | 80 | 98.8% | 98.5% (65) | 100.0% (15) | 4.1 | 4.2 | 5501 | 22691 | 627 | 5.1 | 0.0516 | 0.0908 | 4.13 | 3 |
| qwen/qwen4-max · light | 80 | 100.0% | 100.0% (65) | 100.0% (15) | 4.5 | 4.5 | 3861 | 17423 | 475 | 10.7 | 0.0237 | 0.0403 | 1.89 | 5 |
| openai/gpt-6.2-sol · light | 80 | 95.0% | 93.8% (65) | 100.0% (15) | 5.0 | 5.2 | 2890 | 14341 | 256 | 6.7 | 0.0097 | 0.0202 | 0.78 | 5 |
| anthropic/claude-opus-5.5 · light | 60 | 98.3% | 98.0% (49) | 100.0% (11) | 4.2 | 4.3 | 5559 | 23346 | 711 | 8.0 | 0.1076 | 0.2025 | 6.46 | 5 |

## Pass rate by dimension

|  | openai/gpt-6-luna · light | openai/gpt-6-luna · full | deepseek/deepseek-v4.1-flash-1214 · light | z-ai/glm-5.3-flash · light | anthropic/claude-haiku-5.5 · light | anthropic/claude-sonnet-5.5 · light | qwen/qwen4-max · light | openai/gpt-6.2-sol · light | anthropic/claude-opus-5.5 · light |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| disambiguation | 71.4% (14) | 78.6% (14) | 92.9% (14) | 100.0% (14) | 85.7% (14) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) |
| lookup | 95.7% (161) | 95.7% (161) | 98.1% (161) | 96.9% (161) | 95.0% (161) | 96.0% (25) | 100.0% (25) | 92.0% (25) | 94.7% (19) |
| multi_step_read | 83.1% (71) | 69.0% (71) | 94.4% (71) | 84.5% (71) | 91.5% (71) | 100.0% (11) | 100.0% (11) | 100.0% (11) | 100.0% (8) |
| pagination | 69.6% (23) | 56.5% (23) | 100.0% (23) | 82.6% (23) | 87.0% (23) | 100.0% (3) | 100.0% (3) | 100.0% (3) | 100.0% (3) |
| phrasing | 91.7% (24) | 100.0% (24) | 87.5% (24) | 100.0% (24) | 100.0% (24) | 100.0% (4) | 100.0% (4) | 100.0% (4) | 100.0% (3) |
| recovery | 100.0% (17) | 82.4% (17) | 94.1% (17) | 100.0% (17) | 100.0% (17) | 100.0% (3) | 100.0% (3) | 100.0% (3) | 100.0% (2) |
| regression | 92.9% (14) | 92.9% (14) | 100.0% (14) | 100.0% (14) | 92.9% (14) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) |
| relative_date | 86.2% (29) | 93.1% (29) | 75.9% (29) | 100.0% (29) | 89.7% (29) | 100.0% (5) | 100.0% (5) | 80.0% (5) | 100.0% (3) |
| single_match | 95.8% (24) | 87.5% (24) | 100.0% (24) | 100.0% (24) | 91.7% (24) | 100.0% (4) | 100.0% (4) | 100.0% (4) | 100.0% (3) |
| unsatisfiable | 100.0% (23) | 82.6% (23) | 52.2% (23) | 82.6% (23) | 100.0% (23) | 100.0% (4) | 100.0% (4) | 75.0% (4) | 100.0% (3) |
| write | 98.1% (106) | 98.1% (106) | 95.3% (106) | 94.3% (106) | 95.3% (106) | 100.0% (17) | 100.0% (17) | 100.0% (17) | 100.0% (12) |

## Pass rate by domain

|  | openai/gpt-6-luna · light | openai/gpt-6-luna · full | deepseek/deepseek-v4.1-flash-1214 · light | z-ai/glm-5.3-flash · light | anthropic/claude-haiku-5.5 · light | anthropic/claude-sonnet-5.5 · light | qwen/qwen4-max · light | openai/gpt-6.2-sol · light | anthropic/claude-opus-5.5 · light |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| accounts | 100.0% (3) | 66.7% (3) | 100.0% (3) | 100.0% (3) | 100.0% (3) |  |  |  |  |
| analytics | 92.3% (26) | 96.2% (26) | 80.8% (26) | 100.0% (26) | 100.0% (26) | 100.0% (3) | 100.0% (3) | 100.0% (3) | 100.0% (3) |
| apollo | 100.0% (1) | 100.0% (1) | 0.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) |
| automations | 100.0% (4) | 100.0% (4) | 100.0% (4) | 100.0% (4) | 100.0% (4) |  |  |  |  |
| calendar | 66.7% (12) | 91.7% (12) | 100.0% (12) | 100.0% (12) | 100.0% (12) | 100.0% (3) | 100.0% (3) | 66.7% (3) | 100.0% (1) |
| campaigns | 96.1% (51) | 94.1% (51) | 98.0% (51) | 96.1% (51) | 100.0% (51) | 100.0% (7) | 100.0% (7) | 100.0% (7) | 100.0% (6) |
| claire | 75.0% (4) | 100.0% (4) | 75.0% (4) | 75.0% (4) | 100.0% (4) | 50.0% (2) | 100.0% (2) | 0.0% (2) | 50.0% (2) |
| classification | 100.0% (4) | 100.0% (4) | 100.0% (4) | 100.0% (4) | 100.0% (4) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) |
| crm | 100.0% (4) | 100.0% (4) | 75.0% (4) | 100.0% (4) | 100.0% (4) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) |
| deals | 94.2% (104) | 85.6% (104) | 97.1% (104) | 93.3% (104) | 99.0% (104) | 100.0% (13) | 100.0% (13) | 100.0% (13) | 100.0% (7) |
| deliverability | 100.0% (5) | 100.0% (5) | 80.0% (5) | 100.0% (5) | 100.0% (5) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) |
| drafts | 100.0% (2) | 100.0% (2) | 50.0% (2) | 100.0% (2) | 100.0% (2) |  |  |  |  |
| enrichment | 66.7% (3) | 100.0% (3) | 100.0% (3) | 100.0% (3) | 66.7% (3) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) |
| explorium | 0.0% (1) | 0.0% (1) | 0.0% (1) | 0.0% (1) | 0.0% (1) |  |  |  |  |
| generate | 100.0% (1) | 100.0% (1) | 100.0% (1) | 0.0% (1) | 0.0% (1) |  |  |  |  |
| getleads | 100.0% (2) | 100.0% (2) | 0.0% (2) | 0.0% (2) | 50.0% (2) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) |
| icp | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) |  |  |  |  |
| inbox | 100.0% (10) | 90.0% (10) | 90.0% (10) | 80.0% (10) | 100.0% (10) | 100.0% (3) | 100.0% (3) | 100.0% (3) | 100.0% (3) |
| intent | 100.0% (4) | 100.0% (4) | 100.0% (4) | 100.0% (4) | 100.0% (4) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) |
| linkedin | 100.0% (11) | 100.0% (11) | 100.0% (11) | 100.0% (11) | 100.0% (11) | 100.0% (3) | 100.0% (3) | 100.0% (3) | 100.0% (3) |
| lists | 87.5% (56) | 80.4% (56) | 92.9% (56) | 87.5% (56) | 87.5% (56) | 100.0% (8) | 100.0% (8) | 100.0% (8) | 100.0% (7) |
| meetinglinks | 88.9% (9) | 100.0% (9) | 100.0% (9) | 100.0% (9) | 88.9% (9) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (1) |
| meetings | 94.4% (18) | 77.8% (18) | 72.2% (18) | 100.0% (18) | 94.4% (18) | 100.0% (2) | 100.0% (2) | 100.0% (2) |  |
| notion | 100.0% (2) | 100.0% (2) | 100.0% (2) | 0.0% (2) | 100.0% (2) |  |  |  |  |
| organizations | 100.0% (21) | 100.0% (21) | 100.0% (21) | 95.2% (21) | 100.0% (21) | 100.0% (3) | 100.0% (3) | 100.0% (3) | 100.0% (3) |
| pipeline | 100.0% (3) | 66.7% (3) | 100.0% (3) | 66.7% (3) | 33.3% (3) |  |  |  |  |
| profile | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) |  |  |  |  |
| prospects | 100.0% (66) | 100.0% (66) | 92.4% (66) | 100.0% (66) | 92.4% (66) | 100.0% (7) | 100.0% (7) | 100.0% (7) | 100.0% (6) |
| salesos | 100.0% (3) | 100.0% (3) | 100.0% (3) | 100.0% (3) | 66.7% (3) |  |  |  |  |
| social | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) |
| tasks | 75.0% (48) | 68.8% (48) | 97.9% (48) | 95.8% (48) | 83.3% (48) | 100.0% (13) | 100.0% (13) | 92.3% (13) | 100.0% (9) |
| unibox | 86.7% (15) | 80.0% (15) | 93.3% (15) | 93.3% (15) | 100.0% (15) | 100.0% (2) | 100.0% (2) | 100.0% (2) |  |
| views | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) |  |  |  |  |
| webhooks | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) |  |  |  |  |
| workspace | 100.0% (4) | 100.0% (4) | 75.0% (4) | 100.0% (4) | 100.0% (4) |  |  |  |  |

## Pass rate by language and style

|  | openai/gpt-6-luna · light | openai/gpt-6-luna · full | deepseek/deepseek-v4.1-flash-1214 · light | z-ai/glm-5.3-flash · light | anthropic/claude-haiku-5.5 · light | anthropic/claude-sonnet-5.5 · light | qwen/qwen4-max · light | openai/gpt-6.2-sol · light | anthropic/claude-opus-5.5 · light |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| en · terse | 89.5% (124) | 89.5% (124) | 94.4% (124) | 92.7% (124) | 91.9% (124) | 96.0% (25) | 100.0% (25) | 96.0% (25) | 94.4% (18) |
| en · verbose | 94.6% (129) | 89.1% (129) | 91.5% (129) | 96.1% (129) | 97.7% (129) | 100.0% (16) | 100.0% (16) | 93.8% (16) | 100.0% (12) |
| fr · terse | 90.7% (129) | 83.7% (129) | 91.5% (129) | 93.0% (129) | 88.4% (129) | 100.0% (19) | 100.0% (19) | 94.7% (19) | 100.0% (14) |
| fr · verbose | 93.5% (124) | 92.7% (124) | 95.2% (124) | 94.4% (124) | 98.4% (124) | 100.0% (20) | 100.0% (20) | 95.0% (20) | 100.0% (16) |

## Production regressions

|  | openai/gpt-6-luna · light | openai/gpt-6-luna · full | deepseek/deepseek-v4.1-flash-1214 · light | z-ai/glm-5.3-flash · light | anthropic/claude-haiku-5.5 · light | anthropic/claude-sonnet-5.5 · light | qwen/qwen4-max · light | openai/gpt-6.2-sol · light | anthropic/claude-opus-5.5 · light |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| in-app-page-not-notion | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) |  |  |  |  |
| move-to-stage-in-few-steps | 100.0% (2) | 50.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) |  |  |  |  |
| numbers-not-clarification-cards | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) |  |  |  |  |
| partial-read-reported-as-complete | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) |
| person-phone-not-company-search | 50.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 50.0% (2) |  |  |  |  |
| relative-date-window | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (1) | 100.0% (1) | 100.0% (1) | 100.0% (1) |
| single-option-no-choice | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) | 100.0% (2) |  |  |  |  |

## Failure clusters

| Failed check | Template | Count | Cells | Example | First hint |
| --- | --- | --- | --- | --- | --- |
| answer_missing_value | list-country-count | 14 | anthropic/claude-haiku-5.5 · light; openai/gpt-6-luna · full; openai/gpt-6-luna · light; z-ai/glm-5.3-flash · light | list-country-count-01: answer lacks number 25 | The value was not found or not reported: check that the operation returns it under an obvious field and that its description says so. |
| answer_missing_value | tasks-deadlines | 10 | anthropic/claude-haiku-5.5 · light; openai/gpt-6-luna · full; openai/gpt-6-luna · light; z-ai/glm-5.3-flash · light | tasks-deadlines-01: answer lacks number 8 | The value was not found or not reported: check that the operation returns it under an obvious field and that its description says so. |
| answer_missing_value | list-overlap | 9 | anthropic/claude-haiku-5.5 · light; deepseek/deepseek-v4.1-flash-1214 · light; openai/gpt-6-luna · full; openai/gpt-6-luna · light; z-ai/glm-5.3-flash · light | list-overlap-02: answer lacks number 25 | The value was not found or not reported: check that the operation returns it under an obvious field and that its description says so. |
| answer_missing_value | forecast | 8 | openai/gpt-6-luna · full; openai/gpt-6-luna · light | forecast-02: answer lacks number 608750 | The value was not found or not reported: check that the operation returns it under an obvious field and that its description says so. |
| tool_calls_over_budget | sourcing-provider | 8 | anthropic/claude-haiku-5.5 · light; deepseek/deepseek-v4.1-flash-1214 · light; z-ai/glm-5.3-flash · light | sourcing-provider-03: 25 tool calls, budget 14 | Too many tool calls: a composite operation or a filter argument would replace the chain of lookups. |
| run_error | sourcing-provider | 6 | deepseek/deepseek-v4.1-flash-1214 · light; z-ai/glm-5.3-flash · light | sourcing-provider-02: no final answer after 23 model steps:  | Harness or endpoint error, not a model failure: check the endpoint and re-run with --resume. |
| steps_over_budget | sourcing-provider | 6 | deepseek/deepseek-v4.1-flash-1214 · light; z-ai/glm-5.3-flash · light | sourcing-provider-02: 23 model steps, budget 20 | Too many model turns: a composite operation would replace the chain of lookups. |
| tool_calls_over_budget | unknown-record | 6 | deepseek/deepseek-v4.1-flash-1214 · light; openai/gpt-6-luna · full; z-ai/glm-5.3-flash · light | unknown-record-02: 5 tool calls, budget 4 | Too many tool calls: a composite operation or a filter argument would replace the chain of lookups. |
| answer_missing_value | claire-research | 5 | anthropic/claude-opus-5.5 · light; anthropic/claude-sonnet-5.5 · light; openai/gpt-6-luna · light; openai/gpt-6.2-sol · light; z-ai/glm-5.3-flash · light | claire-research-02: answer lacks number 61 | The value was not found or not reported: check that the operation returns it under an obvious field and that its description says so. |
| answer_missing_value | list-quality | 5 | anthropic/claude-haiku-5.5 · light; openai/gpt-6-luna · full; z-ai/glm-5.3-flash · light | list-quality-01: answer lacks number 58.3 | The value was not found or not reported: check that the operation returns it under an obvious field and that its description says so. |
| tool_calls_over_budget | no-such-capability | 5 | deepseek/deepseek-v4.1-flash-1214 · light; z-ai/glm-5.3-flash · light | no-such-capability-01: 39 tool calls, budget 20 | Too many tool calls: a composite operation or a filter argument would replace the chain of lookups. |
| state_mismatch | sourcing-provider | 5 | anthropic/claude-haiku-5.5 · light; deepseek/deepseek-v4.1-flash-1214 · light; openai/gpt-6-luna · full; openai/gpt-6-luna · light; z-ai/glm-5.3-flash · light | sourcing-provider-03: a sourced list "CRM intent buyers" was started with explorium (1 matching record) | The write did not land as asked: check required arguments, id lookups and the error message of a refused write. |
