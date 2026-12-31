import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runWithMcpRequest } from "@/shared/auth/request-context";
import { exampleArguments } from "@/features/pilot-tools/mcp/light/example";
import { realIndex } from "@/features/pilot-tools/mcp/light/testing";
import { resetLightIndexCache } from "@/features/pilot-tools/mcp/light/tools";
import { fetchWithRetry } from "@/features/pilot-tools/http";
import { clearDeadLetters, listDeadLetters } from "@/features/pilot-tools/dead-letter";
import { getNotionAccessToken } from "@/features/pilot-tools/notion/token-resolver";

// ── WHAT THIS FILE GUARANTEES ───────────────────────────────────────────────
// ADR-009: every request a tool makes to max-agent names the connection's
// workspace, no other host is told it, and nothing remembered between requests
// crosses from one workspace to another.

const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const HEADER = "x-active-workspace-id";
const MAX = "https://max-agent.example.com";

const inWorkspace = <T,>(id: string | undefined, fn: () => T): T =>
  runWithMcpRequest(
    new Request("https://mcp.example/mcp", {
      headers: { authorization: "Bearer t", ...(id && { [HEADER]: id }) },
    }),
    fn,
  );

let seen: Array<{ url: string; workspace: string | null }>;
let respond: (url: string, workspace: string | null) => Response;

beforeEach(() => {
  vi.stubEnv("DIGITALCREW_API_BASE_URL", MAX);
  seen = [];
  respond = () => Response.json({ data: { access_token: "notion" }, results: [] });
  vi.stubGlobal("fetch", async (url: unknown, init?: RequestInit) => {
    const call = { url: String(url), workspace: new Headers(init?.headers).get(HEADER) };
    seen.push(call);
    return respond(call.url, call.workspace);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetLightIndexCache();
});

describe("X-Active-Workspace-Id on calls to max-agent", () => {
  it("is sent by every operation of the catalog, flag-gated ones included", async () => {
    vi.stubEnv("GROUPED_TOOLS", "");
    for (const f of ["ENABLE_PURCHASE_TOOLS", "ENABLE_ADMIN_TOOLS", "ENABLE_WEBHOOK_SIMULATORS"]) {
      vi.stubEnv(f, "true");
    }
    resetLightIndexCache();
    // A 400 ends every handler at its first request: nothing polls or retries.
    respond = () => Response.json({ error: "contract test" }, { status: 400 });

    const silent: string[] = [];
    const missing: string[] = [];
    for (const op of realIndex().index.operations) {
      const from = seen.length;
      const args = exampleArguments(op);
      await inWorkspace(A, () => op.invoke(args)).catch(() => undefined);
      const calls = seen.slice(from).filter((c) => c.url.startsWith(`${MAX}/`));
      if (calls.length === 0) silent.push(op.id);
      if (calls.some((c) => c.workspace !== A)) missing.push(op.id);
    }

    expect(missing).toEqual([]);
    expect(seen.filter((c) => !c.url.startsWith(`${MAX}/`) && c.workspace !== null)).toEqual([]);
    // Not vacuous: only about twenty stop before a request (the admin reads are
    // local, a few refuse the minimal example arguments).
    expect(silent.length).toBeLessThan(40);
    expect(seen.length).toBeGreaterThan(500);
  }, 60_000);

  it("has one way out: nothing else calls fetch directly", () => {
    // The run above stops at each operation's first request; this covers the
    // rest. A new raw fetch() to max-agent would not carry the workspace.
    const files = ["app", "features", "shared"].flatMap((dir) =>
      readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => join(dir, f)),
    );
    const direct = files.filter(
      (f) => /(?<!\.test)\.tsx?$/.test(f) && /\bfetch\(/.test(readFileSync(f, "utf8").replace(/^\s*(\/\/|\*).*$/gm, "")),
    );
    expect(direct.sort()).toEqual([
      "app/chat/route.ts", // OpenRouter
      "features/pilot-tools/campaigns/attachments.ts", // the user's file, and a signed Storage URL
      "features/pilot-tools/http.ts",
      "shared/auth/max-api-key.ts", // the verify route; sends the header itself
    ]);
  });

  it("is absent when the connection names no workspace", async () => {
    await inWorkspace(undefined, () => fetchWithRetry(`${MAX}/api/v1/x`));
    await fetchWithRetry(`${MAX}/api/v1/x`);
    expect(seen.map((c) => c.workspace)).toEqual([null, null]);
  });

  it("replaces a value a caller set, whatever its case, and is not sent elsewhere", async () => {
    await inWorkspace(A, async () => {
      await fetchWithRetry(`${MAX}/api/v1/x`, { headers: { "X-Active-Workspace-Id": B } });
      await fetchWithRetry("https://api.notion.com/v1/search");
      await fetchWithRetry(`${MAX}.evil.example/x`);
    });
    expect(seen.map((c) => c.workspace)).toEqual([A, null, null]);
  });

  it("refuses a malformed value instead of dropping it", async () => {
    await expect(inWorkspace("junk", () => fetchWithRetry(`${MAX}/api/v1/x`))).rejects.toThrow(/UUID/);
    expect(seen).toEqual([]);
  });

  it("does not mix concurrent requests of two workspaces", async () => {
    await Promise.all(
      Array.from({ length: 40 }, (_, i) =>
        inWorkspace(i % 2 ? A : B, () => fetchWithRetry(`${MAX}/${i % 2 ? "a" : "b"}`)),
      ),
    );
    expect(seen).toHaveLength(40);
    for (const c of seen) expect(c.workspace).toBe(c.url.endsWith("/a") ? A : B);
  });
});

describe("state kept between requests", () => {
  // The Notion tools read api.notion.com directly: only fetching the token lets
  // max-agent refuse someone who has just lost access to the workspace.
  it("asks max-agent for the Notion token on every tool call, per workspace", async () => {
    let member = true;
    respond = (url, workspace) => {
      if (!url.startsWith(`${MAX}/`)) return Response.json({ results: [] });
      return member || workspace === A
        ? Response.json({ data: { access_token: `notion-of-${workspace}` } })
        : Response.json({ error: "no", code: "workspace_forbidden" }, { status: 403 });
    };
    vi.stubEnv("GROUPED_TOOLS", "");
    resetLightIndexCache();
    const op = realIndex().index.operations.find((o) => o.id.endsWith("notion_search_pages"));
    if (!op) throw new Error("notion_search_pages not found");
    const search = (id: string) =>
      inWorkspace(id, () => op.invoke({ query: "plan" })) as Promise<{ isError?: boolean; content: unknown }>;
    const toNotion = () => seen.filter((c) => c.url.startsWith("https://api.notion.com/")).length;

    expect((await search(B)).isError).toBeFalsy();
    expect(toNotion()).toBe(1);

    member = false;
    const refused = await search(B);
    expect(refused.isError).toBe(true);
    expect(JSON.stringify(refused.content)).toContain("403");
    expect(toNotion()).toBe(1);

    expect((await search(A)).isError).toBeFalsy();
    expect(await inWorkspace(A, () => getNotionAccessToken("t"))).toBe(`notion-of-${A}`);
  });

  it("records a failed write's workspace in the dead-letter queue", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await clearDeadLetters();
    respond = () => new Response("", { status: 500 });
    const write = () => fetchWithRetry(`${MAX}/w`, { method: "POST", body: "{}" }, { maxRetries: 0 });
    await inWorkspace(A, write);
    await inWorkspace(undefined, write);
    await vi.waitFor(async () => expect(await listDeadLetters()).toHaveLength(2));
    expect((await listDeadLetters()).map((e) => e.workspaceId)).toEqual([null, A]);
  });
});
