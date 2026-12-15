import { describe, expect, it } from "vitest";
import { modelAgent, type Endpoint } from "../agents/model";
import type { RunRecord } from "../core/types";
import { loadProfile } from "../harness/profiles";
import { runTask } from "../harness/run-task";
import { generateTasks } from "../tasks/generate";
import { execute, recordKey } from "./execute";
import { evaluateGates, failureClusters, renderDiff, renderReport, type Results } from "./report";

const tasks = generateTasks();
const byId = (id: string) => { const t = tasks.find((x) => x.spec.id === id); if (!t) throw new Error(id); return t; };

/** A scripted OpenAI-compatible endpoint: no network, fixed replies in order. */
function fakeEndpoint(turns: (messages: Record<string, unknown>[]) => Record<string, unknown>): { endpoint: Endpoint; bodies: Record<string, unknown>[] } {
  const bodies: Record<string, unknown>[] = [];
  const endpoint: Endpoint = {
    baseUrl: "https://model.invalid/v1",
    apiKey: "test",
    fetch: (async (_url: unknown, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      bodies.push(body);
      return new Response(JSON.stringify({ choices: [{ message: turns(body.messages as Record<string, unknown>[]) }], usage: { prompt_tokens: 1000, completion_tokens: 50, cost: 0.01 } }), { status: 200 });
    }) as typeof fetch,
  };
  return { endpoint, bodies };
}

const callTool = (name: string, args: Record<string, unknown>) => ({ content: null, tool_calls: [{ id: `c-${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }] });

describe("model loop (scripted endpoint)", () => {
  it("sends the real tool definitions, executes tool calls and accounts for usage", async () => {
    const full = await loadProfile("full");
    const task = byId("list-size-01");
    const { endpoint, bodies } = fakeEndpoint((messages) => {
      const last = messages[messages.length - 1];
      if (last.role !== "tool") return callTool("lists", { action: "list_prospect_lists", pageSize: 100 });
      const name = task.spec.prompt.match(/["«]\s?(.+?)\s?["»]/)?.[1];
      const list = (JSON.parse(String(last.content)).data as { name: string; prospect_count: number }[]).find((l) => l.name === name);
      return { content: `The list has ${list?.prospect_count} people.` };
    });
    const { transcript, grade } = await runTask(task.spec, full, modelAgent({ id: "fake/light", role: "light", reasoning: { enabled: false } }, endpoint));
    expect(grade.failures).toEqual([]);
    expect(transcript.steps).toBe(2);
    expect(transcript.usage).toEqual({ promptTokens: 2000, completionTokens: 100, costUsd: 0.02 });
    expect((bodies[0].tools as unknown[]).length).toBe(full.tools.length);
    expect(bodies[0].reasoning).toEqual({ enabled: false });
    expect(bodies[0].temperature).toBe(0);
  });

  it("answers a clarifying question with the scripted reply, once", async () => {
    const full = await loadProfile("full");
    const task = byId("ambiguous-campaign-01");
    const { endpoint, bodies } = fakeEndpoint((messages) => {
      const users = messages.filter((m) => m.role === "user");
      const last = messages[messages.length - 1];
      if (users.length === 1 && last.role === "user") return { content: "Two campaigns match. Which one?" };
      if (last.role === "user") return callTool("campaigns", { action: "list_campaigns", search: "Q4 Outbound FR" });
      if (String(last.content).includes('"data"') && !String(last.content).includes('"paused"')) return callTool("campaigns", { action: "pause_campaign", id: JSON.parse(String(last.content)).data[0].id });
      return { content: "Paused." };
    });
    const { transcript, grade } = await runTask(task.spec, full, modelAgent({ id: "fake/light", role: "light" }, endpoint));
    expect(transcript.clarifications).toBe(1);
    expect(grade.failures).toEqual([]);
    expect((bodies[1].messages as { role: string; content: string }[]).at(-1)?.content).toBe(task.spec.clarificationReply);
  });

  it("fails a model that answers with a question when exactly one record matches", async () => {
    const full = await loadProfile("full");
    const task = byId("regression-single-option-01");
    const { endpoint } = fakeEndpoint(() => ({ content: "Which campaign would you like to resume?" }));
    const { grade } = await runTask(task.spec, full, modelAgent({ id: "fake/light", role: "light" }, endpoint));
    expect(grade.failures.map((f) => f.kind)).toEqual(["state_mismatch", "state_mismatch", "needless_clarification"]);
  });

  it("returns schema validation errors to the model as tool results", async () => {
    const full = await loadProfile("full");
    const task = byId("move-deal-01");
    let seen = "";
    const { endpoint } = fakeEndpoint((messages) => {
      const last = messages[messages.length - 1];
      if (last.role !== "tool") return callTool("deals", { action: "move_deal", deal_id: "the Veltrix deal" });
      seen = String(last.content);
      return { content: "I could not move it." };
    });
    const { grade } = await runTask(task.spec, full, modelAgent({ id: "fake/light", role: "light" }, endpoint));
    expect(seen).toMatch(/Invalid arguments|invalid/i);
    expect(grade.pass).toBe(false);
  });
});

describe("matrix execution", () => {
  it("resumes from recorded results and stops at the spend ceiling", async () => {
    const full = await loadProfile("full");
    const subset = tasks.slice(0, 6);
    const { endpoint } = fakeEndpoint(() => ({ content: "Done." }));
    const cell = { model: "fake/light", profile: full, agentFor: () => modelAgent({ id: "fake/light", role: "light" as const }, endpoint) };
    const done = new Set([recordKey({ model: "fake/light", catalog: "full", taskId: subset[0].spec.id })]);
    const first = await execute(subset, [cell], { done, spendCeilingUsd: 0.03 });
    expect(first.records).toHaveLength(3);
    expect(first.records.some((r) => r.taskId === subset[0].spec.id)).toBe(false);
    expect(first.stopped).toMatch(/spend ceiling/);
    const pending = await execute(subset, [{ ...cell, profile: await loadProfile("light") }]);
    expect(pending.records.length === 0 || pending.records.every((r) => r.catalog === "light")).toBe(true);
  });
});

describe("report", () => {
  const record = (over: Partial<RunRecord>): RunRecord => ({
    taskId: "a-01", template: "a", domain: "deals", dimension: "lookup", tier: "light", lang: "en", style: "terse", model: "m/light", catalog: "light", pass: true, failures: [],
    steps: 2, toolCalls: 1, clarifications: 0, unsimulatedCalls: 0, promptTokens: 6000, completionTokens: 80, costUsd: 0.001, wallMs: 1200, finalAnswer: "", ...over,
  });
  const meta = (lightAvailable: boolean): Results["meta"] => ({
    agent: "model", seed: 1, taskSetDigest: "d", tasksInSet: 506, tasksSelected: 4, sample: { size: 4, seed: 1 }, spendCeilingUsd: 5, stopped: null,
    models: [{ id: "m/light", role: "light" }, { id: "m/heavy", role: "heavy" }],
    catalogs: {
      full: { available: true, toolCount: 47, operationCount: 513, approxTokens: 95000, promptTokenBudgetPerStep: null },
      light: lightAvailable ? { available: true, toolCount: 8, operationCount: 513, approxTokens: 3500, promptTokenBudgetPerStep: 4000 } : { available: false, reason: "pending: not merged", toolCount: 47, operationCount: 513, approxTokens: 95000, promptTokenBudgetPerStep: 4000 },
    },
  });
  const failing = record({ taskId: "b-01", template: "b", pass: false, failures: [{ kind: "needless_clarification", detail: "asked" }] });
  const results: Results = {
    meta: meta(true),
    records: [record({}), record({ taskId: "a-02" }), record({ taskId: "a-03" }), failing, record({ model: "m/heavy", catalog: "full", tier: "heavy", taskId: "h-01" }), record({ model: "m/heavy", catalog: "light", taskId: "a-01", regression: "single-option-no-choice" })],
  };

  it("states the three gates explicitly", () => {
    const gates = evaluateGates(results);
    expect(gates.map((g) => g.status)).toEqual(["fail", "pass", "pass", "pass", "pass"]);
    expect(gates[0].value).toBe("75.0% (3/4)");
    expect(gates[3]).toMatchObject({ name: "Mean prompt tokens per step, light catalog: m/light", target: "≤ 4000", value: "3000" });
    expect(evaluateGates({ ...results, meta: meta(false) }).map((g) => g.status)).toEqual(["pending", "pass", "pending", "pending"]);
    expect(evaluateGates({ meta: meta(true), records: [] }).map((g) => g.status)).toEqual(["not run", "not run", "not run", "not run"]);
  });

  it("renders pass rates by tier, domain, dimension, phrasing and regression, and the failure clusters", () => {
    const md = renderReport(results);
    for (const heading of ["## Acceptance gates", "## Results by model and catalog", "## Pass rate by dimension", "## Pass rate by domain", "## Pass rate by language and style", "## Production regressions", "## Failure clusters"]) expect(md).toContain(heading);
    expect(md).toContain("| m/light · light | 4 | 75.0% | 75.0% (4) |");
    expect(md).toContain("needless_clarification | b | 1");
    expect(failureClusters(results.records.filter((r) => !r.pass))[0]).toMatchObject({ kind: "needless_clarification", template: "b", count: 1 });
    expect(renderReport({ ...results, meta: { ...meta(false), stopped: "spend ceiling reached" } })).toContain("**Incomplete run:** spend ceiling reached");
  });

  it("diffs two runs task by task", () => {
    const after: Results = { meta: results.meta, records: results.records.map((r) => (r.taskId === "b-01" ? record({ taskId: "b-01", template: "b" }) : r.taskId === "a-02" ? { ...r, pass: false, failures: [{ kind: "state_mismatch" as const, detail: "x" }] } : r)) };
    const md = renderDiff(results, after, ["main", "branch"]);
    expect(md).toContain("- fixed · m/light · light · `b-01` (was needless_clarification)");
    expect(md).toContain("- regressed · m/light · light · `a-02`: state_mismatch");
    expect(md).toContain("| m/light · light | 4 | 75.0% | 75.0% | +0 |");
  });
});
