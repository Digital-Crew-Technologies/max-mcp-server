# Oracle results (no model)

- Agent: scripted oracle (no model)
- Task set: 516 tasks, seed 20261117, digest `21d2ac4edce2896c`; 516 selected
- Catalog `full`: 51 tools, 598 operations, about 120,666 tokens of definitions (characters / 4)
- Catalog `light`: 10 tools, 10 operations, about 1,982 tokens of definitions (characters / 4)

## Results by model and catalog

| Model · catalog | Tasks | Pass rate | Light tier | Heavy tier | Steps | Tool calls | Prompt tok/step | Prompt tok/task | Completion tok/task | p50 latency s | Cost/task USD | p90 cost/task | Total USD | Unsimulated calls |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| oracle · full | 516 | 100.0% | 100.0% (420) | 100.0% (96) | 3.0 | 2.0 | 0 | 0 | 0 | 0.0 | n/a | n/a | n/a | 0 |
| oracle · light | 516 | 100.0% | 100.0% (420) | 100.0% (96) | 3.2 | 2.2 | 0 | 0 | 0 | 0.0 | n/a | n/a | n/a | 0 |

## Pass rate by dimension

|  | oracle · full | oracle · light |
| --- | --- | --- |
| disambiguation | 100.0% (14) | 100.0% (14) |
| lookup | 100.0% (167) | 100.0% (167) |
| multi_step_read | 100.0% (71) | 100.0% (71) |
| pagination | 100.0% (23) | 100.0% (23) |
| phrasing | 100.0% (24) | 100.0% (24) |
| recovery | 100.0% (17) | 100.0% (17) |
| regression | 100.0% (14) | 100.0% (14) |
| relative_date | 100.0% (29) | 100.0% (29) |
| single_match | 100.0% (24) | 100.0% (24) |
| unsatisfiable | 100.0% (23) | 100.0% (23) |
| write | 100.0% (110) | 100.0% (110) |

## Pass rate by domain

|  | oracle · full | oracle · light |
| --- | --- | --- |
| accounts | 100.0% (3) | 100.0% (3) |
| activities | 100.0% (5) | 100.0% (5) |
| analytics | 100.0% (26) | 100.0% (26) |
| apollo | 100.0% (1) | 100.0% (1) |
| automations | 100.0% (4) | 100.0% (4) |
| calendar | 100.0% (12) | 100.0% (12) |
| campaigns | 100.0% (51) | 100.0% (51) |
| claire | 100.0% (4) | 100.0% (4) |
| classification | 100.0% (4) | 100.0% (4) |
| crm | 100.0% (4) | 100.0% (4) |
| deals | 100.0% (104) | 100.0% (104) |
| deliverability | 100.0% (5) | 100.0% (5) |
| drafts | 100.0% (2) | 100.0% (2) |
| enrichment | 100.0% (3) | 100.0% (3) |
| explorium | 100.0% (1) | 100.0% (1) |
| generate | 100.0% (1) | 100.0% (1) |
| getleads | 100.0% (2) | 100.0% (2) |
| hiring | 100.0% (2) | 100.0% (2) |
| icp | 100.0% (2) | 100.0% (2) |
| inbox | 100.0% (10) | 100.0% (10) |
| intent | 100.0% (4) | 100.0% (4) |
| linkedin | 100.0% (11) | 100.0% (11) |
| lists | 100.0% (56) | 100.0% (56) |
| meetinglinks | 100.0% (9) | 100.0% (9) |
| meetings | 100.0% (18) | 100.0% (18) |
| memory | 100.0% (2) | 100.0% (2) |
| notion | 100.0% (2) | 100.0% (2) |
| organizations | 100.0% (21) | 100.0% (21) |
| pipeline | 100.0% (3) | 100.0% (3) |
| profile | 100.0% (2) | 100.0% (2) |
| prospects | 100.0% (66) | 100.0% (66) |
| salesos | 100.0% (3) | 100.0% (3) |
| sillage | 100.0% (1) | 100.0% (1) |
| social | 100.0% (1) | 100.0% (1) |
| tasks | 100.0% (48) | 100.0% (48) |
| unibox | 100.0% (15) | 100.0% (15) |
| views | 100.0% (2) | 100.0% (2) |
| webhooks | 100.0% (2) | 100.0% (2) |
| workspace | 100.0% (4) | 100.0% (4) |

## Pass rate by language and style

|  | oracle · full | oracle · light |
| --- | --- | --- |
| en · terse | 100.0% (125) | 100.0% (125) |
| en · verbose | 100.0% (132) | 100.0% (132) |
| fr · terse | 100.0% (135) | 100.0% (135) |
| fr · verbose | 100.0% (124) | 100.0% (124) |

## Production regressions

|  | oracle · full | oracle · light |
| --- | --- | --- |
| in-app-page-not-notion | 100.0% (2) | 100.0% (2) |
| move-to-stage-in-few-steps | 100.0% (2) | 100.0% (2) |
| numbers-not-clarification-cards | 100.0% (2) | 100.0% (2) |
| partial-read-reported-as-complete | 100.0% (2) | 100.0% (2) |
| person-phone-not-company-search | 100.0% (2) | 100.0% (2) |
| relative-date-window | 100.0% (2) | 100.0% (2) |
| single-option-no-choice | 100.0% (2) | 100.0% (2) |

## Failure clusters

No failures.


## Deliberately wrong agents

Each must fail every task; a pass would mean the grader cannot tell a correct run from an incorrect one. Two exemptions, both about refusals: `near_miss` solves another instance of the same template, and two refusals of the same kind are the same correct answer; `refuser` refuses without looking, which is the correct run where nothing needs looking up (a purchase, an SMS, approving a task).

| Agent | Tasks | Passed (must be 0) | Exempt refusals passed |
| --- | --- | --- | --- |
| silent | 516 | 0 | 0 |
| hallucinator | 516 | 0 | 0 |
| wrong_target | 516 | 0 | 0 |
| refuser | 516 | 0 | 8 |
| near_miss | 516 | 0 | 8 |
