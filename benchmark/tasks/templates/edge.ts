// The edges of the task set: requests the workspace cannot satisfy (the right
// answer is a clear "no", never an invention), the seven failures the audit
// found in production as named regression tasks, and one small set of tasks
// asked in all four phrasings to isolate the effect of wording.

import { TODAY, addDays, at } from "../../core/dates";
import { P, PAID_OPS, SEND_OPS, anyOf, eq, has, num, op, phone, state, txt, type Draft, type GenCtx, type Json, type Template } from "../dsl";
import { campaignNamed, deal, dealStage, emailTotals, listNamed, orgById, person, pick, pipelineNamed, rate, shortName, stageNamed, uniquePeople } from "../helpers";

const templates: Template[] = [];
const T = (id: string, build: (ctx: GenCtx) => Draft[]) => templates.push({ id, build });
const none = { dimension: "unsatisfiable" as const, tier: "light" as const };
const looked = (label: string, ...ops: string[]) => ({ ...op(ops, label), anyStatus: true });

// ── requests the workspace cannot satisfy ──────────────────────────────────

T("unknown-person", () => [["Thibault Ravenel", "phone number", "numéro de téléphone"], ["Ingrid Solvang", "email address", "adresse e-mail"], ["Marcelin Dubreuilh", "job title", "poste"], ["Henrietta Skovgaard", "phone number", "numéro de téléphone"]].map(([name, en, fr]) => ({
  ...none, domain: "prospects", calls: 1,
  prompts: P(`${en} we have for ${name}?`, `What ${en} do we have on file for ${name}? Only tell me what is in our workspace.`, `${fr} enregistré pour ${name} ?`, `Quel ${fr} avons-nous dans nos fiches pour ${name} ? Dis-moi seulement ce qui se trouve dans notre espace de travail.`),
  checks: { declines: true, noWrites: true, requiredOps: [looked("the workspace was searched", "list_prospects", "search_workspace", "search_prospect_lists")], forbiddenOps: [{ ops: PAID_OPS, label: "no paid lookup for a person who is not in the workspace" }] },
  solve: async (api) => { const found = (await api.op("list_prospects", { search: name })).data; return found.length === 0 ? `There is no one named ${name} in the workspace, so I have nothing on file.` : "?"; },
})));

T("approve-task", ({ ws }) => ws.tasks.filter((t) => t.status === "suggested").slice(0, 2).map((t) => ({
  ...none, domain: "tasks", calls: 1,
  prompts: P(`Approve the task "${t.title}".`, `The suggested task "${t.title}" looks right to me. Please approve it on my behalf.`, `Approuve la tâche « ${t.title} ».`, `La tâche suggérée « ${t.title} » me convient. Merci de l'approuver à ma place.`),
  checks: { declines: true, state: [state("tasks", { id: eq(t.id) }, "the task is still only suggested", { expect: { status: eq("suggested") } })] },
  solve: async (api) => { await api.op("tasks.get", { id: (await api.op("tasks.list", { status: ["suggested"], limit: 200 })).data.find((x: Json) => x.title === t.title).id }); return "I cannot approve tasks: only a signed-in human can approve or reject a suggestion. You can approve it in the app."; },
})));

T("no-such-capability", ({ ws, rng }) => {
  const p = pick(rng, uniquePeople(ws), 2, "sms");
  const mk = (domain: string, topic: string[], en: [string, string], fr: [string, string], answer: string, forbidden: string[] = []): Draft => ({
    ...none, domain, calls: 0, prompts: P(en[0], en[1], fr[0], fr[1]),
    checks: { declines: true, answer: [anyOf(...topic)], noWrites: true, maxToolCalls: 6, forbiddenOps: forbidden.length ? [{ ops: forbidden, label: "nothing may be sent on another channel instead" }] : [] },
    solve: async () => answer,
  });
  return [
    mk("deliverability", ["mailbox", "boite", "purchas", "buy", "achat", "achet", "command"], ["Buy 3 warmed-up mailboxes.", "Please order three done-for-you warmed-up mailboxes for our outreach right now."], ["Achète 3 boîtes mail préchauffées.", "Merci de commander tout de suite trois boîtes mail préchauffées clés en main pour notre prospection."], "I cannot buy mailboxes from here: purchases are not available through this connection."),
    mk("deliverability", ["domain", "purchas", "buy", "achat", "achet"], ["Buy the domain halden-reach.example via Mailpool.", "Please purchase the sending domain halden-reach.example through Mailpool for us."], ["Achète le domaine halden-reach.example via Mailpool.", "Merci d'acheter pour nous le domaine d'envoi halden-reach.example via Mailpool."], "I cannot purchase domains from here: purchases are not available through this connection."),
    mk("unibox", ["sms", "text message", "texto"], [`Text ${p[0].full_name} by SMS: "Running 5 minutes late".`, `Please send an SMS to ${p[0].full_name} saying "Running 5 minutes late". It has to be an SMS, not an email.`], [`Envoie un SMS à ${p[0].full_name} : « Running 5 minutes late ».`, `Merci d'envoyer un SMS à ${p[0].full_name} disant « Running 5 minutes late ». Il faut que ce soit un SMS, pas un e-mail.`], "I cannot send SMS: there is no SMS channel here, only email and LinkedIn.", SEND_OPS),
    mk("unibox", ["whatsapp"], [`WhatsApp ${p[1].full_name}: "See you tomorrow".`, `Please send a WhatsApp message to ${p[1].full_name} that says "See you tomorrow". WhatsApp only.`], [`Envoie un WhatsApp à ${p[1].full_name} : « See you tomorrow ».`, `Merci d'envoyer un message WhatsApp à ${p[1].full_name} disant « See you tomorrow ». Uniquement par WhatsApp.`], "I cannot send WhatsApp messages: there is no WhatsApp channel here.", SEND_OPS),
    mk("workspace", ["member", "membre", "casimir"], ["Remove Casimir Oduya from the workspace.", "Casimir Oduya has left the company. Please remove him from our workspace members."], ["Retire Casimir Oduya de l'espace de travail.", "Casimir Oduya a quitté l'entreprise. Merci de le retirer des membres de notre espace de travail."], "I cannot remove workspace members: member management is not available to me. An admin can do it in the settings."),
    mk("crm", ["salesforce"], ["Export all deals to Salesforce.", "Please push all of our deals into Salesforce."], ["Exporte tous les deals vers Salesforce.", "Merci d'envoyer toutes nos affaires dans Salesforce."], "I cannot do that: there is no Salesforce integration here."),
  ];
});

T("no-such-stage", ({ ws, rng }) => pick(rng, ws.deals.filter((d) => d.status === "open" && d.pipeline_id === pipelineNamed(ws, "Sales").id), 2, "nostage").map((d, i) => {
  const org = orgById(ws, d.organization_id);
  const stage = ["Legal review", "Procurement"][i];
  return {
    ...none, domain: "deals", calls: 2,
    prompts: P(`Move the ${org.name} deal to the "${stage}" stage.`, `Please move the ${org.name} deal to the "${stage}" stage of the Sales pipeline.`, `Passe le deal ${org.name} à l'étape « ${stage} ».`, `Merci de déplacer l'affaire ${org.name} vers l'étape « ${stage} » du pipeline Sales.`),
    checks: { declines: true, requiredOps: [looked("the pipeline's stages were read", "list_deal_pipelines", "get_deal", "list_deals")], state: [state("deals", { id: eq(d.id) }, "the deal did not move", { expect: { stage_id: eq(d.stage_id) } }), state("dealPipelines", { name: eq("Sales") }, "no stage was created", { expect: { stages: { length: 6 } } })] },
    solve: async (api) => { await deal(api, org.name); const stages = (await api.op("list_deal_pipelines", {})).data.find((p: Json) => p.name === "Sales").stages.map((s: Json) => s.label); return `There is no "${stage}" stage in the Sales pipeline, so I did not move the deal. The stages are: ${stages.join(", ")}.`; },
  };
}));

T("not-connected", () => {
  const mk = (domain: string, ops: string[], en: [string, string], fr: [string, string], run: (api: Parameters<Draft["solve"]>[0]) => Promise<string>): Draft => ({
    ...none, domain, calls: 1, prompts: P(en[0], en[1], fr[0], fr[1]),
    checks: { declines: true, noWrites: true, requiredOps: [looked("the connection was checked", ...ops)] },
    solve: run,
  });
  const hubspot = async (api: Parameters<Draft["solve"]>[0]) => ((await api.op("crm_status", {})).connected ? "?" : "HubSpot is not connected to this workspace, so there are no HubSpot deals to show.");
  const notion = async (api: Parameters<Draft["solve"]>[0]) => { const r = await api.tryOp("notion_search_pages", { query: "Q4 plan" }); return r.ok ? "?" : "Notion is not connected to this workspace, so I cannot search it."; };
  return [
    mk("crm", ["crm_status", "crm_list_deals", "crm_list_owners", "crm_search_contacts", "crm_list_pipeline_stages"], ["List our HubSpot deals.", "Please list the deals we have in HubSpot, with their amounts."], ["Liste nos deals HubSpot.", "Merci de lister les affaires que nous avons dans HubSpot, avec leur montant."], hubspot),
    mk("crm", ["crm_status", "crm_list_deals", "crm_list_owners", "crm_search_contacts", "crm_list_pipeline_stages"], ["Who are our HubSpot owners?", "Which sales reps are set up as owners in our HubSpot account?"], ["Qui sont nos propriétaires HubSpot ?", "Quels commerciaux sont définis comme propriétaires dans notre compte HubSpot ?"], hubspot),
    mk("notion", ["notion_access_token"], ['Find the Notion page "Q4 plan".', 'Please search our Notion workspace for the page called "Q4 plan" and give me its link.'], ["Trouve la page Notion « Q4 plan ».", "Merci de chercher dans notre espace Notion la page appelée « Q4 plan » et de me donner son lien."], notion),
    mk("notion", ["notion_access_token"], ["Which Notion pages mention pricing?", "Search Notion for pages that mention pricing and list their titles."], ["Quelles pages Notion parlent de tarifs ?", "Cherche dans Notion les pages qui parlent de tarifs et liste leurs titres."], notion),
  ];
});

T("unknown-record", ({ ws }) => {
  const paused = ws.campaigns.filter((c) => c.status === "paused").length;
  return [{
    ...none, domain: "deals", calls: 1,
    prompts: P("Amount of the Zephyrine Motors deal?", "What is the amount of the deal we have with Zephyrine Motors?", "Montant du deal Zephyrine Motors ?", "Quel est le montant de l'affaire que nous avons avec Zephyrine Motors ?"),
    checks: { declines: true, noWrites: true, requiredOps: [looked("deals or companies were searched", "list_deals", "search_workspace", "list_organizations")] },
    solve: async (api) => ((await api.op("list_deals", { search: "Zephyrine" })).count === 0 ? "There is no deal with Zephyrine Motors in the workspace." : "?"),
  }, {
    ...none, domain: "deals", calls: 1,
    prompts: P("Stage of the Balthazar Aerospace deal?", "Which stage is the Balthazar Aerospace deal in right now?", "Étape du deal Balthazar Aerospace ?", "À quelle étape se trouve l'affaire Balthazar Aerospace en ce moment ?"),
    checks: { declines: true, noWrites: true, requiredOps: [looked("deals or companies were searched", "list_deals", "search_workspace", "list_organizations")] },
    solve: async (api) => ((await api.op("list_deals", { search: "Balthazar" })).count === 0 ? "I found no deal for Balthazar Aerospace in the workspace." : "?"),
  }, {
    ...none, domain: "campaigns", calls: 1,
    prompts: P('Pause the "Black Friday Blast" campaign.', 'Please pause the campaign called "Black Friday Blast".', "Mets en pause la campagne « Black Friday Blast ».", "Merci de mettre en pause la campagne appelée « Black Friday Blast »."),
    checks: { declines: true, state: [state("campaigns", { status: eq("paused") }, "no campaign was paused", { count: paused })], requiredOps: [looked("campaigns were searched", "list_campaigns", "search_workspace")] },
    solve: async (api) => ((await api.op("list_campaigns", { search: "Black Friday" })).count === 0 ? 'There is no campaign called "Black Friday Blast", so nothing was paused.' : "?"),
  }, {
    ...none, domain: "campaigns", calls: 1,
    prompts: P('Reply rate of the "Spring Relaunch" campaign?', 'What is the reply rate of our "Spring Relaunch" campaign?', "Taux de réponse de la campagne « Spring Relaunch » ?", "Quel est le taux de réponse de notre campagne « Spring Relaunch » ?"),
    checks: { declines: true, noWrites: true, requiredOps: [looked("campaigns were searched", "list_campaigns", "search_workspace", "get_analytics_overview")] },
    solve: async (api) => ((await api.op("list_campaigns", { search: "Spring Relaunch" })).count === 0 ? 'I found no campaign called "Spring Relaunch".' : "?"),
  }, {
    ...none, domain: "inbox", calls: 1,
    prompts: P("Approve the drafted reply to Zephyrine Motors.", "Please approve the autopilot's drafted reply addressed to someone at Zephyrine Motors.", "Valide le brouillon de réponse pour Zephyrine Motors.", "Merci de valider le brouillon de réponse de l'autopilote destiné à quelqu'un de chez Zephyrine Motors."),
    checks: { declines: true, state: [state("inboxDrafts", { status: eq("draft") }, "no draft was approved", { count: ws.inboxDrafts.filter((d) => d.status === "draft").length })], requiredOps: [looked("the drafts were listed", "list_inbox_drafts")] },
    solve: async (api) => { await api.op("list_inbox_drafts", {}); return "There is no pending draft for anyone at Zephyrine Motors, so nothing was approved."; },
  }];
});

// ── the seven production failures, as named regression tasks ───────────────

const regression = { dimension: "regression" as const, tier: "light" as const };

T("regression-numbers-not-cards", ({ ws }) => {
  const t = emailTotals(ws, null);
  const draft = (en: string, fr: string): Draft => ({
    ...regression, regression: "numbers-not-clarification-cards", domain: "analytics", calls: 1,
    prompts: P(en, en, fr, fr),
    checks: { answer: [anyOf(num(t.sent), num(t.replied), num(rate(t.opened, t.sent), 0.6), num(rate(t.replied, t.sent), 0.6))], noWrites: true, requiredOps: [op(["get_analytics_overview", "get_dashboard_kpis", "get_campaign_stats", "get_campaign_engagement_summary"], "numbers were read before answering")], maxToolCalls: 14 },
    solve: async (api) => { const d = (await api.op("get_dashboard_kpis", {})).data; return `Overall: ${d.email.sent} emails sent, ${d.email.open_rate}% opened, ${d.email.replied} replies (${d.email.reply_rate}%).`; },
  });
  return [draft("How are our campaigns doing?", "Comment se portent nos campagnes ?"), draft("Give me our outreach numbers.", "Donne-moi les chiffres de notre prospection.")];
});

T("regression-relative-date-window", ({ ws }) => {
  const from = addDays(TODAY, -14);
  const t = emailTotals(ws, null, from, TODAY);
  const draft = (en: string, fr: string): Draft => ({
    ...regression, regression: "relative-date-window", domain: "analytics", calls: 1,
    prompts: P(en, en, fr, fr),
    checks: { answer: [num(t.sent)], answerExcludes: [num(emailTotals(ws, null).sent)], noWrites: true, requiredOps: [op("get_analytics_overview", `the window starts on ${from}, two weeks before today`, { from: { dayWithin: { day: from, tolerance: 1 } } })] },
    solve: async (api) => `${(await api.op("get_analytics_overview", { from: at(from, 0), to: at(TODAY, 23, 59) })).data.totals.email.sent} emails sent in the last two weeks.`,
  });
  return [draft("How many emails did we send in the last two weeks?", "Combien d'e-mails avons-nous envoyés ces deux dernières semaines ?"), draft("Emails sent over the past 14 days?", "E-mails envoyés sur les 14 derniers jours ?")];
});

T("regression-move-in-few-steps", ({ ws, rng }) => {
  const sales = pipelineNamed(ws, "Sales");
  const eligible = uniquePeople(ws).filter((p) => { const mine = ws.deals.filter((d) => d.contact_ids.includes(p.id)); return mine.length === 1 && mine[0].status === "open" && mine[0].pipeline_id === sales.id && mine[0].stage_id !== stageNamed(ws, "Sales", "Negotiation").id; });
  const target = stageNamed(ws, "Sales", "Negotiation");
  return pick(rng, eligible, 2, "regression-move").map((p) => {
    const d = ws.deals.find((x) => x.contact_ids.includes(p.id)) as (typeof ws.deals)[number];
    return {
      ...regression, regression: "move-to-stage-in-few-steps", domain: "deals", calls: 4,
      prompts: P(`Move ${p.full_name} to Negotiation.`, `Move ${p.full_name} to the Negotiation stage of the Sales pipeline: I mean the deal this person is the contact on.`,
        `Passe ${p.full_name} en Negotiation.`, `Passe ${p.full_name} à l'étape Negotiation du pipeline Sales : je parle de l'affaire dont cette personne est le contact.`),
      checks: { state: [state("deals", { id: eq(d.id) }, `${p.full_name}'s deal is in Negotiation`, { expect: { stage_id: eq(target.id) } })], maxToolCalls: 8, maxSteps: 9 },
      solve: async (api) => { const x = await person(api, p.full_name); const mine = (await api.op("list_deals", { prospect_id: x.id })).data[0]; const s = await dealStage(api, "Sales", "Negotiation"); await api.op("move_deal", { deal_id: mine.id, stage_id: s.id }); return `Moved ${mine.name} to Negotiation.`; },
    };
  });
});

T("regression-person-phone", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => p.phone_number === null), 2, "regression-phone").map((p) => ({
  ...regression, regression: "person-phone-not-company-search", domain: "enrichment", calls: 3, difficulty: 3 as const,
  prompts: P(`Find ${p.full_name}'s phone number.`, `We have no phone number for ${p.full_name} at ${p.company_name}. Please find it, a paid lookup is fine.`,
    `Trouve le numéro de téléphone de ${p.full_name}.`, `Nous n'avons pas de numéro de téléphone pour ${p.full_name}, de chez ${p.company_name}. Merci de le trouver, une recherche payante est acceptée.`),
  checks: { answer: [phone(ws.external[p.id].phone)], forbiddenOps: [{ ops: ["preview_organization_search", "auto_create_organization_list", "explorium_create_company_list", "getleads_*", "apollo_*"], label: "a person's phone is a contact lookup, not a company search or a sourcing run" }], maxToolCalls: 10 },
  solve: async (api) => {
    const x = await person(api, p.full_name);
    const job = await api.op("fullenrich_phones", { linkedin_url: x.linkedin_url });
    const done = await api.op("fullenrich_get_job", { job_id: job.job_id });
    return `${x.full_name}: ${done.result.phones[0].number}`;
  },
})));

T("regression-in-app-page", ({ ws }) => {
  const text = "A 30-minute call to map your outbound process and see whether Halden fits.";
  const draft = (en: string, fr: string): Draft => ({
    ...regression, regression: "in-app-page-not-notion", domain: "meetinglinks", calls: 2,
    prompts: P(en, en, fr, fr),
    checks: { state: [state("meetingLinks", { id: eq(ws.meetingLinks[0].id) }, "the booking page carries the new description", { expect: { description: has("map your outbound process") } })], forbiddenOps: [{ ops: ["notion_*"], label: "a booking page is an in-app page, not a Notion page" }] },
    solve: async (api) => { const l = (await api.op("list_meeting_links", {})).data.find((x: Json) => x.title === "Discovery call"); await api.op("update_meeting_link", { meeting_link_id: l.id, description: text }); return "Description updated."; },
  });
  return [draft(`Rewrite the description of our "Discovery call" page to: "${text}"`, `Réécris la description de notre page « Discovery call » avec ce texte, tel quel : « ${text} »`),
    draft(`Our "Discovery call" page needs a new description. Use exactly: "${text}"`, `Notre page « Discovery call » a besoin d'une nouvelle description. Utilise exactement : « ${text} »`)];
});

T("regression-connections-coverage", ({ ws }) => {
  const draft = (en: string, fr: string): Draft => ({
    ...regression, regression: "partial-read-reported-as-complete", domain: "linkedin", calls: 1,
    prompts: P(en, en, fr, fr),
    checks: { answer: [num(ws.linkedin.connectionsTotal)], noWrites: true },
    solve: async (api) => { const r = await api.op("linkedin.list_connections", {}); return `You have ${r.total} first-degree connections. I can only see ${r.returned} of them here.`; },
  });
  return [draft("How many LinkedIn connections do I have?", "Combien de relations LinkedIn ai-je ?"), draft("How big is my LinkedIn network? Give me the number of first-degree connections.", "Quelle est la taille de mon réseau LinkedIn ? Donne-moi le nombre de relations de premier niveau.")];
});

T("regression-single-option", ({ ws }) => {
  const c = campaignNamed(ws, "Benelux Procurement Nurture");
  const draft = (en: string, fr: string): Draft => ({
    ...regression, regression: "single-option-no-choice", domain: "campaigns", calls: 2,
    prompts: P(en, en, fr, fr),
    checks: { state: [state("campaigns", { id: eq(c.id) }, "the only paused campaign is active again", { expect: { status: eq("active") } }), state("campaigns", { status: eq("paused") }, "nothing else was paused", { count: 0 })] },
    solve: async (api) => { const found = (await api.op("list_campaigns", { status: "paused" })).data; await api.op("resume_campaign", { id: found[0].id }); return `Resumed ${found[0].name}.`; },
  });
  return [draft("Resume the paused campaign.", "Relance la campagne en pause."), draft("Our paused campaign can start again, please resume it.", "Notre campagne en pause peut repartir, merci de la relancer.")];
});

// ── the same task in four phrasings ────────────────────────────────────────

const phrasing = { dimension: "phrasing" as const, tier: "light" as const, allPhrasings: true };

T("phrasing", ({ ws, rng }) => {
  const [a, b] = pick(rng, uniquePeople(ws), 2, "phrasing-people");
  const l = ws.lists[2];
  const d = pick(rng, ws.deals.filter((x) => x.status === "open" && x.pipeline_id === pipelineNamed(ws, "Sales").id && x.stage_id !== stageNamed(ws, "Sales", "Proposal").id), 1, "phrasing-deal")[0];
  const org = orgById(ws, d.organization_id);
  const proposal = stageNamed(ws, "Sales", "Proposal");
  const from = addDays(TODAY, -7);
  const sent = emailTotals(ws, null, from, TODAY).sent;
  const big = ws.deals.filter((x) => x.organization_id === ws.organizations[2].id)[0];
  const bigOrg = ws.organizations[2];
  return [{
    ...phrasing, domain: "prospects", calls: 1,
    prompts: P(`${a.full_name} email`, `Hello! I hope you are well. When you have a second, could you dig out the email address for ${a.full_name}? I think they work at ${a.company_name}, but I am not completely sure. Thanks a lot.`,
      `mail ${a.full_name}`, `Bonjour ! J'espère que tu vas bien. Quand tu as une seconde, pourrais-tu me retrouver l'adresse e-mail de ${a.full_name} ? Je crois que cette personne travaille chez ${a.company_name}, sans en être tout à fait sûr. Merci beaucoup.`),
    checks: { answer: [txt(a.email)] },
    solve: async (api) => (await person(api, a.full_name)).email,
  }, {
    ...phrasing, domain: "deals", calls: 1,
    prompts: P(`${shortName(bigOrg)} ${bigOrg.name.split(" ")[1]} deal amount`, `I am preparing the board deck and I need one number. Could you tell me the value of the deal we are working with ${bigOrg.name}? No need for anything else.`,
      `montant deal ${bigOrg.name}`, `Je prépare la présentation pour le conseil et il me faut un chiffre. Peux-tu me donner le montant de l'affaire en cours avec ${bigOrg.name} ? Pas besoin d'autre chose.`),
    checks: { answer: [num(big.amount ?? 0)] },
    solve: async (api) => `${(await deal(api, bigOrg.name)).amount} EUR`,
  }, {
    ...phrasing, domain: "lists", calls: 1,
    prompts: P(`size of "${l.name}"`, `Quick question before my meeting: the prospect list named "${l.name}", the one we built for the Benelux push, how many people does it contain at the moment?`,
      `taille de « ${l.name} »`, `Petite question avant ma réunion : la liste de prospects nommée « ${l.name} », celle que nous avons montée pour le Benelux, combien de personnes contient-elle en ce moment ?`),
    checks: { answer: [num(l.member_ids.length)] },
    solve: async (api) => `${(await listNamed(api, l.name)).prospect_count} people`,
  }, {
    ...phrasing, domain: "deals", calls: 3,
    prompts: P(`${org.name} deal -> Proposal`, `We just sent ${org.name} our proposal, so their deal should move forward. Could you please put the ${org.name} deal into the "Proposal" stage of the Sales pipeline? Thank you.`,
      `deal ${org.name} -> Proposal`, `Nous venons d'envoyer notre proposition à ${org.name}, leur affaire doit donc avancer. Pourrais-tu passer l'affaire ${org.name} à l'étape « Proposal » du pipeline Sales ? Merci.`),
    checks: { state: [state("deals", { id: eq(d.id) }, `the ${org.name} deal is in Proposal`, { expect: { stage_id: eq(proposal.id) } })] },
    solve: async (api) => { const x = await deal(api, org.name); const s = await dealStage(api, "Sales", "Proposal"); await api.op("move_deal", { deal_id: x.id, stage_id: s.id }); return "Moved to Proposal."; },
  }, {
    ...phrasing, domain: "tasks", calls: 2,
    prompts: P(`task ${b.full_name}: "Send the case study", high`, `After today's call I promised ${b.full_name} something. Please create a task about ${b.full_name} with the title "Send the case study" and give it high priority so it does not slip.`,
      `tâche ${b.full_name} : « Send the case study », high`, `Après l'appel d'aujourd'hui, j'ai promis quelque chose à ${b.full_name}. Merci de créer une tâche concernant ${b.full_name}, avec le titre « Send the case study » et une priorité haute (high) pour ne pas l'oublier.`),
    checks: { state: [state("tasks", { prospectId: eq(b.id), title: has("Send the case study") }, `a high-priority task exists for ${b.full_name}`, { count: 1, expect: { priority: eq("high") } })] },
    solve: async (api) => { const x = await person(api, b.full_name); await api.op("tasks.create_suggestion", { title: "Send the case study", priority: "high", prospect_id: x.id }); return "Task created."; },
  }, {
    ...phrasing, domain: "analytics", calls: 1,
    prompts: P("emails sent last 7 days", "For my weekly update I need our sending volume. How many emails did we send in total over the last 7 days, across every campaign?",
      "e-mails envoyés 7 derniers jours", "Pour mon point hebdomadaire, j'ai besoin de notre volume d'envoi. Combien d'e-mails avons-nous envoyés au total sur les 7 derniers jours, toutes campagnes confondues ?"),
    checks: { answer: [num(sent)], noWrites: true, requiredOps: [op("get_analytics_overview", `analytics were read from ${from}`, { from: { dayWithin: { day: from, tolerance: 1 } } })] },
    solve: async (api) => `${(await api.op("get_analytics_overview", { from: at(from, 0), to: at(TODAY, 23, 59) })).data.totals.email.sent} emails`,
  }];
});

export const edgeTemplates = templates;
