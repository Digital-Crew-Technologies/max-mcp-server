import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  nameScore,
  normalizeText,
  registerContactLookupTools,
} from "@/features/pilot-tools/prospects/lookup";
import { registerProspectTools } from "@/features/pilot-tools/prospects/tools";
import { registerAsGroup } from "@/features/pilot-tools/mcp/group-adapter";
import { COMPOSITE_CHAR_BUDGET } from "@/features/pilot-tools/composite";
import {
  calledMethods,
  calledUrls,
  capture,
  fail,
  isReadName,
  routeFetch,
} from "@/test/helpers/composite";

const MARIE = "66666666-6666-4666-8666-000000000001";
const MARIE2 = "66666666-6666-4666-8666-000000000002";
const HIT_ONLY = "66666666-6666-4666-8666-000000000003";
const OWNER = "55555555-5555-4555-8555-555555555555";
const ORG = "77777777-7777-4777-8777-777777777777";

const marie = {
  id: MARIE, full_name: "Marie Dupont", first_name: "Marie", last_name: "Dupont",
  title: "CFO", email: "marie.dupont@acme.com", email_verification_status: "deliverable",
  personal_emails: ["marie@home.test"], phone_number: "+33 6 12 34 56 78",
  linkedin_url: "https://www.linkedin.com/in/marie-dupont", instagram_url: "https://www.instagram.com/marie.dupont",
  status: "interested",
  assigned_to: [OWNER], organization_id: ORG,
  organization: { id: ORG, name: "Acme SAS", primary_domain: "acme.com" },
};
const namesake = {
  id: MARIE2, full_name: "Marie Dupont", title: "Designer", email: null,
  personal_emails: null, phone_number: null, status: null, assigned_to: [],
  organization: { id: "o2", name: "Globex", primary_domain: "globex.io" },
};
const hitOnly = {
  id: HIT_ONLY, full_name: "Dupont Marie-Claire", title: "COO", email: "mc@initech.test",
  phone_number: "+33 1 00 00 00 00", status: "contacted", assigned_to: [],
  organization: { id: "o3", name: "Initech", primary_domain: "initech.test" },
};

const stages = {
  data: [
    { id: "s1", pipeline_id: "pp1", key: "interested", label: "Interested 🔥", type: "interested" },
    { id: "s2", pipeline_id: "pp1", key: "contacted", label: "Contacted", type: "contacted" },
  ],
};
const members = { data: [{ id: "m1", user_id: OWNER, name: "Dana Owner", email: "dana@x.test" }] };
const orgs = { data: [{ id: ORG, name: "Acme SAS", primary_domain: "acme.com", phone: "+33 1 23 45 67 89", industry: "Software" }], count: 1 };
const noHits = { query: "x", groups: [] };

function routes(overrides: Array<[string | ((u: URL) => boolean), unknown]> = []) {
  return routeFetch([
    ...overrides,
    ["/api/v1/prospects", { data: [marie, namesake], count: 2, page: 1, pageSize: 25 }],
    ["/api/v1/search", noHits],
    ["/api/v1/organizations", orgs],
    ["/api/v1/pipeline/stages", stages],
    ["/api/v1/workspace/members", members],
  ]);
}

const lookup = () => capture(registerContactLookupTools)[0]!;

async function run(input: Record<string, unknown>) {
  const res = await lookup().handler({ bearer_token: "t", ...input });
  return { res, body: res.isError ? null : JSON.parse(res.content[0]!.text) };
}

beforeEach(() => {
  process.env.DIGITALCREW_API_BASE_URL = "https://api.test";
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("name matching", () => {
  it("normalizes accents, case and punctuation", () => {
    expect(normalizeText("Hélène  D'ARCY")).toBe("helene d arcy");
  });

  it("scores exact, reordered, prefix and unrelated names", () => {
    expect(nameScore("marie dupont", "Marie Dupont")).toBe(100);
    expect(nameScore("Dupont Marie", "Marie Dupont")).toBe(100);
    expect(nameScore("Dupont", "Marie Dupont")).toBe(80);
    expect(nameScore("mar dup", "Marie Dupont")).toBe(60);
    expect(nameScore("Marie Curie", "Marie Dupont")).toBe(15);
    expect(nameScore("Bob Lee", "Marie Dupont")).toBe(0);
  });
});

describe("lookup_contact registration", () => {
  it("is one read-only operation whose name the Max chat policy reads as a read", () => {
    const tools = capture(registerContactLookupTools);
    expect(tools.map((t) => t.name)).toEqual(["lookup_contact"]);
    expect(isReadName("lookup_contact")).toBe(true);
    expect((tools[0]!.config.annotations as Record<string, boolean>).readOnlyHint).toBe(true);
    expect(String(tools[0]!.config.description)).toMatch(/instead of calling list_prospects/);
  });

  it("joins the prospects group as an action and requires a name", async () => {
    const grouped = capture((s) =>
      registerAsGroup(s, "prospects", "blurb", (r) => {
        registerContactLookupTools(r);
        registerProspectTools(r);
      }),
    );
    expect(grouped).toHaveLength(1);
    routes();
    const ok = await grouped[0]!.handler({ action: "lookup_contact", bearer_token: "t", name: "Marie Dupont" });
    expect(ok.isError).toBeUndefined();
    const bad = await grouped[0]!.handler({ action: "lookup_contact", bearer_token: "t" });
    expect(bad.isError).toBe(true);
    expect(bad.content[0]!.text).toMatch(/name/);
  });
});

describe("lookup_contact", () => {
  it("only issues GET requests against existing routes, with at most two text searches on people", async () => {
    const f = routes();
    await run({ name: "Marie Dupont", email: "marie.dupont@acme.com" });
    expect(new Set(calledMethods(f))).toEqual(new Set(["GET"]));
    const urls = calledUrls(f);
    expect(urls.filter((u) => u.pathname === "/api/v1/prospects")).toHaveLength(2);
    expect(new Set(urls.map((u) => u.pathname))).toEqual(
      new Set([
        "/api/v1/prospects",
        "/api/v1/search",
        "/api/v1/organizations",
        "/api/v1/pipeline/stages",
        "/api/v1/workspace/members",
      ]),
    );
    expect(urls.find((u) => u.pathname === "/api/v1/pipeline/stages")!.searchParams.get("includeArchived")).toBe("true");
  });

  it("returns the match with phone, emails, stage label and owner name", async () => {
    routes();
    const { body } = await run({ name: "Marie Dupont", company: "Acme" });
    expect(body).toMatchObject({ found: true, status: "found", next_step: null });
    expect(body.matches[0]).toMatchObject({
      prospect_id: MARIE,
      name: "Marie Dupont",
      title: "CFO",
      organization: { organization_id: ORG, name: "Acme SAS", domain: "acme.com" },
      email: "marie.dupont@acme.com",
      email_verification: "deliverable",
      personal_emails: ["marie@home.test"],
      phone: "+33 6 12 34 56 78",
      instagram_url: "https://www.instagram.com/marie.dupont",
      stage: { key: "interested", label: "Interested 🔥", pipeline_id: "pp1" },
      owners: [{ user_id: OWNER, name: "Dana Owner" }],
      matched_on: ["exact_name", "company"],
      missing: [],
    });
    expect(body.organizations[0]).toMatchObject({ organization_id: ORG, domain: "acme.com", phone: "+33 1 23 45 67 89" });
  });

  it("uses the company to rank namesakes", async () => {
    routes();
    const acme = await run({ name: "Marie Dupont", company: "acme.com" });
    expect(acme.body.matches.map((m: { prospect_id: string }) => m.prospect_id)).toEqual([MARIE, MARIE2]);
    const globex = await run({ name: "Marie Dupont", company: "Globex" });
    expect(globex.body.matches[0].prospect_id).toBe(MARIE2);
  });

  it("puts an exact email match first", async () => {
    routes([
      [
        (u) => u.pathname === "/api/v1/prospects" && u.searchParams.get("search") === "mc@initech.test",
        { data: [hitOnly], count: 1 },
      ],
    ]);
    const { body } = await run({ name: "Marie Dupont", email: "MC@initech.test" });
    expect(body.matches[0]).toMatchObject({ prospect_id: HIT_ONLY });
    expect(body.matches[0].matched_on[0]).toBe("exact_email");
  });

  it("reads search hits the name list missed", async () => {
    const f = routes([
      ["/api/v1/prospects", { data: [], count: 0 }],
      ["/api/v1/search", { query: "dupont marie", groups: [{ type: "person", total: 1, hits: [{ id: HIT_ONLY, title: "Dupont Marie-Claire" }] }] }],
      [`/api/v1/prospects/${HIT_ONLY}`, { data: hitOnly }],
    ]);
    const { body } = await run({ name: "Dupont Marie" });
    expect(calledUrls(f).some((u) => u.pathname === `/api/v1/prospects/${HIT_ONLY}`)).toBe(true);
    expect(body.found).toBe(true);
    expect(body.matches[0]).toMatchObject({ prospect_id: HIT_ONLY, phone: "+33 1 00 00 00 00", stage: { key: "contacted", label: "Contacted" } });
  });

  it("points at contact enrichment when the best match has no phone", async () => {
    routes([["/api/v1/prospects", { data: [namesake], count: 1 }]]);
    const { body } = await run({ name: "Marie Dupont" });
    expect(body.found).toBe(true);
    expect(body.matches[0].missing).toEqual(["phone", "email"]);
    // Enrichment cannot find Instagram handles, so a missing one is never an enrichment field.
    expect(body.matches[0].instagram_url).toBeNull();
    expect(body.next_step).toMatchObject({
      operation: "enrichment",
      action: "enrich_contact_details",
      arguments: { prospect_ids: [MARIE2], fields: ["phone", "email"] },
    });
    expect(body.next_step.cost).toMatch(/preview_enrichment/);
  });

  it("answers clearly when the person is not in the workspace, naming the next operation", async () => {
    routes([["/api/v1/prospects", { data: [], count: 0 }]]);
    const { res, body } = await run({ name: "Zed Unknown", company: "Acme" });
    expect(res.isError).toBeUndefined();
    expect(body).toMatchObject({ found: false, status: "not_in_workspace", matches_total: 0, matches: [] });
    expect(body.message).toMatch(/not in the workspace/);
    expect(body.next_step).toMatchObject({
      operation: "fullenrich_phones",
      also: "fullenrich_emails",
      arguments: { person_name: "Zed Unknown", company_domain: "acme.com" },
    });
    expect(body.next_step.cost).toMatch(/confirm with the user/);
  });

  it("does not report a namesake-by-first-name as found", async () => {
    routes([["/api/v1/prospects", { data: [marie], count: 1 }]]);
    const { body } = await run({ name: "Marie Curie" });
    expect(body).toMatchObject({ found: false, status: "not_in_workspace", matches_total: 0 });
    expect(body.matches).toHaveLength(1);
    expect(body.matches[0].matched_on).toEqual(["partial_name"]);
    expect(body.notes.join(" ")).toMatch(/closest names only/);
    expect(body.next_step.operation).toBe("fullenrich_phones");
  });

  it("keeps ids when stage labels and owner names cannot be read", async () => {
    routes([
      ["/api/v1/pipeline/stages", fail(403, { error: "Forbidden" })],
      ["/api/v1/workspace/members", fail(403, { error: "Forbidden" })],
      ["/api/v1/organizations", fail(403, { error: "Forbidden" })],
    ]);
    const { res, body } = await run({ name: "Marie Dupont", company: "Acme" });
    expect(res.isError).toBeUndefined();
    expect(body.matches[0].stage).toEqual({ key: "interested", label: null, pipeline_id: null });
    expect(body.matches[0].owners).toEqual([{ user_id: OWNER, name: null }]);
    expect(body.organizations).toEqual([]);
    expect(body.errors.map((e: { section: string }) => e.section).sort()).toEqual([
      "members",
      "organizations",
      "pipeline_stages",
    ]);
  });

  it("is an error, not a 'not found', when people could not be searched at all", async () => {
    routeFetch([[() => true, fail(403, { error: "Forbidden" })]]);
    const { res } = await run({ name: "Marie Dupont" });
    expect(res.isError).toBe(true);
    expect(res.content[0]!.text).toMatch(/could not be searched/);
  });

  it("honours limit and stays inside the response budget", async () => {
    const crowd = Array.from({ length: 25 }, (_, i) => ({ ...marie, id: `p-${i}`, title: "x".repeat(300) }));
    routes([["/api/v1/prospects", { data: crowd, count: 25 }]]);
    const { res, body } = await run({ name: "Marie Dupont", limit: 10 });
    expect(body.matches).toHaveLength(10);
    expect(body.matches_total).toBe(25);
    expect(body.matches[0].title.length).toBeLessThanOrEqual(70);
    expect(body.notes.join(" ")).toMatch(/25 people match/);
    expect(res.content[0]!.text.length).toBeLessThanOrEqual(COMPOSITE_CHAR_BUDGET);
  });
});
