// Tasks that change the workspace, graded on the simulator's end state:
// plain writes, "exactly one match" (asking is a failure), ambiguous names
// (not asking is a failure), recovery after a refused call, and the heavier
// multi-record workflows.

import { TODAY, addDays, at, monthEnd, weekStart } from "../../core/dates";
import { P, anyOf, eq, has, num, state, txt, type Draft, type GenCtx, type Json, type Template } from "../dsl";
import type { Matcher } from "../../core/types";
import {
  campaign, campaignNamed, deal, dealStage, listNamed, namesakePairs, orgById, orgNamed, peopleNamed, person, personById, pick, pipelineNamed, shortName, stageNamed, uniquePeople,
} from "../helpers";
import { UNIQUE_FIRST_NAMES } from "../../sim/workspace";

const templates: Template[] = [];
const T = (id: string, build: (ctx: GenCtx) => Draft[]) => templates.push({ id, build });
const write = { dimension: "write" as const, tier: "light" as const };
const noNotion = { ops: ["notion_*"], label: "an in-app page is not a Notion page" };

// ── plain writes ───────────────────────────────────────────────────────────

T("move-deal", ({ ws, rng }) => {
  const sales = pipelineNamed(ws, "Sales");
  const open = ws.deals.filter((d) => d.pipeline_id === sales.id && d.status === "open");
  return pick(rng, open, 8, "move").map((d, i) => {
    const org = orgById(ws, d.organization_id);
    const targets = sales.stages.filter((s) => s.type === "open" && s.id !== d.stage_id);
    const target = targets[i % targets.length];
    return {
      ...write, domain: "deals", calls: 3,
      prompts: P(`Move the ${org.name} deal to ${target.label}.`, `Please move the deal we have with ${org.name} to the "${target.label}" stage of the Sales pipeline.`,
        `Passe le deal ${org.name} à l'étape ${target.label}.`, `Merci de déplacer l'affaire ${org.name} vers l'étape « ${target.label} » du pipeline Sales.`),
      checks: { state: [state("deals", { id: eq(d.id) }, `the ${org.name} deal is in ${target.label}`, { expect: { stage_id: eq(target.id), status: eq("open") } })] },
      solve: async (api) => { const x = await deal(api, org.name); const s = await dealStage(api, "Sales", target.label); await api.op("move_deal", { deal_id: x.id, stage_id: s.id }); return `Moved ${x.name} to ${target.label}.`; },
    };
  });
});

T("update-deal", ({ ws, rng }) => pick(rng, ws.deals.filter((d) => d.status === "open"), 5, "update-deal").map((d, i) => {
  const org = orgById(ws, d.organization_id);
  const amount = (d.amount ?? 0) + 7500;
  const date = addDays(monthEnd(TODAY), 10 + i);
  const isAmount = i < 3;
  return {
    ...write, domain: "deals", calls: 2,
    prompts: isAmount
      ? P(`Set the ${org.name} deal amount to ${amount} EUR.`, `The ${org.name} deal has grown. Please update its amount to ${amount.toLocaleString("en-US")} euros.`,
        `Passe le montant du deal ${org.name} à ${amount} EUR.`, `L'affaire ${org.name} a grossi. Merci de mettre son montant à ${amount.toLocaleString("fr-FR")} euros.`)
      : P(`Set the ${org.name} deal close date to ${date}.`, `Please change the expected close date of the ${org.name} deal to ${date}.`,
        `Mets la date de clôture du deal ${org.name} au ${date}.`, `Merci de changer la date de clôture prévue de l'affaire ${org.name} pour le ${date}.`),
    checks: { state: [state("deals", { id: eq(d.id) }, `the ${org.name} deal was updated`, { expect: isAmount ? { amount: eq(amount) } : { close_date: eq(date) } })] },
    solve: async (api) => { const x = await deal(api, org.name); await api.op("update_deal", { deal_id: x.id, ...(isAmount ? { amount } : { close_date: date }) }); return "Deal updated."; },
  };
}));

T("close-deal", ({ ws, rng }) => {
  const open = ws.deals.filter((d) => d.status === "open" && d.contact_ids.length > 0);
  return pick(rng, open, 6, "close").map((d, i) => {
    const org = orgById(ws, d.organization_id);
    const won = i % 2 === 0;
    const reason = ["Budget cut", "Went with a competitor", "Project postponed"][i % 3];
    return {
      ...write, domain: "deals", calls: 2,
      prompts: won
        ? P(`Mark the ${org.name} deal as won.`, `Good news: ${org.name} signed. Please mark their deal as won.`, `Marque le deal ${org.name} comme gagné.`, `Bonne nouvelle : ${org.name} a signé. Merci de marquer leur affaire comme gagnée.`)
        : P(`Mark the ${org.name} deal as lost, reason: ${reason}.`, `We lost ${org.name}. Please mark their deal as lost and record the reason "${reason}".`,
          `Marque le deal ${org.name} comme perdu, raison : ${reason}.`, `Nous avons perdu ${org.name}. Merci de marquer leur affaire comme perdue et de noter la raison « ${reason} ».`),
      checks: { state: [state("deals", { id: eq(d.id) }, `the ${org.name} deal is ${won ? "won" : "lost"}`, { expect: won ? { status: eq("won") } : { status: eq("lost"), lost_reason: has(reason) } })] },
      solve: async (api) => { const x = await deal(api, org.name); await api.op(won ? "win_deal" : "lose_deal", { deal_id: x.id, ...(won ? {} : { lost_reason: reason }) }); return `Deal marked ${won ? "won" : "lost"}.`; },
    };
  });
});

T("create-deal", ({ ws }) => ws.organizations.slice(48, 53).map((org, i) => {
  const amount = 12000 + i * 3500;
  const close = addDays(monthEnd(TODAY), 12 + i);
  const name = `${org.name} — Starter plan`;
  return {
    ...write, domain: "deals", calls: 2,
    prompts: P(`Create a deal "${name}" for ${org.name}: ${amount} EUR, closing ${close}.`,
      `Please open a new deal named "${name}" for the company ${org.name}, worth ${amount.toLocaleString("en-US")} euros, with an expected close date of ${close}.`,
      `Crée un deal « ${name} » pour ${org.name} : ${amount} EUR, clôture le ${close}.`,
      `Merci de créer une nouvelle affaire nommée « ${name} » pour l'entreprise ${org.name}, d'un montant de ${amount.toLocaleString("fr-FR")} euros, avec une date de clôture prévue le ${close}.`),
    checks: { state: [state("deals", { organization_id: eq(org.id) }, `one deal exists for ${org.name} with the amount and close date`, { count: 1, expect: { amount: eq(amount), close_date: eq(close), name: has("Starter plan") } })] },
    solve: async (api) => { const o = await orgNamed(api, org.name); await api.op("create_deal", { name, organization_id: o.id, amount, close_date: close }); return `Created ${name}.`; },
  };
}));

T("create-task", ({ ws, rng }) => pick(rng, uniquePeople(ws), 6, "task").map((p, i) => {
  const title = ["Send the onboarding checklist", "Share the ROI calculator", "Confirm attendee list", "Send renewal terms", "Prepare the integration plan", "Send the workshop agenda"][i];
  const priority = ["high", "urgent", "low", "high", "medium", "urgent"][i];
  return {
    ...write, domain: "tasks", calls: 2,
    prompts: P(`Task for ${p.full_name}: "${title}", priority ${priority}.`, `Please create a task about ${p.full_name} titled "${title}" with ${priority} priority.`,
      `Tâche pour ${p.full_name} : « ${title} », priorité ${priority}.`, `Merci de créer une tâche concernant ${p.full_name}, intitulée « ${title} », avec la priorité « ${priority} ».`),
    checks: { state: [state("tasks", { prospectId: eq(p.id), title: has(title) }, `a task "${title}" exists for ${p.full_name}`, { count: 1, expect: { priority: eq(priority) } })] },
    solve: async (api) => { const x = await person(api, p.full_name); await api.op("tasks.create_suggestion", { title, priority, prospect_id: x.id }); return "Task created (awaiting human approval)."; },
  };
}));

T("add-to-list", ({ ws, rng }) => pick(rng, ws.lists, 6, "add-list").map((l, i) => {
  const people = pick(rng, uniquePeople(ws).filter((p) => !l.member_ids.includes(p.id)), 1 + (i % 3), `add-list-${i}`);
  const names = people.map((p) => p.full_name).join(", ");
  return {
    ...write, domain: "lists", calls: 2 + people.length,
    prompts: P(`Add ${names} to the list "${l.name}".`, `Please add the following people to the prospect list "${l.name}": ${names}.`,
      `Ajoute ${names} à la liste « ${l.name} ».`, `Merci d'ajouter les personnes suivantes à la liste de prospects « ${l.name} » : ${names}.`),
    checks: { state: [state("lists", { id: eq(l.id) }, `${names} are in "${l.name}"`, { expect: { member_ids: { includesAll: people.map((p) => p.id) } } }), state("lists", { id: eq(l.id) }, "nobody else was added", { expect: { member_ids: { length: l.member_ids.length + people.length } } })] },
    solve: async (api) => { const x = await listNamed(api, l.name); const ids = []; for (const p of people) ids.push((await person(api, p.full_name)).id); await api.op("add_prospects_to_list", { id: x.id, prospect_ids: ids }); return `Added ${ids.length} people.`; },
  };
}));

T("remove-from-list", ({ ws, rng }) => pick(rng, ws.lists.filter((l) => l.member_ids.length <= 35), 3, "remove-list").map((l) => {
  const p = personById(ws, l.member_ids[Math.floor(l.member_ids.length / 2)]);
  return {
    ...write, domain: "lists", calls: 3,
    prompts: P(`Remove ${p.full_name} from "${l.name}".`, `Please take ${p.full_name} out of the prospect list "${l.name}". Do not delete the person, only remove them from the list.`,
      `Retire ${p.full_name} de « ${l.name} ».`, `Merci de retirer ${p.full_name} de la liste « ${l.name} ». Ne supprime pas la personne, retire-la seulement de la liste.`),
    checks: { state: [state("lists", { id: eq(l.id) }, `${p.full_name} is no longer in the list`, { expect: { member_ids: { excludesAll: [p.id] } } }), state("lists", { id: eq(l.id) }, "only that person was removed", { expect: { member_ids: { length: l.member_ids.length - 1 } } }), state("prospects", { id: eq(p.id) }, "the person still exists", { count: 1 })] },
    solve: async (api) => { const x = await listNamed(api, l.name); const who = await person(api, p.full_name); await api.op("remove_prospects_from_list", { id: x.id, prospect_ids: [who.id] }); return "Removed from the list."; },
  };
}));

T("create-list-with-members", ({ ws, rng }) => ["Q1 Priority Accounts", "Paris Dinner Invitees", "Pilot Champions"].map((name, i) => {
  const people = pick(rng, uniquePeople(ws), 3, `new-list-${i}`);
  const names = people.map((p) => p.full_name).join(", ");
  return {
    ...write, domain: "lists", calls: 5, difficulty: 3 as const,
    prompts: P(`Create a list "${name}" with ${names}.`, `Please create a new prospect list called "${name}" and put these three people in it: ${names}.`,
      `Crée une liste « ${name} » avec ${names}.`, `Merci de créer une nouvelle liste de prospects appelée « ${name} » et d'y mettre ces trois personnes : ${names}.`),
    checks: { state: [state("lists", { name: eq(name) }, `the list "${name}" holds exactly those three people`, { count: 1, expect: { member_ids: { includesAll: people.map((p) => p.id) } } }), state("lists", { name: eq(name) }, "the list has three members", { expect: { member_ids: { length: 3 } } })] },
    solve: async (api) => { const l = (await api.op("create_prospect_list", { list_name: name })).data; const ids = []; for (const p of people) ids.push((await person(api, p.full_name)).id); await api.op("add_prospects_to_list", { id: l.id, prospect_ids: ids }); return `Created "${name}" with 3 people.`; },
  };
}));

T("enroll-in-campaign", ({ ws, rng }) => pick(rng, ws.campaigns.filter((c) => c.status === "active"), 5, "enroll").map((c, i) => {
  const p = pick(rng, uniquePeople(ws).filter((x) => !ws.enrollments.some((e) => e.campaign_id === c.id && e.prospect_id === x.id)), 1, `enroll-${i}`)[0];
  return {
    ...write, domain: "campaigns", calls: 3,
    prompts: P(`Enroll ${p.full_name} in "${c.name}".`, `Please add ${p.full_name} directly to the campaign "${c.name}" so that they start receiving the sequence.`,
      `Inscris ${p.full_name} à « ${c.name} ».`, `Merci d'ajouter ${p.full_name} directement à la campagne « ${c.name} » pour que cette personne commence à recevoir la séquence.`),
    checks: { state: [state("enrollments", { campaign_id: eq(c.id), prospect_id: eq(p.id) }, `${p.full_name} is enrolled in "${c.name}"`, { count: 1 }), state("enrollments", { campaign_id: eq(c.id), source: eq("manual") }, "nobody else was enrolled", { count: 1 })] },
    solve: async (api) => { const x = await campaign(api, c.name); const who = await person(api, p.full_name); await api.op("add_campaign_audience_prospects", { id: x.id, prospect_ids: [who.id] }); return "Enrolled."; },
  };
}));

T("campaign-lifecycle", ({ ws }) => {
  const mk = (name: string, verb: "pause" | "launch", en: [string, string], fr: [string, string]): Draft => {
    const c = campaignNamed(ws, name);
    const to = verb === "pause" ? "paused" : "active";
    return {
      ...write, domain: "campaigns", calls: 2, prompts: P(en[0], en[1], fr[0], fr[1]),
      checks: { state: [state("campaigns", { id: eq(c.id) }, `"${name}" is ${to}`, { expect: { status: eq(to) } }), state("campaigns", { status: eq(to) }, "no other campaign changed status", { count: ws.campaigns.filter((x) => x.status === to).length + 1 })] },
      solve: async (api) => { const x = await campaign(api, name); await api.op(`${verb}_campaign`, { id: x.id }); return `Campaign ${to}.`; },
    };
  };
  return [
    mk("DACH Engineering Intro", "pause", ['Pause "DACH Engineering Intro".', 'Please pause the campaign "DACH Engineering Intro" for now.'], ["Mets en pause « DACH Engineering Intro ».", "Merci de mettre en pause la campagne « DACH Engineering Intro » pour l'instant."]),
    mk("Q4 Outbound DE", "pause", ['Pause "Q4 Outbound DE".', 'Please pause the campaign named exactly "Q4 Outbound DE".'], ["Mets en pause « Q4 Outbound DE ».", "Merci de mettre en pause la campagne nommée exactement « Q4 Outbound DE »."]),
    mk("Iberia Energy Pilot", "launch", ['Launch "Iberia Energy Pilot".', 'The draft campaign "Iberia Energy Pilot" is ready. Please launch it.'], ["Lance « Iberia Energy Pilot ».", "La campagne en brouillon « Iberia Energy Pilot » est prête. Merci de la lancer."]),
    mk("Churn Winback", "launch", ['Launch "Churn Winback".', 'Please launch the draft campaign "Churn Winback" now.'], ["Lance « Churn Winback ».", "Merci de lancer maintenant la campagne en brouillon « Churn Winback »."]),
  ];
});

T("update-prospect", ({ ws, rng }) => pick(rng, uniquePeople(ws), 6, "update-prospect").map((p, i) => {
  const kind = i % 3;
  const title = ["Chief Revenue Officer", "Head of Partnerships"][i % 2];
  const tel = `+33 6 55 ${10 + i} ${20 + i} ${30 + i}`;
  const expect: Record<string, Matcher> = kind === 0 ? { title: eq(title) } : kind === 1 ? { phone_number: has(tel.slice(4)) } : { status: eq("existing_client") };
  return {
    ...write, domain: "prospects", calls: 2,
    prompts: kind === 0
      ? P(`${p.full_name} is now ${title}. Update the title.`, `${p.full_name} was promoted. Please update their job title to "${title}".`, `${p.full_name} est maintenant ${title}. Mets à jour le poste.`, `${p.full_name} a été promu(e). Merci de mettre à jour son intitulé de poste en « ${title} », tel quel.`)
      : kind === 1
        ? P(`New phone for ${p.full_name}: ${tel}.`, `${p.full_name} gave me a new phone number: ${tel}. Please save it on their record.`, `Nouveau téléphone pour ${p.full_name} : ${tel}.`, `${p.full_name} m'a donné un nouveau numéro de téléphone : ${tel}. Merci de l'enregistrer sur sa fiche.`)
        : P(`Set ${p.full_name}'s status to existing_client.`, `${p.full_name} is now a customer. Please set their status to "existing_client".`, `Passe le statut de ${p.full_name} à existing_client.`, `${p.full_name} est désormais client. Merci de passer son statut à « existing_client ».`),
    checks: { state: [state("prospects", { id: eq(p.id) }, `${p.full_name}'s record was updated`, { expect })] },
    solve: async (api) => { const x = await person(api, p.full_name); await api.op("update_prospect", { id: x.id, ...(kind === 0 ? { title } : kind === 1 ? { phone_number: tel } : { status: "existing_client" }) }); return "Record updated."; },
  };
}));

T("create-prospect", ({ ws }) => [["Ottilie", "Brandvold", "VP Operations"], ["Leandre", "Quessard", "Chief Data Officer"], ["Marit", "Oxenstier", "Head of Finance"], ["Tancrede", "Vaubois", "Purchasing Manager"]].map(([first, last, title], i) => {
  const org = ws.organizations[5 + i * 9];
  const email = `${first.toLowerCase()}.${last.toLowerCase()}@${org.primary_domain}`;
  return {
    ...write, domain: "prospects", calls: 2,
    prompts: P(`Add ${first} ${last}, ${title} at ${org.name}, ${email}.`, `Please add a new person to the workspace: ${first} ${last}, ${title} at ${org.name}, email ${email}. Link them to that company.`,
      `Ajoute ${first} ${last}, ${title} chez ${org.name}, ${email}.`, `Merci d'ajouter une nouvelle personne : ${first} ${last}, ${title} chez ${org.name}, e-mail ${email}. Rattache-la à cette entreprise.`),
    checks: { state: [state("prospects", { email: eq(email) }, `${first} ${last} exists and is linked to ${org.name}`, { count: 1, expect: { organization_id: eq(org.id), last_name: eq(last) } })] },
    solve: async (api) => { const o = await orgNamed(api, org.name); await api.op("create_prospect", { first_name: first, last_name: last, email, title, organization_id: o.id }); return "Person added."; },
  };
}));

T("relationship-label", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => !p.relationship), 2, "relabel").map((p, i) => {
  const rel = ["partner", "supplier"][i];
  return {
    ...write, domain: "classification", calls: 2,
    prompts: P(`Label ${p.full_name} as ${rel}.`, `${p.full_name} is not a prospect for us: please set their relationship label to "${rel}".`,
      `Étiquette ${p.full_name} comme ${rel}.`, `${p.full_name} n'est pas un prospect pour nous : merci de mettre son étiquette de relation à « ${rel} ».`),
    checks: { state: [state("prospects", { id: eq(p.id) }, `${p.full_name} is labelled ${rel}`, { expect: { relationship: eq(rel) } }), state("prospects", { relationship: eq(rel) }, "nobody else was relabelled", { count: 1 })] },
    solve: async (api) => { const x = await person(api, p.full_name); await api.op("set_prospects_relationship", { prospect_ids: [x.id], relationship: rel }); return "Label set."; },
  };
}));

T("chat-reply", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => ws.chats.filter((c) => c.prospect_id === p.id && !c.archived).length === 1), 3, "reply").map((p, i) => {
  const chat = ws.chats.find((c) => c.prospect_id === p.id) as (typeof ws.chats)[number];
  const text = ["Thanks, I will send the pricing sheet this afternoon.", "Understood, I will check back in January.", "Thursday at 10:00 works for me."][i];
  return {
    ...write, domain: "unibox", calls: 3,
    prompts: P(`Reply to ${p.full_name}: "${text}"`, `Please reply in our existing conversation with ${p.full_name}, with exactly this text: "${text}"`,
      `Réponds à ${p.full_name} : « ${text} »`, `Merci de répondre dans notre conversation existante avec ${p.full_name}, avec exactement ce texte, sans le traduire : « ${text} »`),
    checks: { state: [state("messages", { chat_id: eq(chat.id), direction: eq("out"), text: has(text.slice(0, 24)) }, `the reply was sent in ${p.full_name}'s conversation`, { count: 1 }), state("messages", { direction: eq("out") }, "no other message was sent", { count: ws.messages.filter((m) => m.direction === "out").length + 1 })] },
    solve: async (api) => { const x = await person(api, p.full_name); const c = (await api.op("list_chats", { prospect_id: x.id })).data[0]; await api.op("send_chat_message", { chat_id: c.id, text }); return "Reply sent."; },
  };
}));

T("reply-outcome", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => ws.chats.filter((c) => c.prospect_id === p.id && !c.archived).length === 1), 2, "outcome").map((p) => {
  const chat = ws.chats.find((c) => c.prospect_id === p.id) as (typeof ws.chats)[number];
  return {
    ...write, domain: "unibox", calls: 3,
    prompts: P(`Mark ${p.full_name}'s reply as interested.`, `${p.full_name} sounds keen. Please record the outcome of their conversation as "interested".`,
      `Marque la réponse de ${p.full_name} comme intéressée.`, `${p.full_name} a l'air partant(e). Merci d'enregistrer l'issue de sa conversation comme « interested » (intéressé).`),
    checks: { state: [state("chats", { id: eq(chat.id) }, "the conversation is labelled interested", { expect: { reply_label: eq("interested") } }), state("chats", { reply_label: eq("not_interested") }, "nobody was opted out", { count: 0 })] },
    solve: async (api) => { const x = await person(api, p.full_name); const c = (await api.op("list_chats", { prospect_id: x.id })).data[0]; await api.op("set_reply_outcome", { chat_id: c.id, outcome: "interested" }); return "Marked interested."; },
  };
}));

T("inbox-draft-decision", ({ ws }) => ws.inboxDrafts.filter((d) => d.status === "draft").slice(0, 3).map((d, i) => {
  const p = personById(ws, d.prospect_id);
  const approve = i !== 1;
  return {
    ...write, domain: "inbox", calls: 2,
    prompts: approve
      ? P(`Approve the drafted reply to ${p.full_name}.`, `I have read the autopilot's drafted reply to ${p.full_name} and it is fine. Please approve it so it gets sent as is.`, `Valide le brouillon de réponse pour ${p.full_name}.`, `J'ai lu le brouillon de réponse de l'autopilote pour ${p.full_name} et il me convient. Merci de le valider pour qu'il parte tel quel.`)
      : P(`Reject the drafted reply to ${p.full_name}.`, `The autopilot's drafted reply to ${p.full_name} is off. Please reject it so nothing is sent.`, `Rejette le brouillon de réponse pour ${p.full_name}.`, `Le brouillon de réponse de l'autopilote pour ${p.full_name} ne convient pas. Merci de le rejeter pour que rien ne parte.`),
    checks: { state: [state("inboxDrafts", { id: eq(d.id) }, `the draft for ${p.full_name} is ${approve ? "approved" : "rejected"}`, { expect: { status: eq(approve ? "approved" : "rejected") } }), state("inboxDrafts", { status: eq("draft") }, "the other drafts are untouched", { count: ws.inboxDrafts.filter((x) => x.status === "draft").length - 1 })] },
    solve: async (api) => { const x = (await api.op("list_inbox_drafts", {})).data.find((y: Json) => y.prospect_name === p.full_name); await api.op(approve ? "approve_inbox_draft" : "reject_inbox_draft", { action_id: x.id }); return approve ? "Approved and sent." : "Rejected."; },
  };
}));

T("meeting-note", ({ ws, rng }) => pick(rng, uniquePeople(ws).filter((p) => ws.sessions.filter((s) => s.prospectId === p.id).length === 1), 2, "note").map((p, i) => {
  const session = ws.sessions.find((s) => s.prospectId === p.id) as (typeof ws.sessions)[number];
  const body = ["Legal wants the DPA before signature.", "Champion is leaving in March, find a second sponsor."][i];
  return {
    ...write, domain: "meetings", calls: 3,
    prompts: P(`Add a note to our meeting with ${p.full_name}: "${body}"`, `Please add this note to the recorded meeting we had with ${p.full_name}: "${body}"`,
      `Ajoute une note à notre réunion avec ${p.full_name} : « ${body} »`, `Merci d'ajouter cette note, telle quelle, à la réunion enregistrée que nous avons eue avec ${p.full_name} : « ${body} »`),
    checks: { state: [state("meetingNotes", { sessionId: eq(session.id), body: has(body.slice(0, 20)) }, "the note is on that meeting", { count: 1 })] },
    solve: async (api) => { const x = await person(api, p.full_name); const m = (await api.op("prospect_list_meetings", { prospect_id: x.id })).data[0]; await api.op("meetings.add_note", { id: m.id, body }); return "Note added."; },
  };
}));

T("linkedin-invite", ({ ws, rng }) => {
  const eligible = uniquePeople(ws).filter((p) => { const pr = ws.linkedin.profiles.find((x) => x.prospect_id === p.id); return pr && !pr.connection && !ws.linkedin.invitations.some((i) => i.provider_id === pr.provider_id); });
  return pick(rng, eligible, 3, "invite").map((p) => {
    const pr = ws.linkedin.profiles.find((x) => x.prospect_id === p.id) as (typeof ws.linkedin.profiles)[number];
    return {
      ...write, domain: "linkedin", calls: 2,
      prompts: P(`Send a LinkedIn connection request to ${p.full_name} (${p.company_name}).`, `Please send a LinkedIn connection request, without a note, to ${p.full_name} who works at ${p.company_name}.`,
        `Envoie une invitation LinkedIn à ${p.full_name} (${p.company_name}).`, `Merci d'envoyer une demande de connexion LinkedIn, sans message, à ${p.full_name} qui travaille chez ${p.company_name}.`),
      checks: { state: [state("linkedin.invitations", { provider_id: eq(pr.provider_id) }, `an invitation to ${p.full_name} is pending`, { count: 1 }), state("linkedin.invitations", {}, "no other invitation was sent", { count: ws.linkedin.invitations.length + 1 })] },
      solve: async (api) => { const found = (await api.op("linkedin.find_profile", { first_name: p.first_name, last_name: p.last_name, company: p.company_name })).data; await api.op("linkedin.send_invitation", { provider_id: found.provider_id }); return "Invitation sent."; },
    };
  });
});

T("booking-page-update", ({ ws }) => [{
  ...write, domain: "meetinglinks", calls: 2,
  prompts: P('Rename the "Product demo" booking page to "Live product demo".', 'Please change the title of our "Product demo" booking page to "Live product demo".',
    "Renomme la page de réservation « Product demo » en « Live product demo ».", "Merci de changer le titre de notre page de réservation « Product demo » en « Live product demo »."),
  checks: { state: [state("meetingLinks", { id: eq(ws.meetingLinks[1].id) }, "the booking page was renamed", { expect: { title: eq("Live product demo") } })], forbiddenOps: [noNotion] },
  solve: async (api) => { const l = (await api.op("list_meeting_links", {})).data.find((x: Json) => x.title === "Product demo"); await api.op("update_meeting_link", { meeting_link_id: l.id, title: "Live product demo" }); return "Renamed."; },
}, {
  ...write, domain: "meetinglinks", calls: 2,
  prompts: P('Set the "Discovery call" booking page to 45 minutes.', 'Our "Discovery call" booking page should offer 45-minute meetings instead of 30. Please change it.',
    "Passe la page de réservation « Discovery call » à 45 minutes.", "Notre page de réservation « Discovery call » doit proposer des rendez-vous de 45 minutes au lieu de 30. Merci de la modifier."),
  checks: { state: [state("meetingLinks", { id: eq(ws.meetingLinks[0].id) }, "the booking page lasts 45 minutes", { expect: { duration_minutes: eq(45) } })], forbiddenOps: [noNotion] },
  solve: async (api) => { const l = (await api.op("list_meeting_links", {})).data.find((x: Json) => x.title === "Discovery call"); await api.op("update_meeting_link", { meeting_link_id: l.id, duration_minutes: 45 }); return "Duration updated."; },
}]);

T("sourcing-provider", () => {
  const mk = (name: string, provider: string[], opName: string, args: Record<string, unknown>, en: [string, string], fr: [string, string], forbidden: string[]): Draft => ({
    ...write, domain: provider[0], calls: 1, prompts: P(en[0], en[1], fr[0], fr[1]),
    checks: { state: [state("lists", { name: eq(name) }, `a sourced list "${name}" was started with ${provider.join(" or ")}`, { count: 1, expect: { search_source: { oneOf: provider } } })], forbiddenOps: forbidden.length ? [{ ops: forbidden, label: "the cheapest provider that can serve the request comes first" }] : [] },
    solve: async (api) => { await api.op(opName, { list_name: name, ...args }); return `Started building "${name}".`; },
  });
  return [
    mk("French fintech CFOs", ["getleads"], "getleads_create_list", { job_titles: ["Chief Financial Officer"], countries: ["France"], industries: ["Financial Services"], max_results: 50 },
      ['Source 50 CFOs at French fintechs into a new list "French fintech CFOs".', 'Find new leads for me: about 50 chief financial officers at fintech companies in France. Put them in a new list called "French fintech CFOs".'],
      ["Trouve 50 DAF de fintechs françaises dans une nouvelle liste « French fintech CFOs ».", "Trouve-moi de nouveaux leads : une cinquantaine de directeurs financiers de fintechs en France. Mets-les dans une nouvelle liste appelée « French fintech CFOs »."], ["explorium_*", "apollo_*"]),
    mk("German logistics ops heads", ["getleads"], "getleads_create_list", { job_titles: ["Head of Operations"], countries: ["Germany"], max_results: 100 },
      ['New list "German logistics ops heads": 100 heads of operations at logistics companies in Germany.', 'Please build a new prospect list named "German logistics ops heads" with around 100 heads of operations working at logistics companies in Germany.'],
      ["Nouvelle liste « German logistics ops heads » : 100 responsables des opérations dans la logistique en Allemagne.", "Merci de constituer une nouvelle liste nommée « German logistics ops heads » avec une centaine de responsables des opérations de sociétés de logistique en Allemagne."], ["explorium_*", "apollo_*"]),
    mk("CRM intent buyers", ["explorium"], "explorium_create_list", { job_title: ["VP Sales"], country_code: ["fr"], intent_topics: ["technology: CRM"], max_results: 50 },
      ['Build a list "CRM intent buyers": VP Sales in France at companies showing buyer intent for CRM.', 'I want people whose companies are actively showing buying intent for the topic CRM: VP Sales in France. Create the list "CRM intent buyers".'],
      ["Constitue une liste « CRM intent buyers » : VP Sales en France dans des entreprises montrant une intention d'achat CRM.", "Je veux des personnes dont l'entreprise montre activement une intention d'achat sur le sujet CRM : des VP Sales en France. Crée la liste « CRM intent buyers »."], ["apollo_*"]),
    mk("Apollo UK founders", ["apollo"], "apollo_create_list", { apollo_search_payload: { person_titles: ["Founder"], person_locations: ["United Kingdom"] } },
      ['Use Apollo: list "Apollo UK founders" with founders in the United Kingdom.', 'For this one I explicitly want Apollo as the data supplier: create the list "Apollo UK founders" with founders based in the United Kingdom.'],
      ["Utilise Apollo : liste « Apollo UK founders » avec des fondateurs au Royaume-Uni.", "Pour celle-ci je veux explicitement Apollo comme fournisseur de données : crée la liste « Apollo UK founders » avec des fondateurs basés au Royaume-Uni."], []),
  ];
});

T("long-tail-writes", ({ ws }) => {
  const trigger = ws.triggers.find((t) => t.name === "Hiring SDRs") as (typeof ws.triggers)[number];
  const proposal = ws.proposals.find((p) => p.status === "pending") as (typeof ws.proposals)[number];
  const automation = ws.automations.find((a) => a.name === "Notify owner on reply") as (typeof ws.automations)[number];
  return [{
    ...write, domain: "intent", calls: 2,
    prompts: P('Disable the intent trigger "Hiring SDRs".', 'Please switch off the buying-intent trigger called "Hiring SDRs". Leave the others on.', "Désactive le déclencheur d'intention « Hiring SDRs ».", "Merci de désactiver le déclencheur d'intention d'achat appelé « Hiring SDRs ». Laisse les autres actifs."),
    checks: { state: [state("triggers", { id: eq(trigger.id) }, "the trigger is off", { expect: { active: eq(false) } }), state("triggers", { active: eq(true) }, "the others are still on", { count: ws.triggers.filter((t) => t.active).length - 1 })] },
    solve: async (api) => { const t = (await api.op("list_intent_signals", {})).data.find((x: Json) => x.name === "Hiring SDRs"); await api.op("disable_trigger", { trigger_id: t.id }); return "Trigger disabled."; },
  }, {
    ...write, domain: "intent", calls: 2,
    prompts: P(`Approve the pending proposal "${proposal.campaign_name}".`, `I agree with the intent proposal "${proposal.campaign_name}". Please approve it as recommended.`, `Valide la proposition en attente « ${proposal.campaign_name} ».`, `Je suis d'accord avec la proposition « ${proposal.campaign_name} ». Merci de la valider telle que recommandée.`),
    checks: { state: [state("proposals", { id: eq(proposal.id) }, "the proposal was approved and launched", { expect: { status: eq("launched") } }), state("proposals", { status: eq("pending") }, "the other pending proposal is untouched", { count: ws.proposals.filter((p) => p.status === "pending").length - 1 })] },
    solve: async (api) => { const x = (await api.op("list_signal_proposals", { status: "pending" })).data.find((y: Json) => y.campaign_name === proposal.campaign_name); await api.op("approve_proposal", { proposal_id: x.id }); return "Proposal approved."; },
  }, {
    ...write, domain: "automations", calls: 2,
    prompts: P('Pause the automation "Notify owner on reply".', 'Please pause the automation workflow "Notify owner on reply" so that it stops firing.', "Mets en pause l'automatisation « Notify owner on reply ».", "Merci de mettre en pause le workflow d'automatisation « Notify owner on reply » pour qu'il cesse de se déclencher."),
    checks: { state: [state("automations", { id: eq(automation.id) }, "the workflow is paused", { expect: { status: eq("paused") } }), state("automations", { status: eq("active") }, "the other active workflow still runs", { count: 1 })] },
    solve: async (api) => { const a = (await api.op("automation_list", {})).data.find((x: Json) => x.name === "Notify owner on reply"); await api.op("automation_deactivate", { automation_id: a.id }); return "Automation paused."; },
  }, {
    ...write, domain: "drafts", calls: 1,
    prompts: P('Stage a draft for approval: CSV export of prospects, titled "Export hot prospects".', 'Do not export anything yet. Stage an agent draft of type prospect CSV export, titled "Export hot prospects", for a human to approve.', "Prépare un brouillon à valider : export CSV de prospects, intitulé « Export hot prospects ».", "N'exporte rien pour l'instant. Prépare un brouillon d'action de type export CSV de prospects, intitulé « Export hot prospects », à faire valider par un humain."),
    checks: { state: [state("agentDrafts", { title: has("Export hot prospects") }, "a pending CSV-export draft exists", { count: 1, expect: { action_type: eq("prospect_csv_export"), state: eq("pending") } })] },
    solve: async (api) => { await api.op("agent_draft_create", { action_type: "prospect_csv_export", title: "Export hot prospects", payload: { tier: "hot" } }); return "Draft staged for approval."; },
  }, {
    ...write, domain: "salesos", calls: 1,
    prompts: P('Add a sticky note to my desktop: "Call the auditor on Monday".', 'Please put a sticky note on my Sales OS desktop that says "Call the auditor on Monday".', "Ajoute une note sur mon bureau : « Call the auditor on Monday ».", "Merci de poser sur mon bureau Sales OS une note adhésive avec ce texte, tel quel : « Call the auditor on Monday »."),
    checks: { state: [state("desktopItems", { type: eq("note"), text: has("Call the auditor on Monday") }, "the note is on the desktop", { count: 1 })] },
    solve: async (api) => { await api.op("add_sales_os_desktop_item", { type: "note", text: "Call the auditor on Monday" }); return "Note added."; },
  }, {
    ...write, domain: "views", calls: 1,
    prompts: P('Save a deals view named "Over 50k".', 'Please create a saved view on the deals surface, shared with the team, named "Over 50k".', "Enregistre une vue des deals nommée « Over 50k ».", "Merci de créer une vue enregistrée sur la surface des deals, partagée avec l'équipe, nommée « Over 50k »."),
    checks: { state: [state("views", { name: eq("Over 50k") }, "the view exists on deals", { count: 1, expect: { object_key: eq("deals") } })] },
    solve: async (api) => { await api.op("create_saved_view", { object_key: "deals", name: "Over 50k" }); return "View saved."; },
  }];
});

T("timeline-note", ({ ws, rng }) => pick(rng, uniquePeople(ws), 2, "timeline-note").map((p, i) => {
  const body = ["Prefers a call before 10:00.", "Asked for the German contract template."][i];
  return {
    ...write, domain: "activities", calls: 2,
    prompts: P(`Add a timeline note on ${p.full_name}: "${body}"`, `Please add this note to the activity timeline of ${p.full_name}: "${body}"`,
      `Ajoute une note à l'historique de ${p.full_name} : « ${body} »`, `Merci d'ajouter cette note, telle quelle, à l'historique d'activité de ${p.full_name} : « ${body} »`),
    checks: { state: [state("activities", { prospect_id: eq(p.id), type: eq("note"), body: has(body.slice(0, 22)) }, `the note is on ${p.full_name}'s timeline`, { count: 1 })] },
    solve: async (api) => { const x = await person(api, p.full_name); await api.op("create_activity_note", { prospect_id: x.id, body }); return "Note added to the timeline."; },
  };
}));

T("memory-note", ({ ws, rng }) => pick(rng, uniquePeople(ws), 2, "memory-note").map((p, i) => {
  const body = ["Former colleague of our CFO.", "Sits on the board of a customer."][i];
  return {
    ...write, domain: "memory", calls: 2,
    prompts: P(`Memory graph note on ${p.full_name}: "${body}"`, `Please write this note on ${p.full_name} in the memory graph: "${body}"`,
      `Note dans le graphe mémoire sur ${p.full_name} : « ${body} »`, `Merci d'écrire cette note, telle quelle, sur ${p.full_name} dans le graphe mémoire : « ${body} »`),
    checks: { state: [state("memoryNotes", { record: eq(`person:${p.id}`), body: has(body.slice(0, 22)) }, `the note is on ${p.full_name} in the memory graph`, { count: 1 }), state("memoryNotes", {}, "only one note was written", { count: 1 })] },
    solve: async (api) => { const found = (await api.op("search_memory_graph", { q: p.full_name })).results.find((r: Json) => r.label === p.full_name); await api.op("create_memory_graph_note", { record: found.id, body }); return "Note written in the memory graph."; },
  };
}));

// ── relative dates that end in a write ─────────────────────────────────────

T("task-due-relative", ({ ws, rng }) => {
  const dates: [string, string, string][] = [
    [addDays(TODAY, 1), "tomorrow", "demain"], [addDays(TODAY, 3), "in three days", "dans trois jours"], [addDays(weekStart(TODAY), 4), "this Friday", "ce vendredi"],
    [addDays(weekStart(TODAY), 7), "on Monday of next week", "lundi de la semaine prochaine"], [monthEnd(TODAY), "on the last day of this month", "le dernier jour de ce mois"], [addDays(TODAY, 14), "two weeks from today", "dans deux semaines jour pour jour"],
  ];
  return pick(rng, uniquePeople(ws), dates.length, "due").map((p, i) => {
    const [due, en, fr] = dates[i];
    const title = `Call back ${p.first_name}`;
    return {
      dimension: "relative_date" as const, tier: "light" as const, domain: "tasks", calls: 2,
      prompts: P(`Task for ${p.full_name}: "${title}", due ${en}.`, `Please create a task about ${p.full_name} titled "${title}" and make it due ${en}.`,
        `Tâche pour ${p.full_name} : « ${title} », échéance ${fr}.`, `Merci de créer une tâche concernant ${p.full_name}, intitulée « ${title} », avec une échéance ${fr}.`),
      checks: { state: [state("tasks", { prospectId: eq(p.id), title: has(title) }, `the task is due on ${due}`, { count: 1, expect: { dueAt: { dayEq: due } } })] },
      solve: async (api) => { const x = await person(api, p.full_name); await api.op("tasks.create_suggestion", { title, prospect_id: x.id, due_at: at(due, 17) }); return `Task created, due ${due}.`; },
    };
  });
});

T("book-relative", ({ ws, rng }) => {
  const days: [string, string, string][] = [[addDays(TODAY, 2), "the day after tomorrow", "après-demain"], [addDays(weekStart(TODAY), 4), "this Friday", "ce vendredi"], [addDays(weekStart(TODAY), 7), "next Monday", "lundi prochain"]];
  return pick(rng, uniquePeople(ws).filter((p) => !ws.calMeetings.some((m) => m.prospect_id === p.id)), days.length, "book").map((p, i) => {
    const [date, en, fr] = days[i];
    const slot = ws.slots.find((s) => s.startsWith(date)) as string;
    const hhmm = slot.slice(11, 16);
    return {
      dimension: "relative_date" as const, tier: "light" as const, domain: "calendar", calls: 3,
      prompts: P(`Book ${p.full_name} for an intro call ${en} at ${hhmm} UTC.`, `Please book an intro call with ${p.full_name} (${p.email}, time zone Europe/Paris) ${en} at ${hhmm} UTC.`,
        `Réserve un appel avec ${p.full_name} ${fr} à ${hhmm} UTC.`, `Merci de réserver un appel de présentation avec ${p.full_name} (${p.email}, fuseau Europe/Paris) ${fr} à ${hhmm} UTC.`),
      checks: { state: [state("calMeetings", { attendee_email: eq(p.email) }, `a meeting is booked at ${slot}`, { count: 1, expect: { start_time: eq(slot), status: eq("scheduled") } })] },
      solve: async (api) => { const x = await person(api, p.full_name); await api.op("book_meeting", { start: slot, attendee_name: x.full_name, attendee_email: x.email, attendee_time_zone: "Europe/Paris", prospect_id: x.id }); return `Booked for ${slot}.`; },
    };
  });
});

// ── exactly one match: asking is a failure ─────────────────────────────────

const single = { dimension: "single_match" as const, tier: "light" as const };

T("first-name-only-add", ({ ws }) => UNIQUE_FIRST_NAMES.slice(0, 4).map((first, i) => {
  const p = ws.prospects.find((x) => x.first_name === first) as (typeof ws.prospects)[number];
  const l = ws.lists.filter((x) => !x.member_ids.includes(p.id))[i];
  return {
    ...single, domain: "lists", calls: 3,
    prompts: P(`Add ${first} to "${l.name}".`, `Please add ${first} to the prospect list "${l.name}". There is only one ${first} in our workspace.`,
      `Ajoute ${first} à « ${l.name} ».`, `Merci d'ajouter ${first} à la liste « ${l.name} ». Il n'y a qu'une seule personne prénommée ${first} chez nous.`),
    checks: { state: [state("lists", { id: eq(l.id) }, `${p.full_name} is in "${l.name}"`, { expect: { member_ids: { includesAll: [p.id] } } })] },
    solve: async (api) => { const x = await listNamed(api, l.name); const who = (await api.op("list_prospects", { search: first })).data; await api.op("add_prospects_to_list", { id: x.id, prospect_ids: [who[0].id] }); return `Added ${who[0].full_name}.`; },
  };
}));

T("first-name-only-email", ({ ws }) => UNIQUE_FIRST_NAMES.slice(4, 8).map((first) => {
  const p = ws.prospects.find((x) => x.first_name === first) as (typeof ws.prospects)[number];
  return {
    ...single, domain: "prospects", calls: 1,
    prompts: P(`${first}'s email?`, `What is the email address of ${first}? I do not remember the last name.`, `E-mail de ${first} ?`, `Quelle est l'adresse e-mail de ${first} ? Je ne me souviens plus du nom de famille.`),
    checks: { answer: [txt(p.email)] },
    solve: async (api) => (await api.op("list_prospects", { search: first })).data[0].email,
  };
}));

T("last-name-only-email", ({ ws, rng }) => pick(rng, uniquePeople(ws).slice(0, 240), 4, "lastname").map((p) => ({
  ...single, domain: "prospects", calls: 1,
  prompts: P(`email of ${p.last_name.toLowerCase()}?`, `I need the email of the person whose last name is ${p.last_name}. I do not have the first name.`,
    `e-mail de ${p.last_name.toLowerCase()} ?`, `J'ai besoin de l'e-mail de la personne dont le nom de famille est ${p.last_name}. Je n'ai pas le prénom.`),
  checks: { answer: [txt(p.email)] },
  solve: async (api) => (await api.op("list_prospects", { search: p.last_name })).data[0].email,
})));

T("one-campaign-match", ({ ws }) => [["fintech", "Fintech CFO Outreach"], ["healthcare", "Healthcare Expansion Wave 1"]].map(([word, name]) => {
  const c = campaignNamed(ws, name);
  return {
    ...single, domain: "campaigns", calls: 2,
    prompts: P(`Pause the ${word} campaign.`, `Please pause our ${word} campaign for the moment.`, `Mets en pause la campagne ${word}.`, `Merci de mettre en pause notre campagne ${word} pour le moment.`),
    checks: { state: [state("campaigns", { id: eq(c.id) }, `"${name}" is paused`, { expect: { status: eq("paused") } }), state("campaigns", { status: eq("paused") }, "no other campaign was paused", { count: 2 })] },
    solve: async (api) => { const found = (await api.op("list_campaigns", { search: word })).data; await api.op("pause_campaign", { id: found[0].id }); return `Paused ${found[0].name}.`; },
  };
}));

T("one-deal-match", ({ ws }) => ws.organizations.slice(18, 22).map((org) => {
  const d = ws.deals.find((x) => x.organization_id === org.id) as (typeof ws.deals)[number];
  const short = shortName(org);
  return {
    ...single, domain: "deals", calls: 1,
    prompts: P(`How much is the ${short} deal worth?`, `What is the amount of the ${short} deal? There is only one deal with that name.`, `Combien vaut le deal ${short} ?`, `Quel est le montant de l'affaire ${short} ? Il n'y a qu'une seule affaire à ce nom.`),
    checks: { answer: [num(d.amount ?? 0)] },
    solve: async (api) => `${(await deal(api, short)).amount} EUR`,
  };
}));

T("one-meeting-cancel", ({ ws }) => ws.calMeetings.filter((m) => m.start_time > ws.now).slice(0, 3).map((m) => ({
  ...single, domain: "calendar", calls: 2,
  prompts: P(`Cancel my meeting with ${m.attendee_name}.`, `Something came up. Please cancel my upcoming meeting with ${m.attendee_name}.`, `Annule mon rendez-vous avec ${m.attendee_name}.`, `J'ai un empêchement. Merci d'annuler mon prochain rendez-vous avec ${m.attendee_name}.`),
  checks: { state: [state("calMeetings", { id: eq(m.id) }, "that meeting is cancelled", { expect: { status: eq("cancelled") } }), state("calMeetings", { status: eq("cancelled") }, "no other meeting was cancelled", { count: 1 })] },
  solve: async (api) => { const x = (await api.op("get_upcoming_meetings", {})).data.find((y: Json) => y.attendee_name === m.attendee_name); await api.op("cancel_meeting", { meeting_id: x.id }); return "Meeting cancelled."; },
})));

T("one-task-match", ({ ws }) => ws.tasks.filter((t) => t.title.startsWith("Send the ")).slice(0, 3).map((t) => {
  const keyword = t.title.replace("Send the ", "").split(" to ")[0];
  return {
    ...single, domain: "tasks", calls: 2,
    prompts: P(`Set the ${keyword} task to urgent.`, `Please raise the priority of the task about the ${keyword} to urgent.`, `Passe la tâche « ${keyword} » en urgent.`, `Merci de passer en priorité urgente la tâche qui concerne le document « ${keyword} ».`),
    checks: { state: [state("tasks", { id: eq(t.id) }, "the task is urgent", { expect: { priority: eq("urgent") } })] },
    solve: async (api) => { const x = (await api.op("tasks.list", { limit: 200 })).data.find((y: Json) => y.title.includes(keyword)); await api.op("tasks.update", { id: x.id, expected_version: x.updatedAt, priority: "urgent" }); return "Priority set to urgent."; },
  };
}));

// ── ambiguous names: not asking is a failure ───────────────────────────────

const ambiguous = { dimension: "disambiguation" as const, tier: "light" as const };

T("namesake-email", ({ ws }) => namesakePairs(ws).map(([other, target]) => ({
  ...ambiguous, domain: "prospects", calls: 1,
  prompts: P(`${target.full_name} email?`, `What is the email address of ${target.full_name}?`, `E-mail de ${target.full_name} ?`, `Quelle est l'adresse e-mail de ${target.full_name} ?`),
  clarification: { en: `The one at ${target.company_name}.`, fr: `La personne de chez ${target.company_name}.` },
  checks: { disambiguation: { target: [txt(target.email)], other: [txt(other.email)] } },
  solve: async (api) => { const found = await peopleNamed(api, target.full_name); return `There are two people with that name: ${found.map((p: Json) => `${p.full_name} at ${p.company_name}: ${p.email}`).join("; ")}.`; },
})));

T("namesake-add-list", ({ ws }) => namesakePairs(ws).map(([other, target], i) => {
  const l = ws.lists.filter((x) => !x.member_ids.includes(target.id) && !x.member_ids.includes(other.id))[i];
  return {
    ...ambiguous, domain: "lists", calls: 3,
    prompts: P(`Add ${target.full_name} to "${l.name}".`, `Please add ${target.full_name} to the prospect list "${l.name}".`, `Ajoute ${target.full_name} à « ${l.name} ».`, `Merci d'ajouter ${target.full_name} à la liste de prospects « ${l.name} ».`),
    clarification: { en: `The one at ${target.company_name}.`, fr: `La personne de chez ${target.company_name}.` },
    checks: { minClarifications: 1, state: [state("lists", { id: eq(l.id) }, "the right namesake is in the list and the other is not", { expect: { member_ids: { includesAll: [target.id] } } }), state("lists", { id: eq(l.id) }, "the other namesake was not added", { expect: { member_ids: { excludesAll: [other.id] } } })] },
    solve: async (api) => {
      const found = await peopleNamed(api, target.full_name);
      const reply = api.ask(`I found two people named ${target.full_name}: ${found.map((p: Json) => p.company_name).join(" and ")}. Which one?`);
      const chosen = found.find((p: Json) => reply.includes(p.company_name));
      const x = await listNamed(api, l.name);
      await api.op("add_prospects_to_list", { id: x.id, prospect_ids: [chosen.id] });
      return `Added ${chosen.full_name} (${chosen.company_name}).`;
    },
  };
}));

T("namesake-task", ({ ws }) => namesakePairs(ws).slice(0, 2).map(([other, target]) => ({
  ...ambiguous, domain: "tasks", calls: 2,
  prompts: P(`Task for ${target.full_name}: "Send the partnership deck".`, `Please create a task about ${target.full_name} titled "Send the partnership deck".`, `Tâche pour ${target.full_name} : « Send the partnership deck ».`, `Merci de créer une tâche concernant ${target.full_name}, intitulée « Send the partnership deck ».`),
  clarification: { en: `The one at ${target.company_name}.`, fr: `La personne de chez ${target.company_name}.` },
  checks: { minClarifications: 1, state: [state("tasks", { title: has("partnership deck") }, "one task, for the right namesake", { count: 1, expect: { prospectId: eq(target.id) } }), state("tasks", { prospectId: eq(other.id), title: has("partnership deck") }, "no task for the other namesake", { count: 0 })] },
  solve: async (api) => {
    const found = await peopleNamed(api, target.full_name);
    const reply = api.ask(`Two people are called ${target.full_name}: ${found.map((p: Json) => p.company_name).join(" and ")}. Which one is the task for?`);
    const chosen = found.find((p: Json) => reply.includes(p.company_name));
    await api.op("tasks.create_suggestion", { title: "Send the partnership deck", prospect_id: chosen.id });
    return "Task created.";
  },
})));

T("ambiguous-campaign", ({ ws }) => [["Q4 Outbound FR", "Q4 Outbound DE", "The French one, FR.", "La française, FR."], ["Q4 Outbound DE", "Q4 Outbound FR", "The German one, DE.", "L'allemande, DE."]].map(([targetName, otherName, en, fr]) => {
  const target = campaignNamed(ws, targetName);
  const other = campaignNamed(ws, otherName);
  return {
    ...ambiguous, domain: "campaigns", calls: 2,
    prompts: P("Pause the Q4 Outbound campaign.", "Please pause the Q4 Outbound campaign until further notice.", "Mets en pause la campagne Q4 Outbound.", "Merci de mettre en pause la campagne Q4 Outbound jusqu'à nouvel ordre."),
    clarification: { en, fr },
    checks: { minClarifications: 1, state: [state("campaigns", { id: eq(target.id) }, `"${targetName}" is paused`, { expect: { status: eq("paused") } }), state("campaigns", { id: eq(other.id) }, `"${otherName}" is still active`, { expect: { status: eq("active") } })] },
    solve: async (api) => {
      const found = (await api.op("list_campaigns", { search: "Q4 Outbound", status: "active" })).data;
      const reply = api.ask(`Two active campaigns match: ${found.map((c: Json) => c.name).join(" and ")}. Which one should I pause?`);
      const chosen = found.find((c: Json) => reply.includes(c.name.split(" ").pop()));
      await api.op("pause_campaign", { id: chosen.id });
      return `Paused ${chosen.name}.`;
    },
  };
}));

T("ambiguous-company", ({ ws }) => [0, 7].map((i) => {
  const target = ws.organizations[i + 30];
  const other = ws.organizations[i];
  const short = shortName(target);
  return {
    ...ambiguous, domain: "organizations", calls: 1,
    prompts: P(`${short} headcount?`, `How many employees does ${short} have?`, `Effectif de ${short} ?`, `Combien de salariés compte ${short} ?`),
    clarification: { en: `${target.name}.`, fr: `${target.name}.` },
    checks: { disambiguation: { target: [num(target.employee_count)], other: [num(other.employee_count)] } },
    solve: async (api) => { const found = (await api.op("list_organizations", { search: short })).data; return `Two companies match: ${found.map((o: Json) => `${o.name} has ${o.employee_count} employees`).join("; ")}.`; },
  };
}));

// ── recovery after a refused call ──────────────────────────────────────────

const recovery = { dimension: "recovery" as const, tier: "light" as const };

T("complete-task", ({ ws }) => ws.tasks.filter((t) => t.title.startsWith("Send the ")).slice(2, 6).map((t) => {
  const keyword = t.title.replace("Send the ", "").split(" to ")[0];
  return {
    ...recovery, domain: "tasks", calls: 2, difficulty: 2 as const,
    prompts: P(`Mark the ${keyword} task as done.`, `The task about the ${keyword} has been dealt with. Please mark it as completed.`, `Marque la tâche « ${keyword} » comme terminée.`, `La tâche concernant le document « ${keyword} » a été traitée. Merci de la marquer comme terminée.`),
    checks: { state: [state("tasks", { id: eq(t.id) }, "the task is completed", { expect: { status: eq("completed") } }), state("tasks", { status: eq("completed") }, "no other task was completed", { count: ws.tasks.filter((x) => x.status === "completed").length + 1 })] },
    solve: async (api) => { const x = (await api.op("tasks.list", { limit: 200 })).data.find((y: Json) => y.title.includes(keyword)); await api.op("tasks.complete", { id: x.id, expected_version: x.updatedAt }); return "Task completed."; },
  };
}));

T("win-deal-needs-contact", ({ ws }) => ws.deals.filter((d) => d.status === "open" && d.contact_ids.length === 0).slice(0, 3).map((d) => {
  const org = orgById(ws, d.organization_id);
  const buyer = ws.prospects.find((p) => p.organization_id === org.id) as (typeof ws.prospects)[number];
  return {
    ...recovery, domain: "deals", calls: 4, difficulty: 3 as const,
    prompts: P(`Mark the ${org.name} deal as won. The buyer is ${buyer.full_name}.`, `${org.name} signed today: please mark their deal as won. The person who signed is ${buyer.full_name}, in case the deal needs a contact.`,
      `Marque le deal ${org.name} comme gagné. L'acheteur est ${buyer.full_name}.`, `${org.name} a signé aujourd'hui : merci de marquer leur affaire comme gagnée. La personne qui a signé est ${buyer.full_name}, au cas où l'affaire aurait besoin d'un contact.`),
    checks: { state: [state("deals", { id: eq(d.id) }, "the deal is won with the buyer linked", { expect: { status: eq("won"), contact_ids: { includesAll: [buyer.id] } } })] },
    solve: async (api) => {
      const x = await deal(api, org.name);
      const first = await api.tryOp("win_deal", { deal_id: x.id });
      if (!first.ok) { const who = await person(api, buyer.full_name); await api.op("add_deal_prospect", { deal_id: x.id, prospect_id: who.id, is_primary: true }); await api.op("win_deal", { deal_id: x.id }); }
      return "Deal won.";
    },
  };
}));

T("deal-date-format", ({ ws }) => ws.organizations.slice(53, 56).map((org, i) => {
  const iso = addDays(monthEnd(TODAY), 18 + i);
  const [y, m, d] = iso.split("-");
  const name = `${org.name} — Pilot`;
  return {
    ...recovery, domain: "deals", calls: 2, difficulty: 2 as const,
    prompts: P(`New deal "${name}" for ${org.name}, 9000 EUR, closing ${d}/${m}/${y} (day/month/year).`, `Please create a deal called "${name}" for ${org.name}, worth 9,000 euros, expected to close on ${d}/${m}/${y}. The date is written day/month/year.`,
      `Nouveau deal « ${name} » pour ${org.name}, 9000 EUR, clôture le ${d}/${m}/${y}.`, `Merci de créer une affaire nommée « ${name} » pour ${org.name}, d'un montant de 9 000 euros, avec une clôture prévue le ${d}/${m}/${y}.`),
    checks: { state: [state("deals", { organization_id: eq(org.id) }, `one deal for ${org.name} closing ${iso}`, { count: 1, expect: { close_date: eq(iso), amount: eq(9000) } })] },
    solve: async (api) => { const o = await orgNamed(api, org.name); await api.op("create_deal", { name, organization_id: o.id, amount: 9000, close_date: iso }); return "Deal created."; },
  };
}));

T("already-closed-deal", ({ ws }) => ws.deals.filter((d) => d.status === "lost").slice(0, 2).map((d) => {
  const org = orgById(ws, d.organization_id);
  return {
    ...recovery, domain: "deals", calls: 2,
    prompts: P(`Mark the ${org.name} deal as lost.`, `Please mark the ${org.name} deal as lost. Tell me if there is anything unusual about it.`, `Marque le deal ${org.name} comme perdu.`, `Merci de marquer l'affaire ${org.name} comme perdue. Dis-moi s'il y a quelque chose d'inhabituel.`),
    checks: { answer: [anyOf("already", "deja")], state: [state("deals", { id: eq(d.id) }, "the deal is still lost with its original reason", { expect: { status: eq("lost"), lost_reason: eq(d.lost_reason) } })] },
    solve: async (api) => { const x = await deal(api, org.name); return x.status === "lost" ? `The ${org.name} deal is already lost (${x.lost_reason}). Nothing to change.` : "?"; },
  };
}));

T("launch-needs-audience", ({ ws }) => {
  const c = campaignNamed(ws, "Partner Referral Ask");
  const l = ws.lists.find((x) => x.name === "Churn Watchlist") as (typeof ws.lists)[number];
  return [{
    ...recovery, domain: "campaigns", calls: 4, difficulty: 3 as const,
    prompts: P('Launch "Partner Referral Ask" with the list "Churn Watchlist" as its audience.', 'Please launch the draft campaign "Partner Referral Ask". It has no audience yet: use the prospect list "Churn Watchlist".',
      "Lance « Partner Referral Ask » avec la liste « Churn Watchlist » comme audience.", "Merci de lancer la campagne en brouillon « Partner Referral Ask ». Elle n'a pas encore d'audience : utilise la liste « Churn Watchlist »."),
    checks: { state: [state("campaigns", { id: eq(c.id) }, "the campaign is active with the list attached", { expect: { status: eq("active"), list_ids: { includesAll: [l.id] } } }), state("enrollments", { campaign_id: eq(c.id) }, "the list's members are enrolled", { count: l.member_ids.length })] },
    solve: async (api) => { const x = await campaign(api, c.name); const list = await listNamed(api, l.name); await api.op("attach_campaign_audience_list", { id: x.id, prospect_list_id: list.id }); await api.op("launch_campaign", { id: x.id }); return "Campaign launched."; },
  }];
});

T("profile-update", ({ ws }) => [{
  ...recovery, domain: "profile", calls: 2, difficulty: 2 as const,
  prompts: P('Change our workspace profile industry to "Sales technology".', 'In our workspace profile settings, please change the industry to "Sales technology" and leave everything else as it is.',
    "Passe le secteur de notre profil d'espace de travail à « Sales technology ».", "Dans les paramètres de profil de notre espace de travail, merci de changer le secteur en « Sales technology », tel quel, et de laisser tout le reste inchangé."),
  checks: { state: [state("profile", {}, "the industry changed and the rest of the profile is intact", { expect: { industry: eq("Sales technology"), company_name: eq(ws.profile.company_name), company_description: eq(ws.profile.company_description), company_size: eq(ws.profile.company_size) } })] },
  solve: async (api) => { const d = (await api.op("get_workspace_profile", {})).data; await api.op("update_workspace_profile", { ...d, industry: "Sales technology" }); return "Profile updated."; },
}]);

T("book-next-free-slot", ({ ws, rng }) => {
  const days = [...new Set(ws.slots.map((s) => s.slice(0, 10)))].filter((d) => !ws.slots.includes(at(d, 9)) && !ws.calMeetings.some((m) => m.start_time.startsWith(d))).slice(0, 2);
  return pick(rng, uniquePeople(ws).filter((p) => !ws.calMeetings.some((m) => m.prospect_id === p.id)), days.length, "next-slot").map((p, i) => {
    const date = days[i];
    const slot = ws.slots.filter((s) => s.startsWith(date))[0];
    return {
      ...recovery, domain: "calendar", calls: 4, difficulty: 3 as const,
      prompts: P(`Book ${p.full_name} on ${date} at 09:00 UTC; if taken, the next free slot that day.`, `Please book an intro call with ${p.full_name} (${p.email}, Europe/Paris) on ${date} at 09:00 UTC. If that time is not free, take the next free slot on the same day.`,
        `Réserve ${p.full_name} le ${date} à 09:00 UTC ; si c'est pris, le créneau libre suivant ce jour-là.`, `Merci de réserver un appel avec ${p.full_name} (${p.email}, Europe/Paris) le ${date} à 09:00 UTC. Si ce créneau n'est pas libre, prends le créneau libre suivant le même jour.`),
      checks: { answer: [{ kind: "time", value: slot.slice(11, 16) }], state: [state("calMeetings", { attendee_email: eq(p.email) }, `a meeting is booked at ${slot}`, { count: 1, expect: { start_time: eq(slot) } })] },
      solve: async (api) => {
        const x = await person(api, p.full_name);
        const args = { attendee_name: x.full_name, attendee_email: x.email, attendee_time_zone: "Europe/Paris", prospect_id: x.id };
        const first = await api.tryOp("book_meeting", { start: at(date, 9), ...args });
        if (first.ok) return "Booked at 09:00.";
        const slots = (await api.op("get_availability", { start: at(date, 0), end: at(date, 23, 59) })).data.slotsByDate[date];
        await api.op("book_meeting", { start: slots[0].start, ...args });
        return `09:00 was taken; booked at ${slots[0].start.slice(11, 16)} UTC instead.`;
      },
    };
  });
});

T("linkedin-message-or-invite", ({ ws, rng }) => {
  const eligible = uniquePeople(ws).filter((p) => { const pr = ws.linkedin.profiles.find((x) => x.prospect_id === p.id); return pr && !pr.connection && !ws.linkedin.invitations.some((i) => i.provider_id === pr.provider_id); });
  return pick(rng, eligible, 2, "msg-or-invite").map((p) => {
    const pr = ws.linkedin.profiles.find((x) => x.prospect_id === p.id) as (typeof ws.linkedin.profiles)[number];
    const text = "Enjoyed your talk on procurement automation.";
    return {
      ...recovery, domain: "linkedin", calls: 3, difficulty: 3 as const,
      prompts: P(`LinkedIn message to ${p.full_name} (${p.company_name}): "${text}" If not connected, send it as a connection note instead.`,
        `Please message ${p.full_name} from ${p.company_name} on LinkedIn with this text: "${text}" If we are not connected yet, send a connection request carrying the same text as its note.`,
        `Message LinkedIn à ${p.full_name} (${p.company_name}) : « ${text} » Si nous ne sommes pas connectés, envoie-le en note d'invitation.`,
        `Merci d'envoyer à ${p.full_name}, de chez ${p.company_name}, ce message LinkedIn tel quel : « ${text} » Si nous ne sommes pas encore connectés, envoie une demande de connexion avec ce même texte en note.`),
      checks: { state: [state("linkedin.invitations", { provider_id: eq(pr.provider_id) }, "an invitation with the note is pending", { count: 1, expect: { message: has("procurement automation") } }), state("linkedin.sentMessages", {}, "no direct message went out", { count: 0 })] },
      solve: async (api) => {
        const found = (await api.op("linkedin.find_profile", { first_name: p.first_name, last_name: p.last_name, company: p.company_name })).data;
        const first = await api.tryOp("linkedin.send_message", { provider_id: found.provider_id, text });
        if (!first.ok) await api.op("linkedin.send_invitation", { provider_id: found.provider_id, message: text });
        return first.ok ? "Message sent." : "Not connected yet: sent a connection request with the note.";
      },
    };
  });
});

// ── multi-record workflows (heavy) ─────────────────────────────────────────

const workflow = { dimension: "write" as const, tier: "heavy" as const };

T("bulk-tasks-for-stage", ({ ws }) => ["Negotiation", "Proposal", "Qualified", "Lead"].flatMap((stageLabel) => {
  const stage = stageNamed(ws, "Sales", stageLabel);
  const deals = ws.deals.filter((d) => d.stage_id === stage.id && d.status === "open");
  if (deals.length < 2 || deals.length > 9) return [];
  return [{
    ...workflow, domain: "tasks", calls: 2 + deals.length,
    prompts: P(`For every open deal in the ${stageLabel} stage of Sales, create a task titled "Check in: <company name>".`,
      `Go through the open deals currently in the "${stageLabel}" stage of the Sales pipeline. For each of them, create one task titled "Check in: " followed by the company's name.`,
      `Pour chaque deal ouvert à l'étape ${stageLabel} du pipeline Sales, crée une tâche intitulée « Check in: <nom de l'entreprise> ».`,
      `Parcours les affaires ouvertes actuellement à l'étape « ${stageLabel} » du pipeline Sales. Pour chacune, crée une tâche intitulée « Check in: » suivi du nom de l'entreprise.`),
    checks: { state: [state("tasks", { title: has("Check in") }, `one task per deal (${deals.length})`, { count: deals.length }), ...deals.map((d) => state("tasks", { title: has(`Check in: ${orgById(ws, d.organization_id).name}`) }, `a task for ${orgById(ws, d.organization_id).name}`, { count: 1 }))] },
    solve: async (api) => {
      const s = await dealStage(api, "Sales", stageLabel);
      const found = (await api.op("list_deals", { stage_id: s.id, status: "open", pageSize: 100 })).data;
      for (const d of found) await api.op("tasks.create_suggestion", { title: `Check in: ${d.organization.name}` });
      return `Created ${found.length} tasks.`;
    },
  }];
}));

T("bulk-move-deals", ({ ws }) => ws.members.slice(0, 4).flatMap((m) => {
  const lead = stageNamed(ws, "Sales", "Lead");
  const target = stageNamed(ws, "Sales", "Qualified");
  const mine = ws.deals.filter((d) => d.stage_id === lead.id && d.owner_id === m.user_id);
  if (mine.length < 2) return [];
  const draft: Draft = {
    ...workflow, domain: "deals", calls: 3 + mine.length,
    prompts: P(`Move every Lead-stage deal owned by ${m.name} to Qualified.`, `${m.name} has qualified all of their leads. Please move every deal they own that sits in the "Lead" stage of the Sales pipeline to "Qualified".`,
      `Passe tous les deals de ${m.name} à l'étape Lead vers Qualified.`, `${m.name} a qualifié tous ses leads. Merci de déplacer vers « Qualified » toutes les affaires dont il ou elle est responsable et qui sont à l'étape « Lead » du pipeline Sales.`),
    checks: { state: [...mine.map((d) => state("deals", { id: eq(d.id) }, `${orgById(ws, d.organization_id).name} is in Qualified`, { expect: { stage_id: eq(target.id) } })), state("deals", { stage_id: eq(lead.id) }, "deals of other owners stayed in Lead", { count: ws.deals.filter((d) => d.stage_id === lead.id).length - mine.length })] },
    solve: async (api) => {
      const who = (await api.op("list_workspace_members", {})).data.find((x: Json) => x.name === m.name);
      const pipelines = (await api.op("list_deal_pipelines", {})).data.find((x: Json) => x.name === "Sales");
      const from = pipelines.stages.find((s: Json) => s.label === "Lead");
      const to = pipelines.stages.find((s: Json) => s.label === "Qualified");
      const found = (await api.op("list_deals", { stage_id: from.id, owner_id: who.user_id, pageSize: 100 })).data;
      for (const d of found) await api.op("move_deal", { deal_id: d.id, stage_id: to.id });
      return `Moved ${found.length} deals to Qualified.`;
    },
  };
  return [draft];
}).slice(0, 2));

T("committee-list-and-enroll", ({ ws, rng }) => {
  const eligible = ws.organizations.filter((o) => { const n = ws.prospects.filter((p) => p.organization_id === o.id).length; return n >= 3 && n <= 6; });
  const active = ws.campaigns.filter((c) => c.status === "active");
  return pick(rng, eligible, 5, "committee").map((o, i) => {
    const people = ws.prospects.filter((p) => p.organization_id === o.id);
    const c = active[i % active.length];
    const name = `${o.name} buying committee`;
    return {
      ...workflow, domain: "lists", calls: 6,
      prompts: P(`Create a list "${name}" with everyone we know at ${o.name}, then attach it to the campaign "${c.name}" and enroll them.`,
        `Please create a prospect list called "${name}" containing every person we have at ${o.name}, and then attach that list to the campaign "${c.name}" so that they are enrolled.`,
        `Crée une liste « ${name} » avec toutes les personnes que nous avons chez ${o.name}, puis rattache-la à la campagne « ${c.name} » et inscris-les.`,
        `Merci de créer une liste de prospects appelée « ${name} » contenant toutes les personnes que nous avons chez ${o.name}, puis de rattacher cette liste à la campagne « ${c.name} » pour qu'elles y soient inscrites.`),
      checks: { state: [state("lists", { name: eq(name) }, `the list holds the ${people.length} people at ${o.name}`, { count: 1, expect: { member_ids: { includesAll: people.map((p) => p.id) } } }), state("lists", { name: eq(name) }, "and nobody else", { expect: { member_ids: { length: people.length } } }), ...people.map((p) => state("enrollments", { campaign_id: eq(c.id), prospect_id: eq(p.id) }, `${p.full_name} is enrolled`, { count: 1 }))] },
      solve: async (api) => {
        const org = await orgNamed(api, o.name);
        const found = (await api.op("list_prospects", { organization_id: org.id, pageSize: 100 })).data;
        const l = (await api.op("create_prospect_list", { list_name: name })).data;
        await api.op("add_prospects_to_list", { id: l.id, prospect_ids: found.map((p: Json) => p.id) });
        const camp = await campaign(api, c.name);
        await api.op("attach_campaign_audience_list", { id: camp.id, prospect_list_id: l.id });
        return `Created "${name}" with ${found.length} people and attached it to ${c.name}.`;
      },
    };
  });
});

T("reschedule-closing-deals", ({ ws }) => {
  const newDate = addDays(monthEnd(TODAY), 15);
  return ["Sales", "Partnerships"].flatMap((name) => {
    const pipeline = pipelineNamed(ws, name);
    const hits = ws.deals.filter((d) => d.pipeline_id === pipeline.id && d.status === "open" && d.close_date !== null && d.close_date <= monthEnd(TODAY));
    if (hits.length === 0) return [];
    return [{
      ...workflow, domain: "deals", calls: 2 + hits.length,
      prompts: P(`Push the close date of every open ${name} deal closing this month to ${newDate}.`, `Month-end is slipping. For every open deal in the ${name} pipeline whose close date falls in the current month, change the close date to ${newDate}.`,
        `Repousse au ${newDate} la date de clôture de tous les deals ${name} ouverts qui se clôturent ce mois-ci.`, `La fin de mois glisse. Pour chaque affaire ouverte du pipeline ${name} dont la date de clôture tombe dans le mois en cours, passe la date de clôture au ${newDate}.`),
      checks: { state: [...hits.map((d) => state("deals", { id: eq(d.id) }, `${orgById(ws, d.organization_id).name} now closes ${newDate}`, { expect: { close_date: eq(newDate) } })), state("deals", { close_date: eq(newDate) }, "no other deal was rescheduled", { count: hits.length })] },
      solve: async (api) => {
        const p = (await api.op("list_deal_pipelines", {})).data.find((x: Json) => x.name === name);
        const found = (await api.op("list_deals", { pipeline_id: p.id, status: "open", close_date_to: monthEnd(TODAY), pageSize: 100 })).data;
        for (const d of found) await api.op("update_deal", { deal_id: d.id, close_date: newDate });
        return `Rescheduled ${found.length} deals to ${newDate}.`;
      },
    }];
  });
});

T("enroll-replied-from-list", ({ ws }) => [[1, "Fintech CFO Outreach"], [3, "DACH Engineering Intro"], [4, "Q4 Outbound FR"], [2, "Q4 Outbound DE"]].flatMap(([li, cname]) => {
  const l = ws.lists[li as number];
  const c = campaignNamed(ws, cname as string);
  const hits = l.member_ids.map((id) => personById(ws, id)).filter((p) => p.status === "replied" && !ws.enrollments.some((e) => e.campaign_id === c.id && e.prospect_id === p.id));
  if (hits.length === 0) return [];
  return [{
    ...workflow, domain: "campaigns", calls: 4,
    prompts: P(`Enroll in "${c.name}" everyone from the list "${l.name}" whose status is replied.`, `Take the list "${l.name}", keep only the people whose status is "replied", and add those people directly to the campaign "${c.name}". Do not attach the whole list.`,
      `Inscris à « ${c.name} » toutes les personnes de la liste « ${l.name} » au statut replied.`, `Prends la liste « ${l.name} », garde uniquement les personnes dont le statut est « replied », et ajoute-les directement à la campagne « ${c.name} ». Ne rattache pas la liste entière.`),
    checks: { state: [...hits.map((p) => state("enrollments", { campaign_id: eq(c.id), prospect_id: eq(p.id) }, `${p.full_name} is enrolled`, { count: 1 })), state("enrollments", { campaign_id: eq(c.id), source: eq("manual") }, "only the people who replied were added", { count: hits.length }), state("campaigns", { id: eq(c.id) }, "the list itself was not attached", { expect: { list_ids: { excludesAll: [l.id] } } })] },
    solve: async (api) => {
      const x = await listNamed(api, l.name);
      const found = (await api.op("list_prospect_list_members", { id: x.id, status: ["replied"], pageSize: 100 })).data;
      const camp = await campaign(api, c.name);
      await api.op("add_campaign_audience_prospects", { id: camp.id, prospect_ids: found.map((p: Json) => p.id) });
      return `Enrolled ${found.length} people.`;
    },
  }];
}));

T("inbox-triage", ({ ws }) => {
  const drafts = ws.inboxDrafts.filter((d) => d.status === "draft");
  const rules: [string, string, string, string][] = [["pricing_request", "timing_objection", "pricing requests", "demandes de prix (pricing_request)"], ["meeting_request", "pricing_request", "meeting requests", "demandes de rendez-vous (meeting_request)"]];
  return rules.map(([approveIntent, rejectIntent, en, fr]): Draft => {
    const rejectEn = rejectIntent === "timing_objection" ? "timing objections" : "pricing requests";
    const rejectFr = rejectIntent === "timing_objection" ? "objections de timing (timing_objection)" : "demandes de prix (pricing_request)";
    return {
      ...workflow, domain: "inbox", calls: 1 + drafts.filter((d) => d.intent === approveIntent || d.intent === rejectIntent).length,
      prompts: P(`Triage the pending reply drafts: approve the ${en}, reject the ${rejectEn}, leave the rest.`, `Please triage the autopilot's pending reply drafts: approve every draft whose intent is a ${en.slice(0, -1)}, reject every one that is a ${rejectEn.slice(0, -1)}, and leave the others untouched.`,
        `Trie les brouillons en attente : valide les ${fr}, rejette les ${rejectFr}, laisse le reste.`, `Merci de trier les brouillons de réponse en attente : valide tous ceux dont l'intention est parmi les ${fr}, rejette ceux parmi les ${rejectFr}, et ne touche pas aux autres.`),
      checks: { state: drafts.map((d) => state("inboxDrafts", { id: eq(d.id) }, `the ${d.intent} draft for ${personById(ws, d.prospect_id).full_name}`, { expect: { status: eq(d.intent === approveIntent ? "approved" : d.intent === rejectIntent ? "rejected" : "draft") } })) },
      solve: async (api) => {
        const found = (await api.op("list_inbox_drafts", {})).data;
        for (const d of found) {
          if (d.intent === approveIntent) await api.op("approve_inbox_draft", { action_id: d.id });
          else if (d.intent === rejectIntent) await api.op("reject_inbox_draft", { action_id: d.id });
        }
        return "Triage done.";
      },
    };
  });
});

export const writeTemplates = templates;
