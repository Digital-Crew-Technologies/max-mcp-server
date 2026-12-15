// Environment of the benchmark process. Imported FIRST by harness/server.ts:
// some server modules read these at load time (tracing, the production-host
// guard), so they must be set before any server module is evaluated.
//
// The API base URL is a reserved `.invalid` host: nothing here can reach a
// real Max API, and harness/server.ts refuses every other outbound host that
// a tool handler tries to call.

export const SIM_ORIGIN = "https://max-benchmark.invalid";

Object.assign(process.env, {
  APP_ENV: "staging",
  DIGITALCREW_API_BASE_URL: SIM_ORIGIN,
  ALLOW_ENV_TOKEN_FALLBACK: "false",
  ENABLE_ADMIN_TOOLS: "false",
  ENABLE_WEBHOOK_SIMULATORS: "false",
  ENABLE_PURCHASE_TOOLS: "false",
  OBSERVABILITY: "off",
});
delete process.env.GROUPED_TOOLS;
delete process.env.DIGITALCREW_API_TOKEN;
delete process.env.DIGITALCREW_BEARER_TOKEN;
