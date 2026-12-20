// Composite read: lookup_contact.
//
// One call that answers "find the phone number of this person": takes a name
// as a human would type it, plus an optional company or email, and returns the
// best matches already in the workspace with ids, phone, emails, current
// pipeline stage and owner — or a clear "not in the workspace" answer that
// names the enrichment operation to use next.
//
// It COMPOSES reads that already exist as their own operations:
//   • prospects.listProspects      GET /api/v1/prospects?search=   (name, and email when given)
//   • prospects.searchWorkspace    GET /api/v1/search              (prefix search: "dup mar" still finds Marie Dupont)
//   • prospects.getProspect        GET /api/v1/prospects/:id       (only for search hits the list did not return)
//   • organizations.listOrganizations GET /api/v1/organizations?search=
//   • pipeline.listStages          GET /api/v1/pipeline/stages     (stage key → label)
//   • workspace-admin.listMembers  GET /api/v1/workspace/members   (owner ids → names)
//
// Two facts about the API that shape this file:
//   • a person's current stage is `status`, a stage KEY — it is resolved to
//     its label through the stage list;
//   • owners are `assigned_to`, bare user ids — resolved through the members.
// Upstream allows 30 text searches a minute per API key; one lookup spends at
// most two.
// ⚠️ Server-only.

import { toolHints, type McpServer } from "../shared";
import {
  asArray,
  asRecord,
  asString,
  clip,
  errorEnvelope,
  readSection,
  resolveToken,
  toBoundedEnvelope,
  type McpEnvelope,
  type Shrink,
} from "../composite";
import * as repo from "./repository";
import * as orgRepo from "../organizations/repository";
import * as pipelineRepo from "../pipeline/repository";
import * as workspaceRepo from "../workspace-admin/repository";
import * as S from "./schema";

const DEFAULT_LIMIT = 5;
const NAME_PAGE_SIZE = 25;
/** Search hits missing from the list results are read one by one, up to this many. */
const MAX_DETAIL_READS = 5;
const MAX_ORGANIZATIONS = 5;

type Rec = Record<string, unknown>;

type Match = {
  prospect_id: string;
  name: string | null;
  title: string | null;
  organization: { organization_id: string | null; name: string | null; domain: string | null } | null;
  email: string | null;
  email_verification: string | null;
  personal_emails: string[];
  phone: string | null;
  linkedin_url: string | null;
  instagram_url: string | null;
  stage: { key: string; label: string | null; pipeline_id: string | null } | null;
  owners: Array<{ user_id: string; name: string | null }>;
  /** Why this person matched, strongest reason first. */
  matched_on: string[];
  missing: string[];
  score: number;
};

type Lookup = {
  query: { name: string; company: string | null; email: string | null };
  found: boolean;
  status: "found" | "not_in_workspace";
  message: string;
  matches_total: number;
  matches: Match[];
  organizations: Array<{
    organization_id: string;
    name: string | null;
    domain: string | null;
    phone: string | null;
    industry: string | null;
  }>;
  next_step: Rec | null;
  errors: Array<{ section: string; error: string }>;
  notes: string[];
};

/** Lowercase, strip accents and punctuation: "Hélène D'Arcy" → "helene d arcy". */
export function normalizeText(v: unknown): string {
  return (asString(v) ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9@.]+/g, " ")
    .trim();
}

function tokens(v: unknown): string[] {
  return normalizeText(v).split(" ").filter(Boolean);
}

/**
 * How well a person's name matches the query, 0-100:
 *   100 same words · 80 every query word present · 60 every query word is a
 *   prefix of a name word · 30 some words in common · 0 nothing.
 */
export function nameScore(query: string, candidate: string): number {
  const q = tokens(query);
  const c = tokens(candidate);
  if (q.length === 0 || c.length === 0) return 0;
  if ([...q].sort().join(" ") === [...c].sort().join(" ")) return 100;
  if (q.every((t) => c.includes(t))) return 80;
  if (q.every((t) => c.some((w) => w.startsWith(t)))) return 60;
  const shared = q.filter((t) => c.some((w) => w === t || w.startsWith(t))).length;
  return shared > 0 ? Math.round((30 * shared) / q.length) : 0;
}

function companyMatches(company: string, org: Rec | null): boolean {
  if (!org) return false;
  const c = normalizeText(company);
  if (!c) return false;
  const name = normalizeText(org.name);
  const domain = normalizeText(org.primary_domain);
  return (
    (name !== "" && (name.includes(c) || c.includes(name))) ||
    (domain !== "" && (domain.includes(c.replace(/ /g, "")) || c.includes(domain)))
  );
}

function fullName(p: Rec): string | null {
  return (
    asString(p.full_name) ??
    asString([asString(p.first_name), asString(p.last_name)].filter(Boolean).join(" "))
  );
}

async function lookupContact(input: Record<string, unknown>): Promise<McpEnvelope> {
  const resolved = resolveToken(input.bearer_token as string | undefined);
  if ("error" in resolved) return resolved.error;
  const token = resolved.token;

  const name = String(input.name ?? "").trim();
  const company = asString(input.company);
  const email = asString(input.email)?.toLowerCase() ?? null;
  const limit = (input.limit as number | undefined) ?? DEFAULT_LIMIT;

  // ── Fan-out, round 1 ─────────────────────────────────────────────────────
  const [byName, byEmail, searchRes, orgsRes, stagesRes, membersRes] = await Promise.all([
    readSection(() => repo.listProspects(token, { search: name, pageSize: NAME_PAGE_SIZE })),
    email
      ? readSection(() => repo.listProspects(token, { search: email, pageSize: 10 }))
      : Promise.resolve(null),
    readSection(() =>
      repo.searchWorkspace(token, { q: name, types: ["person"], limit: 10 }),
    ),
    readSection(() =>
      orgRepo.listOrganizations(token, { search: company ?? name, pageSize: MAX_ORGANIZATIONS }),
    ),
    readSection(() => pipelineRepo.listStages(token, { includeArchived: true })),
    readSection(() => workspaceRepo.listMembers(token)),
  ]);

  const errors: Lookup["errors"] = [];
  const notes: string[] = [];
  if (!byName.ok) errors.push({ section: "prospects_by_name", error: byName.error });
  if (byEmail && !byEmail.ok) errors.push({ section: "prospects_by_email", error: byEmail.error });
  if (!searchRes.ok) errors.push({ section: "workspace_search", error: searchRes.error });
  if (!orgsRes.ok) errors.push({ section: "organizations", error: orgsRes.error });

  // Nothing about people could be read: say so rather than answer "not found".
  if (!byName.ok && !searchRes.ok && (!byEmail || !byEmail.ok)) {
    return errorEnvelope(
      `Contact lookup failed — the workspace could not be searched. ` +
        errors.map((e) => `${e.section}: ${e.error}`).join(" | "),
    );
  }

  // ── Candidates: list rows first, then search hits the lists missed ───────
  const candidates = new Map<string, Rec>();
  const emailHitIds = new Set<string>();
  for (const p of byEmail?.ok ? asArray(asRecord(byEmail.data).data).map(asRecord) : []) {
    const id = asString(p.id);
    if (!id) continue;
    candidates.set(id, p);
    if (asString(p.email)?.toLowerCase() === email) emailHitIds.add(id);
  }
  for (const p of byName.ok ? asArray(asRecord(byName.data).data).map(asRecord) : []) {
    const id = asString(p.id);
    if (id && !candidates.has(id)) candidates.set(id, p);
  }

  const missingIds: string[] = [];
  if (searchRes.ok) {
    for (const group of asArray(asRecord(searchRes.data).groups).map(asRecord)) {
      if (group.type !== "person") continue;
      for (const hit of asArray(group.hits).map(asRecord)) {
        const id = asString(hit.id);
        if (id && !candidates.has(id) && !missingIds.includes(id)) missingIds.push(id);
      }
    }
  }
  const toRead = missingIds.slice(0, MAX_DETAIL_READS);
  const details = await Promise.all(
    toRead.map((id) => readSection(() => repo.getProspect(token, id))),
  );
  details.forEach((d, i) => {
    if (!d.ok) return;
    const body = asRecord(d.data);
    const p = asRecord(body.data ?? body);
    if (asString(p.id)) candidates.set(toRead[i]!, p);
  });

  // ── Lookups for stage labels and owner names ─────────────────────────────
  const stageByKey = new Map<string, Rec>();
  if (stagesRes.ok) {
    for (const s of asArray(asRecord(stagesRes.data).data).map(asRecord)) {
      const key = asString(s.key);
      if (key && !stageByKey.has(key)) stageByKey.set(key, s);
    }
  } else {
    errors.push({ section: "pipeline_stages", error: stagesRes.error });
    notes.push("Stage labels are unavailable; stage.key is still returned.");
  }
  const memberName = new Map<string, string>();
  if (membersRes.ok) {
    for (const m of asArray(asRecord(membersRes.data).data).map(asRecord)) {
      const id = asString(m.user_id);
      const label = clip(m.name, 50) ?? clip(m.email, 50);
      if (id && label) memberName.set(id, label);
    }
  } else {
    errors.push({ section: "members", error: membersRes.error });
    notes.push("Owner names are unavailable; owner user ids are still returned.");
  }

  // ── Score and rank ───────────────────────────────────────────────────────
  const matches: Match[] = [];
  for (const [id, p] of candidates) {
    const org = p.organization ? asRecord(p.organization) : null;
    const matchedOn: string[] = [];
    let score = 0;

    if (emailHitIds.has(id)) {
      score += 200;
      matchedOn.push("exact_email");
    }
    const ns = Math.max(nameScore(name, fullName(p) ?? ""), 0);
    if (ns > 0) {
      score += ns;
      matchedOn.push(ns === 100 ? "exact_name" : ns >= 60 ? "name" : "partial_name");
    }
    if (company) {
      if (companyMatches(company, org)) {
        score += 40;
        matchedOn.push("company");
      } else if (!emailHitIds.has(id)) {
        score -= 25;
      }
    }
    // The API's own search returned this row but our name scoring found
    // nothing in common (e.g. it matched on title): keep it, ranked last.
    if (matchedOn.length === 0) {
      score = 1;
      matchedOn.push("search_hit");
    }

    const stageKey = asString(p.status);
    const stage = stageKey ? stageByKey.get(stageKey) : undefined;
    const phone = asString(p.phone_number);
    const workEmail = asString(p.email);
    const personalEmails = asArray(p.personal_emails)
      .map((e) => asString(e))
      .filter((e): e is string => !!e)
      .slice(0, 2);
    const missing: string[] = [];
    if (!phone) missing.push("phone");
    if (!workEmail && personalEmails.length === 0) missing.push("email");

    matches.push({
      prospect_id: id,
      name: clip(fullName(p), 70),
      title: clip(p.title, 70),
      organization: org
        ? {
            organization_id: asString(org.id),
            name: clip(org.name, 60),
            domain: asString(org.primary_domain),
          }
        : null,
      email: workEmail,
      email_verification: asString(p.email_verification_status),
      personal_emails: personalEmails,
      phone,
      linkedin_url: asString(p.linkedin_url),
      instagram_url: asString(p.instagram_url),
      stage: stageKey
        ? {
            key: stageKey,
            label: stage ? clip(stage.label, 40) : null,
            pipeline_id: stage ? asString(stage.pipeline_id) : null,
          }
        : null,
      owners: asArray(p.assigned_to)
        .map((u) => asString(u))
        .filter((u): u is string => !!u)
        .slice(0, 3)
        .map((u) => ({ user_id: u, name: memberName.get(u) ?? null })),
      matched_on: matchedOn,
      missing,
      score,
    });
  }

  // A match is someone whose name carries every word of the query (or whose
  // email is the one asked for). Anything weaker is only a "closest name": it
  // is listed so the caller can spot a typo, but it is NOT reported as found.
  const all = matches.sort((a, b) => b.score - a.score);
  const strong = all.filter((m) => m.score >= 60);
  const found = strong.length > 0;
  const ranked = found ? strong : all.filter((m) => m.score > 1).slice(0, 3);

  const shown = ranked.slice(0, limit);
  if (found && ranked.length > shown.length) {
    notes.push(
      `${ranked.length} people match; the ${shown.length} best are shown. Add company or email to narrow, or raise limit (max 10).`,
    );
  }
  if (!found && shown.length > 0) {
    notes.push(
      "matches lists the closest names only (matched_on: partial_name). None of them is the person asked for unless the user confirms it.",
    );
  }
  if (missingIds.length > toRead.length) {
    notes.push(
      `${missingIds.length - toRead.length} further search hit(s) were not read; search_workspace lists them.`,
    );
  }

  const organizations = orgsRes.ok
    ? asArray(asRecord(orgsRes.data).data)
        .map(asRecord)
        .slice(0, MAX_ORGANIZATIONS)
        .map((o) => ({
          organization_id: asString(o.id) ?? "",
          name: clip(o.name, 60),
          domain: asString(o.primary_domain),
          phone: asString(o.phone),
          industry: clip(o.industry, 40),
        }))
        .filter((o) => o.organization_id !== "")
    : [];

  const top = shown[0];
  let message: string;
  let nextStep: Rec | null = null;

  if (!found) {
    const domain = organizations.find((o) => o.domain)?.domain ?? null;
    message =
      `"${name}" is not in the workspace` +
      (company ? ` (company: ${company})` : "") +
      `. No person matched by name${email ? " or email" : ""}.`;
    nextStep = {
      reason: "The person is not in the workspace, so there is no stored phone or email to return.",
      operation: "fullenrich_phones",
      also: "fullenrich_emails",
      arguments: {
        person_name: name,
        ...(email ? { email } : {}),
        ...(domain ? { company_domain: domain } : {}),
      },
      requires:
        "A LinkedIn profile URL, an email, or the name plus company_domain. Ask the user for the company website if it is not known.",
      cost: "Paid lookup — confirm with the user first. It returns a job; poll fullenrich_get_job.",
      then: "Save the person with prospects(action: \"create_prospect\") once found.",
    };
  } else if (top && top.missing.length > 0) {
    message =
      `Best match: ${top.name ?? "(no name)"}` +
      (top.organization?.name ? ` at ${top.organization.name}` : "") +
      `. In the workspace, but no ${top.missing.join(" or ")} is stored.`;
    nextStep = {
      reason: `The best match has no ${top.missing.join(" / ")} on file.`,
      operation: "enrichment",
      action: "enrich_contact_details",
      arguments: { prospect_ids: [top.prospect_id], fields: top.missing },
      cost: "Charges credits — run enrichment(action: \"preview_enrichment\") first and confirm with the user. Async: poll get_contact_enrichment_job.",
    };
  } else {
    message =
      `Best match: ${top?.name ?? "(no name)"}` +
      (top?.organization?.name ? ` at ${top.organization.name}` : "") +
      (shown.length > 1 ? ` (${shown.length} candidates — check matched_on before using one).` : ".");
  }

  const lookup: Lookup = {
    query: { name, company, email },
    found,
    status: found ? "found" : "not_in_workspace",
    message,
    matches_total: found ? ranked.length : 0,
    matches: shown,
    organizations,
    next_step: nextStep,
    errors,
    notes,
  };

  return toBoundedEnvelope(lookup, SHRINKS);
}

const SHRINKS: ReadonlyArray<Shrink<Lookup>> = [
  {
    note: "The weakest matches were left out to fit the response.",
    apply: (r) => {
      if (r.matches.length <= 1) return false;
      r.matches.pop();
      return true;
    },
  },
];

export function registerContactLookupTools(server: McpServer): void {
  server.registerTool(
    "lookup_contact",
    {
      title: "Look up a contact",
      description:
        "ONE call to find a person in the workspace from a name as typed: \"what is Marie Dupont's phone number\", \"do we have the email of the CFO at Acme\", \"who owns this contact\", \"which stage is she in\". Use this instead of calling list_prospects, search_workspace, get_prospect, list_organizations, pipeline_list_stages and list_workspace_members separately. Read-only; costs no credits. " +
        "Give name (free text), and company or email when known to tell namesakes apart. " +
        "Returns found / status, a one-line message, and matches[] best first: prospect_id, name, title, organization (organization_id, name, domain), email, email_verification, personal_emails, phone, linkedin_url, instagram_url, stage (key, label, pipeline_id), owners (user_id, name), matched_on and missing. Also organizations[] matching the company (organization_id, domain, phone). " +
        "When nobody matches, status is \"not_in_workspace\" and next_step names the paid enrichment to run next (fullenrich_phones / fullenrich_emails). When the best match lacks a phone or email, next_step names enrichment(action: \"enrich_contact_details\"). Both cost credits — confirm with the user before running them.",
      inputSchema: S.lookupContactSchema,
      ...toolHints.readOnly,
    },
    async (input) => lookupContact(input as Record<string, unknown>),
  );
}
