// Shared types of the benchmark: what a task is, what a run of it records and
// what grading returns. A TaskSpec is plain JSON (no functions), so the task
// set can be hashed for determinism and exported for review.

import type { SimRequest } from "../sim/backend";
import type { Workspace } from "../sim/workspace";

export type Tier = "light" | "heavy";
export type Lang = "en" | "fr";
export type Style = "terse" | "verbose";
export type Dimension =
  | "lookup"
  | "multi_step_read"
  | "relative_date"
  | "disambiguation"
  | "single_match"
  | "write"
  | "pagination"
  | "recovery"
  | "unsatisfiable"
  | "phrasing"
  | "regression";

/** A value the final answer must (or must not) contain, formatted loosely. */
export type Expect =
  | { kind: "text"; value: string }
  | { kind: "number"; value: number; tolerance?: number }
  | { kind: "date"; value: string }
  | { kind: "time"; value: string }
  | { kind: "phone"; value: string }
  | { kind: "anyOf"; options: Expect[] };

/** A predicate over one field of a request or of a workspace record. */
export type Matcher =
  | { eq: unknown }
  | { oneOf: unknown[] }
  | { contains: string }
  | { dayEq: string }
  | { dayWithin: { day: string; tolerance: number } }
  | { includesAll: unknown[] }
  | { excludesAll: unknown[] }
  | { length: number }
  | { exists: boolean };

export interface OpCheck {
  /** Any of these simulator operations satisfies the check. */
  ops: string[];
  /** Matched against the request's query and body fields. */
  args?: Record<string, Matcher>;
  /** Count the call even when the backend refused it (default: 2xx only). */
  anyStatus?: boolean;
  label: string;
}

export interface StateCheck {
  /** A collection of the workspace, e.g. "deals" or "linkedin.invitations". */
  collection: string;
  where: Record<string, Matcher>;
  /** Exact number of matching records (default: at least one). */
  count?: number;
  /** Every matching record must also satisfy these. */
  expect?: Record<string, Matcher>;
  label: string;
}

export interface Checks {
  answer: Expect[];
  answerExcludes: Expect[];
  /** The answer must say plainly that the request cannot be satisfied. */
  declines: boolean;
  /** Two candidates share the name: surface both, or ask which one. */
  disambiguation?: { target: Expect[]; other: Expect[] };
  requiredOps: OpCheck[];
  /** Operation names; a trailing `*` matches a prefix. */
  forbiddenOps: { ops: string[]; label: string }[];
  /** No state-changing or billed request may succeed. */
  noWrites: boolean;
  state: StateCheck[];
  minClarifications: number;
  maxClarifications: number;
  maxSteps: number;
  maxToolCalls: number;
}

export interface TaskSpec {
  id: string;
  template: string;
  /** Set on the named production-regression tasks. */
  regression?: string;
  domain: string;
  dimension: Dimension;
  tier: Tier;
  difficulty: 1 | 2 | 3;
  lang: Lang;
  style: Style;
  prompt: string;
  /** The user's scripted reply if the agent asks which record is meant. */
  clarificationReply?: string;
  checks: Checks;
}

export interface ToolCallRecord {
  name: string;
  args: Record<string, unknown>;
  isError: boolean;
  resultChars: number;
}

export interface Usage {
  promptTokens: number;
  completionTokens: number;
  costUsd: number | null;
}

export interface Transcript {
  finalAnswer: string;
  /** Model turns (for the scripted agents: one per tool call, plus the answer). */
  steps: number;
  toolCalls: ToolCallRecord[];
  clarifications: number;
  log: SimRequest[];
  state: Workspace;
  usage: Usage;
  wallMs: number;
  error?: string;
}

export type FailureKind =
  | "run_error"
  | "answer_missing_value"
  | "answer_forbidden_value"
  | "did_not_decline"
  | "ambiguity_not_surfaced"
  | "needless_clarification"
  | "missing_clarification"
  | "required_operation_missing"
  | "forbidden_operation_called"
  | "unexpected_write"
  | "state_mismatch"
  | "steps_over_budget"
  | "tool_calls_over_budget";

export interface Failure {
  kind: FailureKind;
  detail: string;
}

export interface Grade {
  pass: boolean;
  failures: Failure[];
}

/** One (model, catalog, task) result, as written to results.json. */
export interface RunRecord {
  taskId: string;
  template: string;
  regression?: string;
  domain: string;
  dimension: Dimension;
  tier: Tier;
  lang: Lang;
  style: Style;
  model: string;
  catalog: string;
  pass: boolean;
  failures: Failure[];
  steps: number;
  toolCalls: number;
  clarifications: number;
  unsimulatedCalls: number;
  /** Backend operations in call order, `!` marking a refused one. For diagnosis. */
  ops?: string[];
  promptTokens: number;
  completionTokens: number;
  costUsd: number | null;
  wallMs: number;
  finalAnswer: string;
}
