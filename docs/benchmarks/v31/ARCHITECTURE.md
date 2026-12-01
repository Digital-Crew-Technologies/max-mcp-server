# V3.1: programmable catalogue search

This benchmark variant replaces V3's three tree-discovery tools with `search` and renames `execute_code` to `execute`. Exactly two MCP definitions are sent to the model. All 473 underlying operations remain available, with admin, purchase and webhook-simulator flags disabled. Production routes are unchanged.

Both tools accept `{code: string}`, a JavaScript async function body. The guest receives an immutable `catalogue` array of `{id, domain, description, inputSchema}` derived from the same production registrations as V2/V3. Search can filter descriptions and IDs, inspect schemas and return selected metadata. It has no operation bridge. Execute can inspect the catalogue and call `await tools.call(id, args)`, with original Zod validation and handlers. The full catalogue is available inside the sandbox, not injected into every model request. Returned search results do become part of the model's conversation.

This follows the two-tool search/execute pattern in Cloudflare's [Code Mode MCP guide](https://developers.cloudflare.com/agents/model-context-protocol/guides/build-codemode-mcp-server/), adapted from an OpenAPI specification to this server's MCP operation catalogue. It does not deploy Cloudflare Workers or use their executor: the existing QuickJS WASM sandbox is retained.

Execution remains serial through the existing parent queue, even for generated `Promise.all` calls. No result caching, persistent guest state, fixture corrections or data-reuse guidance are added. The only prompt change is the architecture-specific explanation of the new interface; shared task prompts and scoring stay unchanged. This measures the programmable-discovery interface as a whole, including direct catalogue access during execution.

The prior limits remain: 32 MiB guest memory, 512 KiB stack, 10-second guest deadline, 256 KiB combined RPC/log/result transfer, 100 underlying attempts per task, 100 outer calls and 20 model rounds. Catalogue injection has a separate 4 MiB input cap. JSON is passed as data, then deeply frozen; it is not interpolated as executable code. Search receives no tool-call bridge, and the parent rejects unexpected call RPCs. Each invocation uses a fresh credential-free child. Already-started operations drain before return, so the guest deadline is not external-call cancellation.

Langfuse records every model call, search, execution and nested operation. `underlying_duplicate_call_proxy` counts identical successful operation arguments and results within a task, excluding job polling. It is an audit signal, not proof of unnecessary work. Existing V3 results are preserved; the new metric does not change their stored files.

Validation includes sandbox isolation and bounds, complete catalogue parity, 75 scripted reference workflows (15 tasks across five variants), and code-native task 14 recovery for V3 and V3.1. The live comparison uses `openai/gpt-6.1-terra` through OpenRouter, the existing synthetic services and provider settings. A single run per task is exploratory; caching and provider timing are not controlled.

```sh
python scripts/benchmark-sales/preflight.py
python scripts/benchmark-sales/run.py --live --architectures V3.1 --budget 3
```
