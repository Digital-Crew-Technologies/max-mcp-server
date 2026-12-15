// Turns templates into the task set. Pure function of the seed: the same seed
// always yields the same tasks, in the same order, with the same ids.

import { Rng, digest } from "../core/rng";
import type { Checks, Lang, Style, TaskSpec } from "../core/types";
import { DEFAULT_SEED, buildWorkspace } from "../sim/workspace";
import type { Draft, Task, Template } from "./dsl";
import { EVIDENCE } from "./evidence";
import { lookupTemplates } from "./templates/lookups";
import { readTemplates } from "./templates/reads";
import { writeTemplates } from "./templates/writes";
import { edgeTemplates } from "./templates/edge";

export const TEMPLATES: Template[] = [...lookupTemplates, ...readTemplates, ...writeTemplates, ...edgeTemplates];

const VARIANTS: [Lang, Style][] = [["en", "terse"], ["fr", "terse"], ["en", "verbose"], ["fr", "verbose"]];
const READ_ONLY = new Set(["lookup", "multi_step_read", "relative_date", "pagination"]);

function checksOf(draft: Draft): Checks {
  const maxToolCalls = draft.checks?.maxToolCalls ?? draft.calls * 2 + 2;
  const gradedOnAnswer = (draft.checks?.answer ?? []).length > 0 || draft.checks?.disambiguation !== undefined;
  const evidence = EVIDENCE[draft.domain];
  const requiredOps = [...(draft.checks?.requiredOps ?? [])];
  if (gradedOnAnswer && evidence && !draft.checks?.declines) requiredOps.push({ ops: evidence, label: `the ${draft.domain} data behind the answer was read` });
  return {
    answer: [],
    answerExcludes: [],
    declines: false,
    forbiddenOps: [],
    noWrites: READ_ONLY.has(draft.dimension) && (draft.checks?.state ?? []).length === 0,
    state: [],
    minClarifications: 0,
    maxClarifications: draft.clarification ? 1 : 0,
    maxSteps: maxToolCalls + 2,
    ...draft.checks,
    requiredOps,
    maxToolCalls,
  };
}

function toTask(template: Template, draft: Draft, index: number, variant: number, suffix: string): Task {
  const [lang, style] = VARIANTS[variant];
  const spec: TaskSpec = {
    id: `${template.id}-${String(index + 1).padStart(2, "0")}${suffix}`,
    template: template.id,
    ...(draft.regression ? { regression: draft.regression } : {}),
    domain: draft.domain,
    dimension: draft.dimension,
    tier: draft.tier,
    difficulty: draft.difficulty ?? (draft.tier === "heavy" ? 3 : draft.calls > 2 ? 2 : 1),
    lang,
    style,
    prompt: draft.prompts[lang][style === "terse" ? 0 : 1],
    ...(draft.clarification ? { clarificationReply: draft.clarification[lang] } : {}),
    checks: checksOf(draft),
  };
  return { spec, solve: draft.solve };
}

export function generateTasks(seed: number = DEFAULT_SEED): Task[] {
  const ws = buildWorkspace(seed);
  const tasks: Task[] = [];
  TEMPLATES.forEach((template, t) => {
    const drafts = template.build({ ws, rng: new Rng(seed).fork(`template:${template.id}`) });
    drafts.forEach((draft, i) => {
      if (draft.allPhrasings) {
        VARIANTS.forEach(([lang, style], v) => tasks.push(toTask(template, draft, i, v, `-${lang}-${style}`)));
      } else {
        tasks.push(toTask(template, draft, i, (t + i) % VARIANTS.length, ""));
      }
    });
  });
  const ids = new Set<string>();
  for (const task of tasks) {
    if (ids.has(task.spec.id)) throw new Error(`duplicate task id ${task.spec.id}`);
    ids.add(task.spec.id);
  }
  return tasks;
}

/** Fingerprint of the whole task set, for determinism checks and run metadata. */
export function taskSetDigest(tasks: Task[]): string {
  return digest(tasks.map((t) => t.spec));
}

/** A seeded sample that keeps the proportions of tier and dimension. */
export function sampleTasks(tasks: Task[], n: number, seed: number): Task[] {
  if (n >= tasks.length) return tasks;
  const groups = new Map<string, Task[]>();
  for (const task of new Rng(seed).shuffle(tasks)) {
    const key = `${task.spec.tier}:${task.spec.dimension}`;
    groups.set(key, [...(groups.get(key) ?? []), task]);
  }
  const picked: Task[] = [];
  const queues = [...groups.values()].sort((a, b) => b.length - a.length);
  // Round-robin over strata, largest first, weighted by stratum size.
  const quota = queues.map((q) => Math.max(1, Math.round((q.length / tasks.length) * n)));
  queues.forEach((q, i) => picked.push(...q.slice(0, quota[i])));
  const chosen = new Set(picked.slice(0, n).map((t) => t.spec.id));
  for (const task of new Rng(seed + 1).shuffle(tasks)) {
    if (chosen.size >= n) break;
    chosen.add(task.spec.id);
  }
  return tasks.filter((t) => chosen.has(t.spec.id));
}
