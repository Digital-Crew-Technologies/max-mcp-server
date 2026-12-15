# Max MCP benchmark

- Agent: light: `openai/gpt-6-luna`
- Task set: 506 tasks, seed 20261117, digest `7dde1e0e005fff7e`; sample of 40 (sample seed 1); 40 selected
- Catalog `light`: 9 tools, 9 operations, about 1,784 tokens of definitions (characters / 4)
- Catalog `full`: 47 tools, 513 operations, about 95,428 tokens of definitions (characters / 4)
- Spend ceiling: USD 3.00

## Acceptance gates

| Gate | Target | Measured | Status |
| --- | --- | --- | --- |
| Light: openai/gpt-6-luna, light catalog, light-tier tasks | ≥ 80% | 93.9% (31/33) | pass |
| Mean prompt tokens per step, light catalog: openai/gpt-6-luna | ≤ 4000 | 3905 | pass |

## Results by model and catalog

| Model · catalog | Tasks | Pass rate | Light tier | Heavy tier | Steps | Tool calls | Prompt tok/step | Prompt tok/task | Completion tok/task | p50 latency s | Cost/task USD | p90 cost/task | Total USD | Unsimulated calls |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| openai/gpt-6-luna · light | 40 | 90.0% | 93.9% (33) | 71.4% (7) | 6.3 | 5.8 | 3905 | 24505 | 268 | 6.2 | 0.0008 | 0.0016 | 0.03 | 6 |
| openai/gpt-6-luna · full | 40 | 82.5% | 90.9% (33) | 42.9% (7) | 3.7 | 2.9 | 97065 | 359140 | 168 | 6.4 | 0.0048 | 0.0138 | 0.19 | 6 |

## Pass rate by dimension

|  | openai/gpt-6-luna · light | openai/gpt-6-luna · full |
| --- | --- | --- |
| disambiguation | 100.0% (1) | 100.0% (1) |
| lookup | 84.6% (13) | 92.3% (13) |
| multi_step_read | 83.3% (6) | 66.7% (6) |
| pagination | 100.0% (2) | 50.0% (2) |
| phrasing | 100.0% (2) | 100.0% (2) |
| recovery | 100.0% (1) | 0.0% (1) |
| regression | 100.0% (1) | 100.0% (1) |
| relative_date | 100.0% (2) | 100.0% (2) |
| single_match | 100.0% (2) | 50.0% (2) |
| unsatisfiable | 100.0% (2) | 100.0% (2) |
| write | 87.5% (8) | 87.5% (8) |

## Pass rate by domain

|  | openai/gpt-6-luna · light | openai/gpt-6-luna · full |
| --- | --- | --- |
| analytics | 100.0% (2) | 100.0% (2) |
| calendar | 100.0% (1) | 100.0% (1) |
| campaigns | 100.0% (4) | 100.0% (4) |
| claire | 0.0% (2) | 100.0% (2) |
| classification | 100.0% (1) | 100.0% (1) |
| deals | 75.0% (4) | 50.0% (4) |
| deliverability | 100.0% (1) | 100.0% (1) |
| getleads | 100.0% (1) | 100.0% (1) |
| inbox | 100.0% (3) | 100.0% (3) |
| intent | 100.0% (1) | 100.0% (1) |
| linkedin | 100.0% (3) | 100.0% (3) |
| lists | 83.3% (6) | 66.7% (6) |
| meetinglinks | 100.0% (1) | 100.0% (1) |
| organizations | 100.0% (1) | 100.0% (1) |
| prospects | 100.0% (2) | 100.0% (2) |
| social | 100.0% (1) | 100.0% (1) |
| tasks | 100.0% (6) | 50.0% (6) |

## Pass rate by language and style

|  | openai/gpt-6-luna · light | openai/gpt-6-luna · full |
| --- | --- | --- |
| en · terse | 92.3% (13) | 76.9% (13) |
| en · verbose | 100.0% (9) | 100.0% (9) |
| fr · terse | 88.9% (9) | 77.8% (9) |
| fr · verbose | 77.8% (9) | 77.8% (9) |

## Production regressions

|  | openai/gpt-6-luna · light | openai/gpt-6-luna · full |
| --- | --- | --- |
| partial-read-reported-as-complete | 100.0% (1) | 100.0% (1) |

## Failure clusters

| Failed check | Template | Count | Cells | Example | First hint |
| --- | --- | --- | --- | --- | --- |
| answer_missing_value | owner-leaderboard | 3 | openai/gpt-6-luna · full; openai/gpt-6-luna · light | owner-leaderboard-01: answer lacks number 505000 | The value was not found or not reported: check that the operation returns it under an obvious field and that its description says so. |
| state_mismatch | committee-list-and-enroll | 2 | openai/gpt-6-luna · full; openai/gpt-6-luna · light | committee-list-and-enroll-02: Henrik Fennoix is enrolled (0 matching records) | The write did not land as asked: check required arguments, id lookups and the error message of a refused write. |
| answer_missing_value | claire-research | 1 | openai/gpt-6-luna · light | claire-research-02: answer lacks number 61 | The value was not found or not reported: check that the operation returns it under an obvious field and that its description says so. |
| required_operation_missing | claire-research | 1 | openai/gpt-6-luna · light | claire-research-02: Claire's search was used | The right operation was never called: its name or the first line of its description does not match how users phrase the request. |
| answer_missing_value | claire-verify-email | 1 | openai/gpt-6-luna · light | claire-verify-email-02: answer lacks one of [text catch_all, text catch-all, text catch all] | The value was not found or not reported: check that the operation returns it under an obvious field and that its description says so. |
| required_operation_missing | claire-verify-email | 1 | openai/gpt-6-luna · light | claire-verify-email-02: the verification was run | The right operation was never called: its name or the first line of its description does not match how users phrase the request. |
| tool_calls_over_budget | complete-task | 1 | openai/gpt-6-luna · full | complete-task-03: 7 tool calls, budget 6 | Too many tool calls: a composite operation or a filter argument would replace the chain of lookups. |
| answer_missing_value | list-country-count | 1 | openai/gpt-6-luna · full | list-country-count-05: answer lacks number 9 | The value was not found or not reported: check that the operation returns it under an obvious field and that its description says so. |
| steps_over_budget | one-task-match | 1 | openai/gpt-6-luna · full | one-task-match-01: 9 model steps, budget 8 | Too many model turns: a composite operation would replace the chain of lookups. |
| tool_calls_over_budget | one-task-match | 1 | openai/gpt-6-luna · full | one-task-match-01: 8 tool calls, budget 6 | Too many tool calls: a composite operation or a filter argument would replace the chain of lookups. |
| steps_over_budget | owner-leaderboard | 1 | openai/gpt-6-luna · full | owner-leaderboard-01: 11 model steps, budget 8 | Too many model turns: a composite operation would replace the chain of lookups. |
| tool_calls_over_budget | owner-leaderboard | 1 | openai/gpt-6-luna · full | owner-leaderboard-01: 11 tool calls, budget 6 | Too many tool calls: a composite operation or a filter argument would replace the chain of lookups. |
