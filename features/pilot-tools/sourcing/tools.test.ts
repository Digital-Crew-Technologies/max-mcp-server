import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { z } from "zod";
import type { McpServer } from "@/features/pilot-tools/shared";
import {
  registerAutoProspectSourcingTools,
  registerOrganizationSearchTools,
} from "@/features/pilot-tools/sourcing/tools";

type Captured = {
  name: string;
  config: Record<string, unknown>;
  handler: (input: Record<string, unknown>) => Promise<{
    content: Array<{ type: "text"; text: string }>;
    isError?: boolean;
  }>;
};

function capture(register: (s: McpServer) => void): Captured[] {
  const tools: Captured[] = [];
  register({
    registerTool(name, config, handler) {
      tools.push({ name, config, handler });
    },
  });
  return tools;
}

function tool(name: string): Captured {
  const found = [
    ...capture(registerAutoProspectSourcingTools),
    ...capture(registerOrganizationSearchTools),
  ].find((t) => t.name === name);
  if (!found) throw new Error(`tool "${name}" was not registered`);
  return found;
}

const schemaOf = (name: string) => tool(name).config.inputSchema as z.ZodTypeAny;

function mockFetch(body: unknown, init: { status?: number } = {}) {
  const fetchMock = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(JSON.stringify(body), {
        status: init.status ?? 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const sent = (f: ReturnType<typeof mockFetch>) => ({
  url: new URL(f.mock.calls[0][0]),
  method: f.mock.calls[0][1]?.method,
  body: JSON.parse(f.mock.calls[0][1]?.body as string) as Record<string, unknown>,
});

const ACCOUNT = "44444444-4444-4444-4444-444444444444";

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sourcing tool registration", () => {
  it("registers exactly the people-side tools into the lists group", () => {
    expect(capture(registerAutoProspectSourcingTools).map((t) => t.name)).toEqual([
      "auto_create_prospect_list",
      "count_getleads_prospects",
      "preview_prospect_search",
    ]);
  });

  it("registers exactly the company-side tools into the organizations group", () => {
    expect(capture(registerOrganizationSearchTools).map((t) => t.name)).toEqual([
      "preview_organization_search",
      "auto_create_organization_list",
      "create_linkedin_organization_list",
    ]);
  });

  it("only the free count is read-only", () => {
    expect(tool("count_getleads_prospects").config.annotations).toEqual({ readOnlyHint: true });
    expect(tool("preview_prospect_search").config.annotations).toBeUndefined();
    expect(tool("create_linkedin_organization_list").config.annotations).toBeUndefined();
  });

  it("says what each one costs", () => {
    expect(String(tool("count_getleads_prospects").config.description)).toMatch(/FREE/);
    expect(String(tool("preview_prospect_search").config.description)).toMatch(/paid GetLeads page/);
    expect(String(tool("preview_prospect_search").config.description)).toMatch(/Do not retry/);
    expect(String(tool("create_linkedin_organization_list").config.description)).toMatch(/NO credits/);
    expect(String(tool("create_linkedin_organization_list").config.description)).toMatch(/do not retry/);
  });
});

describe("count_getleads_prospects", () => {
  it("POSTs criteria + source to /prospect-lists/getleads/count, once", async () => {
    const f = mockFetch({ error: "slow down", code: "RATE_LIMITED" }, { status: 429 });
    const res = await tool("count_getleads_prospects").handler({
      bearer_token: "tok",
      criteria: { jobTitles: ["CFO"], personLocations: ["France"] },
      source: "personal",
    });
    expect(res.isError).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
    const c = sent(f);
    expect(c.method).toBe("POST");
    expect(c.url.pathname).toBe("/api/v1/prospect-lists/getleads/count");
    expect(c.body).toEqual({
      criteria: { jobTitles: ["CFO"], personLocations: ["France"] },
      source: "personal",
    });
  });

  it("has no LinkedIn source and needs criteria", () => {
    const schema = schemaOf("count_getleads_prospects");
    expect(schema.safeParse({ criteria: { jobTitles: ["CFO"] } }).success).toBe(true);
    expect(schema.safeParse({ criteria: { jobTitles: ["CFO"] }, source: "linkedin" }).success).toBe(false);
    expect(schema.safeParse({}).success).toBe(false);
  });
});

describe("preview_prospect_search", () => {
  it("POSTs to /prospect-lists/preview once, even when the API fails", async () => {
    const f = mockFetch({ error: "boom" }, { status: 503 });
    await tool("preview_prospect_search").handler({
      bearer_token: "tok",
      criteria: { jobTitles: ["CTO"] },
    });
    expect(f).toHaveBeenCalledTimes(1);
    const c = sent(f);
    expect(c.method).toBe("POST");
    expect(c.url.pathname).toBe("/api/v1/prospect-lists/preview");
    expect(c.body).toEqual({ criteria: { jobTitles: ["CTO"] } });
  });

  it("forwards a LinkedIn preview with its account options", async () => {
    const f = mockFetch({ data: { rows: [] } });
    const criteria = {
      jobTitles: ["CTO"],
      linkedin: { accountId: ACCOUNT, api: "sales_navigator", networkDistance: [2] },
    };
    await tool("preview_prospect_search").handler({ bearer_token: "tok", source: "linkedin", criteria });
    expect(sent(f).body).toEqual({ source: "linkedin", criteria });
  });

  it("refuses source linkedin without an account before calling the API", async () => {
    const f = mockFetch({});
    const res = await tool("preview_prospect_search").handler({
      bearer_token: "tok",
      source: "linkedin",
      criteria: { jobTitles: ["CTO"] },
    });
    expect(res.isError).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });

  it("mirrors max-agent's source enum and LinkedIn options", () => {
    const schema = schemaOf("preview_prospect_search");
    const criteria = { jobTitles: ["CTO"] };
    expect(schema.safeParse({ criteria, source: "managed" }).success).toBe(true);
    expect(schema.safeParse({ criteria, source: "explorium" }).success).toBe(false);
    expect(
      schema.safeParse({ criteria: { ...criteria, linkedin: { accountId: "nope" } }, source: "linkedin" }).success,
    ).toBe(false);
    expect(
      schema.safeParse({
        criteria: { ...criteria, linkedin: { accountId: ACCOUNT, networkDistance: [4] } },
        source: "linkedin",
      }).success,
    ).toBe(false);
  });
});

describe("create_linkedin_organization_list", () => {
  it("POSTs the body as-is to /organizations/search/linkedin/create-list, once", async () => {
    const f = mockFetch({ error: "boom" }, { status: 503 });
    const input = {
      list_name: "Paris SaaS",
      criteria: {
        industries: ["Software Development"],
        locations: ["Paris"],
        linkedin: { accountId: ACCOUNT, api: "classic" },
      },
      idempotency_key: "k1",
    };
    const res = await tool("create_linkedin_organization_list").handler({ bearer_token: "tok", ...input });
    expect(res.isError).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
    const c = sent(f);
    expect(c.method).toBe("POST");
    expect(c.url.pathname).toBe("/api/v1/organizations/search/linkedin/create-list");
    expect(c.body).toEqual(input);
  });

  it("requires a list name and a LinkedIn account id", () => {
    const schema = schemaOf("create_linkedin_organization_list");
    const linkedin = { accountId: ACCOUNT };
    expect(schema.safeParse({ list_name: "x", criteria: { industries: ["SaaS"], linkedin } }).success).toBe(true);
    expect(schema.safeParse({ list_name: "x", criteria: { industries: ["SaaS"] } }).success).toBe(false);
    expect(schema.safeParse({ list_name: "", criteria: { linkedin } }).success).toBe(false);
    expect(
      schema.safeParse({ list_name: "x", criteria: { linkedin: { accountId: ACCOUNT, api: "recruiter" } } }).success,
    ).toBe(false);
    expect(
      schema.safeParse({ list_name: "x", criteria: { limit: 10001, linkedin } }).success,
    ).toBe(false);
  });
});
