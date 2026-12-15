import { vi } from "vitest";
import type { McpServer } from "@/features/pilot-tools/shared";

export type Captured = {
  name: string;
  config: Record<string, unknown>;
  handler: (input: Record<string, unknown>) => Promise<{
    content: Array<{ type: "text"; text: string }>;
    isError?: boolean;
  }>;
};

export function capture(register: (server: McpServer) => void): Captured[] {
  const tools: Captured[] = [];
  register({
    registerTool(name, config, handler) {
      tools.push({ name, config, handler });
    },
  });
  return tools;
}

/** One upstream answer: a JSON body, or a status + body for a failure. */
export type Route = unknown | { __status: number; __body?: unknown };

const fail = (status: number, body: unknown = { error: "nope" }) => ({
  __status: status,
  __body: body,
});
export { fail };

/**
 * Stub global fetch with a router keyed on "PATH" (query ignored) or a
 * predicate over the URL. Unrouted requests answer 404 so a composite that
 * calls something unexpected shows up as a section error, not a hang.
 */
export function routeFetch(
  routes: Array<[string | ((url: URL) => boolean), Route | ((url: URL) => Route)]>,
) {
  const fetchMock = vi.fn(async (input: string, _init?: RequestInit) => {
    const url = new URL(input);
    for (const [match, answer] of routes) {
      const hit = typeof match === "string" ? url.pathname === match : match(url);
      if (!hit) continue;
      const value = typeof answer === "function" ? (answer as (u: URL) => Route)(url) : answer;
      const v = value as { __status?: number; __body?: unknown };
      if (v && typeof v === "object" && typeof v.__status === "number") {
        return new Response(JSON.stringify(v.__body ?? {}), {
          status: v.__status,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify(value), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ error: `unrouted ${url.pathname}` }), { status: 404 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

export function calledUrls(fetchMock: ReturnType<typeof routeFetch>): URL[] {
  return fetchMock.mock.calls.map((c) => new URL(c[0]));
}

export function calledMethods(fetchMock: ReturnType<typeof routeFetch>): string[] {
  return fetchMock.mock.calls.map((c) => c[1]?.method ?? "GET");
}

/** The read verbs / write verbs the Max chat client splits action names on. */
export const READ_TOKENS = [
  "get", "list", "search", "find", "count", "check", "preview", "lookup", "summarize", "analyze",
];
export const WRITE_TOKENS = [
  "create", "update", "set", "move", "run", "generate", "mark", "add", "export", "sync", "enrich", "save",
];

/** True when the Max chat client's policy would treat `action` as a read. */
export function isReadName(action: string): boolean {
  const parts = action.split("_");
  return parts.some((p) => READ_TOKENS.includes(p)) && !parts.some((p) => WRITE_TOKENS.includes(p));
}
