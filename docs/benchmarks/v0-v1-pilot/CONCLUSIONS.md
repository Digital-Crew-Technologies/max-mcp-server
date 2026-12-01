# V0–V1 pilot conclusions — 2026-11-30

V0 (447 flat tools) and V1 (46 grouped tools) expose the same 473 operations. Admin, purchase, and webhook-simulator flags stayed disabled. The model was GPT-6 Luna through OpenRouter, with Langfuse tracing and identical synthetic fixtures per paired task.

V0 passed 5/5 task rubrics using 21 LLM calls, 43 MCP calls, 2,301,555 total tokens and $0.02919794 inference cost. V1 passed 3/5 using 22 LLM calls, 47 MCP calls, 1,876,149 total tokens and $0.02376373.

V1 used approximately 18.5% fewer tokens and cost 18.6% less, but made more calls and completed fewer task rubrics. V0 performed better when prioritizing complete execution in this pilot. This does not establish that grouping inherently causes lower reliability.

V1's outreach draft lacked recipient-specific personalization. Its sales-intelligence answer selected the right opportunities and created follow-ups, but missed the required JSON/evidence-field output format. These are deterministic rubric findings, not independent semantic accuracy judgments.

One paired run per task, uncontrolled caching, simulated service latency, and fixture-based scoring limit generalization. Tasks 2 and 5 returned reports instead of publishing to Notion because production tools disable Notion writes. Task 4 was rerun in both architectures after missing simulator routes were added. Calibration and invalid runs were excluded from final comparison; they remain in scratch artifacts. All selected runs had their expected Langfuse observations read back.

Next phase: V2. Its architecture definition remains to be confirmed; no V2 implementation has started. Preserve model, task prompts, fixtures, operation coverage, optional flags and scoring when comparing architectures. Count discovery calls and schema-response tokens if V2 uses on-demand discovery.
