import { afterEach, describe, it, expect, vi } from "vitest";
import { DIRECT_OPERATIONS, EXTRA_READ_OPERATIONS } from "./config";
import { EXAMPLE_OVERRIDES, exampleArguments } from "./example";
import { OPERATION_KEYWORDS } from "./synonyms";
import { realIndex } from "./testing";
import { resetLightIndexCache } from "./tools";

const READ = /^(get|list|search|find|lookup)(_|$)/;
const WRITE = /(^|_)(run|create|set|update|delete|send|add|remove)(_|$)/;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  resetLightIndexCache();
});

describe("light catalog configuration", () => {
  it("direct tools carry a read verb and no write verb in their name", () => {
    for (const { tool } of DIRECT_OPERATIONS) {
      expect(tool, tool).toMatch(READ);
      expect(tool, tool).not.toMatch(WRITE);
    }
  });

  it("the workspace profile is a direct tool today", () => {
    const { index } = realIndex();
    expect(index.byId.get("get_workspace_profile")?.readOnly).toBe(true);
  });

  it("every extra read exists (a renamed operation must not silently lose its class)", () => {
    const { index } = realIndex();
    expect(EXTRA_READ_OPERATIONS.filter((id) => !index.byId.has(id))).toEqual([]);
  });

  it("every extra read only issues GET requests", async () => {
    vi.stubEnv("DIGITALCREW_API_BASE_URL", "https://max-agent.example.com");
    const seen: string[] = [];
    vi.stubGlobal("fetch", async (url: unknown, init?: { method?: string }) => {
      seen.push(`${init?.method ?? "GET"} ${String(url)}`);
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    });
    const { index } = realIndex();
    for (const id of EXTRA_READ_OPERATIONS) {
      const op = index.byId.get(id)!;
      seen.length = 0;
      await op.invoke({ ...exampleArguments(op), bearer_token: "test-token" });
      expect(seen.length, `${id} made no request`).toBeGreaterThan(0);
      expect(seen.filter((s) => !s.startsWith("GET ")), id).toEqual([]);
    }
  });

  it("no extra read announces a cost", () => {
    const { index } = realIndex();
    const costly = EXTRA_READ_OPERATIONS.filter((id) =>
      /costs?( \d+)? credits?|\bpaid\b|\bcharges?\b|\bbilled\b/i.test(index.byId.get(id)?.description ?? ""),
    );
    expect(costly).toEqual([]);
  });

  it("keyword and example tables only name operations that exist or are expected to land", () => {
    const { index } = realIndex();
    const planned = new Set(DIRECT_OPERATIONS.map((d) => d.operation));
    const unknown = [...Object.keys(OPERATION_KEYWORDS), ...Object.keys(EXAMPLE_OVERRIDES)].filter(
      (id) => !index.byId.has(id) && !planned.has(id),
    );
    expect(unknown).toEqual([]);
  });
});

describe("minimal example calls", () => {
  it.each([
    ["default flags", {}],
    [
      "every flag on",
      { ENABLE_PURCHASE_TOOLS: "true", ENABLE_ADMIN_TOOLS: "true", ENABLE_WEBHOOK_SIMULATORS: "true" },
    ],
  ])("every operation's example passes its own strict schema (%s)", (_label, env) => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    resetLightIndexCache();
    const { index } = realIndex();
    expect(index.operations.length).toBeGreaterThan(500);
    const invalid = index.operations
      .filter((op) => !op.validate(exampleArguments(op)).success)
      .map((op) => op.id);
    expect(invalid).toEqual([]);
  });

  it("an example holds exactly the required fields", () => {
    const { index } = realIndex();
    for (const op of index.operations) {
      if (EXAMPLE_OVERRIDES[op.id]) continue;
      expect(Object.keys(exampleArguments(op)).sort(), op.id).toEqual([...op.required].sort());
    }
  });
});
