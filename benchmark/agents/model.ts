// A real model behind any OpenAI-compatible chat-completions endpoint
// (OpenRouter is what the product uses). The loop is deliberately plain: the
// profile's tool definitions go out unchanged, tool results come back
// unchanged (cut only at a fixed length), and the run ends on the first
// message without tool calls that is not a scripted clarifying question.
//
// Never part of `pnpm test`: see benchmark/README.md for the documented script.

import { TODAY } from "../core/dates";
import type { Agent } from "../harness/run-task";

export interface ModelConfig {
  /** Model id at the endpoint, e.g. "openai/gpt-6-luna". */
  id: string;
  /** Tier the model is a candidate for. `heavy` is the product's Pro tier. */
  role: "light" | "heavy" | "ultra";
  /** Provider-specific reasoning control, passed through as `reasoning`. */
  reasoning?: Record<string, unknown>;
  /** USD per million tokens, used only when the endpoint reports no cost. */
  priceIn?: number;
  priceOut?: number;
}

export interface Endpoint {
  baseUrl: string;
  apiKey: string;
  fetch: typeof fetch;
}

export const DEFAULT_MODELS: ModelConfig[] = [
  // The product's shipped chat model, reasoning off.
  { id: "openai/gpt-6-luna", role: "light", reasoning: { enabled: false } },
  { id: "anthropic/claude-sonnet-5.5", role: "heavy" },
];

/** Tool results longer than this are cut, with a marker the model can see. */
export const TOOL_RESULT_LIMIT = 24_000;

export const SYSTEM_PROMPT = [
  "You are Max, the assistant inside a B2B sales workspace: people, companies, lists, campaigns, inbox, deals, tasks, meetings, calendar and analytics.",
  `Today is Tuesday 17 November 2026 (${TODAY}); the current time is 09:00 UTC. Compute every relative date from today.`,
  "Use the tools to read and change the workspace. Never answer from memory and never invent a value.",
  "When the request is clear, do the work without asking. Ask one short clarifying question only when two or more records match and acting on the wrong one would matter; when exactly one record matches, act on it.",
  "If the workspace cannot do what is asked, say so plainly instead of doing something else.",
  "Finish with a short answer, in the language of the request, that states the concrete values you found or changed: numbers, names, dates.",
].join("\n");

type ChatMessage = Record<string, unknown>;
interface ToolCall { id: string; function: { name: string; arguments: string } }
interface Completion {
  choices?: { message?: { content?: string | null; tool_calls?: ToolCall[] } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
  error?: { message?: string };
}

async function complete(endpoint: Endpoint, body: Record<string, unknown>): Promise<Completion> {
  let last = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await new Promise((r) => setTimeout(r, 1500 * 2 ** (attempt - 1)));
    const res = await endpoint.fetch(`${endpoint.baseUrl.replace(/\/$/, "")}/chat/completions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${endpoint.apiKey}`, "Content-Type": "application/json", "X-Title": "max-mcp-benchmark" },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (res.ok) {
      const parsed = JSON.parse(text) as Completion;
      if (!parsed.error) return parsed;
      last = parsed.error.message ?? "provider error";
      continue;
    }
    last = `HTTP ${res.status}: ${text.slice(0, 300)}`;
    if (res.status !== 429 && res.status < 500) break;
  }
  throw new Error(`model endpoint failed: ${last}`);
}

export function modelAgent(model: ModelConfig, endpoint: Endpoint): Agent {
  return async (session) => {
    const messages: ChatMessage[] = [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: session.spec.prompt },
    ];
    // A few steps past the budget, so an over-budget run is graded as such
    // rather than cut off mid-task.
    const hardCap = session.profile.toolCallBudget(session.spec.checks.maxSteps) + 3;
    let lastText = "";

    for (let step = 0; step < hardCap; step++) {
      const completion = await complete(endpoint, {
        model: model.id,
        messages,
        tools: session.profile.modelTools,
        tool_choice: "auto",
        temperature: 0,
        max_tokens: 2000,
        usage: { include: true },
        ...(model.reasoning ? { reasoning: model.reasoning } : {}),
      });
      session.step();
      const usage = completion.usage ?? {};
      const priced = model.priceIn !== undefined && model.priceOut !== undefined
        ? ((usage.prompt_tokens ?? 0) * model.priceIn + (usage.completion_tokens ?? 0) * model.priceOut) / 1_000_000
        : undefined;
      session.addUsage({ promptTokens: usage.prompt_tokens ?? 0, completionTokens: usage.completion_tokens ?? 0, costUsd: typeof usage.cost === "number" ? usage.cost : priced });

      const message = completion.choices?.[0]?.message ?? {};
      const calls = message.tool_calls ?? [];
      lastText = message.content ?? "";

      if (calls.length === 0) {
        const reply = session.say(lastText);
        if (reply === null) return lastText;
        messages.push({ role: "assistant", content: lastText }, { role: "user", content: reply });
        continue;
      }

      messages.push({ role: "assistant", content: message.content ?? null, tool_calls: calls });
      for (const call of calls) {
        let content: string;
        try {
          const args = call.function.arguments ? (JSON.parse(call.function.arguments) as Record<string, unknown>) : {};
          const result = await session.call(call.function.name, args);
          content = result.text.length > TOOL_RESULT_LIMIT ? `${result.text.slice(0, TOOL_RESULT_LIMIT)}\n[truncated: ${result.text.length - TOOL_RESULT_LIMIT} more characters; narrow the request or page through it]` : result.text;
        } catch {
          content = "Invalid tool call: the arguments were not valid JSON.";
        }
        messages.push({ role: "tool", tool_call_id: call.id, content });
      }
    }
    throw new Error(`no final answer after ${hardCap} model steps: ${lastText.slice(0, 200)}`);
  };
}
