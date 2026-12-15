// Run one operation by id for the light profile's dispatchers and direct
// tools: resolve the id, validate the arguments with the operation's own
// strict Zod schema, call the same handler the full catalog calls, and return
// a compact result. Every failure is written for a model that has to recover
// from it on its own: which field, what was expected, and a call that works.

import { compactResult, planPaging } from "./compact";
import { LIGHT_TOOL } from "./config";
import { describeExpected, exampleCall } from "./example";
import { resolveOperation, type Operation, type OperationIndex, type ToolResult } from "./operations";
import { closestOperations, type SearchIndex } from "./search";

type Args = Record<string, unknown>;

export type Problem = { field: string; problem: string; expected?: string };

const fail = (body: Record<string, unknown>): ToolResult => ({
  content: [{ type: "text", text: JSON.stringify(body) }],
  isError: true,
});

const brief = (op: Operation) => ({ id: op.id, purpose: op.purpose, read: op.readOnly });

function valueAt(args: unknown, path: PropertyKey[]): unknown {
  let current = args;
  for (const key of path) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<PropertyKey, unknown>)[key];
  }
  return current;
}

function typeName(v: unknown): string {
  if (v === null) return "null";
  if (Array.isArray(v)) return "array";
  return typeof v;
}

function propertySchema(op: Operation, path: PropertyKey[]): Record<string, unknown> | undefined {
  let schema: Record<string, unknown> | undefined = op.inputSchema;
  for (const key of path) {
    if (!schema) return undefined;
    if (typeof key === "number") {
      schema = (Array.isArray(schema.items) ? schema.items[0] : schema.items) as typeof schema;
    } else {
      schema = (schema.properties as Record<string, Record<string, unknown>> | undefined)?.[String(key)];
    }
  }
  return schema;
}

type Issue = {
  code?: string;
  path: PropertyKey[];
  message: string;
  expected?: unknown;
  values?: unknown[];
  keys?: string[];
};

/** Turn Zod issues into one plain line per field. */
export function explainIssues(op: Operation, args: Args, issues: readonly Issue[]): Problem[] {
  const problems: Problem[] = [];
  for (const issue of issues) {
    const path = issue.path.filter((p) => p !== "action" || issue.path.length > 1);
    const field = path.map(String).join(".") || "(arguments)";
    const expected = describeExpected(propertySchema(op, path));
    const received = valueAt(args, path);
    let problem: string;
    let want = expected;
    if (issue.code === "unrecognized_keys") {
      for (const key of issue.keys ?? []) {
        problems.push({ field: key, problem: "unknown field", expected: didYouMean(op, key) });
      }
      continue;
    } else if (received === undefined && path.length > 0 && issue.code !== "custom") {
      problem = "missing (required)";
      want = expected ?? (typeof issue.expected === "string" ? issue.expected : undefined);
    } else if (issue.code === "invalid_type") {
      problem = `wrong type: got ${typeName(received)}`;
      want = expected ?? (typeof issue.expected === "string" ? issue.expected : undefined);
    } else if (issue.code === "invalid_value") {
      problem = `value not allowed: got ${JSON.stringify(received)?.slice(0, 60)}`;
      want =
        expected ??
        (issue.values ? `one of ${issue.values.map((v) => JSON.stringify(v)).join(" | ")}` : undefined);
    } else {
      problem = issue.message;
    }
    problems.push(want ? { field, problem, expected: want } : { field, problem });
  }
  return problems;
}

function didYouMean(op: Operation, key: string): string | undefined {
  const k = key.toLowerCase().replace(/[^a-z0-9]/g, "");
  const candidates = op.fields.filter((f) => f !== "bearer_token");
  const hit =
    candidates.find((f) => f.toLowerCase().replace(/[^a-z0-9]/g, "") === k) ??
    candidates.find((f) => {
      const n = f.toLowerCase().replace(/[^a-z0-9]/g, "");
      return n.length >= 2 && k.length >= 2 && (n.endsWith(k) || k.endsWith(n) || n.startsWith(k) || k.startsWith(n));
    });
  return hit ? `did you mean "${hit}"?` : undefined;
}

/**
 * A weak model often sends "25" for 25, "true" for true, or a JSON string for
 * an array. Where the schema asked for another type and the string converts
 * cleanly, convert it — the strict schema still has the last word.
 */
function coerce(args: Args, issues: readonly Issue[]): Args | undefined {
  let changed = false;
  const out: Args = structuredClone(args);
  for (const issue of issues) {
    if (issue.code !== "invalid_type" || issue.path.length === 0) continue;
    const received = valueAt(out, issue.path);
    if (typeof received !== "string") continue;
    const text = received.trim();
    let next: unknown;
    if ((issue.expected === "number" || issue.expected === "int") && text !== "" && Number.isFinite(Number(text))) {
      next = Number(text);
    } else if (issue.expected === "boolean" && /^(true|false)$/i.test(text)) {
      next = text.toLowerCase() === "true";
    } else if (issue.expected === "array" || issue.expected === "object" || issue.expected === "record") {
      try {
        const parsed: unknown = JSON.parse(text);
        if (parsed !== null && typeof parsed === "object") next = parsed;
      } catch {
        if (issue.expected === "array" && text !== "") next = [text];
      }
    }
    if (next === undefined) continue;
    const parent = valueAt(out, issue.path.slice(0, -1)) as Record<PropertyKey, unknown>;
    parent[issue.path[issue.path.length - 1]] = next;
    changed = true;
  }
  return changed ? out : undefined;
}

export type DispatchRequest = {
  operation: unknown;
  arguments?: unknown;
  /** Items to skip in a list the server had to cut. Reads only. */
  skip?: unknown;
  /** Refuse anything not classified as a read. */
  readOnly: boolean;
};

export async function dispatch(
  index: OperationIndex,
  search: SearchIndex,
  request: DispatchRequest,
): Promise<ToolResult> {
  // ── 1. which operation ───────────────────────────────────────────────────
  if (typeof request.operation !== "string" || request.operation.trim() === "") {
    return fail({
      error: "missing_operation",
      message: `Give the operation id in "operation", for example {"operation":"prospects.list_prospects","arguments":{}}.`,
      fix: `Find ids with ${LIGHT_TOOL.search}.`,
    });
  }
  const op = resolveOperation(index, request.operation);
  if (!op) {
    return fail({
      error: "unknown_operation",
      message: `No operation "${request.operation.slice(0, 80)}".`,
      closest: closestOperations(search, request.operation).map(brief),
      fix: `Use one of the closest ids, or find another with ${LIGHT_TOOL.search}.`,
    });
  }
  if (request.readOnly && !op.readOnly) {
    return fail({
      error: "not_a_read",
      message: `${op.id} changes data or has a cost, so ${LIGHT_TOOL.read} refuses it.`,
      fix: `Call ${LIGHT_TOOL.run} with the same "operation" and "arguments".`,
    });
  }

  // ── 2. arguments ─────────────────────────────────────────────────────────
  let args: Args;
  let given = request.arguments;
  if (typeof given === "string" && given.trim() !== "") {
    try {
      given = JSON.parse(given);
    } catch {
      return invalid(op, {}, [
        { field: "(arguments)", problem: "not valid JSON", expected: "a JSON object of the operation's fields" },
      ]);
    }
  }
  if (given === undefined || given === null || given === "") args = {};
  else if (typeof given === "object" && !Array.isArray(given)) args = given as Args;
  else {
    return invalid(op, {}, [
      { field: "(arguments)", problem: `wrong type: got ${typeName(given)}`, expected: "a JSON object of the operation's fields" },
    ]);
  }

  if (!op.open) {
    const unknown = Object.keys(args).filter((k) => !op.fields.includes(k));
    if (unknown.length > 0) {
      const problems: Problem[] = unknown.map((field) => {
        const hint = didYouMean(op, field);
        return hint ? { field, problem: "unknown field", expected: hint } : { field, problem: "unknown field" };
      });
      // Report what else is wrong in the same answer: one correction round,
      // not one per mistake.
      const known = Object.fromEntries(Object.entries(args).filter(([k]) => op.fields.includes(k)));
      const rest = op.validate(known);
      if (!rest.success) problems.push(...explainIssues(op, known, rest.error.issues as Issue[]));
      return invalid(op, args, problems);
    }
  }

  let parsed = op.validate(args);
  if (!parsed.success) {
    const coerced = coerce(args, parsed.error.issues as Issue[]);
    if (coerced) {
      const again = op.validate(coerced);
      if (again.success) {
        args = coerced;
        parsed = again;
      }
    }
  }
  if (!parsed.success) {
    return invalid(op, args, explainIssues(op, args, parsed.error.issues as Issue[]));
  }

  let skip = 0;
  if (request.skip !== undefined && request.skip !== null && request.skip !== "") {
    skip = Number(request.skip);
    if (!Number.isInteger(skip) || skip < 0) {
      return fail({
        error: "invalid_skip",
        message: `"skip" must be a whole number >= 0. Copy it from a previous result's _page.next.`,
      });
    }
    if (skip > 0 && !op.readOnly) {
      return fail({
        error: "invalid_skip",
        message: `"skip" pages a read. ${op.id} is a write and is not re-run to page its result.`,
      });
    }
  }

  // ── 3. run ───────────────────────────────────────────────────────────────
  const plan = planPaging(op, args);
  let result: ToolResult;
  try {
    result = await op.invoke(plan.args);
  } catch (e) {
    return fail({
      error: "operation_failed",
      operation: op.id,
      message: e instanceof Error ? e.message : String(e),
    });
  }
  if (result.isError) return result;
  return {
    content: result.content.map((c) =>
      c.type === "text" ? { type: "text" as const, text: compactResult(c.text, { op, plan, skip }) } : c,
    ),
  };
}

function invalid(op: Operation, _args: Args, problems: Problem[]): ToolResult {
  const allowed = op.fields.filter((f) => f !== "bearer_token");
  return fail({
    error: "invalid_arguments",
    operation: op.id,
    problems,
    required: op.required,
    ...(problems.some((p) => p.problem === "unknown field") ? { allowed_fields: allowed.slice(0, 60) } : {}),
    example: exampleCall(op),
    fix: `Correct the fields in "problems" and call again. The example shows the minimal valid call; ${LIGHT_TOOL.schemas} gives every field.`,
  });
}
