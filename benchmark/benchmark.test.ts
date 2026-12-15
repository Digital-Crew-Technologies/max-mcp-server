// What runs in CI without any model: the oracle solves every task through the
// real tool definitions, deliberately wrong agents fail, the generator is
// deterministic, and the committed task catalogue matches the code.

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { oracleAgent } from "./agents/oracle";
import { LIGHT_MAX_TOKENS, LIGHT_MAX_TOOLS, loadProfile } from "./harness/profiles";
import { bindBackend, connectCatalog } from "./harness/server";
import { DOCS_DIR, buildOracleEvidence, taskSetFiles } from "./runner/docs";
import { execute } from "./runner/execute";
import { Backend, simulatedOperations } from "./sim/backend";
import { DEFAULT_SEED, buildWorkspace, freshWorkspace } from "./sim/workspace";
import { generateTasks, sampleTasks, taskSetDigest } from "./tasks/generate";

describe("harness", () => {
  it("serves the real catalog against the simulated backend, with the bearer on the MCP request", async () => {
    const conn = await connectCatalog("full");
    const backend = new Backend(freshWorkspace());
    const release = bindBackend("bench-smoke", backend);
    const result = await conn.call("bench-smoke", "prospects", { action: "list_prospects", pageSize: 5 });
    const refused = await conn.call("bench-unknown-token", "prospects", { action: "list_prospects" });
    release();
    expect(result.isError).toBe(false);
    expect(JSON.parse(result.text).data).toHaveLength(5);
    expect(backend.log.map((r) => r.op)).toEqual(["list_prospects"]);
    expect(refused.isError).toBe(true);
  });

  it("validates arguments with the server's own schemas", async () => {
    const conn = await connectCatalog("full");
    const backend = new Backend(freshWorkspace());
    const release = bindBackend("bench-validate", backend);
    const result = await conn.call("bench-validate", "deals", { action: "move_deal", deal_id: "not-a-uuid" });
    release();
    expect(result.isError).toBe(true);
    expect(backend.log).toHaveLength(0);
  });

  it("only simulates operations the catalog really has", async () => {
    const full = await loadProfile("full");
    const unknown = simulatedOperations().filter((op) => !full.resolve(op, {}) && !["tasks.approve", "tasks.reject", "claire_data", "notion_access_token"].includes(op));
    expect(unknown).toEqual([]);
  });
});

describe("task set", () => {
  const tasks = generateTasks();

  it("has at least 300 tasks, about 80% of them in the light tier", () => {
    const light = tasks.filter((t) => t.spec.tier === "light").length / tasks.length;
    expect(tasks.length).toBeGreaterThanOrEqual(300);
    expect(light).toBeGreaterThan(0.75);
    expect(light).toBeLessThan(0.85);
  });

  it("covers every tool of the default catalog, every dimension, both languages and styles", async () => {
    const full = await loadProfile("full");
    const domains = new Set(tasks.map((t) => t.spec.domain));
    const uncovered = full.tools.map((t) => t.name).filter((name) => !domains.has(name) && !name.startsWith("fullenrich_") && !["get_workspace_profile", "update_workspace_profile", "prospect_list_meetings", "prospect_list_tasks"].includes(name));
    expect(uncovered).toEqual([]);
    // The flat tools are covered through the domain they belong to.
    expect(domains.has("profile") && domains.has("enrichment")).toBe(true);
    expect(new Set(tasks.map((t) => t.spec.dimension)).size).toBe(11);
    for (const lang of ["en", "fr"]) for (const style of ["terse", "verbose"]) expect(tasks.filter((t) => t.spec.lang === lang && t.spec.style === style).length).toBeGreaterThan(100);
  });

  it("names the seven production failures as regression tasks", () => {
    expect([...new Set(tasks.map((t) => t.spec.regression).filter(Boolean))].sort()).toEqual([
      "in-app-page-not-notion", "move-to-stage-in-few-steps", "numbers-not-clarification-cards", "partial-read-reported-as-complete",
      "person-phone-not-company-search", "relative-date-window", "single-option-no-choice",
    ]);
  });

  it("is a pure function of the seed", () => {
    expect(taskSetDigest(generateTasks())).toBe(taskSetDigest(tasks));
    expect(JSON.stringify(buildWorkspace(DEFAULT_SEED))).toBe(JSON.stringify(buildWorkspace(DEFAULT_SEED)));
    expect(JSON.stringify(buildWorkspace(DEFAULT_SEED + 1))).not.toBe(JSON.stringify(buildWorkspace(DEFAULT_SEED)));
    expect(sampleTasks(tasks, 40, 1).map((t) => t.spec.id)).toEqual(sampleTasks(tasks, 40, 1).map((t) => t.spec.id));
    expect(sampleTasks(tasks, 40, 1)).toHaveLength(40);
    expect(sampleTasks(tasks, 40, 2).map((t) => t.spec.id)).not.toEqual(sampleTasks(tasks, 40, 1).map((t) => t.spec.id));
  });

  it("matches the committed task catalogue (run `pnpm bench:oracle` after changing tasks)", () => {
    for (const [name, content] of Object.entries(taskSetFiles(tasks))) {
      const path = join(DOCS_DIR, name);
      expect(existsSync(path), `${path} is missing`).toBe(true);
      expect(readFileSync(path, "utf8") === content, `${path} is out of date`).toBe(true);
    }
  });
});

describe("oracle and wrong agents", () => {
  it("the oracle solves every task and every deliberately wrong agent fails", async () => {
    const evidence = await buildOracleEvidence();
    expect(evidence.oracleFailures).toEqual([]);
    expect(evidence.wrongAgentPasses).toEqual([]);
  }, 180_000);

  it("the tasks are not fitted to one fixture: the oracle also solves another seed", async () => {
    const seed = DEFAULT_SEED + 7;
    const tasks = generateTasks(seed);
    const full = await loadProfile("full");
    const { records } = await execute(tasks, [{ model: "oracle", profile: full, agentFor: (task) => oracleAgent(task) }], { seed });
    expect(records.filter((r) => !r.pass).map((r) => `${r.taskId}: ${r.failures.map((f) => f.detail).join("; ")}`)).toEqual([]);
    expect(tasks.length).toBeGreaterThanOrEqual(300);
  }, 180_000);
});

describe("light catalog profile", () => {
  it("is reported as pending until its branch lands, and held to its contract once it does", async () => {
    const light = await loadProfile("light");
    if (!light.available) {
      expect(light.reason).toMatch(/^pending:/);
      return;
    }
    expect(light.stats.toolCount).toBeLessThanOrEqual(LIGHT_MAX_TOOLS);
    expect(light.stats.approxTokens).toBeLessThanOrEqual(LIGHT_MAX_TOKENS);
    const tasks = generateTasks();
    const { records } = await execute(tasks, [{ model: "oracle", profile: light, agentFor: (task) => oracleAgent(task) }]);
    expect(records.filter((r) => !r.pass).map((r) => r.taskId)).toEqual([]);
  }, 180_000);
});
