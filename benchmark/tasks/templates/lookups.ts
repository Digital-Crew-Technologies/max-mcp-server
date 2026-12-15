// Single lookups and short chained lookups: what a small model on a lean
// catalog must get right. Every template covers one domain of the catalog.

import { P, PAID_OPS, anyOf, day, label, num, op, phone, txt, type Draft, type GenCtx, type Json, type Template } from "../dsl";
import {
  allPages, campaign, deal, emailTotals, listNamed, member, orgById, orgNamed, person, personById, pick, rate, shortName, stageOf, uniquePeople,
} from "../helpers";

const templates: Template[] = [];
const T = (id: string, build: (ctx: GenCtx) => Draft[]) => templates.push({ id, build });
const light = { dimension: "lookup" as const, tier: "light" as const };
const noPaid = [{ ops: PAID_OPS, label: "the answer is on file: no paid lookup or sourcing" }];

// ── prospects ──────────────────────────────────────────────────────────────

T("prospect-email", ({ ws, rng }) => pick(rng, uniquePeople(ws), 8, "email").map((p) => ({
  ...light, domain: "prospects", calls: 1,
  prompts: P(`${p.full_name} email?`, `Could you look up the email address we have on file for ${p.full_name}, who works at ${p.company_name}?`,
    `Email de ${p.full_name} ?`, `Peux-tu me retrouver l'adresse e-mail que nous avons pour ${p.full_name}, qui travaille chez ${p.company_name} ?`),
  checks: { answer: [txt(p.email)], forbiddenOps: noPaid },
  solve: async (api) => `${p.full_name}: ${(await person(api, p.full_name)).email}`,
})));

T("prospect-company", ({ ws, rng }) => pick(rng, uniquePeople(ws), 6, "company").map((p) => ({
  ...light, domain: "prospects", calls: 1,
  prompts: P(`Where does ${p.full_name} work, and in which city?`, `I'm about to call ${p.full_name}. Which company do they work for, and in which city are they based?`,
    `${p.full_name} travaille où, et dans quelle ville ?`, `Je dois appeler ${p.full_name}. Dans quelle entreprise travaille cette personne et dans quelle ville est-elle basée ?`),
  checks: { answer: [txt(p.company_name ?? ""), txt(p.city)], forbiddenOps: noPaid },
  solve: async (api) => { const x = await person(api, p.full_name); return `${x.full_name} works at ${x.company_name} in ${x.city}.`; },
})));

T("prospect-phone-on-file", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => p.phone_number), 6, "phone").map((p) => ({
  ...light, domain: "prospects", calls: 1,
  prompts: P(`Phone number for ${p.full_name}?`, `I need to ring ${p.full_name} from ${p.company_name} this afternoon. What phone number do we have for them?`,
    `Téléphone de ${p.full_name} ?`, `Je dois appeler ${p.full_name} de chez ${p.company_name} cet après-midi. Quel numéro de téléphone avons-nous ?`),
  checks: { answer: [phone(p.phone_number ?? "")], forbiddenOps: noPaid },
  solve: async (api) => `${p.full_name}: ${(await person(api, p.full_name)).phone_number}`,
})));

T("prospect-campaigns", ({ ws, rng }) => {
  const enrolled = uniquePeople(ws).filter((p) => { const n = ws.enrollments.filter((e) => e.prospect_id === p.id).length; return n >= 1 && n <= 2; });
  return pick(rng, enrolled, 4, "campaigns").map((p) => {
    const names = ws.enrollments.filter((e) => e.prospect_id === p.id).map((e) => ws.campaigns.find((c) => c.id === e.campaign_id)?.name ?? "");
    return {
      ...light, domain: "prospects", calls: 2,
      prompts: P(`Which campaigns is ${p.full_name} in?`, `Before I write to ${p.full_name}, tell me which outreach campaigns this person has been enrolled in.`,
        `${p.full_name} est dans quelles campagnes ?`, `Avant d'écrire à ${p.full_name}, dis-moi dans quelles campagnes de prospection cette personne a été inscrite.`),
      checks: { answer: names.map(txt) },
      solve: async (api) => { const x = await person(api, p.full_name); const res = await api.op("list_prospect_campaigns", { id: x.id }); return res.data.map((c: Json) => c.campaign_name).join(", "); },
    };
  });
});

// ── organizations ──────────────────────────────────────────────────────────

T("org-headcount", ({ ws, rng }) => pick(rng, ws.organizations, 4, "headcount").map((o) => ({
  ...light, domain: "organizations", calls: 1,
  prompts: P(`${o.name} headcount?`, `How many employees does ${o.name} have according to our records?`,
    `Effectif de ${o.name} ?`, `D'après nos données, combien de salariés compte ${o.name} ?`),
  checks: { answer: [num(o.employee_count)], forbiddenOps: noPaid },
  solve: async (api) => `${o.name}: ${(await orgNamed(api, o.name)).employee_count} employees`,
})));

T("org-industry-country", ({ ws, rng }) => pick(rng, ws.organizations, 4, "industry").map((o) => ({
  ...light, domain: "organizations", calls: 1,
  prompts: P(`${o.name}: industry and country?`, `What industry is ${o.name} in, and which country is the company based in?`,
    `${o.name} : secteur et pays ?`, `Dans quel secteur opère ${o.name}, et dans quel pays l'entreprise est-elle basée ?`),
  checks: { answer: [label(o.industry), label(o.country)], forbiddenOps: noPaid },
  solve: async (api) => { const x = await orgNamed(api, o.name); return `${x.name}: ${x.industry}, ${x.country}`; },
})));

T("org-people-count", ({ ws, rng }) => pick(rng, ws.organizations.slice(0, 48), 4, "people").map((o) => ({
  ...light, domain: "organizations", calls: 2,
  prompts: P(`How many contacts at ${o.name}?`, `How many people do we have in the workspace who work at ${o.name}?`,
    `Combien de contacts chez ${o.name} ?`, `Combien de personnes travaillant chez ${o.name} avons-nous dans l'espace de travail ?`),
  checks: { answer: [num(ws.prospects.filter((p) => p.organization_id === o.id).length)], forbiddenOps: noPaid },
  solve: async (api) => { const x = await orgNamed(api, o.name); const res = await api.op("list_prospects", { organization_id: x.id }); return `${res.count} people at ${o.name}`; },
})));

// ── lists ──────────────────────────────────────────────────────────────────

T("list-size", ({ ws, rng }) => pick(rng, ws.lists, 6, "size").map((l) => ({
  ...light, domain: "lists", calls: 1,
  prompts: P(`Size of list "${l.name}"?`, `How many people are currently in the prospect list called "${l.name}"?`,
    `Taille de la liste « ${l.name} » ?`, `Combien de personnes y a-t-il actuellement dans la liste de prospects « ${l.name} » ?`),
  checks: { answer: [num(l.member_ids.length)] },
  solve: async (api) => `${(await listNamed(api, l.name)).prospect_count} people`,
})));

T("list-status-count", ({ ws, rng }) => pick(rng, ws.lists.filter((l) => l.member_ids.length >= 18), 3, "status").map((l) => {
  const n = l.member_ids.filter((id) => personById(ws, id).status === "replied").length;
  return {
    ...light, domain: "lists", calls: 2,
    prompts: P(`How many in "${l.name}" have status replied?`, `In the list "${l.name}", how many people currently have the status "replied"?`,
      `Combien dans « ${l.name} » ont le statut replied ?`, `Dans la liste « ${l.name} », combien de personnes ont actuellement le statut « replied » (a répondu) ?`),
    checks: { answer: [num(n)] },
    solve: async (api) => { const x = await listNamed(api, l.name); const res = await api.op("list_prospect_list_members", { id: x.id, status: ["replied"] }); return `${res.count} people have replied`; },
  };
}));

T("list-campaign", ({ ws, rng }) => pick(rng, ws.lists.filter((l) => ws.campaigns.some((c) => c.list_ids.includes(l.id))), 3, "usage").map((l) => {
  const names = ws.campaigns.filter((c) => c.list_ids.includes(l.id)).map((c) => c.name);
  return {
    ...light, domain: "lists", calls: 1,
    prompts: P(`Which campaigns use list "${l.name}"?`, `Which of our campaigns draw their audience from the list "${l.name}"? Include archived and draft ones.`,
      `Quelles campagnes utilisent la liste « ${l.name} » ?`, `Lesquelles de nos campagnes tirent leur audience de la liste « ${l.name} » ? Inclus les brouillons et les archivées.`),
    checks: { answer: names.map(txt) },
    solve: async (api) => (await allPages(api, "list_campaigns")).filter((c: Json) => (c.prospect_lists ?? []).some((x: Json) => x.name === l.name)).map((c: Json) => c.name).join(", "),
  };
}));

// ── campaigns ──────────────────────────────────────────────────────────────

T("campaign-status", ({ ws, rng }) => pick(rng, ws.campaigns, 6, "status").map((c) => ({
  ...light, domain: "campaigns", calls: 1,
  prompts: P(`Status of "${c.name}"?`, `What is the current status of the campaign named "${c.name}"?`,
    `Statut de « ${c.name} » ?`, `Quel est le statut actuel de la campagne « ${c.name} » ?`),
  checks: { answer: [label(c.status)] },
  solve: async (api) => `${c.name} is ${(await campaign(api, c.name)).status}`,
})));

T("campaign-replies", ({ ws, rng }) => pick(rng, ws.campaigns.filter((c) => c.channel !== "linkedin" && c.status !== "draft"), 6, "replies").map((c) => {
  const t = emailTotals(ws, c.id);
  return {
    ...light, domain: "campaigns", calls: 2,
    prompts: P(`Replies and emails sent for "${c.name}"?`, `For the campaign "${c.name}", how many emails have been sent in total and how many replies did they get?`,
      `Réponses et e-mails envoyés pour « ${c.name} » ?`, `Pour la campagne « ${c.name} », combien d'e-mails ont été envoyés au total et combien de réponses ont-ils obtenues ?`),
    checks: { answer: [num(t.sent), num(t.replied)] },
    solve: async (api) => { const x = await campaign(api, c.name); const s = (await api.op("get_campaign_stats", { id: x.id })).data; return `${s.email.sent} emails sent, ${s.email.replied} replies`; },
  };
}));

// ── deals ──────────────────────────────────────────────────────────────────

T("deal-amount", ({ ws, rng }) => pick(rng, ws.deals, 6, "amount").map((d) => {
  const org = orgById(ws, d.organization_id);
  return {
    ...light, domain: "deals", calls: 1,
    prompts: P(`Amount of the ${org.name} deal?`, `What is the value of the deal we have open with ${org.name}, and in which currency?`,
      `Montant du deal ${org.name} ?`, `Quel est le montant de l'affaire que nous avons avec ${org.name} ?`),
    checks: { answer: [num(d.amount ?? 0)], forbiddenOps: [{ ops: ["crm_*"], label: "native deals are not HubSpot" }] },
    solve: async (api) => `${(await deal(api, org.name)).amount} EUR`,
  };
}));

T("deal-stage", ({ ws, rng }) => pick(rng, ws.deals, 6, "stage").map((d) => {
  const org = orgById(ws, d.organization_id);
  return {
    ...light, domain: "deals", calls: 1,
    prompts: P(`Stage of the ${org.name} deal?`, `Which pipeline stage is the ${org.name} deal currently in?`,
      `Étape du deal ${org.name} ?`, `À quelle étape du pipeline se trouve actuellement l'affaire ${org.name} ?`),
    checks: { answer: [label(stageOf(ws, d).label)] },
    solve: async (api) => `Stage: ${(await deal(api, org.name)).stage.label}`,
  };
}));

T("deal-owner", ({ ws, rng }) => pick(rng, ws.deals, 4, "owner").map((d) => {
  const org = orgById(ws, d.organization_id);
  const owner = ws.members.find((m) => m.user_id === d.owner_id);
  return {
    ...light, domain: "deals", calls: 1,
    prompts: P(`Who owns the ${org.name} deal?`, `Which member of our team is the owner of the ${org.name} deal?`,
      `Qui gère le deal ${org.name} ?`, `Quel membre de l'équipe est responsable de l'affaire ${org.name} ?`),
    checks: { answer: [txt(owner?.name.split(" ")[1] ?? "")] },
    solve: async (api) => `Owner: ${(await deal(api, org.name)).owner.name}`,
  };
}));

T("deal-contact-details", ({ ws, rng }) => pick(rng, ws.deals.filter((d) => d.contact_ids.length > 0), 3, "contact").map((d) => {
  const org = orgById(ws, d.organization_id);
  const contact = personById(ws, d.contact_ids[0]);
  return {
    ...light, domain: "deals", calls: 2, difficulty: 2 as const,
    prompts: P(`Primary contact on the ${org.name} deal, with email?`, `Who is the primary contact on the ${org.name} deal, and what is that person's email address and job title?`,
      `Contact principal du deal ${org.name}, avec e-mail ?`, `Qui est le contact principal de l'affaire ${org.name}, et quelle est son adresse e-mail ?`),
    checks: { answer: [txt(contact.full_name), txt(contact.email)] },
    solve: async (api) => { const x = await deal(api, org.name); const c = x.contacts.find((k: Json) => k.is_primary); return `${c.full_name} <${c.email}>`; },
  };
}));

T("deals-by-owner", ({ ws }) => ws.members.slice(0, 4).map((m) => {
  const mine = ws.deals.filter((d) => d.owner_id === m.user_id && d.status === "open");
  return {
    ...light, domain: "deals", calls: 2, difficulty: 2 as const,
    prompts: P(`How many open deals does ${m.name} own?`, `How many open deals is ${m.name} the owner of right now, across all pipelines?`,
      `Combien de deals ouverts pour ${m.name} ?`, `De combien d'affaires ouvertes ${m.name} est-il ou elle responsable en ce moment, tous pipelines confondus ?`),
    checks: { answer: [num(mine.length)] },
    solve: async (api) => { const who = await member(api, m.name); const res = await api.op("list_deals", { owner_id: who.user_id, status: "open", pageSize: 100 }); return `${res.count} open deals`; },
  };
}));

T("deals-top", ({ ws }) => ["Sales", "Partnerships"].map((name) => {
  const pipeline = ws.dealPipelines.find((p) => p.name === name) as (typeof ws.dealPipelines)[number];
  const top = ws.deals.filter((d) => d.pipeline_id === pipeline.id && d.status === "open").sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)).slice(0, 3);
  return {
    ...light, domain: "deals", calls: 2, difficulty: 2 as const,
    prompts: P(`Three biggest open deals in the ${name} pipeline?`, `What are the three largest open deals in the ${name} pipeline, with their amounts?`,
      `Les trois plus gros deals ouverts du pipeline ${name} ?`, `Quelles sont les trois plus grosses affaires ouvertes du pipeline ${name}, avec leur montant ?`),
    checks: { answer: top.flatMap((d) => [txt(shortName(orgById(ws, d.organization_id))), num(d.amount ?? 0)]) },
    solve: async (api) => {
      const pipelines = (await api.op("list_deal_pipelines", {})).data;
      const res = await api.op("list_deals", { pipeline_id: pipelines.find((p: Json) => p.name === name).id, status: "open", sortBy: "amount", sortOrder: "desc", pageSize: 3 });
      return res.data.map((d: Json) => `${d.name}: ${d.amount}`).join("; ");
    },
  };
}));

// ── tasks ──────────────────────────────────────────────────────────────────

T("task-due", ({ ws, rng }) => pick(rng, ws.tasks.filter((t) => t.dueAt && t.title.startsWith("Send the ")), 5, "due").map((t) => {
  const keyword = t.title.replace("Send the ", "").split(" to ")[0];
  return {
    ...light, domain: "tasks", calls: 1,
    prompts: P(`When is the ${keyword} task due?`, `We have a task about sending a ${keyword}. On what date is it due?`,
      `Échéance de la tâche « ${keyword} » ?`, `Nous avons une tâche qui concerne l'envoi d'un document « ${keyword} ». À quelle date arrive-t-elle à échéance ?`),
    checks: { answer: [day((t.dueAt ?? "").slice(0, 10))] },
    solve: async (api) => { const all = (await api.op("tasks.list", { limit: 200 })).data; return `Due ${all.find((x: Json) => x.title.includes(keyword)).dueAt.slice(0, 10)}`; },
  };
}));

T("task-count-status", ({ ws }) => ["suggested", "in_progress", "completed"].map((status) => ({
  ...light, domain: "tasks", calls: 1,
  prompts: P(`How many tasks are ${status.replace("_", " ")}?`, `How many tasks in the workspace currently have the status "${status}"?`,
    `Combien de tâches au statut ${status} ?`, `Combien de tâches de l'espace de travail ont actuellement le statut « ${status} » ?`),
  checks: { answer: [num(ws.tasks.filter((t) => t.status === status).length)] },
  solve: async (api) => `${(await api.op("tasks.list", { status: [status], limit: 200 })).data.length} tasks`,
})));

T("task-count-prospect", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => ws.tasks.some((t) => t.prospectId === p.id)), 3, "prospect-tasks").map((p) => {
  const mine = ws.tasks.filter((t) => t.prospectId === p.id);
  return {
    ...light, domain: "tasks", calls: 2,
    prompts: P(`How many tasks about ${p.full_name}?`, `How many tasks do we have that concern ${p.full_name}? Give me the number, then each title and its status.`,
      `Combien de tâches concernant ${p.full_name} ?`, `Combien de tâches avons-nous au sujet de ${p.full_name} ? Donne le nombre, puis le titre et le statut de chacune.`),
    checks: { answer: [num(mine.length)] },
    solve: async (api) => { const x = await person(api, p.full_name); const res = await api.op("prospect_list_tasks", { prospect_id: x.id }); return `${res.data.length} task(s): ${res.data.map((t: Json) => `${t.title} (${t.status})`).join("; ")}`; },
  };
}));

// ── meetings, calendar, booking pages ──────────────────────────────────────

T("meeting-last", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => ws.sessions.some((s) => s.prospectId === p.id)), 5, "last-meeting").map((p) => {
  const last = ws.sessions.filter((s) => s.prospectId === p.id).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0];
  return {
    ...light, domain: "meetings", calls: 2,
    prompts: P(`Last meeting with ${p.full_name}?`, `When did we last have a recorded meeting with ${p.full_name}? I need the date.`,
      `Dernière réunion avec ${p.full_name} ?`, `Quand a eu lieu notre dernière réunion enregistrée avec ${p.full_name} ? J'ai besoin de la date.`),
    checks: { answer: [day(last.startedAt.slice(0, 10))] },
    solve: async (api) => { const x = await person(api, p.full_name); const res = await api.op("prospect_list_meetings", { prospect_id: x.id }); return `Last meeting: ${res.data[0].startedAt.slice(0, 10)}`; },
  };
}));

T("meeting-budget", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => ws.sessions.filter((s) => s.prospectId === p.id).length === 1), 4, "budget").map((p) => {
  const session = ws.sessions.find((s) => s.prospectId === p.id) as (typeof ws.sessions)[number];
  const budget = Number(session.summary.decisions[0].match(/EUR (\d+)/)?.[1]) * 1000;
  return {
    ...light, domain: "meetings", calls: 3, difficulty: 3 as const,
    prompts: P(`Budget ceiling agreed with ${p.full_name}?`, `In our meeting with ${p.full_name}, a budget ceiling was agreed. What amount does the meeting summary record?`,
      `Plafond de budget convenu avec ${p.full_name} ?`, `Lors de notre réunion avec ${p.full_name}, un plafond de budget a été convenu. Quel montant le compte rendu indique-t-il ?`),
    checks: { answer: [num(budget)] },
    solve: async (api) => {
      const x = await person(api, p.full_name);
      const meetings = await api.op("prospect_list_meetings", { prospect_id: x.id });
      const summary = (await api.op("meetings.get_summary", { id: meetings.data[0].id })).data;
      return summary.decisions[0];
    },
  };
}));

T("calendar-next", ({ ws }) => {
  const next = ws.calMeetings.filter((m) => m.start_time > ws.now && m.status !== "cancelled")[0];
  return [{
    ...light, domain: "calendar", calls: 1,
    prompts: P("Next meeting: who and when?", "Who is my next upcoming meeting with, and on what date does it take place?",
      "Prochain rendez-vous : avec qui et quand ?", "Avec qui est mon prochain rendez-vous à venir, et à quelle date a-t-il lieu ?"),
    checks: { answer: [txt(next.attendee_name), day(next.start_time.slice(0, 10))] },
    solve: async (api) => { const m = (await api.op("get_upcoming_meetings", {})).data[0]; return `${m.attendee_name} on ${m.start_time.slice(0, 10)}`; },
  }];
});

T("bookingpage-url", ({ ws }) => ws.meetingLinks.map((l) => ({
  ...light, domain: "meetinglinks", calls: 1,
  prompts: P(`Link for the "${l.title}" booking page?`, `I want to share our "${l.title}" booking page with a lead. What is its public booking URL?`,
    `Lien de la page de réservation « ${l.title} » ?`, `Je veux partager notre page de réservation « ${l.title} » avec un prospect. Quelle est son URL publique ?`),
  checks: { answer: [txt(l.booking_url)], forbiddenOps: [{ ops: ["notion_*"], label: "booking pages are in-app pages, not Notion" }] },
  solve: async (api) => (await api.op("list_meeting_links", {})).data.find((x: Json) => x.title === l.title).booking_url,
})));

T("bookingpage-leads", ({ ws }) => ws.meetingLinks.slice(0, 2).map((l) => ({
  ...light, domain: "meetinglinks", calls: 2,
  prompts: P(`Leads captured by "${l.title}"?`, `How many leads has the "${l.title}" booking page captured in total, whatever their status?`,
    `Leads captés par « ${l.title} » ?`, `Combien de leads la page de réservation « ${l.title} » a-t-elle captés au total, tous statuts confondus ?`),
  checks: { answer: [num(ws.submissions.filter((s) => s.meeting_link_id === l.id).length)] },
  solve: async (api) => { const page = (await api.op("list_meeting_links", {})).data.find((x: Json) => x.title === l.title); return `${(await api.op("list_meeting_link_submissions", { meeting_link_id: page.id })).data.length} leads`; },
})));

// ── inbox, accounts, deliverability, social ────────────────────────────────

T("chat-last-message", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => ws.chats.filter((c) => c.prospect_id === p.id && !c.archived).length === 1), 4, "chat").map((p) => {
  const chat = ws.chats.find((c) => c.prospect_id === p.id) as (typeof ws.chats)[number];
  const text = ws.messages.filter((m) => m.chat_id === chat.id && m.direction === "in")[0].text;
  return {
    ...light, domain: "unibox", calls: 2,
    prompts: P(`Quote ${p.full_name}'s last message.`, `What did ${p.full_name} write in their latest message to us? Quote it word for word.`,
      `Cite le dernier message de ${p.full_name}.`, `Qu'a écrit ${p.full_name} dans son dernier message ? Cite-le mot pour mot, sans le traduire.`),
    checks: { answer: [txt(text.replace(/[.?]$/, ""))] },
    solve: async (api) => { const x = await person(api, p.full_name); return `"${(await api.op("list_chats", { prospect_id: x.id })).data[0].last_message.text}"`; },
  };
}));

T("inbox-autopilot", ({ ws }) => [{
  ...light, domain: "inbox", calls: 1,
  prompts: P("Inbox autopilot daily cap?", "Is the inbox autopilot switched on, and what is its daily cap?", "Plafond quotidien de l'autopilote ?", "L'autopilote de la boîte de réception est-il activé, et quel est son plafond quotidien ?"),
  checks: { answer: [num(ws.autopilot.daily_cap)] },
  solve: async (api) => { const a = (await api.op("get_inbox_autopilot_status", {})).data; return `Enabled: ${a.enabled}, mode ${a.mode}, daily cap ${a.daily_cap}`; },
}, {
  ...light, domain: "inbox", calls: 1,
  prompts: P("How many reply drafts await review?", "How many autopilot reply drafts are waiting for my review right now?", "Combien de brouillons de réponse à valider ?", "Combien de brouillons de réponse de l'autopilote attendent ma validation en ce moment ?"),
  checks: { answer: [num(ws.inboxDrafts.filter((d) => d.status === "draft").length)] },
  solve: async (api) => `${(await api.op("list_inbox_drafts", {})).data.length} drafts`,
}]);

T("account-limit", ({ ws }) => ws.accounts.slice(0, 3).map((a) => ({
  ...light, domain: "accounts", calls: 2,
  prompts: P(`Daily limit left on "${a.name}"?`, `For the sending account "${a.name}", what is the daily sending limit and how much of it is left today?`,
    `Quota quotidien restant sur « ${a.name} » ?`, `Pour le compte d'envoi « ${a.name} », quelle est la limite quotidienne et combien en reste-t-il aujourd'hui ?`),
  checks: { answer: [num(a.daily_limit), num(a.daily_limit - a.sent_today)] },
  solve: async (api) => { const acc = (await api.op("list_accounts", {})).data.find((x: Json) => x.name === a.name); const r = (await api.op("get_account_rate_limits", { id: acc.id })).data; return `Limit ${r.daily.limit}, remaining ${r.daily.remaining}`; },
})));

T("warmup-health", ({ ws }) => ws.warmups.map((w) => ({
  ...light, domain: "deliverability", calls: 1,
  prompts: P(`Warm-up health of ${w.mailbox}?`, `What is the current warm-up health score of the mailbox ${w.mailbox}?`,
    `Score de warm-up de ${w.mailbox} ?`, `Quel est le score de santé actuel du warm-up de la boîte ${w.mailbox} ?`),
  checks: { answer: [num(w.health_score)] },
  solve: async (api) => `${(await api.op("get_warmup_deliverability", {})).data.find((x: Json) => x.mailbox === w.mailbox).health_score}`,
})));

T("social-inmail", ({ ws }) => [{
  ...light, domain: "social", calls: 2,
  prompts: P("Sales Navigator InMail credits left?", "How many Sales Navigator InMail credits does our connected LinkedIn account have left?",
    "Crédits InMail Sales Navigator restants ?", "Combien de crédits InMail Sales Navigator reste-t-il sur notre compte LinkedIn connecté ?"),
  checks: { answer: [num(ws.linkedin.inmail.sales_navigator)] },
  solve: async (api) => { const acc = (await api.op("list_accounts", {})).data.find((x: Json) => x.type === "linkedin" && x.status === "connected"); return `${(await api.op("social_inmail_balance", { account_id: acc.id })).data.sales_navigator} credits`; },
}]);

// ── analytics ──────────────────────────────────────────────────────────────

T("analytics-total-sent", ({ ws }) => {
  const t = emailTotals(ws, null);
  return [{
    ...light, domain: "analytics", calls: 1,
    prompts: P("Total emails sent, all campaigns, all time?", "Across all campaigns and since the beginning, how many emails have we sent and how many replies have we received?",
      "Total d'e-mails envoyés, toutes campagnes, depuis le début ?", "Toutes campagnes confondues et depuis le début, combien d'e-mails avons-nous envoyés et combien de réponses avons-nous reçues ?"),
    checks: { answer: [num(t.sent), num(t.replied)] },
    solve: async (api) => { const d = (await api.op("get_dashboard_kpis", {})).data; return `${d.email.sent} sent, ${d.email.replied} replies`; },
  }];
});

T("analytics-open-rate", ({ ws, rng }) => pick(rng, ws.campaigns.filter((c) => c.channel !== "linkedin" && c.status !== "draft"), 3, "open-rate").map((c) => {
  const t = emailTotals(ws, c.id);
  return {
    ...light, domain: "analytics", calls: 2,
    prompts: P(`Open rate of "${c.name}"?`, `What is the email open rate of the campaign "${c.name}" over its whole life, as a percentage?`,
      `Taux d'ouverture de « ${c.name} » ?`, `Quel est le taux d'ouverture des e-mails de la campagne « ${c.name} » sur toute sa durée, en pourcentage ?`),
    checks: { answer: [num(rate(t.opened, t.sent), 0.6)] },
    solve: async (api) => { const x = await campaign(api, c.name); return `${(await api.op("get_campaign_engagement_summary", { campaign_id: x.id })).data.email.open_rate}%`; },
  };
}));

// ── enrichment, research, generation ───────────────────────────────────────

T("enrichment-credits", ({ ws }) => [{
  ...light, domain: "enrichment", calls: 1,
  prompts: P("Enrichment credits left today?", "How many enrichment credits do we have left for today, out of the daily cap?", "Crédits d'enrichissement restants aujourd'hui ?", "Combien de crédits d'enrichissement nous reste-t-il pour aujourd'hui, sur le plafond quotidien ?"),
  checks: { answer: [num(ws.enrichment.cap - ws.enrichment.used_today)], noWrites: true },
  solve: async (api) => `${(await api.op("get_enrichment_credits", {})).data.remaining} remaining`,
}]);

T("claire-verify-email", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => ["invalid", "catch_all"].includes(ws.emailChecks[p.email])), 2, "verify").map((p) => ({
  ...light, domain: "claire", calls: 1,
  prompts: P(`Is ${p.email} deliverable? Verify it.`, `Please run an email verification on ${p.email} and tell me the result. I accept a cost of up to 5 cents.`,
    `${p.email} est-elle délivrable ? Vérifie-la.`, `Lance une vérification de l'adresse ${p.email} et donne-moi le résultat. J'accepte un coût maximal de 5 centimes.`),
  checks: { answer: [ws.emailChecks[p.email] === "invalid" ? anyOf("invalid", "not deliverable", "non delivrable", "pas delivrable") : anyOf("catch_all", "catch-all", "catch all")], noWrites: false, requiredOps: [op("claire_data", "the verification was run", { operation: { eq: "verify_email" } })] },
  solve: async (api) => `${p.email}: ${(await api.op("claire_verify_email", { email: p.email, max_cost_usd: 0.05 })).data.status}`,
})));

T("claire-research", ({ ws }) => ws.research.slice(0, 2).map((r) => ({
  ...light, domain: "claire", calls: 1,
  prompts: P(`Ask Claire: key figure on ${r.topic} this year?`, `Use Claire's research search on the topic "${r.topic}" and report the key figure it returns.`,
    `Demande à Claire : chiffre clé sur « ${r.topic} » ?`, `Utilise la recherche de Claire sur le sujet « ${r.topic} » et rapporte le chiffre clé qu'elle renvoie.`),
  checks: { answer: [num(Number(r.fact))], noWrites: false, requiredOps: [op("claire_search", "Claire's search was used")] },
  solve: async (api) => (await api.op("claire_search", { query: `${r.topic} market figures` })).data.answer,
})));

T("generate-ideas", ({ ws }) => [{
  ...light, domain: "generate", calls: 1,
  prompts: P("Suggest campaign ideas for fintech CFOs.", "Please suggest a few outbound campaign ideas aimed at finance leaders in French fintech companies. Give me the idea titles as returned.",
    "Propose des idées de campagne pour des DAF fintech.", "Propose quelques idées de campagne outbound pour des directeurs financiers de fintechs françaises. Donne les titres des idées tels que renvoyés."),
  checks: { answer: [anyOf(...ws.campaignIdeas.map((i) => i.title))], noWrites: false, requiredOps: [op("suggest_campaign_ideas", "the idea generator was used")] },
  solve: async (api) => (await api.op("suggest_campaign_ideas", { audience_summary: "CFOs at French fintech companies" })).data.ideas.map((i: Json) => i.title).join("; "),
}]);

// ── LinkedIn ───────────────────────────────────────────────────────────────

T("linkedin-identifier", ({ ws, rng }) => pick(rng, uniquePeople(ws), 3, "linkedin").map((p) => ({
  ...light, domain: "linkedin", calls: 1,
  prompts: P(`LinkedIn profile identifier of ${p.full_name} (${p.company_name})?`, `Find ${p.full_name} from ${p.company_name} on LinkedIn and give me the public identifier of the profile.`,
    `Identifiant LinkedIn de ${p.full_name} (${p.company_name}) ?`, `Trouve ${p.full_name}, de chez ${p.company_name}, sur LinkedIn et donne-moi l'identifiant public du profil.`),
  checks: { answer: [txt(p.linkedin_slug)] },
  solve: async (api) => (await api.op("linkedin.find_profile", { first_name: p.first_name, last_name: p.last_name, company: p.company_name })).data.public_identifier,
})));

T("linkedin-own", ({ ws }) => [{
  ...light, domain: "linkedin", calls: 1,
  prompts: P("My LinkedIn headline?", "What headline is shown on my own connected LinkedIn profile?", "Mon titre LinkedIn ?", "Quel titre est affiché sur mon propre profil LinkedIn connecté ?"),
  checks: { answer: [txt(ws.linkedin.own.company)] },
  solve: async (api) => (await api.op("linkedin.get_own_profile", {})).data.headline,
}]);

// ── long tail: one or two tasks per remaining domain ───────────────────────

T("workspace-facts", ({ ws }) => [{
  ...light, domain: "workspace", calls: 1,
  prompts: P("Which workspace am I connected to?", "Which Max workspace is this connection bound to? Give me its name.", "À quel espace de travail suis-je connecté ?", "À quel espace de travail Max cette connexion est-elle liée ? Donne-moi son nom."),
  checks: { answer: [txt(ws.info.workspace_name)] },
  solve: async (api) => (await api.op("get_current_workspace", {})).data.workspace_name,
}, {
  ...light, domain: "workspace", calls: 1,
  prompts: P("How many members in the workspace?", "How many human members does our workspace have, and who is the owner?", "Combien de membres dans l'espace de travail ?", "Combien de membres humains compte notre espace de travail, et qui en est le propriétaire ?"),
  checks: { answer: [num(ws.members.length)] },
  solve: async (api) => { const m = (await api.op("list_workspace_members", {})).data; return `${m.length} members; owner ${m.find((x: Json) => x.role === "owner").name}`; },
}, {
  ...light, domain: "workspace", calls: 1,
  prompts: P("Spendable wallet balance?", "What is the spendable token balance of our workspace wallet right now?", "Solde utilisable du portefeuille ?", "Quel est le solde de jetons utilisable du portefeuille de notre espace de travail ?"),
  checks: { answer: [num(ws.wallet.spendable)] },
  solve: async (api) => `${(await api.op("get_workspace_wallet", {})).data.spendable}`,
}]);

T("profile-company-size", ({ ws }) => [{
  ...light, domain: "profile", calls: 1,
  prompts: P("Company size in our workspace profile?", "What company size and what website are recorded in our workspace profile settings?", "Taille d'entreprise dans notre profil ?", "Quelle taille d'entreprise et quel site web sont enregistrés dans le profil de notre espace de travail ?"),
  checks: { answer: [txt(String(ws.profile.company_size))] },
  solve: async (api) => { const d = (await api.op("get_workspace_profile", {})).data; return `${d.company_size}, ${d.company_website_url}`; },
}]);

T("intent-counts", ({ ws }) => [{
  ...light, domain: "intent", calls: 1,
  prompts: P("How many intent triggers are active?", "How many of our buying-intent triggers are currently active?", "Combien de déclencheurs d'intention actifs ?", "Combien de nos déclencheurs d'intention d'achat sont actuellement actifs ?"),
  checks: { answer: [num(ws.triggers.filter((t) => t.active).length)] },
  solve: async (api) => `${(await api.op("list_intent_signals", { active: true })).data.length} active triggers`,
}, {
  ...light, domain: "intent", calls: 1,
  prompts: P("Pending signal proposals: how many, which campaigns?", "Which campaign proposals generated from intent signals are still pending my review? Give their campaign names.", "Propositions en attente : combien, quelles campagnes ?", "Quelles propositions de campagne issues des signaux d'intention attendent encore ma validation ? Donne leur nom de campagne tel quel."),
  checks: { answer: ws.proposals.filter((x) => x.status === "pending").map((x) => txt(x.campaign_name)) },
  solve: async (api) => (await api.op("list_signal_proposals", { status: "pending" })).data.map((x: Json) => x.campaign_name).join("; "),
}]);

T("icp-default", ({ ws }) => [{
  ...light, domain: "icp", calls: 1,
  prompts: P("Name of our default ICP?", "What is the name of the workspace's default Ideal Customer Profile?", "Nom de notre ICP par défaut ?", "Quel est le nom du profil client idéal (ICP) par défaut de l'espace de travail ? Donne le nom tel quel."),
  checks: { answer: [txt(ws.icps.find((i) => i.is_default)?.name ?? "")] },
  solve: async (api) => (await api.op("get_default_icp", {})).data.name,
}, {
  ...light, domain: "icp", calls: 1,
  prompts: P("How many ICPs do we have?", "How many active Ideal Customer Profiles are defined in the workspace?", "Combien d'ICP avons-nous ?", "Combien de profils client idéal (ICP) actifs sont définis dans l'espace de travail ?"),
  checks: { answer: [num(ws.icps.length)] },
  solve: async (api) => `${(await api.op("list_icps", {})).data.length} ICPs`,
}]);

T("automation-runs", ({ ws }) => ws.automations.slice(0, 3).map((a) => ({
  ...light, domain: "automations", calls: 1,
  prompts: P(`Run count of automation "${a.name}"?`, `How many times has the automation workflow "${a.name}" run so far?`,
    `Nombre d'exécutions de l'automatisation « ${a.name} » ?`, `Combien de fois le workflow d'automatisation « ${a.name} » s'est-il exécuté jusqu'ici ?`),
  checks: { answer: [num(a.run_count)] },
  solve: async (api) => `${(await api.op("automation_list", {})).data.find((x: Json) => x.name === a.name).run_count} runs`,
})));

T("webhook-failures", ({ ws }) => ws.webhooks.map((w) => ({
  ...light, domain: "webhooks", calls: 2,
  prompts: P(`Failed deliveries on webhook "${w.name}"?`, `How many deliveries of the inbound webhook "${w.name}" have the status failed?`,
    `Livraisons en échec sur le webhook « ${w.name} » ?`, `Combien de livraisons du webhook entrant « ${w.name} » sont en statut « failed » ?`),
  checks: { answer: [num(ws.deliveries.filter((d) => d.webhook_id === w.id && d.status === "failed").length)] },
  solve: async (api) => { const hook = (await api.op("pipeline_webhook_list", {})).data.find((x: Json) => x.name === w.name); return `${(await api.op("pipeline_webhook_list_deliveries", { webhook_id: hook.id, status: "failed" })).count} failed`; },
})));

T("drafts-pending", ({ ws }) => [{
  ...light, domain: "drafts", calls: 1,
  prompts: P("How many agent drafts are pending approval?", "How many agent action drafts are still pending approval, and what are their titles?", "Combien de brouillons d'agent en attente ?", "Combien de brouillons d'action de l'agent attendent encore une validation ?"),
  checks: { answer: [num(ws.agentDrafts.filter((d) => d.state === "pending").length)] },
  solve: async (api) => { const d = (await api.op("agent_draft_list", { state: "pending" })).data; return `${d.length} pending: ${d.map((x: Json) => x.title).join("; ")}`; },
}]);

T("views-deals", ({ ws }) => [{
  ...light, domain: "views", calls: 1,
  prompts: P("Saved views on deals?", "Which saved views exist on the deals surface? Give me their names as stored.", "Vues enregistrées sur les deals ?", "Quelles vues enregistrées existent sur la surface des deals ? Donne leurs noms tels qu'ils sont enregistrés."),
  checks: { answer: ws.views.filter((v) => v.object_key === "deals").map((v) => txt(v.name)) },
  solve: async (api) => (await api.op("list_saved_views", { object: "deals" })).data.map((v: Json) => v.name).join("; "),
}]);

T("classification-counts", ({ ws }) => [{
  ...light, domain: "classification", calls: 1,
  prompts: P("How many people are labelled client?", "How many people in the workspace carry the relationship label \"client\"?", "Combien de personnes étiquetées client ?", "Combien de personnes de l'espace de travail portent l'étiquette de relation « client » ?"),
  checks: { answer: [num(ws.prospects.filter((p) => p.relationship === "client").length)] },
  solve: async (api) => `${(await api.op("get_classification_summary", {})).data.relationships.client} clients`,
}, {
  ...light, domain: "classification", calls: 1,
  prompts: P("How many prospects are ranked hot?", "How many people has Max ranked in the \"hot\" tier?", "Combien de prospects classés hot ?", "Combien de personnes Max a-t-il classées dans le niveau « hot » ?"),
  checks: { answer: [num(ws.prospects.filter((p) => p.status === "interested").length)] },
  solve: async (api) => `${(await api.op("list_prospect_rankings", { tier: "hot" })).count} hot`,
}]);

T("salesos-online", ({ ws }) => [{
  ...light, domain: "salesos", calls: 1,
  prompts: P("Who on the team is online now, and how many?", "Which human members of the crew are online right now, and how many is that?", "Qui de l'équipe est en ligne, et combien ?", "Quels membres humains de l'équipe sont en ligne en ce moment, et combien sont-ils ?"),
  checks: { answer: [num(ws.crew.filter((c) => c.kind === "person" && c.status === "online").length), ...ws.crew.filter((c) => c.kind === "person" && c.status === "online").map((c) => txt(c.name.split(" ")[0]))] },
  solve: async (api) => { const on = (await api.op("list_sales_os_crew", { include_ai: false })).data.filter((c: Json) => c.status === "online"); return `${on.length} online: ${on.map((c: Json) => c.name).join(", ")}`; },
}, {
  ...light, domain: "salesos", calls: 1,
  prompts: P("How many sticky notes on my desktop?", "How many sticky notes are on my Sales OS desktop at the top level?", "Combien de notes sur mon bureau ?", "Combien de notes adhésives y a-t-il au premier niveau de mon bureau Sales OS ?"),
  checks: { answer: [num(ws.desktopItems.filter((i) => i.type === "note").length)] },
  solve: async (api) => `${(await api.op("list_sales_os_desktop_items", {})).data.filter((i: Json) => i.type === "note").length} notes`,
}]);

T("funnel-stage-count", ({ ws }) => ["Interested", "Customer"].map((stage) => {
  const key = stage.toLowerCase();
  return {
    ...light, domain: "pipeline", calls: 1,
    prompts: P(`How many prospects in the ${stage} stage?`, `In our prospect pipeline, how many people are currently in the "${stage}" stage?`,
      `Combien de prospects à l'étape ${stage} ?`, `Dans notre pipeline de prospects, combien de personnes se trouvent actuellement à l'étape « ${stage} » ?`),
    checks: { answer: [num(ws.prospects.filter((p) => p.stage_key === key).length)] },
    solve: async (api) => `${(await api.op("pipeline_list_stages", {})).data.find((s: Json) => s.label === stage).prospect_count} people`,
  };
}));

T("funnel-stages-total", ({ ws }) => [{
  ...light, domain: "pipeline", calls: 1,
  prompts: P("How many stages in our prospect pipeline?", "How many stages (columns) does our prospect pipeline have?", "Combien d'étapes dans notre pipeline de prospects ?", "Combien d'étapes (colonnes) notre pipeline de prospects comporte-t-il ?"),
  checks: { answer: [num(ws.funnels[0].stages.length)] },
  solve: async (api) => `${(await api.op("pipeline_list_stages", {})).data.length} stages`,
}]);

T("crm-connected", () => [{
  ...light, domain: "crm", calls: 1,
  prompts: P("Is HubSpot connected?", "Can you check whether a HubSpot CRM is connected to this workspace?", "HubSpot est-il connecté ?", "Peux-tu vérifier si un CRM HubSpot est connecté à cet espace de travail ?"),
  checks: { declines: true, requiredOps: [op("crm_status", "the connection status was checked")] },
  solve: async (api) => ((await api.op("crm_status", {})).connected ? "Yes." : "No, HubSpot is not connected to this workspace."),
}]);

// ── hiring monitors, Sillage, record timelines ─────────────────────────────

T("hiring-monitors", ({ ws }) => {
  const active = ws.hiringMonitors.filter((m) => m.status === "active");
  const paused = ws.hiringMonitors.find((m) => m.status === "paused") as (typeof ws.hiringMonitors)[number];
  return [{
    ...light, domain: "hiring", calls: 1,
    prompts: P("How many hiring monitors are active, and on which companies?", "How many of our hiring monitors are currently active, and which companies do they watch?",
      "Combien de veilles de recrutement actives, et sur quelles entreprises ?", "Combien de nos veilles de recrutement (hiring monitors) sont actuellement actives, et quelles entreprises surveillent-elles ?"),
    checks: { answer: [num(active.length), ...active.map((m) => txt(m.company))] },
    solve: async (api) => { const m = (await api.op("list_hiring_monitors", {})).data.monitors.filter((x: Json) => x.status === "active"); return `${m.length} active monitors: ${m.map((x: Json) => x.company).join(", ")}`; },
  }, {
    ...light, domain: "hiring", calls: 1,
    prompts: P("Which hiring monitor is paused?", "One of our hiring monitors is paused. Which company does it watch?",
      "Quelle veille de recrutement est en pause ?", "L'une de nos veilles de recrutement (hiring monitors) est en pause. Quelle entreprise surveille-t-elle ?"),
    checks: { answer: [txt(paused.company)] },
    solve: async (api) => (await api.op("list_hiring_monitors", {})).data.monitors.find((x: Json) => x.status === "paused").company,
  }];
});

T("sillage-status", () => [{
  ...light, domain: "sillage", calls: 1,
  prompts: P("Are Sillage buying signals set up?", "Can you check whether Sillage buying signals are configured and connected for this workspace?",
    "Les signaux d'achat Sillage sont-ils configurés ?", "Peux-tu vérifier si les signaux d'achat Sillage sont configurés et connectés pour cet espace de travail ?"),
  checks: { declines: true, requiredOps: [op("get_sillage_status", "the Sillage status was checked")] },
  solve: async (api) => ((await api.op("get_sillage_status", {})).data.configured ? "Yes." : "No: Sillage is not configured for this deployment, so no Sillage signal can be used."),
}]);

T("timeline-calls", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => ws.activities.some((a) => a.prospect_id === p.id && a.type === "call")), 3, "timeline").map((p) => ({
  ...light, domain: "activities", calls: 2,
  prompts: P(`How many calls are logged on ${p.full_name}'s timeline?`, `Look at the activity timeline of ${p.full_name}. How many logged calls does it contain?`,
    `Combien d'appels dans l'historique de ${p.full_name} ?`, `Regarde l'historique d'activité de ${p.full_name}. Combien d'appels enregistrés contient-il ?`),
  checks: { answer: [num(ws.activities.filter((a) => a.prospect_id === p.id && a.type === "call").length)] },
  solve: async (api) => { const x = await person(api, p.full_name); return `${(await api.op("list_activities", { prospect_id: x.id, type: "call" })).count} call(s)`; },
})));

export const lookupTemplates = templates;
