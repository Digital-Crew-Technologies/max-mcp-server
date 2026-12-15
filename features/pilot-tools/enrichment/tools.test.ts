import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import type { McpServer } from "@/features/pilot-tools/shared";
import { registerEnrichmentTools } from "@/features/pilot-tools/enrichment/tools";

type Captured = {
  name: string;
  config: Record<string, unknown>;
  handler: (input: Record<string, unknown>) => Promise<{
    content: Array<{ type: "text"; text: string }>;
    isError?: boolean;
  }>;
};

function capture(): Captured[] {
  const tools: Captured[] = [];
  const server: McpServer = {
    registerTool(name, config, handler) {
      tools.push({ name, config, handler });
    },
  };
  registerEnrichmentTools(server);
  return tools;
}

function tool(name: string): Captured {
  const found = capture().find((t) => t.name === name);
  if (!found) throw new Error(`tool "${name}" was not registered`);
  return found;
}

function mockFetch(body: unknown, init: { status?: number } = {}) {
  const fetchMock = vi.fn(
    async (_url: string, _init?: RequestInit) =>
      new Response(typeof body === "string" ? body : JSON.stringify(body), {
        status: init.status ?? 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function calledUrl(fetchMock: ReturnType<typeof mockFetch>): URL {
  return new URL(fetchMock.mock.calls[0][0]);
}

function calledMethod(fetchMock: ReturnType<typeof mockFetch>): string {
  return fetchMock.mock.calls[0][1]?.method ?? "GET";
}

function calledBody(fetchMock: ReturnType<typeof mockFetch>): Record<string, unknown> {
  return JSON.parse(fetchMock.mock.calls[0][1]?.body as string);
}

const UUID = "11111111-1111-1111-1111-111111111111";
const UUID2 = "22222222-2222-2222-2222-222222222222";

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("contact enrichment tools", () => {
  it("registers the contact-enrichment, verification and preview tools", () => {
    const names = capture().map((t) => t.name);
    for (const name of [
      "enrich_contact_details",
      "get_contact_enrichment_job",
      "verify_emails",
      "get_email_verification_job",
      "preview_enrichment",
    ]) {
      expect(names).toContain(name);
    }
  });

  it("enrich_contact_details POSTs the body without the bearer token", async () => {
    const fetchMock = mockFetch({ data: { job_id: UUID } }, { status: 202 });
    await tool("enrich_contact_details").handler({
      bearer_token: "t",
      list_id: UUID,
      fields: ["email"],
      only_missing: true,
      verify_after: true,
    });
    expect(calledMethod(fetchMock)).toBe("POST");
    expect(calledUrl(fetchMock).pathname).toBe("/api/v1/contact-enrichment/enrich");
    expect(calledBody(fetchMock)).toEqual({
      list_id: UUID,
      fields: ["email"],
      only_missing: true,
      verify_after: true,
    });
  });

  it("does not retry a credit-charging enrich call", async () => {
    const fetchMock = mockFetch({ error: "unavailable" }, { status: 503 });
    const res = await tool("enrich_contact_details").handler({
      bearer_token: "t",
      prospect_ids: [UUID],
    });
    expect(res.isError).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("get_contact_enrichment_job GETs the job by id", async () => {
    const fetchMock = mockFetch({ data: { job_id: UUID, status: "pending" } });
    await tool("get_contact_enrichment_job").handler({ bearer_token: "t", job_id: UUID });
    expect(calledMethod(fetchMock)).toBe("GET");
    expect(calledUrl(fetchMock).pathname).toBe(`/api/v1/contact-enrichment/jobs/${UUID}`);
  });

  it("verify_emails POSTs prospect_ids", async () => {
    const fetchMock = mockFetch({ data: { job_id: UUID } }, { status: 202 });
    await tool("verify_emails").handler({ bearer_token: "t", prospect_ids: [UUID, UUID2] });
    expect(calledMethod(fetchMock)).toBe("POST");
    expect(calledUrl(fetchMock).pathname).toBe("/api/v1/email-verification/verify");
    expect(calledBody(fetchMock)).toEqual({ prospect_ids: [UUID, UUID2] });
  });

  it("get_email_verification_job GETs the job by id", async () => {
    const fetchMock = mockFetch({ data: { job_id: UUID } });
    await tool("get_email_verification_job").handler({ bearer_token: "t", job_id: UUID });
    expect(calledUrl(fetchMock).pathname).toBe(`/api/v1/email-verification/jobs/${UUID}`);
  });

  it("preview_enrichment POSTs the selection and is marked read-only", async () => {
    const t = tool("preview_enrichment");
    expect((t.config.annotations as { readOnlyHint?: boolean }).readOnlyHint).toBe(true);
    const fetchMock = mockFetch({ data: { coverage: {}, providers: [] } });
    await t.handler({ bearer_token: "t", list_id: UUID, fields: ["phone"] });
    expect(calledMethod(fetchMock)).toBe("POST");
    expect(calledUrl(fetchMock).pathname).toBe("/api/v1/enrichment/preview");
    expect(calledBody(fetchMock)).toEqual({ list_id: UUID, fields: ["phone"] });
  });
});

describe("verification job list and Claire price list", () => {
  it("list_email_verification_jobs GETs the jobs of one prospect", async () => {
    const f = mockFetch({ data: [] });
    await tool("list_email_verification_jobs").handler({ bearer_token: "t", prospect_id: UUID });
    expect(calledMethod(f)).toBe("GET");
    expect(calledUrl(f).pathname).toBe("/api/v1/email-verification/jobs");
    expect(calledUrl(f).searchParams.get("prospect_id")).toBe(UUID);
  });

  it("get_claire_enrich_quote is a read-only GET", async () => {
    expect(tool("get_claire_enrich_quote").config.annotations).toEqual({ readOnlyHint: true });
    const f = mockFetch({ data: { source: "reference" } });
    await tool("get_claire_enrich_quote").handler({ bearer_token: "t" });
    expect(calledMethod(f)).toBe("GET");
    expect(calledUrl(f).pathname).toBe("/api/v1/claire/enrich-quote");
  });
});

describe("company research review and supplier price list", () => {
  const schema = (n: string) =>
    tool(n).config.inputSchema as { safeParse: (v: unknown) => { success: boolean } };
  const review = `/api/v1/enrichment/organization/${UUID}/review`;
  const fields = {
    name: "Acme",
    website_url: "https://acme.com",
    short_description: null,
    founded_year: 1999,
    estimated_num_employees: "51-200",
    annual_revenue: null,
    phone: null,
    street_address: null,
    city: "Paris",
    state: null,
    postal_code: null,
    country: "France",
  };

  it("registers the four tools with the right hints", () => {
    const names = capture().map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual(
      expect.arrayContaining([
        "get_company_research_review",
        "approve_company_research_review",
        "discard_company_research_review",
        "list_enrichment_suppliers",
      ]),
    );
    expect(tool("get_company_research_review").config.annotations).toEqual({ readOnlyHint: true });
    expect(tool("list_enrichment_suppliers").config.annotations).toEqual({ readOnlyHint: true });
    expect(tool("discard_company_research_review").config.annotations).toEqual({
      destructiveHint: true,
    });
    expect(tool("approve_company_research_review").config.annotations).toBeUndefined();
  });

  it("says who may use the review tools", () => {
    for (const n of [
      "get_company_research_review",
      "approve_company_research_review",
      "discard_company_research_review",
    ]) {
      expect(String(tool(n).config.description)).toMatch(/prospects:write scope .* else 403/);
    }
  });

  it("get_company_research_review GETs the review route", async () => {
    expect(schema("get_company_research_review").safeParse({ organization_id: "x" }).success).toBe(false);
    const f = mockFetch({ data: { draft: null } });
    await tool("get_company_research_review").handler({ bearer_token: "t", organization_id: UUID });
    expect(calledMethod(f)).toBe("GET");
    expect(calledUrl(f).pathname).toBe(review);
    expect(f.mock.calls[0][1]?.body).toBeUndefined();
  });

  it("approve_company_research_review POSTs draft_id, fields and summary", async () => {
    const f = mockFetch({ data: { status: "complete" } });
    await tool("approve_company_research_review").handler({
      bearer_token: "t",
      organization_id: UUID,
      draft_id: UUID2,
      fields,
      summary: "Makes anvils.",
    });
    expect(calledMethod(f)).toBe("POST");
    expect(calledUrl(f).pathname).toBe(review);
    expect(calledBody(f)).toEqual({ draft_id: UUID2, fields, summary: "Makes anvils." });
  });

  it("approve_company_research_review validates the fields like max-agent", () => {
    const s = schema("approve_company_research_review");
    const base = { organization_id: UUID, draft_id: UUID2, summary: "" };
    expect(s.safeParse({ ...base, fields }).success).toBe(true);
    const { city: _city, ...missing } = fields;
    void _city;
    expect(s.safeParse({ ...base, fields: missing }).success).toBe(false);
    expect(s.safeParse({ ...base, fields: { ...fields, industry: "x" } }).success).toBe(false);
    expect(s.safeParse({ ...base, fields: { ...fields, name: "" } }).success).toBe(false);
    expect(s.safeParse({ ...base, fields: { ...fields, founded_year: 1700 } }).success).toBe(false);
    expect(s.safeParse({ ...base, fields: { ...fields, website_url: "acme.com" } }).success).toBe(false);
    expect(s.safeParse({ ...base, fields: { ...fields, website_url: "ftp://acme.com" } }).success).toBe(false);
    expect(s.safeParse({ organization_id: UUID, draft_id: UUID2, fields }).success).toBe(false);
  });

  it("approve_company_research_review is sent once, even on a retryable 503", async () => {
    process.env.DIGITALCREW_API_BASE_URL = "https://review-no-retry.test";
    const f = mockFetch({ error: "unavailable" }, { status: 503 });
    const res = await tool("approve_company_research_review").handler({
      bearer_token: "t",
      organization_id: UUID,
      draft_id: UUID2,
      fields,
      summary: "",
    });
    expect(res.isError).toBe(true);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("discard_company_research_review DELETEs with the draft id in the body", async () => {
    expect(schema("discard_company_research_review").safeParse({ organization_id: UUID }).success).toBe(false);
    const f = mockFetch({ data: { status: "discarded" } });
    await tool("discard_company_research_review").handler({
      bearer_token: "t",
      organization_id: UUID,
      draft_id: UUID2,
    });
    expect(calledMethod(f)).toBe("DELETE");
    expect(calledUrl(f).pathname).toBe(review);
    expect(calledBody(f)).toEqual({ draft_id: UUID2 });
  });

  it("list_enrichment_suppliers sends fields as one comma-separated value", async () => {
    const s = schema("list_enrichment_suppliers");
    expect(s.safeParse({ fields: ["linkedin"] }).success).toBe(false);
    expect(s.safeParse({ fields: [] }).success).toBe(false);
    const f = mockFetch({ data: { providers: [] } });
    await tool("list_enrichment_suppliers").handler({ bearer_token: "t", fields: ["email", "phone"] });
    expect(calledMethod(f)).toBe("GET");
    expect(calledUrl(f).pathname).toBe("/api/v1/enrichment/suppliers");
    expect(calledUrl(f).searchParams.getAll("fields")).toEqual(["email,phone"]);
  });

  it("list_enrichment_suppliers sends no query when fields is omitted", async () => {
    const f = mockFetch({ data: { providers: [] } });
    await tool("list_enrichment_suppliers").handler({ bearer_token: "t" });
    expect(calledUrl(f).search).toBe("");
  });
});
