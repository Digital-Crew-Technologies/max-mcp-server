// Runs a matrix of (agent, catalog) cells over a task selection and returns
// records. Shared by the CLI and by the tests; nothing here talks to a model
// unless the cell's agent does.

import type { RunRecord } from "../core/types";
import type { Agent } from "../harness/run-task";
import { runTask } from "../harness/run-task";
import type { CatalogProfile } from "../harness/profiles";
import type { Task } from "../tasks/dsl";
import type { CatalogInfo } from "./report";

export interface Cell {
  /** Label written to the record's `model` field. */
  model: string;
  profile: CatalogProfile;
  agentFor(task: Task): Agent;
}

export interface ExecuteOptions {
  /** Fixture seed; must be the seed the tasks were generated from. */
  seed?: number;
  concurrency?: number;
  /** Results already on disk: `model|catalog|taskId` keys are skipped. */
  done?: Set<string>;
  /** Stop scheduling new tasks once this much has been spent. */
  spendCeilingUsd?: number | null;
  /** Spend already recorded by a resumed run. */
  spentUsd?: number;
  /** Abort when a model run reports no cost and no price was configured. */
  requireCost?: boolean;
  onRecord?: (record: RunRecord) => void;
}

export const recordKey = (r: Pick<RunRecord, "model" | "catalog" | "taskId">): string => `${r.model}|${r.catalog}|${r.taskId}`;

export function catalogInfo(profile: CatalogProfile): CatalogInfo {
  return { available: profile.available, reason: profile.reason, toolCount: profile.stats.toolCount, operationCount: profile.stats.operationCount, approxTokens: profile.stats.approxTokens, promptTokenBudgetPerStep: profile.promptTokenBudgetPerStep };
}

export async function execute(tasks: Task[], cells: Cell[], options: ExecuteOptions = {}): Promise<{ records: RunRecord[]; stopped: string | null }> {
  const records: RunRecord[] = [];
  let spent = options.spentUsd ?? 0;
  let stopped: string | null = null;
  const queue: { task: Task; cell: Cell }[] = [];
  for (const cell of cells) {
    if (!cell.profile.available) continue;
    for (const task of tasks) {
      if (!options.done?.has(recordKey({ model: cell.model, catalog: cell.profile.id, taskId: task.spec.id }))) queue.push({ task, cell });
    }
  }

  const worker = async () => {
    for (;;) {
      if (stopped) return;
      if (options.spendCeilingUsd !== null && options.spendCeilingUsd !== undefined && spent >= options.spendCeilingUsd) {
        stopped = `spend ceiling of USD ${options.spendCeilingUsd.toFixed(2)} reached after USD ${spent.toFixed(2)}; ${queue.length} run(s) not started. Re-run with --resume and a higher --max-spend to continue.`;
        return;
      }
      const next = queue.shift();
      if (!next) return;
      const { task, cell } = next;
      const { transcript, grade } = await runTask(task.spec, cell.profile, cell.agentFor(task), options.seed);
      if (options.requireCost && transcript.usage.costUsd === null && !transcript.error) {
        stopped = "the endpoint reported no cost and no price was configured (--price <model>=<in>/<out>), so the spend ceiling cannot be enforced.";
      }
      spent += transcript.usage.costUsd ?? 0;
      const record: RunRecord = {
        taskId: task.spec.id, template: task.spec.template, ...(task.spec.regression ? { regression: task.spec.regression } : {}), domain: task.spec.domain, dimension: task.spec.dimension,
        tier: task.spec.tier, lang: task.spec.lang, style: task.spec.style, model: cell.model, catalog: cell.profile.id, pass: grade.pass, failures: grade.failures,
        steps: transcript.steps, toolCalls: transcript.toolCalls.length, clarifications: transcript.clarifications, unsimulatedCalls: transcript.log.filter((r) => r.op === "unsimulated").length, ops: transcript.log.map((r) => (r.op === "unsimulated" ? `!unsimulated ${r.method} ${r.path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, ":id")}` : r.status >= 300 ? `!${r.op}` : r.op)),
        promptTokens: transcript.usage.promptTokens, completionTokens: transcript.usage.completionTokens, costUsd: transcript.usage.costUsd, wallMs: transcript.wallMs, finalAnswer: transcript.finalAnswer.slice(0, 2000),
      };
      records.push(record);
      options.onRecord?.(record);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, options.concurrency ?? 1) }, worker));
  return { records, stopped };
}
