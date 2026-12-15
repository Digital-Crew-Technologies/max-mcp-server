// Runs one task with one agent against one catalog profile: a fresh copy of
// the fixture workspace, a private bearer token, and a transcript of what the
// agent called and said. Scripted agents (the oracle, the deliberately wrong
// agent) and the model loop all go through this, so they are graded on the
// same evidence.

import { goalReached, grade } from "../core/grader";
import type { Grade, TaskSpec, ToolCallRecord, Transcript, Usage } from "../core/types";
import { Backend } from "../sim/backend";
import { freshWorkspace } from "../sim/workspace";
import type { CatalogProfile } from "./profiles";
import { bindBackend, type ToolResult } from "./server";

/** What an agent can do during a task. */
export interface AgentSession {
  spec: TaskSpec;
  profile: CatalogProfile;
  /** Call a tool of the profile's catalog. */
  call(name: string, args: Record<string, unknown>): Promise<ToolResult>;
  /**
   * Hand a message without tool calls to the user. Returns the user's reply
   * when the message is a clarifying question the task scripts an answer
   * for, and null when the message is the final answer.
   */
  say(message: string): string | null;
  /** Count one model turn. */
  step(): void;
  addUsage(usage: Partial<Usage>): void;
}

export type Agent = (session: AgentSession) => Promise<string>;

let counter = 0;

export async function runTask(spec: TaskSpec, profile: CatalogProfile, agent: Agent, seed?: number): Promise<{ transcript: Transcript; grade: Grade }> {
  const backend = new Backend(freshWorkspace(seed));
  const token = `bench-${spec.id}-${++counter}`;
  const release = bindBackend(token, backend);
  const toolCalls: ToolCallRecord[] = [];
  const usage: Usage = { promptTokens: 0, completionTokens: 0, costUsd: null };
  let steps = 0;
  let clarifications = 0;
  const started = Date.now();

  const session: AgentSession = {
    spec,
    profile,
    async call(name, args) {
      const result = await profile.call(token, name, args);
      toolCalls.push({ name, args, isError: result.isError, resultChars: result.text.length });
      return result;
    },
    say(message) {
      if (!spec.clarificationReply || clarifications >= 1) return null;
      if (goalReached(spec, { finalAnswer: message, log: backend.log, state: backend.ws })) return null;
      clarifications += 1;
      return spec.clarificationReply;
    },
    step() {
      steps += 1;
    },
    addUsage(u) {
      usage.promptTokens += u.promptTokens ?? 0;
      usage.completionTokens += u.completionTokens ?? 0;
      if (typeof u.costUsd === "number") usage.costUsd = (usage.costUsd ?? 0) + u.costUsd;
    },
  };

  let finalAnswer = "";
  let error: string | undefined;
  try {
    finalAnswer = await agent(session);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  } finally {
    release();
  }

  const transcript: Transcript = { finalAnswer, steps, toolCalls, clarifications, log: backend.log, state: backend.ws, usage, wallMs: Date.now() - started, error };
  const budgeted: TaskSpec = { ...spec, checks: { ...spec.checks, maxToolCalls: profile.toolCallBudget(spec.checks.maxToolCalls), maxSteps: profile.toolCallBudget(spec.checks.maxSteps) } };
  return { transcript, grade: grade(budgeted, transcript) };
}
