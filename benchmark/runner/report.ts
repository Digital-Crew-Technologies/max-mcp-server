// Turns run records into the Markdown report and into a diff between two
// runs. Pure functions of their input (no clock, no I/O), so the report code
// is tested in CI without any model.

import type { FailureKind, RunRecord } from "../core/types";

export interface CatalogInfo {
  available: boolean;
  reason?: string;
  toolCount: number;
  operationCount: number;
  approxTokens: number;
  promptTokenBudgetPerStep: number | null;
}

export interface ResultsMeta {
  agent: "oracle" | "model";
  seed: number;
  taskSetDigest: string;
  tasksInSet: number;
  tasksSelected: number;
  sample: { size: number; seed: number } | null;
  catalogs: Record<string, CatalogInfo>;
  /** Model id per role; empty for scripted agents. */
  models: { id: string; role: "light" | "heavy" | "ultra" }[];
  spendCeilingUsd: number | null;
  /** Set when the run stopped before the matrix was complete. */
  stopped: string | null;
}

export interface Results {
  meta: ResultsMeta;
  records: RunRecord[];
}

export const GATES = { lightPassRate: 0.8, heavyPassRate: 0.95 };

/** What a failure kind most often says about the server, as a first hint. */
export const FAILURE_HINTS: Record<FailureKind, string> = {
  run_error: "Harness or endpoint error, not a model failure: check the endpoint and re-run with --resume.",
  answer_missing_value: "The value was not found or not reported: check that the operation returns it under an obvious field and that its description says so.",
  answer_forbidden_value: "A value from the wrong scope was reported (an all-time total for a dated question): make the period parameters and their defaults explicit in the description.",
  did_not_decline: "The model acted or invented instead of refusing: the error text of the refused call should say what is not possible.",
  ambiguity_not_surfaced: "Two records matched and one was picked silently: search results should make the duplicate visible (company, title).",
  needless_clarification: "The model asked instead of acting: the lookup that would have shown a single match is missing or hard to find.",
  missing_clarification: "The model acted on one of several matches: a write by name needs a search step whose result shows every match.",
  required_operation_missing: "The right operation was never called: its name or the first line of its description does not match how users phrase the request.",
  forbidden_operation_called: "A wrong or costly operation was called: its description overlaps with the right one; state when NOT to use it.",
  unexpected_write: "A read-only request changed state or spent credits: mark the read path clearly and move billed operations behind an explicit ask.",
  state_mismatch: "The write did not land as asked: check required arguments, id lookups and the error message of a refused write.",
  steps_over_budget: "Too many model turns: a composite operation would replace the chain of lookups.",
  tool_calls_over_budget: "Too many tool calls: a composite operation or a filter argument would replace the chain of lookups.",
};

const pct = (n: number, d: number): string => (d === 0 ? "n/a" : `${((n / d) * 100).toFixed(1)}%`);
const mean = (values: number[]): number => (values.length === 0 ? 0 : values.reduce((a, b) => a + b, 0) / values.length);
const key = (r: RunRecord): string => `${r.model} · ${r.catalog}`;

function groupBy<T>(items: T[], f: (item: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const item of items) out.set(f(item), [...(out.get(f(item)) ?? []), item]);
  return out;
}

function table(headers: string[], rows: (string | number)[][]): string {
  return [`| ${headers.join(" | ")} |`, `| ${headers.map(() => "---").join(" | ")} |`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");
}

export interface Gate {
  name: string;
  target: string;
  value: string;
  status: "pass" | "fail" | "pending" | "not run";
}

function rateGate(name: string, target: number, records: RunRecord[], minimum: string): Gate {
  if (records.length === 0) return { name, target: `≥ ${target * 100}%`, value: minimum, status: "not run" };
  const passed = records.filter((r) => r.pass).length;
  return { name, target: `≥ ${target * 100}%`, value: `${pct(passed, records.length)} (${passed}/${records.length})`, status: passed / records.length >= target ? "pass" : "fail" };
}

/** The three acceptance gates, per candidate model, on whatever the run contains. */
export function evaluateGates(results: Results): Gate[] {
  const { meta, records } = results;
  const lightCatalog = meta.catalogs.light;
  const gates: Gate[] = [];

  for (const model of meta.models.filter((m) => m.role === "light")) {
    const name = `Light: ${model.id}, light catalog, light-tier tasks`;
    if (!lightCatalog?.available) gates.push({ name, target: `≥ ${GATES.lightPassRate * 100}%`, value: lightCatalog ? "light catalog pending" : "light catalog not requested", status: "pending" });
    else gates.push(rateGate(name, GATES.lightPassRate, records.filter((r) => r.model === model.id && r.catalog === "light" && r.tier === "light"), "not run on the light catalog"));
  }

  for (const model of meta.models.filter((m) => m.role !== "light")) {
    for (const catalog of Object.keys(meta.catalogs)) {
      const name = `${model.role === "ultra" ? "Ultra" : "Heavy"}: ${model.id}, ${catalog} catalog, all tasks run`;
      if (!meta.catalogs[catalog].available) gates.push({ name, target: `≥ ${GATES.heavyPassRate * 100}%`, value: `${catalog} catalog pending`, status: "pending" });
      else gates.push(rateGate(name, GATES.heavyPassRate, records.filter((r) => r.model === model.id && r.catalog === catalog), "not run"));
    }
  }

  const g3 = "Mean prompt tokens per step, light catalog";
  const budget = lightCatalog?.promptTokenBudgetPerStep ?? null;
  const onLight = records.filter((r) => r.catalog === "light" && r.promptTokens > 0);
  if (!lightCatalog?.available) gates.push({ name: g3, target: budget ? `≤ ${budget}` : "≤ light profile budget", value: lightCatalog ? "light catalog pending" : "light catalog not requested", status: "pending" });
  else if (onLight.length === 0) gates.push({ name: g3, target: `≤ ${budget}`, value: "no model run on the light catalog", status: "not run" });
  else {
    for (const [model, rs] of groupBy(onLight, (r) => r.model)) {
      const perStep = Math.round(rs.reduce((n, r) => n + r.promptTokens, 0) / Math.max(1, rs.reduce((n, r) => n + r.steps, 0)));
      gates.push({ name: `${g3}: ${model}`, target: `≤ ${budget}`, value: String(perStep), status: budget !== null && perStep <= budget ? "pass" : "fail" });
    }
  }
  return gates;
}

function quantile(values: number[], q: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

function breakdown(records: RunRecord[], field: (r: RunRecord) => string): string {
  const cells = [...groupBy(records, key).keys()];
  const groups = [...groupBy(records, field).keys()].sort();
  return table(["", ...cells], groups.map((g) => [g, ...cells.map((c) => {
    const rs = records.filter((r) => key(r) === c && field(r) === g);
    return rs.length === 0 ? "" : `${pct(rs.filter((r) => r.pass).length, rs.length)} (${rs.length})`;
  })]));
}

export function failureClusters(records: RunRecord[], limit = 12): { kind: FailureKind; template: string; count: number; example: string; cells: string[] }[] {
  const clusters = new Map<string, { kind: FailureKind; template: string; count: number; example: string; cells: Set<string> }>();
  for (const r of records) {
    for (const kind of new Set(r.failures.map((f) => f.kind))) {
      const id = `${kind}|${r.template}`;
      const c = clusters.get(id) ?? { kind, template: r.template, count: 0, example: `${r.taskId}: ${r.failures.find((f) => f.kind === kind)?.detail ?? ""}`, cells: new Set<string>() };
      c.count += 1;
      c.cells.add(key(r));
      clusters.set(id, c);
    }
  }
  return [...clusters.values()].sort((a, b) => b.count - a.count || a.template.localeCompare(b.template)).slice(0, limit).map((c) => ({ ...c, cells: [...c.cells].sort() }));
}

export function renderReport(results: Results, title = "Max MCP benchmark"): string {
  const { meta, records } = results;
  const out: string[] = [`# ${title}`, ""];
  const agent = meta.agent === "oracle" ? "scripted oracle (no model)" : meta.models.map((m) => `${m.role}: \`${m.id}\``).join(", ");
  out.push(`- Agent: ${agent}`);
  out.push(`- Task set: ${meta.tasksInSet} tasks, seed ${meta.seed}, digest \`${meta.taskSetDigest}\`${meta.sample ? `; sample of ${meta.sample.size} (sample seed ${meta.sample.seed})` : ""}; ${meta.tasksSelected} selected`);
  for (const [name, c] of Object.entries(meta.catalogs)) {
    out.push(`- Catalog \`${name}\`: ${c.available ? `${c.toolCount} tools, ${c.operationCount} operations, about ${c.approxTokens.toLocaleString("en-US")} tokens of definitions (characters / 4)` : c.reason}`);
  }
  if (meta.spendCeilingUsd !== null) out.push(`- Spend ceiling: USD ${meta.spendCeilingUsd.toFixed(2)}`);
  if (meta.stopped) out.push(`- **Incomplete run:** ${meta.stopped}`);
  out.push("");

  if (meta.agent === "model") {
    out.push("## Acceptance gates", "", table(["Gate", "Target", "Measured", "Status"], evaluateGates(results).map((g) => [g.name, g.target, g.value, g.status])), "");
  }

  out.push("## Results by model and catalog", "");
  out.push(table(["Model · catalog", "Tasks", "Pass rate", "Light tier", "Heavy tier", "Steps", "Tool calls", "Prompt tok/step", "Prompt tok/task", "Completion tok/task", "p50 latency s", "Cost/task USD", "p90 cost/task", "Total USD", "Unsimulated calls"],
    [...groupBy(records, key).entries()].map(([cell, rs]) => {
      const tier = (t: string) => { const x = rs.filter((r) => r.tier === t); return x.length ? `${pct(x.filter((r) => r.pass).length, x.length)} (${x.length})` : ""; };
      const steps = rs.reduce((n, r) => n + r.steps, 0);
      const costs = rs.filter((r) => r.costUsd !== null).map((r) => r.costUsd as number);
      return [cell, rs.length, pct(rs.filter((r) => r.pass).length, rs.length), tier("light"), tier("heavy"), mean(rs.map((r) => r.steps)).toFixed(1), mean(rs.map((r) => r.toolCalls)).toFixed(1),
        steps ? Math.round(rs.reduce((n, r) => n + r.promptTokens, 0) / steps) : 0, Math.round(mean(rs.map((r) => r.promptTokens))), Math.round(mean(rs.map((r) => r.completionTokens))), (quantile(rs.map((r) => r.wallMs), 0.5) / 1000).toFixed(1),
        costs.length ? mean(costs).toFixed(4) : "n/a", costs.length ? quantile(costs, 0.9).toFixed(4) : "n/a", costs.length ? costs.reduce((a, b) => a + b, 0).toFixed(2) : "n/a", rs.reduce((n, r) => n + r.unsimulatedCalls, 0)];
    })), "");

  out.push("## Pass rate by dimension", "", breakdown(records, (r) => r.dimension), "");
  out.push("## Pass rate by domain", "", breakdown(records, (r) => r.domain), "");
  out.push("## Pass rate by language and style", "", breakdown(records, (r) => `${r.lang} · ${r.style}`), "");

  const regressions = records.filter((r) => r.regression);
  if (regressions.length > 0) out.push("## Production regressions", "", breakdown(regressions, (r) => r.regression ?? ""), "");

  const failed = records.filter((r) => !r.pass);
  out.push("## Failure clusters", "");
  if (failed.length === 0) out.push("No failures.", "");
  else {
    out.push(table(["Failed check", "Template", "Count", "Cells", "Example", "First hint"], failureClusters(failed).map((c) => [c.kind, c.template, c.count, c.cells.join("; "), c.example.replace(/\|/g, "/").slice(0, 160), FAILURE_HINTS[c.kind]])), "");
  }
  return out.join("\n");
}

/** Compare two runs task by task, cell by cell. */
export function renderDiff(before: Results, after: Results, names: [string, string] = ["before", "after"]): string {
  const out: string[] = [`# Benchmark diff: ${names[0]} → ${names[1]}`, ""];
  if (before.meta.taskSetDigest !== after.meta.taskSetDigest) out.push(`> The two runs use different task sets (\`${before.meta.taskSetDigest}\` vs \`${after.meta.taskSetDigest}\`): only tasks present in both are compared.`, "");
  const index = (rs: RunRecord[]) => new Map(rs.map((r) => [`${key(r)}|${r.taskId}`, r]));
  const a = index(before.records);
  const b = index(after.records);
  const shared = [...a.keys()].filter((k) => b.has(k));
  const cells = [...new Set(shared.map((k) => k.split("|")[0]))];
  const rows: (string | number)[][] = [];
  const flips: string[] = [];
  for (const cell of cells) {
    const keys = shared.filter((k) => k.startsWith(`${cell}|`));
    const ra = keys.map((k) => a.get(k) as RunRecord);
    const rb = keys.map((k) => b.get(k) as RunRecord);
    const pa = ra.filter((r) => r.pass).length;
    const pb = rb.filter((r) => r.pass).length;
    const tok = (rs: RunRecord[]) => Math.round(rs.reduce((n, r) => n + r.promptTokens, 0) / Math.max(1, rs.reduce((n, r) => n + r.steps, 0)));
    rows.push([cell, keys.length, pct(pa, keys.length), pct(pb, keys.length), `${pb - pa >= 0 ? "+" : ""}${pb - pa}`, tok(ra), tok(rb), mean(ra.map((r) => r.toolCalls)).toFixed(1), mean(rb.map((r) => r.toolCalls)).toFixed(1)]);
    for (const k of keys) {
      const x = a.get(k) as RunRecord;
      const y = b.get(k) as RunRecord;
      if (x.pass && !y.pass) flips.push(`- regressed · ${cell} · \`${y.taskId}\`: ${y.failures.map((f) => f.kind).join(", ")}`);
      if (!x.pass && y.pass) flips.push(`- fixed · ${cell} · \`${y.taskId}\` (was ${x.failures.map((f) => f.kind).join(", ")})`);
    }
  }
  out.push(table(["Model · catalog", "Shared tasks", `Pass ${names[0]}`, `Pass ${names[1]}`, "Δ tasks", `Tok/step ${names[0]}`, `Tok/step ${names[1]}`, `Calls ${names[0]}`, `Calls ${names[1]}`], rows), "");
  out.push("## Tasks that changed outcome", "", flips.length ? flips.sort().join("\n") : "None.", "");
  const onlyA = [...a.keys()].filter((k) => !b.has(k)).length;
  const onlyB = [...b.keys()].filter((k) => !a.has(k)).length;
  if (onlyA + onlyB > 0) out.push(`${onlyA} result(s) only in ${names[0]}, ${onlyB} only in ${names[1]}.`, "");
  return out.join("\n");
}

/**
 * Combine runs of the same task set (one per batch of models) into one matrix.
 * A later run replaces an earlier result for the same model, catalog and task.
 */
export function mergeResults(runs: Results[], answerChars = 300): Results {
  const digests = new Set(runs.map((r) => r.meta.taskSetDigest));
  if (digests.size !== 1) throw new Error(`cannot merge runs of different task sets: ${[...digests].join(", ")}`);
  const records = new Map<string, RunRecord>();
  for (const run of runs) for (const r of run.records) records.set(`${key(r)}|${r.taskId}`, { ...r, finalAnswer: r.finalAnswer.slice(0, answerChars) });
  const models = new Map(runs.flatMap((r) => r.meta.models).map((m) => [m.id, m]));
  const stopped = runs.map((r) => r.meta.stopped).filter(Boolean);
  const first = runs[0].meta;
  const all = [...records.values()];
  return {
    meta: {
      ...first,
      catalogs: Object.assign({}, ...runs.map((r) => r.meta.catalogs)),
      models: [...models.values()],
      sample: null,
      tasksSelected: new Set(all.map((r) => r.taskId)).size,
      spendCeilingUsd: runs.reduce((n, r) => n + (r.meta.spendCeilingUsd ?? 0), 0),
      stopped: stopped.length ? stopped.join(" | ") : null,
    },
    records: all,
  };
}
