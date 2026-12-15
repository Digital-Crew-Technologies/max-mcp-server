// search_operations: a deterministic lexical ranker over the operation index.
//
// No embeddings and no network — a query is normalized, expanded through the
// synonym table (English + French → catalog vocabulary), and scored against
// each operation's id, first sentence, full description and domain summary
// with IDF weights. Same input, same output, in well under a millisecond per
// query once the index is built.

import type { Operation, OperationIndex } from "./operations";
import { OPERATION_KEYWORDS, STOPWORDS, SYNONYMS } from "./synonyms";

const NO_STEM = new Set(["news", "canvas", "class", "address", "access", "business", "status", "analysis", "sms"]);

/** Lowercase, strip accents, singularize. */
export function normalize(word: string): string {
  const w = word
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
  if (w.length <= 3 || NO_STEM.has(w)) return w;
  if (w.endsWith("ies") && w.length > 4) return `${w.slice(0, -3)}y`;
  if (w.endsWith("ss") || w.endsWith("us") || w.endsWith("is")) return w;
  if (w.endsWith("s")) return w.slice(0, -1);
  return w;
}

/** Split free text (or an identifier) into normalized tokens. */
export function tokenize(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 0)
    .map(normalize);
}

type Doc = {
  op: Operation;
  name: Set<string>;
  /** Tokens of the action alone, to measure how much of the name a query covers. */
  own: Set<string>;
  /** Curated extra words for this operation (OPERATION_KEYWORDS). */
  keywords: Set<string>;
  purpose: Set<string>;
  rest: Set<string>;
  domain: Set<string>;
  order: number;
};

export type SearchIndex = {
  docs: Doc[];
  idf: Map<string, number>;
  domainNames: Map<string, string>;
};

const WEIGHT = { name: 3, purpose: 1.6, rest: 0.6, domain: 0.35 } as const;
/** A synonym counts a little less than the word the user typed; the first listed is the closest. */
const SYNONYM_FACTOR = 0.9;
const LATER_SYNONYM_FACTOR = 0.7;
/** Shared-prefix match ("enrich" ~ "enrichment"). */
const PREFIX_FACTOR = 0.55;

/** Everyday names for a domain → the domain. */
const DOMAIN_ALIASES: Record<string, string> = {
  campaign: "campaigns",
  prospect: "prospects",
  contact: "prospects",
  people: "prospects",
  list: "lists",
  organization: "organizations",
  company: "organizations",
  deal: "deals",
  hubspot: "crm",
  account: "accounts",
  chat: "unibox",
  conversation: "unibox",
  message: "unibox",
  meeting: "meetings",
  task: "tasks",
  automation: "automations",
  webhook: "webhooks",
  draft: "drafts",
  view: "views",
  stat: "analytics",
  analytic: "analytics",
  reporting: "analytics",
  meetinglink: "meetinglinks",
  booking: "meetinglinks",
  workspaceprofile: "profile",
};

export function buildSearchIndex(index: OperationIndex): SearchIndex {
  const summaryTokens = new Map<string, Set<string>>();
  for (const d of index.domains) summaryTokens.set(d.name, new Set(tokenize(d.summary)));

  const docs: Doc[] = index.operations.map((op, order) => {
    const own = tokenize(op.action);
    const name = new Set([...own, ...tokenize(op.domain)]);
    const keywords = new Set((OPERATION_KEYWORDS[op.id] ?? []).map(normalize));
    const purpose = new Set([...tokenize(op.title), ...tokenize(op.purpose)]);
    const rest = new Set(tokenize(op.description.slice(0, 1500)));
    return {
      op,
      name,
      own: new Set(own.length > 0 ? own : name),
      keywords,
      purpose,
      rest,
      domain: summaryTokens.get(op.domain) ?? new Set(),
      order,
    };
  });

  const df = new Map<string, number>();
  for (const doc of docs) {
    for (const t of new Set([...doc.name, ...doc.keywords, ...doc.purpose, ...doc.rest])) {
      df.set(t, (df.get(t) ?? 0) + 1);
    }
  }
  const idf = new Map<string, number>();
  for (const [t, n] of df) idf.set(t, Math.log(1 + docs.length / n));

  const domainNames = new Map<string, string>();
  for (const d of index.domains) domainNames.set(normalize(d.name), d.name);
  for (const [alias, name] of Object.entries(DOMAIN_ALIASES)) {
    if (index.domains.some((d) => d.name === name) && !domainNames.has(alias)) {
      domainNames.set(alias, name);
    }
  }
  return { docs, idf, domainNames };
}

/** Resolve what a caller passed as `domain` to a domain name. */
export function resolveDomain(search: SearchIndex, raw: string): string | undefined {
  const key = normalize(raw.trim().replace(/[\s_-]+/g, ""));
  return search.domainNames.get(key);
}

/** One concept of the query: the typed word plus its synonyms. */
type Group = Array<{ term: string; factor: number }>;

export function queryGroups(query: string): Group[] {
  const tokens = tokenize(query).filter((t) => !STOPWORDS.has(t));
  const groups: Group[] = [];
  const used = new Array<boolean>(tokens.length).fill(false);

  // Longest phrases first, so "taux de réponse" is one concept, not two.
  for (const size of [3, 2]) {
    for (let i = 0; i + size <= tokens.length; i += 1) {
      if (used.slice(i, i + size).some(Boolean)) continue;
      const phrase = tokens.slice(i, i + size).join(" ");
      const targets = SYNONYMS[phrase];
      if (!targets) continue;
      groups.push(targets.map((term) => ({ term, factor: 1 })));
      for (let k = i; k < i + size; k += 1) used[k] = true;
    }
  }
  tokens.forEach((token, i) => {
    if (used[i]) return;
    const group: Group = [{ term: token, factor: 1 }];
    (SYNONYMS[token] ?? []).forEach((term, rank) => {
      if (term !== token) {
        group.push({ term, factor: rank === 0 ? SYNONYM_FACTOR : LATER_SYNONYM_FACTOR });
      }
    });
    groups.push(group);
  });
  return groups;
}

function fieldScore(doc: Doc, term: string): number {
  if (doc.name.has(term) || doc.keywords.has(term)) return WEIGHT.name;
  if (doc.purpose.has(term)) return WEIGHT.purpose;
  if (doc.rest.has(term)) return WEIGHT.rest;
  if (term.length >= 4) {
    for (const t of doc.name) {
      if (t.length >= 4 && (t.startsWith(term) || term.startsWith(t))) return WEIGHT.name * PREFIX_FACTOR;
    }
    for (const t of doc.purpose) {
      if (t.length >= 4 && (t.startsWith(term) || term.startsWith(t))) return WEIGHT.purpose * PREFIX_FACTOR;
    }
  }
  if (doc.domain.has(term)) return WEIGHT.domain;
  return 0;
}

const READ_VERBS = new Set(["list", "get", "search", "find", "lookup"]);

export type Ranked = { op: Operation; score: number };

/**
 * Rank operations for a query. `domain` (already resolved) restricts the set.
 * With no usable query words the domain's operations come back in catalog order.
 */
export function rankOperations(
  search: SearchIndex,
  query: string,
  domain?: string,
): Ranked[] {
  const docs = domain ? search.docs.filter((d) => d.op.domain === domain) : search.docs;
  const groups = queryGroups(query);
  if (groups.length === 0) return docs.map((d) => ({ op: d.op, score: 0 }));

  const fallbackIdf = Math.log(1 + search.docs.length);
  const ranked: Array<Ranked & { order: number }> = [];
  for (const doc of docs) {
    let total = 0;
    let matched = 0;
    const covered = new Set<string>();
    for (const group of groups) {
      let best = 0;
      for (const { term, factor } of group) {
        const s = fieldScore(doc, term);
        if (s === 0) continue;
        if (doc.own.has(term)) covered.add(term);
        best = Math.max(best, s * factor * (search.idf.get(term) ?? fallbackIdf));
      }
      if (best > 0) matched += 1;
      total += best;
    }
    if (matched === 0) continue;
    // Reward covering every concept of the query, not one of them many times.
    let score = total * (0.5 + 0.5 * (matched / groups.length));
    // Prefer the operation whose name the query covers best: "create campaign"
    // is create_campaign before create_campaign_share_link.
    score *= 1 + 0.3 * (covered.size / doc.own.size);
    // A noun-only query ("pipeline", "relance") most often wants to look
    // first: nudge reads ahead of the writes on the same object.
    const first = tokenize(doc.op.action).find((t) => t !== doc.op.domain) ?? "";
    if (doc.op.readOnly && READ_VERBS.has(first)) score *= 1.08;
    ranked.push({ op: doc.op, score, order: doc.order });
  }
  ranked.sort((a, b) => b.score - a.score || a.order - b.order);
  return ranked.map(({ op, score }) => ({ op, score }));
}

function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let diagonal = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const above = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return prev[b.length];
}

/** Closest operations to an id that does not exist: typos first, then by words. */
export function closestOperations(search: SearchIndex, raw: string, limit = 5): Operation[] {
  const wanted = raw.trim().toLowerCase();
  const bare = wanted.includes(".") ? wanted.slice(wanted.indexOf(".") + 1) : wanted;
  const near = search.docs
    .map((d) => {
      const distance = Math.min(
        editDistance(wanted, d.op.id),
        editDistance(bare, d.op.action) + (wanted.includes(".") ? 1 : 0),
      );
      return { op: d.op, distance, order: d.order };
    })
    .filter((c) => c.distance <= Math.max(2, Math.floor(wanted.length / 4)))
    .sort((a, b) => a.distance - b.distance || a.order - b.order)
    .map((c) => c.op);

  const out: Operation[] = [];
  for (const op of [...near, ...rankOperations(search, wanted.replace(/[._]+/g, " ")).map((r) => r.op)]) {
    if (!out.includes(op)) out.push(op);
    if (out.length >= limit) break;
  }
  return out;
}
