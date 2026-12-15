/**
 * Benchmark command line.
 *
 *   pnpm bench:oracle [--check]            scripted oracle + wrong agents; writes docs/benchmarks/max-audit/
 *   pnpm bench:run [options]               real models through an OpenAI-compatible endpoint
 *   pnpm bench:report <results.json>       re-render a report
 *   pnpm bench:report --diff <a> <b>       compare two runs
 *
 * See benchmark/README.md. Model runs are never part of `pnpm test`.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { DEFAULT_MODELS, modelAgent, type Endpoint, type ModelConfig } from "../agents/model";
import type { RunRecord } from "../core/types";
import { loadProfile } from "../harness/profiles";
import { networkFetch, type CatalogId } from "../harness/server";
import { DEFAULT_SEED } from "../sim/workspace";
import type { Task } from "../tasks/dsl";
import { generateTasks, sampleTasks, taskSetDigest } from "../tasks/generate";
import { isProductionHost } from "../../shared/env/app-env";
import { DOCS_DIR, buildOracleEvidence, taskSetFiles } from "./docs";
import { catalogInfo, execute, recordKey, type Cell } from "./execute";
import { mergeResults, renderDiff, renderReport, type Results } from "./report";

const [command = "help", ...rest] = process.argv.slice(2);

function flag(name: string): string | undefined {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : undefined;
}
const has = (name: string): boolean => rest.includes(`--${name}`);
const positional = rest.filter((a, i) => !a.startsWith("--") && !(rest[i - 1]?.startsWith("--") && !["--check", "--diff", "--no-resume", "--allow-unknown-cost"].includes(rest[i - 1])));

function price(model: ModelConfig, spec: string | undefined): ModelConfig {
  if (!spec) return model;
  const [priceIn, priceOut] = spec.split("/").map(Number);
  if (!Number.isFinite(priceIn) || !Number.isFinite(priceOut)) throw new Error(`price must look like 0.25/2.00 (USD per million input/output tokens), got "${spec}"`);
  return { ...model, priceIn, priceOut };
}

async function oracle(): Promise<void> {
  const evidence = await buildOracleEvidence();
  if (evidence.oracleFailures.length > 0) throw new Error(`the oracle failed ${evidence.oracleFailures.length} task(s):\n${evidence.oracleFailures.join("\n")}`);
  if (evidence.wrongAgentPasses.length > 0) throw new Error(`a deliberately wrong agent passed:\n${evidence.wrongAgentPasses.join("\n")}`);
  if (has("check")) {
    // Only the files that depend on benchmark code alone: the oracle report
    // also records catalog sizes, which change with every server change.
    const drift = Object.entries(taskSetFiles()).filter(([name, content]) => !existsSync(join(DOCS_DIR, name)) || readFileSync(join(DOCS_DIR, name), "utf8") !== content).map(([name]) => name);
    if (drift.length > 0) throw new Error(`${DOCS_DIR} is out of date (${drift.join(", ")}). Run \`pnpm bench:oracle\` and commit the result.`);
    console.log(`${DOCS_DIR} is up to date.`);
    return;
  }
  mkdirSync(DOCS_DIR, { recursive: true });
  for (const [name, content] of Object.entries(evidence.files)) writeFileSync(join(DOCS_DIR, name), content);
  console.log(`Oracle passed every task; wrote ${Object.keys(evidence.files).join(", ")} to ${DOCS_DIR}.`);
}

async function run(): Promise<void> {
  const baseUrl = flag("base-url") ?? process.env.BENCH_BASE_URL ?? "https://openrouter.ai/api/v1";
  if (isProductionHost(new URL(baseUrl).hostname)) throw new Error("the model endpoint must not be a Digital Crew production host");
  // The proxy of a managed environment injects the saved key; elsewhere set OPENROUTER_API_KEY.
  const endpoint: Endpoint = { baseUrl, apiKey: process.env.OPENROUTER_API_KEY ?? process.env.OPENAI_API_KEY ?? "proxy-injected", fetch: networkFetch };
  const maxSpend = Number(flag("max-spend") ?? "");
  if (!Number.isFinite(maxSpend) || maxSpend <= 0) throw new Error("--max-spend <USD> is required: the run stops when the ceiling is reached");

  // --models light:openai/gpt-6-luna,heavy:anthropic/claude-sonnet-5.5,ultra:...   (heavy = the Pro tier)
  // --reasoning anthropic/claude-opus-5.5=medium,openai/gpt-6-luna=off
  // --price <model>=<in>/<out>  USD per million tokens, only when the endpoint reports no cost
  const reasoning = new Map((flag("reasoning") ?? "").split(",").filter(Boolean).map((x) => x.split("=") as [string, string]));
  const prices = new Map((flag("price") ?? "").split(",").filter(Boolean).map((x) => x.split("=") as [string, string]));
  const requested: ModelConfig[] = flag("models")
    ? (flag("models") as string).split(",").map((entry) => {
        const [role, ...id] = entry.split(":");
        if (!["light", "heavy", "ultra"].includes(role) || id.length === 0) throw new Error(`--models entries look like light:<model id>, heavy:<model id> or ultra:<model id>; got "${entry}"`);
        return { id: id.join(":"), role: role as ModelConfig["role"] };
      })
    : DEFAULT_MODELS;
  const models = requested.map((m) => {
    const effort = reasoning.get(m.id);
    const withReasoning = effort === undefined ? m : { ...m, reasoning: effort === "off" ? { enabled: false } : { effort } };
    return price(withReasoning, prices.get(m.id));
  });
  const catalogs = (flag("catalogs") ?? "full,light").split(",") as CatalogId[];
  const seed = Number(flag("task-seed") ?? DEFAULT_SEED);
  const all = generateTasks(seed);
  let tasks: Task[] = all;
  const tiers = flag("tiers")?.split(",");
  if (tiers) tasks = tasks.filter((t) => tiers.includes(t.spec.tier));
  // The sample defines the population; --tasks then narrows within it.
  const sampleSize = flag("sample") ? Number(flag("sample")) : null;
  const sampleSeed = Number(flag("seed") ?? 1);
  if (sampleSize) tasks = sampleTasks(tasks, sampleSize, sampleSeed);
  const only = flag("tasks")?.split(",");
  if (only) tasks = tasks.filter((t) => only.includes(t.spec.id) || only.includes(t.spec.template));

  const out = flag("out") ?? join("benchmark", "runs", flag("name") ?? "latest");
  mkdirSync(out, { recursive: true });
  const journal = join(out, "records.jsonl");
  const previous: RunRecord[] = !has("no-resume") && existsSync(journal)
    ? readFileSync(journal, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as RunRecord).filter((r) => !r.failures.some((f) => f.kind === "run_error"))
    : [];
  if (has("no-resume") || !existsSync(journal)) writeFileSync(journal, "");
  else writeFileSync(journal, previous.map((r) => JSON.stringify(r)).join("\n") + (previous.length ? "\n" : ""));

  const profiles = await Promise.all(catalogs.map((c) => loadProfile(c)));
  for (const p of profiles) console.log(`catalog ${p.id}: ${p.available ? `${p.stats.toolCount} tools, ~${p.stats.approxTokens} tokens` : p.reason}`);
  const cells: Cell[] = models.flatMap((model) => profiles.map((profile) => ({ model: model.id, profile, agentFor: () => modelAgent(model, endpoint) })));
  const runnable = cells.filter((c) => c.profile.available).length * tasks.length;
  console.log(`${tasks.length} task(s) x ${cells.filter((c) => c.profile.available).length} cell(s) = ${runnable} run(s); ${previous.length} already recorded; ceiling USD ${maxSpend.toFixed(2)}`);

  let done = 0;
  const { records, stopped } = await execute(tasks, cells, {
    seed,
    concurrency: Number(flag("concurrency") ?? 4),
    done: new Set(previous.map(recordKey)),
    spendCeilingUsd: maxSpend,
    spentUsd: previous.reduce((n, r) => n + (r.costUsd ?? 0), 0),
    requireCost: !has("allow-unknown-cost"),
    onRecord(record) {
      appendFileSync(journal, `${JSON.stringify(record)}\n`);
      done += 1;
      console.log(`[${done}] ${record.pass ? "pass" : "FAIL"} ${record.model} ${record.catalog} ${record.taskId}${record.pass ? "" : ` (${record.failures.map((f) => f.kind).join(", ")})`}`);
    },
  });

  const selected = new Set(tasks.map((t) => t.spec.id));
  const results: Results = {
    meta: {
      agent: "model", seed, taskSetDigest: taskSetDigest(all), tasksInSet: all.length, tasksSelected: tasks.length, sample: sampleSize ? { size: sampleSize, seed: sampleSeed } : null,
      catalogs: Object.fromEntries(profiles.map((p) => [p.id, catalogInfo(p)])), models: models.map((m) => ({ id: m.id, role: m.role })), spendCeilingUsd: maxSpend, stopped,
    },
    records: [...previous, ...records].filter((r) => selected.has(r.taskId)),
  };
  writeFileSync(join(out, "results.json"), `${JSON.stringify(results, null, 1)}\n`);
  writeFileSync(join(out, "REPORT.md"), renderReport(results));
  console.log(`\nWrote ${join(out, "results.json")} and ${join(out, "REPORT.md")}.${stopped ? `\nStopped early: ${stopped}` : ""}`);
}

function report(): void {
  const load = (path: string): Results => JSON.parse(readFileSync(path, "utf8")) as Results;
  if (has("diff")) {
    const [a, b] = positional;
    if (!a || !b) throw new Error("usage: pnpm bench:report --diff <before/results.json> <after/results.json>");
    const label = (path: string) => basename(dirname(resolve(path)));
    console.log(renderDiff(load(a), load(b), label(a) === label(b) ? ["before", "after"] : [label(a), label(b)]));
    return;
  }
  if (has("merge")) {
    const out = flag("out");
    const inputs = rest.filter((a) => a.endsWith(".json"));
    if (!out || inputs.length === 0) throw new Error("usage: pnpm bench:report --merge <a/results.json> <b/results.json> ... --out <dir>");
    const merged = mergeResults(inputs.map(load));
    mkdirSync(out, { recursive: true });
    writeFileSync(join(out, "results.json"), `${JSON.stringify(merged)}\n`);
    writeFileSync(join(out, "REPORT.md"), renderReport(merged));
    console.log(`Merged ${inputs.length} run(s), ${merged.records.length} results, into ${out}.`);
    return;
  }
  if (!positional[0]) throw new Error("usage: pnpm bench:report <results.json>");
  console.log(renderReport(load(positional[0])));
}

try {
  if (command === "oracle") await oracle();
  else if (command === "run") await run();
  else if (command === "report") report();
  else console.log("usage: cli.mts oracle [--check] | run --max-spend <USD> [options] | report <results.json> | report --diff <a> <b>");
} catch (error) {
  console.error(`benchmark: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
