// The seeded fixture workspace: an invented sales workspace with people,
// companies, lists, campaigns, deals, tasks, meetings, conversations and the
// long tail of settings the catalog exposes. Nothing here is real: names are
// assembled from syllables and every domain ends in `.example`.
//
// The generator is a pure function of its seed. Tasks derive their expected
// answers from this structure, the simulator serves it over the routes the
// real tool handlers call, and writes mutate a per-task copy.

import { Rng } from "../core/rng";
import { NOW, TODAY, addDays, at, isBoundaryDay, monthEnd, plusMinutes } from "../core/dates";

export const DEFAULT_SEED = 20261117;

export type ProspectStatus = "prospect" | "contacted" | "replied" | "interested" | "not_interested" | "existing_client";

export interface Member { id: string; user_id: string; name: string; email: string; role: string; status: string; joined_at: string }
export interface Organization { id: string; name: string; primary_domain: string; industry: string; country: string; city: string; employee_count: number; account_type: string | null; created_at: string; updated_at: string }
export interface Prospect {
  id: string; first_name: string; last_name: string; full_name: string; email: string; title: string; seniority: string;
  phone_number: string | null; linkedin_url: string; linkedin_slug: string; organization_id: string | null; company_name: string | null;
  country: string; city: string; status: ProspectStatus; stage_key: string; relationship: string | null; notes: string | null;
  created_at: string; updated_at: string;
}
export interface ProspectList { id: string; name: string; status: string; search_source: string; member_ids: string[]; created_at: string; updated_at: string }
export interface Campaign { id: string; name: string; description: string; status: string; channel: string; list_ids: string[]; created_at: string; started_at: string | null; updated_at: string }
export interface Enrollment { id: string; campaign_id: string; prospect_id: string; enrollment_status: string; source: string; added_at: string }
export interface DailyStat { date: string; campaign_id: string; sent: number; opened: number; clicked: number; replied: number; bounced: number; li_invites: number; li_accepted: number; li_replied: number }
export interface DealStage { id: string; pipeline_id: string; label: string; type: "open" | "won" | "lost"; win_probability: number; position: number }
export interface DealPipeline { id: string; name: string; is_default: boolean; archived: boolean; stages: DealStage[] }
export interface Deal {
  id: string; name: string; amount: number | null; currency: string; close_date: string | null; probability: number | null;
  pipeline_id: string; stage_id: string; status: "open" | "won" | "lost"; owner_id: string | null; organization_id: string | null;
  description: string | null; lost_reason: string | null; contact_ids: string[]; source: string; created_at: string; updated_at: string;
}
export interface DealEvent { id: string; deal_id: string; from_stage_id: string | null; to_stage_id: string; amount_at_change: number | null; changed_by: string; changed_at: string }
export interface FunnelStage { id: string; pipeline_id: string; key: string; label: string; type: string; position: number }
export interface Funnel { id: string; name: string; is_default: boolean; archived: boolean; stages: FunnelStage[] }
export interface Task {
  id: string; title: string; description: string | null; status: string; priority: string; assigneeType: string;
  assigneeUserId: string | null; assigneeAgent: string | null; executionMode: string; dueAt: string | null; prospectId: string | null;
  sessionId: string | null; sourceType: string; createdAt: string; updatedAt: string;
}
export interface MeetingSession {
  id: string; title: string; platform: string; source: string; status: string; startedAt: string; endedAt: string;
  prospectId: string | null; participantCount: number; summary: { overview: string; decisions: string[]; nextSteps: string[] };
}
export interface MeetingNote { id: string; sessionId: string; body: string; format: string; createdAt: string }
export interface CalMeeting { id: string; title: string; start_time: string; end_time: string; status: string; attendee_name: string; attendee_email: string; attendee_time_zone: string; prospect_id: string | null; campaign_id: string | null; cancellation_reason: string | null }
export interface MeetingLink { id: string; title: string; slug: string; description: string; duration_minutes: number; locale: string; is_active: boolean; booking_url: string; time_zone: string; created_at: string; updated_at: string }
export interface Submission { id: string; meeting_link_id: string; status: string; name: string; phone: string; email: string | null; prospect_id: string | null; created_at: string }
export interface Chat { id: string; channel: "email" | "linkedin"; prospect_id: string; account_id: string; subject: string | null; archived: boolean; unread_count: number; reply_label: string | null; last_message_at: string }
export interface Message { id: string; chat_id: string; direction: "in" | "out"; text: string; sent_at: string; status: string }
export interface InboxDraft { id: string; chat_id: string; prospect_id: string; status: string; intent: string; sentiment: string; confidence: number; reply_body: string; created_at: string }
export interface Account { id: string; name: string; type: "email" | "linkedin"; email: string | null; status: string; daily_limit: number; sent_today: number; weekly_limit: number; sent_this_week: number }
export interface Warmup { id: string; mailbox: string; status: string; health_score: number; inbox_rate: number; days_running: number }
export interface Trigger { id: string; name: string; signal_type: string; active: boolean; last_run_at: string; signals_count: number }
export interface Proposal { id: string; trigger_id: string; status: string; campaign_name: string; rationale: string; target_count: number; created_at: string }
export interface Icp { id: string; name: string; is_default: boolean; status: string; description: string; persona_roles: string[]; industries: string[]; countries: string[] }
export interface Automation { id: string; name: string; status: string; trigger: string; run_count: number; last_run_at: string | null }
export interface Webhook { id: string; name: string; endpoint_url: string; is_active: boolean; received_count: number }
export interface Delivery { id: string; webhook_id: string; status: string; received_at: string; prospect_id: string | null; error: string | null }
export interface AgentDraft { id: string; action_type: string; title: string; summary: string; state: string; payload: Record<string, unknown>; created_at: string }
export interface SavedView { id: string; object_key: string; name: string; visibility: string; is_default: boolean; position: number; config: Record<string, unknown> }
export interface DesktopItem { id: string; type: string; text?: string; name?: string; href?: string; color?: string; folder_id: string }
export interface CrewEntry { id: string; kind: string; name: string; status: string; activity: string | null }
export interface Job { id: string; kind: string; status: string; polls: number; payload: Record<string, unknown>; result: Record<string, unknown> | null }
export interface LinkedinProfile { provider_id: string; public_identifier: string; first_name: string; last_name: string; headline: string; company: string; location: string; prospect_id: string | null; connection: boolean }
export interface Invitation { id: string; provider_id: string; name: string; message: string | null; sent_at: string; status: string }
export interface SentEmail { id: string; to: string; subject: string; body: string; sent_at: string }
export interface LinkedinMessage { id: string; provider_id: string; text: string; sent_at: string }

export interface HiringMonitor { id: string; name: string; company: string; intent: string; interval_seconds: number; status: string; open_roles: number }
export interface MemoryNote { id: string; record: string; body: string; createdAt: string }
export interface Activity { id: string; type: string; subject: string | null; body: string; occurred_at: string; actor_type: string; is_pinned: boolean; prospect_id: string | null; organization_id: string | null; deal_id: string | null }

export interface Workspace {
  seed: number;
  now: string;
  today: string;
  seq: number;
  info: { workspace_id: string; workspace_name: string; auth_method: string; scopes: string[] };
  profile: Record<string, unknown>;
  members: Member[];
  organizations: Organization[];
  prospects: Prospect[];
  lists: ProspectList[];
  campaigns: Campaign[];
  enrollments: Enrollment[];
  daily: DailyStat[];
  dealPipelines: DealPipeline[];
  deals: Deal[];
  dealEvents: DealEvent[];
  funnels: Funnel[];
  tasks: Task[];
  sessions: MeetingSession[];
  meetingNotes: MeetingNote[];
  calMeetings: CalMeeting[];
  slots: string[];
  meetingLinks: MeetingLink[];
  submissions: Submission[];
  chats: Chat[];
  messages: Message[];
  inboxDrafts: InboxDraft[];
  autopilot: { enabled: boolean; mode: string; daily_cap: number };
  accounts: Account[];
  warmups: Warmup[];
  triggers: Trigger[];
  proposals: Proposal[];
  icps: Icp[];
  automations: Automation[];
  webhooks: Webhook[];
  deliveries: Delivery[];
  agentDrafts: AgentDraft[];
  views: SavedView[];
  desktopItems: DesktopItem[];
  crew: CrewEntry[];
  wallet: { wallet_balance: number; owner_balance: number; spendable: number };
  enrichment: { cap: number; used_today: number };
  jobs: Job[];
  /** What a paid phone/email lookup returns for people whose record lacks it. */
  external: Record<string, { phone: string; email: string }>;
  linkedin: {
    own: LinkedinProfile & { connections_count: number };
    profiles: LinkedinProfile[];
    /** First-degree connections; only the first page is materialised. */
    connectionsTotal: number;
    invitations: Invitation[];
    sentMessages: LinkedinMessage[];
    inmail: { premium: number; recruiter: number; sales_navigator: number };
  };
  sentEmails: SentEmail[];
  /** Canned answers of the research tools, keyed by a topic word. */
  research: { topic: string; answer: string; fact: string }[];
  emailChecks: Record<string, string>;
  campaignIdeas: { title: string; description: string }[];
  ownDomains: string[];
  customFields: { id: string; key: string; label: string; entity: string; type: string }[];
  hiringMonitors: HiringMonitor[];
  memoryNotes: MemoryNote[];
  activities: Activity[];
}

const FIRST_NAMES = ["Maren", "Jules", "Ines", "Tobias", "Leona", "Corin", "Anouk", "Basil", "Edda", "Florin", "Gwen", "Hugo", "Isolde", "Jarek", "Katia", "Lior", "Mila", "Nils", "Odile", "Pavel", "Quentin", "Rosalie", "Soren", "Thea", "Ugo", "Vera", "Wilma", "Xavier", "Yara", "Zeno", "Alba", "Bruno", "Celia", "Dorian", "Elise", "Fabio", "Greta", "Henrik", "Irina", "Joachim"];
/** First names used by exactly one person, for "exactly one match" tasks. */
export const UNIQUE_FIRST_NAMES = ["Anselme", "Bertille", "Cosima", "Dagny", "Evander", "Fenella", "Gaspard", "Hesper"];
const LAST_A = ["Tal", "Bru", "Vos", "Ker", "Mon", "Dal", "Fen", "Gar", "Hol", "Lam", "Nor", "Pel", "Quin", "Ros", "Sel", "Tor", "Ul", "Var", "Wen", "Zan"];
const LAST_B = ["vek", "noix", "kuil", "adec", "tier", "mark", "wick", "ling", "strom", "bert", "dano", "rieu", "ska", "mont", "hart", "aux"];
const ORG_A = ["Veltrix", "Ombrel", "Quorra", "Stellane", "Brivio", "Nuvora", "Kalderis", "Mirefield", "Tessaly", "Orvane", "Halcyra", "Pindora", "Lumerys", "Solvane", "Arcwell", "Fennimor", "Dravik", "Elyndor", "Graville", "Ixelia", "Jorvane", "Kestria", "Lothair", "Myrcella", "Novaris", "Ostrea", "Praxial", "Quillon", "Rivelle", "Sandoval"];
const ORG_B = ["Labs", "Systems", "Analytics", "Logistics", "Health", "Energy", "Robotics", "Finance", "Cloud", "Foods"];
const INDUSTRIES = ["Software", "Fintech", "Healthcare", "Logistics", "Energy", "Retail", "Manufacturing", "Media"];
const COUNTRIES: [string, string[]][] = [["France", ["Paris", "Lyon", "Nantes"]], ["Germany", ["Berlin", "Munich", "Hamburg"]], ["United Kingdom", ["London", "Leeds", "Bristol"]], ["Spain", ["Madrid", "Valencia"]], ["Netherlands", ["Amsterdam", "Utrecht"]], ["Belgium", ["Brussels", "Ghent"]]];
const TITLES: [string, string][] = [["Chief Executive Officer", "C-Level"], ["Chief Technology Officer", "C-Level"], ["Chief Financial Officer", "C-Level"], ["VP Sales", "VP"], ["VP Marketing", "VP"], ["Head of Operations", "Director"], ["Head of Procurement", "Director"], ["Sales Director", "Director"], ["Engineering Manager", "Manager"], ["Product Manager", "Manager"], ["Account Executive", "Staff"], ["Data Analyst", "Staff"]];
const STATUSES: ProspectStatus[] = ["prospect", "prospect", "prospect", "prospect", "prospect", "contacted", "contacted", "replied", "interested", "not_interested", "existing_client"];
const FUNNEL_STAGES: [string, string][] = [["new", "New"], ["contacted", "Contacted"], ["interested", "Interested"], ["meeting_booked", "Meeting booked"], ["customer", "Customer"]];

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** A day `back` days before today that is never an ambiguous boundary day. */
function safeDayBack(rng: Rng, min: number, max: number): string {
  for (;;) {
    const day = addDays(TODAY, -rng.int(min, max));
    if (!isBoundaryDay(day)) return day;
  }
}

function isWeekend(day: string): boolean {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6;
}

function safeDayAhead(rng: Rng, min: number, max: number, weekdaysOnly = false): string {
  for (;;) {
    const day = addDays(TODAY, rng.int(min, max));
    if (!isBoundaryDay(day) && day !== monthEnd(TODAY) && !(weekdaysOnly && isWeekend(day))) return day;
  }
}

export function buildWorkspace(seed: number = DEFAULT_SEED): Workspace {
  const root = new Rng(seed);
  const idFor = (label: string) => root.fork(`id:${label}`);

  // ── members ────────────────────────────────────────────────────────────
  const memberRng = idFor("members");
  const memberNames = ["Aurele Fontvieille", "Bettina Krausnick", "Casimir Oduya", "Delphine Marchetto", "Emrys Hallgarth"];
  const members: Member[] = memberNames.map((name, i) => ({
    id: memberRng.uuid(),
    user_id: memberRng.uuid(),
    name,
    email: `${slug(name).replace("-", ".")}@halden-outreach.example`,
    role: i === 0 ? "owner" : i === 1 ? "admin" : "member",
    status: "active",
    joined_at: at(addDays(TODAY, -400 + i * 30), 10),
  }));

  // ── organizations ──────────────────────────────────────────────────────
  const orgRng = root.fork("orgs");
  const orgIds = idFor("orgs");
  const organizations: Organization[] = [];
  for (let i = 0; i < 60; i++) {
    const name = `${ORG_A[i % ORG_A.length]} ${ORG_B[(i * 7 + Math.floor(i / ORG_A.length) * 3) % ORG_B.length]}`;
    const [country, cities] = COUNTRIES[i % COUNTRIES.length];
    const created = at(safeDayBack(orgRng, 40, 500), 8);
    organizations.push({
      id: orgIds.uuid(),
      name,
      primary_domain: `${slug(name)}.example`,
      industry: INDUSTRIES[(i * 3) % INDUSTRIES.length],
      country,
      city: orgRng.pick(cities),
      employee_count: 10 + orgRng.int(0, 60) * 13 + i,
      account_type: i % 9 === 0 ? "customer" : null,
      created_at: created,
      updated_at: created,
    });
  }

  // ── prospects ──────────────────────────────────────────────────────────
  const pRng = root.fork("prospects");
  const pIds = idFor("prospects");
  const prospects: Prospect[] = [];
  const usedNames = new Set<string>();
  const usedLast = new Set<string>();
  const makeProspect = (first: string, last: string, org: Organization, index: number): Prospect => {
    const [title, seniority] = TITLES[(index * 5 + pRng.int(0, 3)) % TITLES.length];
    const status = STATUSES[(index * 7 + pRng.int(0, 2)) % STATUSES.length];
    const created = at(safeDayBack(pRng, 20, 360), 9, pRng.int(0, 59));
    const slugName = `${slug(first)}-${slug(last)}-${index}`;
    const stage = status === "prospect" ? "new" : status === "contacted" ? "contacted" : status === "existing_client" ? "customer" : status === "not_interested" ? "contacted" : "interested";
    return {
      id: pIds.uuid(),
      first_name: first,
      last_name: last,
      full_name: `${first} ${last}`,
      email: `${slug(first)}.${slug(last)}@${org.primary_domain}`,
      title,
      seniority,
      phone_number: index % 3 === 0 ? null : `+33 6 ${String(10 + (index * 37) % 90)} ${String(10 + (index * 53) % 90)} ${String(10 + (index * 71) % 90)} ${String(10 + (index * 13) % 90)}`,
      linkedin_url: `https://www.linkedin.com/in/${slugName}`,
      linkedin_slug: slugName,
      organization_id: org.id,
      company_name: org.name,
      country: org.country,
      city: org.city,
      status,
      stage_key: stage,
      relationship: status === "existing_client" ? "client" : null,
      notes: null,
      created_at: created,
      updated_at: created,
    };
  };
  let index = 0;
  while (prospects.length < 244) {
    const first = FIRST_NAMES[(index * 11 + pRng.int(0, 5)) % FIRST_NAMES.length];
    const last = `${pRng.pick(LAST_A)}${pRng.pick(LAST_B)}`;
    index++;
    // Unique surnames keep "the person called X" unambiguous unless planted.
    if (usedLast.has(last) || usedNames.has(`${first} ${last}`)) continue;
    usedLast.add(last);
    usedNames.add(`${first} ${last}`);
    prospects.push(makeProspect(first, last, organizations[(prospects.length * 7) % organizations.length], prospects.length));
  }
  // Unique first names: exactly one person each.
  UNIQUE_FIRST_NAMES.forEach((first, i) => {
    const last = `${LAST_A[(i * 3 + 1) % LAST_A.length]}${LAST_B[(i * 5 + 2) % LAST_B.length]}eau`;
    prospects.push(makeProspect(first, last, organizations[(i * 11 + 4) % organizations.length], prospects.length));
  });
  // Namesakes: two different people with the same full name at different
  // companies, for disambiguation tasks.
  const namesakes: [string, string][] = [["Camille", "Derval"], ["Sacha", "Morvan"], ["Noa", "Lindqvist"], ["Alex", "Barthelemy"]];
  namesakes.forEach(([first, last], i) => {
    prospects.push(makeProspect(first, last, organizations[10 + i * 2], prospects.length));
    prospects.push(makeProspect(first, last, organizations[40 + i * 3], prospects.length));
  });

  const external: Workspace["external"] = {};
  prospects.forEach((p, i) => {
    if (p.phone_number === null) {
      external[p.id] = { phone: `+33 7 ${String(11 + (i * 17) % 88)} ${String(12 + (i * 29) % 87)} ${String(13 + (i * 41) % 86)} ${String(14 + (i * 7) % 85)}`, email: p.email };
    }
  });

  // ── prospect lists ─────────────────────────────────────────────────────
  const lRng = root.fork("lists");
  const lIds = idFor("lists");
  const listSpecs: [string, number][] = [["Fintech CFOs France", 12], ["DACH Engineering Leaders", 35], ["Benelux Procurement Heads", 18], ["UK Sales Directors", 27], ["Healthcare Expansion 2027", 60], ["Autumn Webinar Attendees", 150], ["Iberia Energy Buyers", 9], ["Churn Watchlist", 6]];
  const lists: ProspectList[] = listSpecs.map(([name, size]) => {
    const created = at(safeDayBack(lRng, 20, 200), 11);
    return { id: lIds.uuid(), name, status: "completed", search_source: "platform", member_ids: lRng.sample(prospects.slice(0, 244), size).map((p) => p.id), created_at: created, updated_at: created };
  });

  // ── accounts ───────────────────────────────────────────────────────────
  const aIds = idFor("accounts");
  const accounts: Account[] = [
    { id: aIds.uuid(), name: "Aurele Fontvieille (email)", type: "email", email: members[0].email, status: "connected", daily_limit: 120, sent_today: 34, weekly_limit: 600, sent_this_week: 212 },
    { id: aIds.uuid(), name: "Bettina Krausnick (email)", type: "email", email: members[1].email, status: "connected", daily_limit: 80, sent_today: 12, weekly_limit: 400, sent_this_week: 97 },
    { id: aIds.uuid(), name: "Aurele Fontvieille (LinkedIn)", type: "linkedin", email: null, status: "connected", daily_limit: 25, sent_today: 7, weekly_limit: 100, sent_this_week: 41 },
    { id: aIds.uuid(), name: "Casimir Oduya (LinkedIn)", type: "linkedin", email: null, status: "credentials_expired", daily_limit: 20, sent_today: 0, weekly_limit: 90, sent_this_week: 0 },
  ];

  // ── campaigns, enrollments, daily activity ─────────────────────────────
  const cRng = root.fork("campaigns");
  const cIds = idFor("campaigns");
  const campaignSpecs: [string, string, string, number][] = [
    ["Fintech CFO Outreach", "active", "email", 0], ["DACH Engineering Intro", "active", "multichannel", 1], ["Q4 Outbound FR", "active", "email", 3],
    ["Q4 Outbound DE", "active", "email", 1], ["Healthcare Expansion Wave 1", "active", "linkedin", 4], ["Benelux Procurement Nurture", "paused", "email", 2],
    ["Webinar Follow-up", "completed", "email", 5], ["Summer Reactivation", "completed", "email", 4], ["Iberia Energy Pilot", "draft", "email", 6],
    ["Partner Referral Ask", "draft", "linkedin", -1], ["Churn Winback", "draft", "email", 7], ["Legacy Cold Wave 2025", "archived", "email", 3],
  ];
  const campaigns: Campaign[] = campaignSpecs.map(([name, status, channel, listIndex], i) => {
    const created = at(safeDayBack(cRng, 60, 200), 10);
    return {
      id: cIds.uuid(), name, description: `${name}: sequence for ${listIndex >= 0 ? lists[listIndex].name : "a hand-picked audience"}.`, status, channel,
      list_ids: listIndex >= 0 ? [lists[listIndex].id] : [], created_at: created,
      started_at: status === "draft" ? null : at(addDays(created.slice(0, 10), 2 + i), 8), updated_at: created,
    };
  });
  const eIds = idFor("enrollments");
  const enrollments: Enrollment[] = [];
  for (const c of campaigns) {
    if (c.status === "draft") continue;
    const list = lists.find((l) => l.id === c.list_ids[0]);
    (list?.member_ids ?? []).forEach((pid, i) => {
      enrollments.push({ id: eIds.uuid(), campaign_id: c.id, prospect_id: pid, enrollment_status: c.status === "completed" || i % 4 === 0 ? "finished" : i % 11 === 5 ? "opted_out" : "active", source: "list", added_at: c.started_at ?? c.created_at });
    });
  }
  const daily: DailyStat[] = [];
  for (const c of campaigns) {
    if (c.status === "draft") continue;
    const running = c.status === "active" || c.status === "paused";
    for (let back = 200; back >= 0; back--) {
      const date = addDays(TODAY, -back);
      if (isBoundaryDay(date)) continue;
      const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (dow === 0 || dow === 6) continue;
      if (!running && back < 45) continue;
      if (c.started_at && date < c.started_at.slice(0, 10)) continue;
      const email = c.channel !== "linkedin";
      const li = c.channel !== "email";
      const sent = email ? cRng.int(8, 40) : 0;
      const opened = Math.floor(sent * (0.3 + cRng.next() * 0.4));
      const invites = li ? cRng.int(3, 15) : 0;
      daily.push({
        date, campaign_id: c.id, sent, opened, clicked: Math.floor(opened * cRng.next() * 0.3), replied: Math.floor(sent * cRng.next() * 0.15),
        bounced: cRng.bool(0.3) ? cRng.int(0, 2) : 0, li_invites: invites, li_accepted: Math.floor(invites * (0.2 + cRng.next() * 0.4)), li_replied: Math.floor(invites * cRng.next() * 0.2),
      });
    }
  }

  // ── deals ──────────────────────────────────────────────────────────────
  const dRng = root.fork("deals");
  const dIds = idFor("deals");
  const mkStages = (pipelineId: string, specs: [string, DealStage["type"], number][]): DealStage[] =>
    specs.map(([label, type, prob], position) => ({ id: dIds.uuid(), pipeline_id: pipelineId, label, type, win_probability: prob, position }));
  const salesId = dIds.uuid();
  const partnerId = dIds.uuid();
  const dealPipelines: DealPipeline[] = [
    { id: salesId, name: "Sales", is_default: true, archived: false, stages: mkStages(salesId, [["Lead", "open", 10], ["Qualified", "open", 25], ["Proposal", "open", 50], ["Negotiation", "open", 75], ["Won", "won", 100], ["Lost", "lost", 0]]) },
    { id: partnerId, name: "Partnerships", is_default: false, archived: false, stages: mkStages(partnerId, [["Intro", "open", 20], ["Pilot", "open", 60], ["Signed", "won", 100], ["Dropped", "lost", 0]]) },
  ];
  const deals: Deal[] = [];
  const dealEvents: DealEvent[] = [];
  const dealKinds = ["Platform licence", "Pilot", "Renewal", "Expansion", "Onboarding package", "Annual plan"];
  // One deal per organization for the first 48 organizations, so "the
  // <company> deal" names exactly one record.
  for (let i = 0; i < 48; i++) {
    const org = organizations[i];
    const pipeline = i % 6 === 5 ? dealPipelines[1] : dealPipelines[0];
    const stage = pipeline.stages[(i * 5 + dRng.int(0, 1)) % pipeline.stages.length];
    const created = at(safeDayBack(dRng, 12, 150), 14, dRng.int(0, 59));
    const amount = (dRng.int(4, 96) * 1000) + (i % 4) * 250;
    const people = prospects.filter((p) => p.organization_id === org.id);
    // Every 7th deal has no linked contact: winning it needs one first.
    const contacts = i % 7 === 3 ? [] : people.slice(0, 1 + (i % 2)).map((p) => p.id);
    const closeDate = stage.type === "open"
      ? (i % 8 === 6 ? null : safeDayAhead(dRng, 3, 100))
      : safeDayBack(dRng, 3, 60);
    const updated = stage.type === "open" ? at(safeDayBack(dRng, 2, 70), 16) : at(closeDate ?? TODAY, 17);
    const deal: Deal = {
      id: dIds.uuid(), name: `${org.name} — ${dealKinds[i % dealKinds.length]}`, amount, currency: "EUR", close_date: closeDate, probability: null,
      pipeline_id: pipeline.id, stage_id: stage.id, status: stage.type, owner_id: members[i % 4].user_id, organization_id: org.id,
      description: null, lost_reason: stage.type === "lost" ? dRng.pick(["Budget frozen", "Chose a competitor", "No decision"]) : null,
      contact_ids: stage.type === "won" && contacts.length === 0 ? people.slice(0, 1).map((p) => p.id) : contacts, source: "manual",
      created_at: created, updated_at: updated > created ? updated : created,
    };
    deals.push(deal);
    dealEvents.push({ id: dIds.uuid(), deal_id: deal.id, from_stage_id: null, to_stage_id: pipeline.stages[0].id, amount_at_change: amount, changed_by: deal.owner_id ?? "system", changed_at: created });
    if (stage.position > 0) dealEvents.push({ id: dIds.uuid(), deal_id: deal.id, from_stage_id: pipeline.stages[0].id, to_stage_id: stage.id, amount_at_change: amount, changed_by: deal.owner_id ?? "system", changed_at: deal.updated_at });
  }

  // ── prospect funnel ────────────────────────────────────────────────────
  const fIds = idFor("funnels");
  const funnelId = fIds.uuid();
  const funnels: Funnel[] = [{ id: funnelId, name: "Outbound funnel", is_default: true, archived: false, stages: FUNNEL_STAGES.map(([key, label], position) => ({ id: fIds.uuid(), pipeline_id: funnelId, key, label, type: key === "customer" ? "won" : "open", position })) }];

  // ── tasks ──────────────────────────────────────────────────────────────
  const tRng = root.fork("tasks");
  const tIds = idFor("tasks");
  const taskVerbs = ["Send pricing to", "Prepare demo for", "Follow up with", "Share case study with", "Confirm budget with", "Schedule workshop with", "Send contract to", "Collect feedback from"];
  const taskStatuses = ["suggested", "suggested", "approved", "approved", "in_progress", "completed", "completed", "cancelled"];
  const tasks: Task[] = [];
  for (let i = 0; i < 64; i++) {
    const p = prospects[(i * 9 + 3) % 244];
    const createdDay = addDays(TODAY, -(2 + i));
    const created = at(createdDay, 7 + (i % 9), i % 60);
    const status = taskStatuses[i % taskStatuses.length];
    const open = status !== "completed" && status !== "cancelled";
    tasks.push({
      id: tIds.uuid(), title: `${taskVerbs[i % taskVerbs.length]} ${p.full_name}`, description: `Context: ${p.company_name}.`, status,
      priority: ["low", "medium", "high", "urgent"][(i * 3) % 4], assigneeType: i % 5 === 0 ? "agent" : "user",
      assigneeUserId: i % 5 === 0 ? null : members[i % 5].user_id, assigneeAgent: i % 5 === 0 ? "max" : null, executionMode: "manual",
      dueAt: i % 6 === 5 ? null : at(open && i % 3 !== 0 ? safeDayAhead(tRng, 2, 25) : safeDayBack(tRng, 2, 25), 17),
      prospectId: p.id, sessionId: null, sourceType: "manual", createdAt: created, updatedAt: created,
    });
  }
  // Tasks with a keyword that appears in exactly one title.
  ["security questionnaire", "procurement checklist", "reference call", "SSO requirement", "data residency memo", "pilot scorecard"].forEach((keyword, i) => {
    const p = prospects[200 + i * 3];
    const created = at(addDays(TODAY, -(70 + i)), 12, 10 + i);
    tasks.push({
      id: tIds.uuid(), title: `Send the ${keyword} to ${p.full_name}`, description: null, status: i % 2 === 0 ? "approved" : "in_progress", priority: "high",
      assigneeType: "user", assigneeUserId: members[i % 5].user_id, assigneeAgent: null, executionMode: "manual", dueAt: at(safeDayAhead(tRng, 2, 20), 17),
      prospectId: p.id, sessionId: null, sourceType: "manual", createdAt: created, updatedAt: created,
    });
  });

  // ── meeting hub sessions ───────────────────────────────────────────────
  const sRng = root.fork("sessions");
  const sIds = idFor("sessions");
  const sessionKinds = ["Discovery call", "Demo", "Pricing review", "Technical deep dive", "Kick-off", "Quarterly review"];
  const sessions: MeetingSession[] = [];
  for (let i = 0; i < 72; i++) {
    const p = prospects[(i * 13 + 5) % 244];
    const day = safeDayBack(sRng, 2, 140);
    const start = at(day, 9 + (i % 8), (i % 2) * 30);
    const budget = 5 + ((i * 7) % 60);
    sessions.push({
      id: sIds.uuid(), title: `${sessionKinds[i % sessionKinds.length]} — ${p.company_name} (${p.full_name})`, platform: i % 3 === 0 ? "zoom" : "google_meet", source: "bot",
      status: "ready", startedAt: start, endedAt: plusMinutes(start, 45),
      prospectId: p.id, participantCount: 2 + (i % 3),
      summary: {
        overview: `${p.full_name} (${p.title}, ${p.company_name}) discussed rollout scope and timing.`,
        decisions: [`Budget ceiling agreed at EUR ${budget},000`, `Pilot team of ${3 + (i % 9)} users`],
        nextSteps: [`Send proposal by ${addDays(day, 5)}`, "Loop in procurement"],
      },
    });
  }
  sessions.sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1));

  // ── Cal.com meetings and free slots ────────────────────────────────────
  const mRng = root.fork("cal");
  const mIds = idFor("cal");
  const calMeetings: CalMeeting[] = [];
  const usedMeetingProspects = new Set<string>();
  for (let i = 0; i < 16; i++) {
    let p = prospects[(i * 17 + 8) % 244];
    while (usedMeetingProspects.has(p.id)) p = prospects[(prospects.indexOf(p) + 1) % 244];
    usedMeetingProspects.add(p.id);
    const day = i < 11 ? safeDayAhead(mRng, 2, 27, true) : safeDayBack(mRng, 2, 27);
    const start = at(day, 9 + (i % 7), (i % 2) * 30);
    calMeetings.push({
      id: mIds.uuid(), title: `Intro call with ${p.full_name}`, start_time: start, end_time: plusMinutes(start, 30),
      status: i < 11 ? (i % 5 === 4 ? "pending" : "scheduled") : i % 2 === 0 ? "completed" : "no_show", attendee_name: p.full_name, attendee_email: p.email,
      attendee_time_zone: "Europe/Paris", prospect_id: p.id, campaign_id: null, cancellation_reason: null,
    });
  }
  calMeetings.sort((a, b) => (a.start_time < b.start_time ? -1 : 1));
  const slots: string[] = [];
  for (let d = 1; d <= 14; d++) {
    const day = addDays(TODAY, d);
    const dow = new Date(`${day}T00:00:00Z`).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    for (const [h, m] of [[9, 0], [10, 30], [13, 0], [14, 30], [16, 0]] as const) {
      const slot = at(day, h, m);
      if ((d * 5 + h) % 4 === 0) continue;
      if (!calMeetings.some((x) => x.start_time === slot)) slots.push(slot);
    }
  }

  // ── booking pages ──────────────────────────────────────────────────────
  const blIds = idFor("links");
  const meetingLinks: MeetingLink[] = [["Discovery call", 30, "en"], ["Product demo", 45, "en"], ["Rendez-vous partenaires", 30, "fr"]].map(([title, duration, locale], i) => ({
    id: blIds.uuid(), title: String(title), slug: slug(String(title)), description: `Book a ${String(title).toLowerCase()} with the Halden Outreach team.`, duration_minutes: Number(duration),
    locale: String(locale), is_active: i !== 2, booking_url: `https://app.max-benchmark.example/book/${slug(String(title))}`, time_zone: "Europe/Paris",
    created_at: at(addDays(TODAY, -90 + i * 10), 9), updated_at: at(addDays(TODAY, -90 + i * 10), 9),
  }));
  const submissions: Submission[] = [];
  meetingLinks.forEach((link, li) => {
    for (let i = 0; i < 4 + li * 3; i++) {
      const p = prospects[(li * 31 + i * 7) % 244];
      submissions.push({ id: blIds.uuid(), meeting_link_id: link.id, status: ["booked", "qualified", "partial", "disqualified"][(i + li) % 4], name: p.full_name, phone: `+33 1 55 ${10 + i} ${20 + li} ${30 + i}`, email: p.email, prospect_id: p.id, created_at: at(safeDayBack(mRng, 2, 40), 15) });
    }
  });

  // ── conversations ──────────────────────────────────────────────────────
  const chRng = root.fork("chats");
  const chIds = idFor("chats");
  const chats: Chat[] = [];
  const messages: Message[] = [];
  const inbound = ["Thanks, can you send pricing for 40 seats?", "We are reviewing vendors next month, please check back then.", "Not a priority this quarter.", "Yes, happy to talk. Does Thursday work?", "Please send the security documentation first.", "Who else in logistics uses this?", "Can you share a reference customer in Germany?", "We already signed with another provider."];
  for (let i = 0; i < 46; i++) {
    const p = prospects[(i * 5 + 2) % 244];
    const channel: Chat["channel"] = i % 3 === 0 ? "linkedin" : "email";
    const account = accounts.find((a) => a.type === channel) as Account;
    const day = safeDayBack(chRng, 2, 60);
    const chat: Chat = { id: chIds.uuid(), channel, prospect_id: p.id, account_id: account.id, subject: channel === "email" ? `Re: ${p.company_name} x Halden Outreach` : null, archived: i % 15 === 14, unread_count: i % 4 === 0 ? 1 : 0, reply_label: null, last_message_at: at(day, 11 + (i % 6), 5 + (i % 50)) };
    chats.push(chat);
    messages.push({ id: chIds.uuid(), chat_id: chat.id, direction: "out", text: `Hi ${p.first_name}, I thought ${p.company_name} might be interested in how we shorten outbound cycles.`, sent_at: at(addDays(day, -2), 9), status: "sent" });
    messages.push({ id: chIds.uuid(), chat_id: chat.id, direction: "in", text: inbound[(i * 3 + chRng.int(0, 1)) % inbound.length], sent_at: chat.last_message_at, status: "received" });
  }
  chats.sort((a, b) => (a.last_message_at < b.last_message_at ? 1 : -1));
  const inboxDrafts: InboxDraft[] = chats.slice(0, 6).map((chat, i) => ({
    id: chIds.uuid(), chat_id: chat.id, prospect_id: chat.prospect_id, status: i === 5 ? "approved" : "draft", intent: ["pricing_request", "timing_objection", "meeting_request"][i % 3],
    sentiment: ["positive", "neutral"][i % 2], confidence: 0.6 + i * 0.05, reply_body: `Thanks for getting back to us. Here is what I suggest as a next step (${i + 1}).`, created_at: at(addDays(TODAY, -2 - i), 12),
  }));

  // ── LinkedIn ───────────────────────────────────────────────────────────
  const liRng = root.fork("linkedin");
  const profiles: LinkedinProfile[] = prospects.map((p, i) => ({
    provider_id: `ACoAA${liRng.uuid().replace(/-/g, "").slice(0, 18)}`, public_identifier: p.linkedin_slug, first_name: p.first_name, last_name: p.last_name,
    headline: `${p.title} at ${p.company_name}`, company: p.company_name ?? "", location: `${p.city}, ${p.country}`, prospect_id: p.id, connection: i % 6 === 0,
  }));
  const invitations: Invitation[] = [3, 19, 41, 77].map((pi, i) => ({ id: liRng.uuid(), provider_id: profiles[pi].provider_id, name: prospects[pi].full_name, message: null, sent_at: at(addDays(TODAY, -3 - i * 2), 10), status: "pending" }));

  // ── long tail ──────────────────────────────────────────────────────────
  const xIds = idFor("misc");
  const warmups: Warmup[] = [["outreach1@halden-mail.example", "active", 92, 0.97, 41], ["outreach2@halden-mail.example", "active", 78, 0.88, 19], ["hello@halden-send.example", "paused", 54, 0.71, 8]].map(([mailbox, status, health, rate, days]) => ({ id: xIds.uuid(), mailbox: String(mailbox), status: String(status), health_score: Number(health), inbox_rate: Number(rate), days_running: Number(days) }));
  const triggers: Trigger[] = [["Funding round announced", "funding", true, 14], ["New VP Sales hired", "job_change", true, 9], ["Competitor mentioned on LinkedIn", "social", false, 3], ["Hiring SDRs", "hiring", true, 21]].map(([name, type, active, n], i) => ({ id: xIds.uuid(), name: String(name), signal_type: String(type), active: Boolean(active), last_run_at: at(addDays(TODAY, -2 - i), 6), signals_count: Number(n) }));
  const proposals: Proposal[] = [["Funding congratulations wave", "pending", 18], ["New sales leaders intro", "pending", 7], ["SDR hiring play", "approved", 25], ["Competitor switch offer", "rejected", 4]].map(([name, status, n], i) => ({ id: xIds.uuid(), trigger_id: triggers[i].id, status: String(status), campaign_name: String(name), rationale: `Signals from "${triggers[i].name}".`, target_count: Number(n), created_at: at(addDays(TODAY, -3 - i), 8) }));
  const icps: Icp[] = [["Mid-market fintech finance leaders", true, ["CFO", "Finance Director"], ["Fintech"], ["France", "Belgium"]], ["DACH engineering leadership", false, ["CTO", "VP Engineering"], ["Software"], ["Germany"]], ["Healthcare operations", false, ["Head of Operations"], ["Healthcare"], ["United Kingdom"]]].map(([name, def, roles, inds, ctrs]) => ({ id: xIds.uuid(), name: String(name), is_default: Boolean(def), status: "active", description: `Target profile: ${String(name)}.`, persona_roles: roles as string[], industries: inds as string[], countries: ctrs as string[] }));
  const automations: Automation[] = [["Route inbound demo requests", "active", "webhook", 312], ["Notify owner on reply", "active", "reply_received", 1480], ["Weekly stale-deal digest", "paused", "schedule", 44], ["Enrich new prospects", "draft", "prospect_created", 0]].map(([name, status, trigger, runs], i) => ({ id: xIds.uuid(), name: String(name), status: String(status), trigger: String(trigger), run_count: Number(runs), last_run_at: Number(runs) > 0 ? at(addDays(TODAY, -2 - i), 5) : null }));
  const webhooks: Webhook[] = [["Website demo form", true, 186], ["Partner referral intake", true, 23]].map(([name, active, n]) => ({ id: xIds.uuid(), name: String(name), endpoint_url: `https://hooks.max-benchmark.example/in/${slug(String(name))}`, is_active: Boolean(active), received_count: Number(n) }));
  const deliveries: Delivery[] = [];
  webhooks.forEach((w, wi) => {
    for (let i = 0; i < 12 + wi * 6; i++) {
      const status = i % 6 === 2 ? "failed" : i % 5 === 3 ? "unmatched" : "accepted";
      deliveries.push({ id: xIds.uuid(), webhook_id: w.id, status, received_at: at(addDays(TODAY, -2 - i), 13, i), prospect_id: status === "accepted" ? prospects[(wi * 50 + i) % 244].id : null, error: status === "failed" ? "missing email field" : null });
    }
  });
  const agentDrafts: AgentDraft[] = [["teams_send_nudge", "Send nudge: stalled negotiation", "pending"], ["prospect_csv_export", "Export Q4 replied prospects", "pending"], ["crm_upsert_contact", "Sync new champion to CRM", "approved"], ["teams_send_nudge", "Send nudge: unanswered pricing request", "pending"], ["notion_publish_weekly_brief", "Publish weekly brief", "rejected"], ["prospect_csv_export", "Export churn watchlist", "executed"]].map(([type, title, state], i) => ({ id: xIds.uuid(), action_type: String(type), title: String(title), summary: `${String(title)}.`, state: String(state), payload: { index: i }, created_at: at(addDays(TODAY, -2 - i), 9) }));
  const views: SavedView[] = [["deals", "Closing this quarter"], ["deals", "My open deals"], ["deals", "Stalled over 30 days"], ["prospects", "Replied, no meeting"], ["prospects", "French C-levels"], ["campaigns", "Active email campaigns"]].map(([object, name], i) => ({ id: xIds.uuid(), object_key: String(object), name: String(name), visibility: "workspace", is_default: false, position: i, config: {} }));
  const desktopItems: DesktopItem[] = [{ id: xIds.uuid(), type: "note", text: "Ask finance about the 2027 pricing grid", color: "yellow", folder_id: "root" }, { id: xIds.uuid(), type: "note", text: "Webinar recap due Friday", color: "pink", folder_id: "root" }, { id: xIds.uuid(), type: "note", text: "Renew the Lyon venue booking", color: "green", folder_id: "root" }, { id: xIds.uuid(), type: "shortcut", name: "Deals board", href: "/deals", folder_id: "root" }, { id: xIds.uuid(), type: "folder", name: "Playbooks", color: "blue", folder_id: "root" }];
  const crew: CrewEntry[] = [
    { id: members[0].user_id, kind: "person", name: members[0].name, status: "online", activity: "Reviewing deals" },
    { id: members[1].user_id, kind: "person", name: members[1].name, status: "online", activity: "In the inbox" },
    { id: members[2].user_id, kind: "person", name: members[2].name, status: "away", activity: null },
    { id: members[3].user_id, kind: "person", name: members[3].name, status: "offline", activity: null },
    { id: members[4].user_id, kind: "person", name: members[4].name, status: "offline", activity: null },
    { id: xIds.uuid(), kind: "max", name: "Max", status: "ready", activity: null },
    { id: xIds.uuid(), kind: "digital_worker", name: "Inbox triage worker", status: "working", activity: "Sorting replies" },
  ];
  const research = [
    { topic: "fintech", answer: "Benchmark research note: European fintech funding reached EUR 4.2 billion in the third quarter of 2026, led by payments infrastructure.", fact: "4.2" },
    { topic: "logistics", answer: "Benchmark research note: 61% of European logistics firms plan to automate dispatch by 2028 according to the invented Ostrea Freight Survey.", fact: "61" },
    { topic: "healthcare", answer: "Benchmark research note: hospital procurement cycles in the United Kingdom average 9 months for software purchases.", fact: "9" },
  ];
  const emailChecks: Record<string, string> = {};
  prospects.slice(0, 244).forEach((p, i) => { emailChecks[p.email] = ["valid", "valid", "catch_all", "invalid", "risky"][i % 5]; });

  // ── hiring monitors and record timelines (their own id stream) ─────────
  const hIds = idFor("hiring-activities");
  const hiringMonitors: HiringMonitor[] = [[3, "active", 6], [11, "active", 2], [19, "paused", 4], [27, "active", 9], [35, "archived", 0]].map(([oi, status, roles]) => ({
    id: hIds.uuid(), name: `${organizations[Number(oi)].name} hiring watch`, company: organizations[Number(oi)].name, intent: "Sales and revenue roles", interval_seconds: 86400, status: String(status), open_roles: Number(roles),
  }));
  const activities: Activity[] = [];
  const subjects = ["Intro call", "Pricing follow-up", "Voicemail", "Champion check-in", "Procurement question"];
  for (let i = 0; i < 90; i++) {
    const p = prospects[(i * 4 + 1) % 244];
    const type = i % 3 === 0 ? "call" : "note";
    activities.push({ id: hIds.uuid(), type, subject: subjects[i % subjects.length], body: `${subjects[i % subjects.length]} with ${p.full_name}.`, occurred_at: at(addDays(TODAY, -(3 + (i * 5) % 90)), 10 + (i % 7)), actor_type: "user", is_pinned: false, prospect_id: p.id, organization_id: p.organization_id, deal_id: null });
  }

  return {
    seed,
    now: NOW,
    today: TODAY,
    seq: 0,
    info: { workspace_id: xIds.uuid(), workspace_name: "Halden Outreach", auth_method: "api_key", scopes: ["*"] },
    profile: {
      company_name: "Halden Outreach", company_website_url: "https://halden-outreach.example", company_description: "Halden Outreach sells outbound automation to mid-market B2B teams.",
      industry: "Software", company_size: "11-50", main_products_services: "Outbound sequencing, inbox triage, deal pipeline.", key_customer_pain_points: "Slow outbound cycles and scattered follow-up.",
    },
    members, organizations, prospects, lists, campaigns, enrollments, daily, dealPipelines, deals, dealEvents, funnels, tasks, sessions,
    meetingNotes: [], calMeetings, slots, meetingLinks, submissions, chats, messages, inboxDrafts,
    autopilot: { enabled: true, mode: "draft_all", daily_cap: 40 },
    accounts, warmups, triggers, proposals, icps, automations, webhooks, deliveries, agentDrafts, views, desktopItems, crew,
    wallet: { wallet_balance: 18450, owner_balance: 2300, spendable: 20750 },
    enrichment: { cap: 500, used_today: 137 },
    jobs: [],
    external,
    linkedin: {
      own: { provider_id: "ACoAAOwnBenchmarkProfile01", public_identifier: "aurele-fontvieille", first_name: "Aurele", last_name: "Fontvieille", headline: "Founder at Halden Outreach", company: "Halden Outreach", location: "Paris, France", prospect_id: null, connection: false, connections_count: 7300 },
      profiles, connectionsTotal: 7300, invitations, sentMessages: [], inmail: { premium: 12, recruiter: 0, sales_navigator: 35 },
    },
    sentEmails: [],
    research,
    emailChecks,
    campaignIdeas: [{ title: "Budget season check-in", description: "Reach finance leaders before 2027 budgets close." }, { title: "Peer benchmark teaser", description: "Share an anonymised benchmark of outbound cycle times." }, { title: "Webinar replay nudge", description: "Offer the replay and a 15-minute follow-up." }],
    ownDomains: ["halden-outreach.example", "halden-mail.example"],
    hiringMonitors, memoryNotes: [], activities,
    customFields: [{ id: xIds.uuid(), key: "renewal_month", label: "Renewal month", entity: "deal", type: "text" }, { id: xIds.uuid(), key: "champion", label: "Champion", entity: "organization", type: "text" }],
  };
}

let cached: { seed: number; json: string } | null = null;

/** A fresh, independent copy of the fixture workspace for one task. */
export function freshWorkspace(seed: number = DEFAULT_SEED): Workspace {
  if (!cached || cached.seed !== seed) cached = { seed, json: JSON.stringify(buildWorkspace(seed)) };
  return JSON.parse(cached.json) as Workspace;
}
