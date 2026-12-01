# V3 Code Mode benchmark prototype

V3 derives the same 34 domains and 473 operations from the disabled-optional-flags production registrations. It exposes list_domains, list_operations, get_operation_schema and execute_code. The first three retain V2 discovery semantics; JavaScript execution replaces individual execute_operation calls. Production routes are unchanged.

Generated code is an async function body. `await tools.call("domain.operation", args)` invokes the original operation after Zod validation, preserving the parsed JSON response envelope (usually `{data: ...}`). Tool errors throw and can be caught. `return` or `print` returns selected information to the model. Variables do not persist between executions. Every internal operation result is recorded for fixture scoring and tracing, even when the code only returns a summary.

The interpreter is QuickJS WASM in a separate credential-free Node child. Generated code never runs in Node or node:vm; no host modules, filesystem or network APIs are exposed. The parent broker serializes underlying operations. Limits: 32 MiB guest memory, bounded stack, 10-second guest deadline, 256 KiB combined RPC/log/result transfer budget and 100 underlying operation attempts per task. The child also has a 128 MiB Node heap limit. Queued work is dropped on termination; already-started broker calls drain before return. The guest deadline does not cancel an already-started external operation, so this is a synthetic-service benchmark prototype rather than a production deployment claim.

The shared 15 prompts, fixtures, scoring, Terra 6.1 low-reasoning settings and optional flags are preserved. V3 adds execution-interface instructions only. It retains the same 20 model-round and 100 outer-call caps, with an additional 100-operation cap so loops cannot hide unbounded work.

Metrics distinguish model-issued outer MCP calls, discovery calls, code executions, underlying operation attempts, and underlying errors. Langfuse includes a child span for every underlying operation under the code execution span. Code logs/results and nested RPC evidence are saved in task artifacts. Comparing outer calls alone would undercount V3's work.

QuickJS is installed as a development dependency for the benchmark harness. Readiness fingerprints include source files, the trusted .mjs sandbox host, package.json and pnpm-lock.yaml.
