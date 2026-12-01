# V3.2 high-reasoning experiment

Change only Terra6.1's request reasoning effort from low to high. Model routing,
all15 task prompts, corrected fixtures/scoring, two tools,473 operations, optional
flags,20-round cap,100 outer/underlying attempt caps,6000 output-token cap, and
metadata/schema/execution output limits remain unchanged. No parallel execution,
cache or additional task-planning instructions are introduced.

The runner has an explicit `--reasoning-effort` option (default low), echoed in
model requests, Langfuse metadata, saved results and manifest. An offline request
comparison verified that low/high model request bodies differ only in effort.
Replacing run.py with its pre-change bytes reproduces the prior readiness hash,
proving the remaining harness source and dependencies are unchanged. All15 V3.2
reference cases passed again, including the native enrichment recovery workflow.

Compare against the preserved corrected low results in ../v32/results.json.
Record complete/valid outcomes, costs, usage including reasoning tokens, latency,
LLM/discovery/execution/underlying calls and errors. Count a completed pass only
when status is finished and the valid rubric passes. Do not repair fixtures or
change the architecture mid-run. Any new unsupported path is a calibration limit,
not an architecture or reasoning failure. One run per task is exploratory;
provider caching/load and sampling variation are uncontrolled.
