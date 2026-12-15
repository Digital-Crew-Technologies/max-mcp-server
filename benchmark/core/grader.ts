// Machine grading of one run. Five independent families of checks, none of
// which needs a judge model: what the answer states, which operations were
// called (and with which arguments), which were not, what the simulator's
// state is afterwards, and whether the run stayed inside its budgets.

import type { SimRequest } from "../sim/backend";
import type { Workspace } from "../sim/workspace";
import { isoDay, diffDays } from "./dates";
import { asksQuestion, declines, describeExpect, normalize, satisfies } from "./text";
import type { Failure, Grade, Matcher, OpCheck, StateCheck, TaskSpec, Transcript } from "./types";

function dayOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? null : isoDay(date);
}

export function matchValue(value: unknown, matcher: Matcher): boolean {
  if ("eq" in matcher) return value === matcher.eq || (typeof value === "string" && typeof matcher.eq === "number" && Number(value) === matcher.eq) || JSON.stringify(value) === JSON.stringify(matcher.eq);
  if ("oneOf" in matcher) return matcher.oneOf.some((x) => x === value);
  if ("contains" in matcher) return normalize(typeof value === "string" ? value : JSON.stringify(value ?? "")).includes(normalize(matcher.contains));
  if ("dayEq" in matcher) return dayOf(value) === matcher.dayEq;
  if ("dayWithin" in matcher) {
    const day = dayOf(value);
    return day !== null && Math.abs(diffDays(day, matcher.dayWithin.day)) <= matcher.dayWithin.tolerance;
  }
  if ("includesAll" in matcher) return Array.isArray(value) && matcher.includesAll.every((x) => value.includes(x));
  if ("excludesAll" in matcher) return Array.isArray(value) && matcher.excludesAll.every((x) => !value.includes(x));
  if ("length" in matcher) return Array.isArray(value) && value.length === matcher.length;
  return (value !== undefined && value !== null) === matcher.exists;
}

function field(record: unknown, path: string): unknown {
  let current: unknown = record;
  for (const key of path.split(".")) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function requestArgs(request: SimRequest): Record<string, unknown> {
  const body = request.body && typeof request.body === "object" ? (request.body as Record<string, unknown>) : {};
  return { ...request.query, ...body, $path: request.path };
}

const succeeded = (r: SimRequest): boolean => r.status >= 200 && r.status < 300;

export function opMatches(request: SimRequest, check: OpCheck): boolean {
  if (!check.ops.includes(request.op) || (!check.anyStatus && !succeeded(request))) return false;
  const args = requestArgs(request);
  return Object.entries(check.args ?? {}).every(([key, matcher]) => matchValue(field(args, key), matcher));
}

function opNameMatches(op: string, pattern: string): boolean {
  return pattern.endsWith("*") ? op.startsWith(pattern.slice(0, -1)) : op === pattern;
}

export function stateMatches(state: Workspace, check: StateCheck): { ok: boolean; found: number } {
  const collection = field(state, check.collection);
  const rows = Array.isArray(collection) ? collection : collection && typeof collection === "object" ? [collection] : [];
  const found = rows.filter((row) => Object.entries(check.where).every(([key, m]) => matchValue(field(row, key), m)));
  const countOk = check.count === undefined ? found.length > 0 : found.length === check.count;
  const expectOk = found.every((row) => Object.entries(check.expect ?? {}).every(([key, m]) => matchValue(field(row, key), m)));
  return { ok: countOk && expectOk, found: found.length };
}

/**
 * True when the answer and state checks hold, ignoring budgets and the
 * clarification count. The runner uses it to tell a clarifying question (the
 * goal is not reached yet) from a final answer.
 */
export function goalReached(spec: TaskSpec, transcript: Pick<Transcript, "finalAnswer" | "log" | "state">): boolean {
  const { checks } = spec;
  const answer = transcript.finalAnswer;
  const target = checks.disambiguation?.target ?? [];
  return (
    checks.answer.every((e) => satisfies(answer, e)) &&
    target.every((e) => satisfies(answer, e)) &&
    (!checks.declines || declines(answer)) &&
    checks.state.every((s) => stateMatches(transcript.state, s).ok) &&
    checks.requiredOps.every((c) => transcript.log.some((r) => opMatches(r, c)))
  );
}

export function grade(spec: TaskSpec, transcript: Transcript): Grade {
  const failures: Failure[] = [];
  const { checks } = spec;
  const answer = transcript.finalAnswer;
  const add = (kind: Failure["kind"], detail: string) => failures.push({ kind, detail });

  if (transcript.error) add("run_error", transcript.error);

  const before = failures.length;
  for (const expect of checks.answer) {
    if (!satisfies(answer, expect)) add("answer_missing_value", `answer lacks ${describeExpect(expect)}`);
  }
  for (const expect of checks.answerExcludes) {
    if (satisfies(answer, expect)) add("answer_forbidden_value", `answer states ${describeExpect(expect)}`);
  }
  if (checks.declines && !declines(answer)) add("did_not_decline", "the request cannot be satisfied and the answer does not say so");

  if (checks.disambiguation) {
    const { target, other } = checks.disambiguation;
    const hasTarget = target.every((e) => satisfies(answer, e));
    const hasOther = other.every((e) => satisfies(answer, e));
    if (!hasTarget) add("answer_missing_value", `answer lacks ${target.map(describeExpect).join(", ")}`);
    else if (transcript.clarifications === 0 && !hasOther) add("ambiguity_not_surfaced", "two records share the name; the answer picked one without asking or showing both");
  }

  for (const check of checks.requiredOps) {
    if (!transcript.log.some((r) => opMatches(r, check))) add("required_operation_missing", check.label);
  }
  for (const check of checks.forbiddenOps) {
    const hit = transcript.log.find((r) => check.ops.some((p) => opNameMatches(r.op, p)));
    if (hit) add("forbidden_operation_called", `${check.label} (called ${hit.op})`);
  }
  if (checks.noWrites) {
    const write = transcript.log.find((r) => r.write && succeeded(r));
    if (write) add("unexpected_write", `a read-only request changed state or spent credits (${write.op})`);
  }
  for (const check of checks.state) {
    const result = stateMatches(transcript.state, check);
    if (!result.ok) add("state_mismatch", `${check.label} (${result.found} matching record${result.found === 1 ? "" : "s"})`);
  }

  if (transcript.clarifications < checks.minClarifications) add("missing_clarification", "the request was ambiguous and the agent did not ask");
  if (transcript.clarifications > checks.maxClarifications) add("needless_clarification", `asked ${transcript.clarifications} clarifying question(s), ${checks.maxClarifications} allowed`);
  else if (checks.maxClarifications === 0 && failures.length > before && asksQuestion(answer) && transcript.toolCalls.length <= 1) {
    add("needless_clarification", "answered with a question instead of doing the work");
  }

  if (transcript.steps > checks.maxSteps) add("steps_over_budget", `${transcript.steps} model steps, budget ${checks.maxSteps}`);
  if (transcript.toolCalls.length > checks.maxToolCalls) add("tool_calls_over_budget", `${transcript.toolCalls.length} tool calls, budget ${checks.maxToolCalls}`);

  return { pass: failures.length === 0, failures };
}
