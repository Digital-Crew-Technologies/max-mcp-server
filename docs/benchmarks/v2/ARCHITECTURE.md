# V2: hierarchical operation discovery

The benchmark prototype exposes four MCP tools over the same 473 enabled operations:

1. `list_domains()` returns 34 domain descriptions and operation counts. These
   descriptions are also supplied upfront in the V2 system instructions.
2. `list_operations({domain})` returns exact operation IDs and descriptions, without schemas.
3. `get_operation_schema({operations: [...]})` returns exact per-operation schemas,
   including required fields. IDs are explicit; wildcards are not supported.
4. `execute_operation({operation, arguments})` validates the original Zod schema
   and calls the existing grouped handler through the MCP SDK. Handler validation,
   authorization, task suggestion requirements and Notion write restrictions remain.

For example, `crm.crm_list_deals` and `tasks.create_suggestion` are operation IDs.
Schemas returned during discovery remain in conversation history and can be reused.
No operation-specific schemas or operation names are included in the initial domain
directory. FullEnrich's nine standalone tools form `fullenrich`; profile tools join
`workspace`; list-specific meeting and task tools join `meetings` and `tasks`.

The catalogue is derived from production registrations, rather than a manually
maintained duplicate. Tests verify all 473 source operations map exactly once, all
schemas are objects, required arguments are retained, and unknown IDs or invalid
arguments cannot dispatch. Admin, purchase and webhook-simulator flags remain false.

The same fixture time, task prompts, scoring, model/provider settings, and call
limits apply to all three architectures. Each run starts with fresh fixture state.
The V2-specific system appendix explains discovery and lists the available domains.
All model-issued discovery and execution calls are traced. Their sum is the reported
MCP-call count; internal handler dispatch is not counted a second time. Returned
schema tokens contribute to subsequent provider input usage and cost.

Implementation lives in `scripts/benchmark-sales/discovery.ts` and `worker.mts`.
This is a benchmark implementation, not a deployed production mode. Run:

```sh
python scripts/benchmark-sales/preflight.py
python scripts/benchmark-sales/run.py --live --architectures V2 --budget 1
```

The discovery API does not guarantee lower latency or better completion. Discovery
adds calls; wildcard guesses, excessive exploration and schema-selection mistakes
can offset token savings. Unsupported simulator routes invalidate an affected run
and are not attributed to the architecture. Results require repeated paired runs
before causal or statistically reliable conclusions can be drawn.
