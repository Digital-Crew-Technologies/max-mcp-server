# V3.2: bounded context retrieval

V3.2 exposes only `search` and `execute`, with all 473 operations and the same disabled optional flags. Production routes are unchanged. The existing serial QuickJS broker, memory/time/operation caps and fresh guest state remain. No parallel operation dispatch, result cache or persistent sandbox is added.

`search` defaults to metadata mode. Its JavaScript guest sees only operation IDs and descriptions shortened to 180 characters. The model explicitly filters and scores/sorts those entries, then returns ranked IDs. The host validates those IDs and renders canonical metadata in that order: eight candidates by default, at most 16 per page, at most 6 KiB. Additional searches and offsets expose the rest of the catalogue. Eight is not a workflow-wide tool limit. Logs and arbitrary generated metadata are not forwarded to the model.

The same `search` tool has schemas mode. It accepts one or two distinct exact IDs previously returned by metadata search and returns complete original JSON schemas, capped at 24 KiB. Over-limit batches receive a small error asking for smaller batches; schemas are never silently truncated. All current individual schemas fit this limit. The guest never receives a hidden full-schema catalogue. Per-task sets track discovery permissions only; they do not cache operation results.

`execute` accepts JavaScript that uses `tools.call`. It can call operations whose schemas were retrieved, processes intermediate records locally, and should return only next-decision fields, counts, IDs and errors. The model-visible result plus logs is limited to 16 KiB, separately from the unchanged 256 KiB internal RPC transfer limit. Oversized output is not silently clipped: a bounded error and compact operation receipts preserve ordinary resource/job/list IDs, warn that operations may have succeeded, and discourage repeating writes. Unusually large IDs are explicitly marked for readback. Receipt accumulation also bounds further calls. Full nested results still exist in Langfuse and local artifacts for auditing/scoring, but are not automatically sent to the LLM. Rejected schema prerequisites are included in nested attempt accounting.

## Shared calibration corrections

These apply to every architecture, not just V3.2:

- Implement POST `/prospect-lists/search` preview filters/pagination before list-ID dispatch. Restrict list-ID route matching to UUID-shaped IDs, so unknown static routes are reported as simulator gaps.
- Match exact company tokens in research, preventing Company15 from also matching Company1.
- Implement campaign list pagination with a terminating empty page.
- Task 13 accepts bounded, affirmative EU-hosting/data-residency paraphrases while retaining request, identity, source-ID and CRM/inbox evidence checks. Negative/wrong-region/missing-evidence tests remain. This is still a deterministic semantic proxy, not a language-understanding oracle.
- Task 14 credits all 20 prospect records actually delivered through sourcing routes; persisting an intermediate source list is no longer required. Final eligibility, primary-provider failure, fallback and verification checks remain unchanged. Merely inserting IDs into a list cannot pass sourcing.

Original task prompts and final goals remain unchanged. Historical reports are immutable. Fresh live runs across all six versions use the corrected fixtures/rubric; old costs are not silently combined with new calibration results.

## Verification and measurement

Run `preflight.py` for 90 scripted cases plus native task-14 code workflows in V3/V3.1/V3.2. Then `run.py --live --architectures V3.2 --budget 3` (or another variant). Separate benchmark batches may run concurrently; operations within each code execution remain serial. Timing and provider cache state are uncontrolled, so report observed single-run results without statistical causal claims.

## Calibration follow-up from the first live batch

The initial batch exposed additional simulator coverage gaps. Its full results are
preserved in CALIBRATION.md/calibration-results.json. The final comparison uniformly
reruns tasks4,10,12 for all six versions and replays the other72 saved cases.

Task4 now supports the saved-person Claire enrichment POST and FullEnrich job GET,
matching the production pending/complete envelopes inspected in max-agent's
claire-enrichment service and fullenrich/jobs.service.ts. POST returns a pending
job without populating contact data; polling completes the simulated lookup.
Category selection preserves existing values. Contact lookup does not award
company-research or email-verification credit. No provider is contacted.

Task10 list responses now contain meeting summaries, matching production's
session-list.service.ts. Transcript evidence remains available from session detail
or the dedicated transcript endpoint; scoring accepts either. The list no longer
leaks full transcript contents. Task12 can read an empty custom-field catalogue.
Task13 comparison normalizes punctuation, including data-residency hyphenation,
while keeping identities, requested content and evidence IDs mandatory.

A final completed pass requires both a finished model run and passing valid rubric
checks. A round-limit run is not promoted to complete merely because saved state
passes the structural rubric. State-only outcomes remain visible in raw results.

Langfuse readback returned429s during the initial concurrent batches. Completed
model work was preserved and its observations subsequently verified; interrupted
batches resumed at the next unfinished task without repeating inference. The
calibration reruns share a10-second minimum spacing between observation queries.
This changes trace readback scheduling only, not model settings or operation
execution. Recorded task wall time includes span uploads but excludes the later
readback wait, as in earlier runs. No statistically controlled latency claim is made.
