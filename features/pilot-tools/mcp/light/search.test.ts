import { describe, it, expect } from "vitest";
import { closestOperations, normalize, queryGroups, rankOperations, resolveDomain, tokenize } from "./search";
import { resolveOperation } from "./operations";
import { realIndex } from "./testing";

const top = (query: string, n = 5, domain?: string) => {
  const { search } = realIndex();
  return rankOperations(search, query, domain)
    .slice(0, n)
    .map((r) => r.op.id);
};

describe("query normalization", () => {
  it("lowercases, strips accents and singularizes", () => {
    expect(normalize("Réponses")).toBe("reponse");
    expect(normalize("companies")).toBe("company");
    expect(normalize("status")).toBe("status");
    expect(tokenize("Numéro de téléphone")).toEqual(["numero", "de", "telephone"]);
  });

  it("treats a known phrase as one concept and drops stopwords", () => {
    const groups = queryGroups("quel est le taux de réponse ?");
    expect(groups).toHaveLength(1);
    expect(groups[0].map((g) => g.term)).toContain("reply");
  });
});

describe("search_operations ranking (real catalog)", () => {
  // The four queries the audit names, plus everyday ones in both languages.
  // Each row: query → an operation that must be in the top results.
  const cases: Array<[string, string, number?]> = [
    ["pipeline", "deals.list_deals", 8],
    ["pipeline", "deals.get_deal_board_totals"],
    ["relance", "campaigns.create_campaign_follow_ons"],
    ["relance", "unibox.send_chat_message"],
    ["numéro de téléphone", "enrichment.enrich_contact_details"],
    // Top 8: it ties with three enrichment operations and sorts after them in
    // catalog order; still on the first page of results.
    ["numéro de téléphone", "fullenrich_phones", 8],
    ["taux de réponse", "campaigns.get_campaign_stats"],
    ["reply rate", "campaigns.get_campaign_stats"],
    ["créer une campagne", "campaigns.create_campaign", 1],
    ["create a campaign", "campaigns.create_campaign", 1],
    ["show my deals", "deals.list_deals", 1],
    ["who replied", "unibox.list_chats", 1],
    ["find new leads", "lists.auto_create_prospect_list", 1],
    // Top 3, not top 1: the composite lookup_contact outranks it once it lands.
    ["trouver le contact Jean Dupont", "prospects.search_workspace", 3],
    ["ajouter un prospect à une liste", "lists.add_prospects_to_list", 1],
    ["delete a prospect", "prospects.delete_prospect", 1],
    ["send a linkedin message", "linkedin.send_message", 1],
    ["book a meeting", "calendar.book_meeting", 1],
    ["solde de crédits", "workspace.get_workspace_wallet", 1],
    ["délivrabilité", "deliverability.get_warmup_deliverability", 8],
    ["mes tâches", "tasks.list", 3],
    ["lancer la campagne", "campaigns.launch_campaign", 1],
    ["win the deal", "deals.win_deal", 1],
    ["doublons", "workspace.list_duplicate_records", 3],
    ["company profile", "get_workspace_profile", 5],
  ];

  it.each(cases)("%s → %s", (query, expected, within = 5) => {
    expect(top(query, within)).toContain(expected);
  });

  it("is deterministic", () => {
    expect(top("taux de réponse", 20)).toEqual(top("taux de réponse", 20));
  });

  it("ranks 500+ operations in a few milliseconds, with no I/O", () => {
    const { search } = realIndex();
    const started = performance.now();
    for (let i = 0; i < 50; i += 1) rankOperations(search, "taux de réponse des campagnes linkedin");
    expect((performance.now() - started) / 50).toBeLessThan(25);
  });

  it("restricts to a domain, and lists it whole when there is no query", () => {
    const { index, search } = realIndex();
    expect(top("create", 5, "deals").every((id) => id.startsWith("deals."))).toBe(true);
    const all = rankOperations(search, "", "deals");
    expect(all).toHaveLength(index.domains.find((d) => d.name === "deals")!.operations);
  });

  it("resolves everyday names of a domain", () => {
    const { search } = realIndex();
    expect(resolveDomain(search, "Deals")).toBe("deals");
    expect(resolveDomain(search, "deal")).toBe("deals");
    expect(resolveDomain(search, "hubspot")).toBe("crm");
    expect(resolveDomain(search, "contacts")).toBe("prospects");
    expect(resolveDomain(search, "nonsense")).toBeUndefined();
  });

  it("returns nothing for words that match nothing", () => {
    expect(top("zzzqqq xyzzy")).toEqual([]);
  });
});

describe("operation ids", () => {
  it("accepts the spellings a model produces", () => {
    const { index } = realIndex();
    const id = (raw: string) => resolveOperation(index, raw)?.id;
    expect(id("deals.list_deals")).toBe("deals.list_deals");
    expect(id(" Deals.List_Deals ")).toBe("deals.list_deals");
    expect(id("deals/list_deals")).toBe("deals.list_deals");
    expect(id("deals:list_deals")).toBe("deals.list_deals");
    expect(id("list_deals")).toBe("deals.list_deals");
    expect(id("get_workspace_profile")).toBe("get_workspace_profile");
    expect(id("fullenrich.fullenrich_get_job")).toBe("fullenrich_get_job");
    // `list` exists in two domains: a bare action that is ambiguous is refused.
    expect(id("list")).toBeUndefined();
    expect(id("deals.nope")).toBeUndefined();
    expect(id("")).toBeUndefined();
  });

  it("suggests the closest ids for a typo", () => {
    const { search } = realIndex();
    expect(closestOperations(search, "deals.create_del")[0].id).toBe("deals.create_deal");
    expect(closestOperations(search, "prospects.list_prospect")[0].id).toBe("prospects.list_prospects");
    expect(closestOperations(search, "deal.list").map((o) => o.id)).toContain("deals.list_deals");
  });
});
