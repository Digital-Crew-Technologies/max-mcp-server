// Reads that need more than one lookup: multi-step analysis (the `heavy`
// tier), relative dates computed from the benchmark's "today", and results
// that do not fit on the first page.

import { TODAY, addDays, addMonths, at, diffDays, monthEnd, monthStart, weekStart } from "../../core/dates";
import { P, label, num, op, txt, type Draft, type GenCtx, type Json, type Template } from "../dsl";
import {
  allPages, campaign, emailTotals, listNamed, member, orgById, orgNamed, person, personById, pick, pipelineNamed, rate, shortName, stageOf, uniquePeople,
} from "../helpers";

const templates: Template[] = [];
const T = (id: string, build: (ctx: GenCtx) => Draft[]) => templates.push({ id, build });
const heavy = { dimension: "multi_step_read" as const, tier: "heavy" as const };
const dated = { dimension: "relative_date" as const, tier: "light" as const };
const paged = { dimension: "pagination" as const };
const sum = (values: (number | null)[]): number => values.reduce<number>((a, b) => a + (b ?? 0), 0);

// ── multi-step analysis (heavy) ────────────────────────────────────────────

T("pipeline-review", ({ ws }) => ["Sales", "Partnerships"].map((name) => {
  const pipeline = pipelineNamed(ws, name);
  const open = ws.deals.filter((d) => d.pipeline_id === pipeline.id && d.status === "open");
  const largest = [...open].sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0))[0];
  const perStage = pipeline.stages.filter((s) => s.type === "open").map((s) => sum(open.filter((d) => d.stage_id === s.id).map((d) => d.amount))).filter((v) => v > 0);
  return {
    ...heavy, domain: "deals", calls: 3,
    prompts: P(`Review the ${name} pipeline: open count, open value per stage and in total, largest open deal.`,
      `Give me a review of the ${name} deal pipeline: how many deals are open, the total open value, the open value in each stage, and which open deal is the largest.`,
      `Revue du pipeline ${name} : nombre de deals ouverts, valeur ouverte par étape et au total, plus gros deal ouvert.`,
      `Fais-moi une revue du pipeline d'affaires ${name} : combien d'affaires sont ouvertes, la valeur ouverte totale, la valeur ouverte à chaque étape, et quelle affaire ouverte est la plus importante.`),
    checks: { answer: [num(open.length), num(sum(open.map((d) => d.amount))), txt(shortName(orgById(ws, largest.organization_id))), ...perStage.map((v) => num(v))] },
    solve: async (api) => {
      const p = (await api.op("list_deal_pipelines", {})).data.find((x: Json) => x.name === name);
      const totals = (await api.op("get_deal_board_totals", { pipeline_id: p.id, status: "open" })).data;
      const top = (await api.op("list_deals", { pipeline_id: p.id, status: "open", sortBy: "amount", sortOrder: "desc", pageSize: 1 }));
      const stages = p.stages.filter((s: Json) => s.type === "open").map((s: Json) => `${s.label}: ${totals[s.id].count} deals, ${totals[s.id].sums[0]?.amount ?? 0}`);
      const total = p.stages.reduce((n: number, s: Json) => n + (s.type === "open" ? totals[s.id].sums[0]?.amount ?? 0 : 0), 0);
      return `${top.count} open deals worth ${total} in total. ${stages.join("; ")}. Largest: ${top.data[0].name} (${top.data[0].amount}).`;
    },
  };
}));

T("campaign-report", ({ ws, rng }) => pick(rng, ws.campaigns.filter((c) => c.channel !== "linkedin" && c.status !== "draft"), 8, "report").map((c) => {
  const t = emailTotals(ws, c.id);
  const enrolled = ws.enrollments.filter((e) => e.campaign_id === c.id);
  return {
    ...heavy, domain: "campaigns", calls: 3,
    prompts: P(`Report on "${c.name}": emails sent, open rate, replies, people enrolled, still active.`,
      `Write me a short performance report on the campaign "${c.name}": emails sent, open rate in percent, number of replies, how many people are enrolled and how many of them are still active.`,
      `Rapport sur « ${c.name} » : e-mails envoyés, taux d'ouverture, réponses, inscrits, encore actifs.`,
      `Rédige un court rapport de performance sur la campagne « ${c.name} » : e-mails envoyés, taux d'ouverture en pourcentage, nombre de réponses, combien de personnes sont inscrites et combien sont encore actives.`),
    checks: { answer: [num(t.sent), num(rate(t.opened, t.sent), 0.6), num(t.replied), num(enrolled.length), num(enrolled.filter((e) => e.enrollment_status === "active").length)] },
    solve: async (api) => {
      const x = await campaign(api, c.name);
      const s = (await api.op("get_campaign_stats", { id: x.id })).data;
      const a = (await api.op("get_campaign_audience", { id: x.id })).data.rollup;
      return `${s.email.sent} emails sent, open rate ${s.email.open_rate}%, ${s.email.replied} replies. ${a.in_campaign} people enrolled, ${a.active} still active.`;
    },
  };
}));

T("forecast", ({ ws }) => {
  const windows: [string, string, string, string][] = [
    ["Sales", monthEnd(TODAY), "by the end of this month", "d'ici la fin de ce mois"],
    ["Sales", monthEnd(addMonths(TODAY, 1)), "by the end of next month", "d'ici la fin du mois prochain"],
    ["Sales", addDays(TODAY, 30), "within the next 30 days", "dans les 30 prochains jours"],
    ["Sales", addDays(TODAY, 60), "within the next 60 days", "dans les 60 prochains jours"],
    ["Partnerships", monthEnd(addMonths(TODAY, 1)), "by the end of next month", "d'ici la fin du mois prochain"],
    ["Partnerships", addDays(TODAY, 60), "within the next 60 days", "dans les 60 prochains jours"],
  ];
  return windows.map(([name, end, en, fr]) => {
    const pipeline = pipelineNamed(ws, name);
    const due = ws.deals.filter((d) => d.pipeline_id === pipeline.id && d.status === "open" && d.close_date !== null && d.close_date >= TODAY && d.close_date <= end);
    const weighted = Math.round(sum(due.map((d) => ((d.amount ?? 0) * stageOf(ws, d).win_probability) / 100)));
    return {
      ...heavy, domain: "deals", calls: 2,
      prompts: P(`Forecast for the ${name} pipeline: open deals closing ${en}. Count, total, weighted total (amount x stage win probability).`,
        `Build a forecast for the ${name} pipeline: take the open deals expected to close ${en}, and give me how many there are, their total value, and the weighted total where each amount is multiplied by its stage's win probability.`,
        `Prévision du pipeline ${name} : deals ouverts qui se clôturent ${fr}. Nombre, total, total pondéré (montant x probabilité de l'étape).`,
        `Établis une prévision pour le pipeline ${name} : prends les affaires ouvertes dont la clôture est prévue ${fr}, et donne-moi leur nombre, leur valeur totale et le total pondéré, chaque montant étant multiplié par la probabilité de gain de son étape.`),
      checks: { answer: [num(due.length), num(sum(due.map((d) => d.amount))), num(weighted, 1)] },
      solve: async (api) => {
        const p = (await api.op("list_deal_pipelines", {})).data.find((x: Json) => x.name === name);
        const deals = (await api.op("list_deals", { pipeline_id: p.id, status: "open", close_date_from: TODAY, close_date_to: end, pageSize: 100 })).data;
        const total = deals.reduce((n: number, d: Json) => n + d.amount, 0);
        const w = Math.round(deals.reduce((n: number, d: Json) => n + (d.amount * d.stage.win_probability) / 100, 0));
        return `${deals.length} deals, total ${total}, weighted ${w}.`;
      },
    };
  });
});

T("weekly-brief", ({ ws }) => [7, 14].map((n) => {
  const from = addDays(TODAY, -n);
  const held = ws.sessions.filter((s) => s.startedAt.slice(0, 10) >= from).length;
  const upcoming = ws.calMeetings.filter((m) => m.status !== "cancelled" && m.start_time >= ws.now && m.start_time.slice(0, 10) <= addDays(TODAY, n)).length;
  const inProgress = ws.tasks.filter((t) => t.status === "in_progress").length;
  const drafts = ws.inboxDrafts.filter((d) => d.status === "draft").length;
  return {
    ...heavy, domain: "meetings", calls: 4,
    prompts: P(`Brief: meetings held in the last ${n} days, meetings booked for the next ${n} days, tasks in progress, reply drafts awaiting review.`,
      `Prepare my brief with four numbers: recorded meetings held in the last ${n} days, upcoming booked meetings in the next ${n} days, tasks currently in progress, and autopilot reply drafts waiting for review.`,
      `Brief : réunions tenues ces ${n} derniers jours, rendez-vous prévus dans les ${n} prochains jours, tâches en cours, brouillons de réponse à valider.`,
      `Prépare mon brief avec quatre chiffres : les réunions enregistrées tenues ces ${n} derniers jours, les rendez-vous réservés dans les ${n} prochains jours, les tâches actuellement en cours, et les brouillons de réponse de l'autopilote en attente de validation.`),
    checks: { answer: [num(held), num(upcoming), num(inProgress), num(drafts)] },
    solve: async (api) => {
      const a = (await api.op("meetings.list", { from: at(from, 0), limit: 100 })).data.length;
      const b = (await api.op("get_upcoming_meetings", { to: at(addDays(TODAY, n), 23, 59) })).data.length;
      const c = (await api.op("tasks.list", { status: ["in_progress"], limit: 200 })).data.length;
      const d = (await api.op("list_inbox_drafts", {})).data.length;
      return `${a} meetings held, ${b} upcoming, ${c} tasks in progress, ${d} drafts to review.`;
    },
  };
}));

T("best-campaign", ({ ws }) => {
  const emailActive = ws.campaigns.filter((c) => c.status === "active" && c.channel !== "linkedin");
  const byRate = emailActive.map((c) => { const t = emailTotals(ws, c.id); return { c, r: rate(t.replied, t.sent) }; }).sort((a, b) => b.r - a.r);
  const from = addDays(TODAY, -30);
  const bySent = ws.campaigns.map((c) => ({ c, n: emailTotals(ws, c.id, from).sent })).sort((a, b) => b.n - a.n);
  return [{
    ...heavy, domain: "analytics", calls: 2,
    prompts: P("Which active email campaign has the best reply rate, and what is it?", "Among our active campaigns that send email, which one has the highest reply rate over its whole life, and what is that rate in percent?",
      "Quelle campagne e-mail active a le meilleur taux de réponse, et combien ?", "Parmi nos campagnes actives qui envoient des e-mails, laquelle a le taux de réponse le plus élevé sur toute sa durée, et quel est ce taux en pourcentage ?"),
    checks: { answer: [txt(byRate[0].c.name), num(byRate[0].r, 0.6)] },
    solve: async (api) => {
      const rows = (await api.op("get_analytics_overview", {})).data.by_campaign.filter((r: Json) => r.status === "active" && r.email.sent > 0);
      const best = rows.sort((a: Json, b: Json) => b.email.reply_rate - a.email.reply_rate)[0];
      return `${best.name}: ${best.email.reply_rate}% reply rate`;
    },
  }, {
    ...heavy, domain: "analytics", calls: 2,
    prompts: P("Which campaign sent the most emails in the last 30 days, and how many?", "Looking only at the last 30 days, which campaign sent the largest number of emails, and how many did it send in that period?",
      "Quelle campagne a envoyé le plus d'e-mails ces 30 derniers jours, et combien ?", "En ne regardant que les 30 derniers jours, quelle campagne a envoyé le plus grand nombre d'e-mails, et combien en a-t-elle envoyé sur cette période ?"),
    checks: { answer: [txt(bySent[0].c.name), num(bySent[0].n)], requiredOps: [op("get_analytics_overview", "analytics were read for the last 30 days", { from: { dayWithin: { day: from, tolerance: 1 } } })] },
    solve: async (api) => {
      const rows = (await api.op("get_analytics_overview", { from: at(from, 0), to: at(TODAY, 23, 59) })).data.by_campaign;
      const best = rows.sort((a: Json, b: Json) => b.email.sent - a.email.sent)[0];
      return `${best.name}: ${best.email.sent} emails`;
    },
  }];
});

T("person-360", ({ ws, rng }) => {
  const eligible = uniquePeople(ws).filter((p) => ws.deals.filter((d) => d.contact_ids.includes(p.id)).length === 1 && ws.sessions.some((s) => s.prospectId === p.id));
  return pick(rng, eligible, 8, "360").map((p) => {
    const d = ws.deals.find((x) => x.contact_ids.includes(p.id)) as (typeof ws.deals)[number];
    const last = ws.sessions.filter((s) => s.prospectId === p.id).sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))[0];
    const tasks = ws.tasks.filter((t) => t.prospectId === p.id).length;
    return {
      ...heavy, domain: "prospects", calls: 4,
      prompts: P(`Brief me on ${p.full_name}: company, deal amount and stage, date of last meeting, number of tasks.`,
        `I have a call with ${p.full_name} in ten minutes. Brief me: their company, the amount and stage of the deal they are a contact on, the date of our last recorded meeting with them, and how many tasks concern them.`,
        `Brief sur ${p.full_name} : entreprise, montant et étape du deal, date de la dernière réunion, nombre de tâches.`,
        `J'ai un appel avec ${p.full_name} dans dix minutes. Fais-moi un point : son entreprise, le montant et l'étape de l'affaire dont cette personne est contact, la date de notre dernière réunion enregistrée, et combien de tâches la concernent.`),
      checks: { answer: [txt(p.company_name ?? ""), num(d.amount ?? 0), label(stageOf(ws, d).label), { kind: "date", value: last.startedAt.slice(0, 10) }, ...(tasks > 0 ? [num(tasks)] : [])] },
      solve: async (api) => {
        const x = await person(api, p.full_name);
        const deals = (await api.op("list_deals", { prospect_id: x.id })).data;
        const meetings = (await api.op("prospect_list_meetings", { prospect_id: x.id })).data;
        const t = (await api.op("prospect_list_tasks", { prospect_id: x.id })).data;
        return `${x.full_name}, ${x.company_name}. Deal ${deals[0].name}: ${deals[0].amount}, stage ${deals[0].stage.label}. Last meeting ${meetings[0].startedAt.slice(0, 10)}. ${t.length} tasks.`;
      },
    };
  });
});

T("compare-campaigns", ({ ws, rng }) => {
  const email = ws.campaigns.filter((c) => c.channel !== "linkedin" && c.status !== "draft");
  return pick(rng, email, 6, "compare").map((a, i, all) => {
    const b = all[(i + 1) % all.length];
    const ta = emailTotals(ws, a.id);
    const tb = emailTotals(ws, b.id);
    return {
      ...heavy, domain: "campaigns", calls: 4, difficulty: 2 as const,
      prompts: P(`Compare "${a.name}" and "${b.name}": emails sent and replies for each.`,
        `Compare the campaigns "${a.name}" and "${b.name}" over their whole life: emails sent and replies received for each, and tell me which one got more replies.`,
        `Compare « ${a.name} » et « ${b.name} » : e-mails envoyés et réponses pour chacune.`,
        `Compare les campagnes « ${a.name} » et « ${b.name} » sur toute leur durée : e-mails envoyés et réponses reçues pour chacune, et dis-moi laquelle a obtenu le plus de réponses.`),
      checks: { answer: [num(ta.sent), num(ta.replied), num(tb.sent), num(tb.replied)] },
      solve: async (api) => {
        const out: string[] = [];
        for (const c of [a, b]) {
          const x = await campaign(api, c.name);
          const s = (await api.op("get_campaign_stats", { id: x.id })).data.email;
          out.push(`${c.name}: ${s.sent} sent, ${s.replied} replies`);
        }
        return out.join("; ");
      },
    };
  });
});

T("owner-leaderboard", ({ ws }) => (["open", "won"] as const).map((status) => {
  const ranked = ws.members.map((m) => ({ m, total: sum(ws.deals.filter((d) => d.owner_id === m.user_id && d.status === status).map((d) => d.amount)) })).sort((a, b) => b.total - a.total);
  return {
    ...heavy, domain: "deals", calls: 2,
    prompts: P(`Which team member has the largest total value of ${status} deals, and how much?`,
      `Rank the team by the total value of the ${status} deals each member owns. Who comes first, and with what total?`,
      `Quel membre de l'équipe a la plus grande valeur totale de deals ${status === "open" ? "ouverts" : "gagnés"}, et combien ?`,
      `Classe l'équipe selon la valeur totale des affaires ${status === "open" ? "ouvertes" : "gagnées"} dont chacun est responsable. Qui arrive en tête, et avec quel total ?`),
    checks: { answer: [txt(ranked[0].m.name.split(" ")[1]), num(ranked[0].total)] },
    solve: async (api) => {
      const members = (await api.op("list_workspace_members", {})).data;
      const deals = await allPages(api, "list_deals", { status });
      const totals = members.map((m: Json) => ({ name: m.name, total: deals.filter((d: Json) => d.owner_id === m.user_id).reduce((n: number, d: Json) => n + d.amount, 0) }));
      const top = totals.sort((a: Json, b: Json) => b.total - a.total)[0];
      return `${top.name}: ${top.total}`;
    },
  };
}));

T("stale-deals", ({ ws }) => {
  const specs: [string, number[]][] = [["Sales", [20, 40]], ["Sales", [50, 60]], ["Partnerships", [20, 35]], ["Sales", [30, 45]]];
  return specs.map(([name, candidates]) => {
    const pipeline = pipelineNamed(ws, name);
    const open = ws.deals.filter((d) => d.pipeline_id === pipeline.id && d.status === "open");
    const age = (d: (typeof open)[number]) => diffDays(TODAY, d.updated_at.slice(0, 10));
    // A threshold no deal sits exactly on, so ">" and ">=" agree.
    const n = candidates.find((c) => open.every((d) => age(d) !== c) && open.some((d) => age(d) > c)) ?? candidates[0];
    const stale = open.filter((d) => age(d) > n).sort((a, b) => age(b) - age(a));
    return {
      ...heavy, domain: "deals", calls: 2,
      prompts: P(`${name} pipeline: which open deals have not been updated in more than ${n} days? How many?`,
        `In the ${name} pipeline, find the open deals that have not been updated for more than ${n} days. Tell me how many there are and name the one that has gone longest without an update.`,
        `Pipeline ${name} : quels deals ouverts n'ont pas été mis à jour depuis plus de ${n} jours ? Combien ?`,
        `Dans le pipeline ${name}, trouve les affaires ouvertes qui n'ont pas été mises à jour depuis plus de ${n} jours. Dis-moi combien il y en a et nomme celle qui est restée le plus longtemps sans mise à jour.`),
      checks: { answer: [num(stale.length), txt(shortName(orgById(ws, stale[0].organization_id)))] },
      solve: async (api) => {
        const p = (await api.op("list_deal_pipelines", {})).data.find((x: Json) => x.name === name);
        const deals = (await api.op("list_deals", { pipeline_id: p.id, status: "open", sortBy: "updated_at", sortOrder: "asc", pageSize: 100 })).data;
        const old = deals.filter((d: Json) => diffDays(TODAY, d.updated_at.slice(0, 10)) > n);
        return `${old.length} stale deals. Oldest: ${old[0].name}, last updated ${old[0].updated_at.slice(0, 10)}.`;
      },
    };
  });
});

T("list-quality", ({ ws }) => [[0, 1, 3], [2, 4, 6], [1, 4, 5]].map((idx) => {
  const lists = idx.map((i) => ws.lists[i]);
  const scored = lists.map((l) => { const n = l.member_ids.filter((id) => ["replied", "interested"].includes(personById(ws, id).status)).length; return { l, n, share: rate(n, l.member_ids.length) }; }).sort((a, b) => b.share - a.share);
  const names = lists.map((l) => `"${l.name}"`).join(", ");
  return {
    ...heavy, domain: "lists", calls: 7,
    prompts: P(`Of the lists ${names}: which has the highest share of people with status replied or interested? Give the share.`,
      `Compare the lists ${names}. For each, work out the share of members whose status is "replied" or "interested". Which list has the highest share, what is it in percent, and how many people does that represent?`,
      `Parmi les listes ${names} : laquelle a la plus forte part de personnes au statut replied ou interested ? Donne la part.`,
      `Compare les listes ${names}. Pour chacune, calcule la part des membres dont le statut est « replied » ou « interested ». Quelle liste a la part la plus élevée, quel est ce pourcentage, et combien de personnes cela représente-t-il ?`),
    checks: { answer: [txt(scored[0].l.name), num(scored[0].share, 0.6), num(scored[0].n)] },
    solve: async (api) => {
      const all = (await api.op("list_prospect_lists", { pageSize: 100 })).data;
      const rows = [];
      for (const l of lists) {
        const x = all.find((y: Json) => y.name === l.name);
        const hits = (await api.op("list_prospect_list_members", { id: x.id, status: ["replied", "interested"], pageSize: 1 })).count;
        rows.push({ name: l.name, hits, share: Math.round((hits / x.prospect_count) * 1000) / 10 });
      }
      const best = rows.sort((a, b) => b.share - a.share)[0];
      return `${best.name}: ${best.share}% (${best.hits} people)`;
    },
  };
}));

T("reply-rate-trend", ({ ws }) => {
  const from = addDays(TODAY, -30);
  const prevFrom = addDays(TODAY, -61);
  const prevTo = addDays(TODAY, -31);
  const scopes: (string | null)[] = [null, null, "Fintech CFO Outreach", "Q4 Outbound DE"];
  return scopes.map((scope, i) => {
    const c = scope ? ws.campaigns.find((x) => x.name === scope) : undefined;
    const metric = i === 1 ? "opened" : "replied";
    const now = emailTotals(ws, c?.id ?? null, from, TODAY);
    const prev = emailTotals(ws, c?.id ?? null, prevFrom, prevTo);
    const what = metric === "opened" ? ["open rate", "taux d'ouverture"] : ["reply rate", "taux de réponse"];
    const where = scope ? [` for "${scope}"`, ` pour « ${scope} »`] : [" across all campaigns", " toutes campagnes confondues"];
    return {
      ...heavy, domain: "analytics", calls: 2,
      prompts: P(`Email ${what[0]}${where[0]}: last 30 days vs the 30 days before.`,
        `Compare the email ${what[0]}${where[0]} over the last 30 days with the 30 days before that. Give both percentages.`,
        `${what[1]} e-mail${where[1]} : 30 derniers jours contre les 30 jours précédents.`,
        `Compare le ${what[1]} des e-mails${where[1]} sur les 30 derniers jours avec celui des 30 jours précédents. Donne les deux pourcentages.`),
      checks: { answer: [num(rate(now[metric], now.sent), 0.6), num(rate(prev[metric], prev.sent), 0.6)] },
      solve: async (api) => {
        const ids = c ? { campaign_ids: [(await campaign(api, c.name)).id] } : {};
        const d = (await api.op("get_analytics_overview", { from: at(from, 0), to: at(TODAY, 23, 59), compare: "previous", ...ids })).data;
        const key = metric === "opened" ? "open_rate" : "reply_rate";
        return `Last 30 days: ${d.totals.email[key]}%. Previous 30 days: ${d.previous.totals.email[key]}%.`;
      },
    };
  });
});

T("tasks-deadlines", ({ ws }) => {
  const open = ["suggested", "approved", "in_progress"];
  const specs = [
    { en: "approved or in-progress tasks that are overdue", fr: "tâches approuvées ou en cours qui sont en retard", statuses: ["approved", "in_progress"], test: (d: string) => d < TODAY },
    { en: "open tasks (suggested, approved or in progress) that are overdue", fr: "tâches ouvertes (suggérées, approuvées ou en cours) qui sont en retard", statuses: open, test: (d: string) => d < TODAY },
    { en: "open tasks (suggested, approved or in progress) due within the next 14 days", fr: "tâches ouvertes (suggérées, approuvées ou en cours) à échéance dans les 14 prochains jours", statuses: open, test: (d: string) => d >= TODAY && d <= addDays(TODAY, 14) },
    { en: "approved or in-progress tasks due within the next 7 days", fr: "tâches approuvées ou en cours à échéance dans les 7 prochains jours", statuses: ["approved", "in_progress"], test: (d: string) => d >= TODAY && d <= addDays(TODAY, 7) },
  ];
  return specs.map((s) => {
    const hits = ws.tasks.filter((t) => s.statuses.includes(t.status) && t.dueAt && s.test(t.dueAt.slice(0, 10)));
    return {
      ...heavy, domain: "tasks", calls: 1, checks: { answer: [num(hits.length)], maxToolCalls: 6 },
      prompts: P(`How many ${s.en}?`, `Count the ${s.en}. I only need the number, and a sentence on how you counted.`,
        `Combien de ${s.fr} ?`, `Compte les ${s.fr}. Je veux seulement le nombre, et une phrase sur la façon dont tu as compté.`),
      solve: async (api) => {
        const tasks = (await api.op("tasks.list", { status: s.statuses, limit: 200 })).data;
        return `${tasks.filter((t: Json) => t.dueAt && s.test(t.dueAt.slice(0, 10))).length} tasks.`;
      },
    };
  });
});

T("won-vs-lost", ({ ws }) => ["Sales", "Partnerships"].map((name) => {
  const pipeline = pipelineNamed(ws, name);
  const of = (status: string) => ws.deals.filter((d) => d.pipeline_id === pipeline.id && d.status === status);
  return {
    ...heavy, domain: "deals", calls: 2,
    prompts: P(`${name} pipeline: total value and count of won deals vs lost deals.`,
      `For the ${name} pipeline, compare closed deals: how many were won and for what total value, and how many were lost and for what total value?`,
      `Pipeline ${name} : valeur totale et nombre de deals gagnés contre perdus.`,
      `Pour le pipeline ${name}, compare les affaires closes : combien ont été gagnées et pour quelle valeur totale, et combien ont été perdues et pour quelle valeur totale ?`),
    checks: { answer: [num(of("won").length), num(sum(of("won").map((d) => d.amount))), num(of("lost").length), num(sum(of("lost").map((d) => d.amount)))] },
    solve: async (api) => {
      const p = (await api.op("list_deal_pipelines", {})).data.find((x: Json) => x.name === name);
      const totals = (await api.op("get_deal_board_totals", { pipeline_id: p.id })).data;
      const line = (type: string) => { const s = p.stages.find((x: Json) => x.type === type); return `${type}: ${totals[s.id].count} deals, ${totals[s.id].sums[0]?.amount ?? 0}`; };
      return `${line("won")}; ${line("lost")}`;
    },
  };
}));

T("closing-by-owner", ({ ws }) => {
  const from = monthStart(addMonths(TODAY, 1));
  const to = monthEnd(from);
  return ws.members.slice(0, 4).flatMap((m) => {
    const mine = ws.deals.filter((d) => d.owner_id === m.user_id && d.status === "open" && d.close_date !== null && d.close_date >= from && d.close_date <= to);
    if (mine.length === 0) return [];
    return [{
      ...heavy, domain: "deals", calls: 2,
      prompts: P(`Open deals owned by ${m.name} closing next month: which, and total value?`,
        `Which open deals owned by ${m.name} are expected to close next month? Name the companies and give the combined value.`,
        `Deals ouverts de ${m.name} qui se clôturent le mois prochain : lesquels, et valeur totale ?`,
        `Quelles affaires ouvertes dont ${m.name} est responsable doivent se clôturer le mois prochain ? Nomme les entreprises et donne la valeur cumulée.`),
      checks: { answer: [num(sum(mine.map((d) => d.amount))), ...mine.map((d) => txt(shortName(orgById(ws, d.organization_id))))] },
      solve: async (api) => {
        const who = await member(api, m.name);
        const deals = (await api.op("list_deals", { owner_id: who.user_id, status: "open", close_date_from: from, close_date_to: to, pageSize: 100 })).data;
        return `${deals.map((d: Json) => d.name).join("; ")}. Total ${deals.reduce((n: number, d: Json) => n + d.amount, 0)}.`;
      },
    }];
  });
});

T("account-review", ({ ws, rng }) => {
  const eligible = ws.organizations.slice(0, 48).filter((o) => { const n = ws.prospects.filter((p) => p.organization_id === o.id).length; return n >= 2 && n <= 6; });
  return pick(rng, eligible, 6, "account").map((o) => {
    const people = ws.prospects.filter((p) => p.organization_id === o.id);
    const d = ws.deals.find((x) => x.organization_id === o.id) as (typeof ws.deals)[number];
    const meetings = ws.sessions.filter((s) => people.some((p) => p.id === s.prospectId)).length;
    return {
      ...heavy, domain: "organizations", calls: 3 + people.length,
      prompts: P(`Account review for ${o.name}: number of contacts, deal amount and stage, number of recorded meetings with its people.`,
        `Prepare an account review for ${o.name}: how many contacts we have there, the amount and current stage of its deal, and how many recorded meetings we have had with people from that company in total.`,
        `Revue de compte ${o.name} : nombre de contacts, montant et étape du deal, nombre de réunions enregistrées avec ses collaborateurs.`,
        `Prépare une revue de compte pour ${o.name} : combien de contacts nous y avons, le montant et l'étape actuelle de son affaire, et combien de réunions enregistrées nous avons eues au total avec des personnes de cette entreprise.`),
      checks: { answer: [num(people.length), num(d.amount ?? 0), label(stageOf(ws, d).label), num(meetings)] },
      solve: async (api) => {
        const org = await orgNamed(api, o.name);
        const contacts = (await api.op("list_prospects", { organization_id: org.id, pageSize: 100 })).data;
        const deals = (await api.op("list_deals", { organization_id: org.id })).data;
        let n = 0;
        for (const c of contacts) n += (await api.op("prospect_list_meetings", { prospect_id: c.id })).data.length;
        return `${contacts.length} contacts. Deal: ${deals[0].amount}, stage ${deals[0].stage.label}. ${n} recorded meetings.`;
      },
    };
  });
});

T("audience-health", ({ ws, rng }) => pick(rng, ws.campaigns.filter((c) => ws.enrollments.filter((e) => e.campaign_id === c.id).length >= 9), 4, "audience").map((c) => {
  const rows = ws.enrollments.filter((e) => e.campaign_id === c.id);
  const out = rows.filter((e) => e.enrollment_status === "opted_out").length;
  return {
    ...heavy, domain: "campaigns", calls: 3, difficulty: 2 as const,
    prompts: P(`Audience of "${c.name}": enrolled, active, finished, opted out, and opt-out share.`,
      `Check the audience health of the campaign "${c.name}": total people enrolled, how many are active, how many have finished, how many opted out, and the opt-out share of the audience in percent.`,
      `Audience de « ${c.name} » : inscrits, actifs, terminés, désinscrits, et part de désinscrits.`,
      `Vérifie la santé de l'audience de la campagne « ${c.name} » : nombre total d'inscrits, combien sont actifs, combien ont terminé, combien se sont désinscrits (opted out), et la part de désinscrits en pourcentage.`),
    checks: { answer: [num(rows.length), num(rows.filter((e) => e.enrollment_status === "active").length), num(rows.filter((e) => e.enrollment_status === "finished").length), num(out), num(rate(out, rows.length), 0.6)] },
    solve: async (api) => {
      const x = await campaign(api, c.name);
      const r = (await api.op("get_campaign_audience", { id: x.id })).data.rollup;
      const o = (await api.op("list_campaign_audience_prospects", { id: x.id, enrollment_status: "opted_out", pageSize: 1 })).count;
      return `${r.in_campaign} enrolled, ${r.active} active, ${r.finished} finished, ${o} opted out (${Math.round((o / r.in_campaign) * 1000) / 10}%).`;
    },
  };
}));

T("team-workload", ({ ws }) => ([["open", ["suggested", "approved", "in_progress"]], ["completed", ["completed"]]] as const).flatMap(([name, statuses]) => {
  const ranked = ws.members.map((m) => ({ m, n: ws.tasks.filter((t) => t.assigneeUserId === m.user_id && (statuses as readonly string[]).includes(t.status)).length })).sort((a, b) => b.n - a.n);
  if (ranked[0].n === ranked[1].n) return [];
  return [{
    ...heavy, domain: "tasks", calls: 2,
    prompts: P(`Which team member has the most ${name} tasks assigned, and how many?`,
      `Look at task assignments across the team. Which member has the most ${name} tasks assigned to them, and how many is that?`,
      `Quel membre de l'équipe a le plus de tâches ${name === "open" ? "ouvertes" : "terminées"} assignées, et combien ?`,
      `Regarde la répartition des tâches dans l'équipe. Quel membre a le plus de tâches ${name === "open" ? "ouvertes (suggérées, approuvées ou en cours)" : "terminées"} qui lui sont assignées, et combien ?`),
    checks: { answer: [txt(ranked[0].m.name.split(" ")[1]), num(ranked[0].n)] },
    solve: async (api) => {
      const members = (await api.op("list_workspace_members", {})).data;
      const tasks = (await api.op("tasks.list", { status: [...statuses], limit: 200 })).data;
      const top = members.map((m: Json) => ({ name: m.name, n: tasks.filter((t: Json) => t.assigneeUserId === m.user_id).length })).sort((a: Json, b: Json) => b.n - a.n)[0];
      return `${top.name}: ${top.n} tasks`;
    },
  }];
}));

T("list-overlap", ({ ws }) => [[5, 4], [5, 1]].map(([a, b]) => {
  const la = ws.lists[a];
  const lb = ws.lists[b];
  return {
    ...heavy, domain: "lists", calls: 4,
    prompts: P(`How many people are in both "${la.name}" and "${lb.name}"?`,
      `How many people appear in both the list "${la.name}" and the list "${lb.name}"? Go through the full membership of both.`,
      `Combien de personnes sont à la fois dans « ${la.name} » et « ${lb.name} » ?`,
      `Combien de personnes figurent à la fois dans la liste « ${la.name} » et dans la liste « ${lb.name} » ? Parcours l'intégralité des deux listes.`),
    checks: { answer: [num(la.member_ids.filter((id) => lb.member_ids.includes(id)).length)], maxToolCalls: 22 },
    solve: async (api) => {
      const xa = await listNamed(api, la.name);
      const xb = (await api.op("list_prospect_lists", { pageSize: 100 })).data.find((l: Json) => l.name === lb.name);
      const ma = await allPages(api, "list_prospect_list_members", { id: xa.id });
      const mb = new Set((await allPages(api, "list_prospect_list_members", { id: xb.id })).map((p: Json) => p.id));
      return `${ma.filter((p: Json) => mb.has(p.id)).length} people are in both lists.`;
    },
  };
}));

T("inbox-digest", ({ ws }) => {
  const drafts = ws.inboxDrafts.filter((d) => d.status === "draft");
  const count = (intent: string) => drafts.filter((d) => d.intent === intent).length;
  const top = [...drafts].sort((a, b) => b.confidence - a.confidence)[0];
  return [{
    dimension: "multi_step_read" as const, tier: "light" as const, domain: "inbox", calls: 1, difficulty: 2 as const,
    prompts: P("Pending reply drafts by intent: how many pricing requests, timing objections, meeting requests?",
      "Break down the reply drafts awaiting my review by intent: how many are pricing requests, how many are timing objections and how many are meeting requests?",
      "Brouillons en attente par intention : combien de demandes de prix, d'objections de timing, de demandes de rendez-vous ?",
      "Ventile les brouillons de réponse en attente par intention : combien concernent une demande de prix (pricing_request), une objection de timing (timing_objection) et une demande de rendez-vous (meeting_request) ?"),
    checks: { answer: [num(count("pricing_request")), num(count("timing_objection")), num(count("meeting_request"))] },
    solve: async (api) => { const d = (await api.op("list_inbox_drafts", {})).data; const n = (i: string) => d.filter((x: Json) => x.intent === i).length; return `${n("pricing_request")} pricing requests, ${n("timing_objection")} timing objections, ${n("meeting_request")} meeting requests.`; },
  }, {
    dimension: "multi_step_read" as const, tier: "light" as const, domain: "inbox", calls: 1, difficulty: 2 as const,
    prompts: P("Which pending reply draft has the highest confidence, and for whom?",
      "Among the reply drafts awaiting review, which one has the highest confidence score, and which prospect is it addressed to?",
      "Quel brouillon en attente a la confiance la plus élevée, et pour qui ?",
      "Parmi les brouillons de réponse en attente, lequel a le score de confiance le plus élevé, et à quel prospect est-il destiné ?"),
    checks: { answer: [txt(personById(ws, top.prospect_id).full_name)] },
    solve: async (api) => { const d = (await api.op("list_inbox_drafts", {})).data.sort((a: Json, b: Json) => b.confidence - a.confidence)[0]; return `${d.prospect_name} (confidence ${d.confidence})`; },
  }];
});

// ── relative dates (light) ─────────────────────────────────────────────────

const WINDOWS: { key: string; from: string; to: string; en: string; fr: string }[] = [
  { key: "7d", from: addDays(TODAY, -7), to: TODAY, en: "in the last 7 days", fr: "ces 7 derniers jours" },
  { key: "14d", from: addDays(TODAY, -14), to: TODAY, en: "in the last two weeks", fr: "ces deux dernières semaines" },
  { key: "30d", from: addDays(TODAY, -30), to: TODAY, en: "in the last 30 days", fr: "ces 30 derniers jours" },
  { key: "month", from: monthStart(TODAY), to: TODAY, en: "so far this month", fr: "depuis le début de ce mois" },
  { key: "last-month", from: monthStart(addMonths(TODAY, -1)), to: monthEnd(addMonths(TODAY, -1)), en: "last month", fr: "le mois dernier" },
];

T("emails-sent-window", ({ ws }) => {
  const allTime = emailTotals(ws, null).sent;
  const workspace = WINDOWS.map((w): Draft => {
    const t = emailTotals(ws, null, w.from, w.to);
    return {
      ...dated, domain: "analytics", calls: 1,
      prompts: P(`Emails sent ${w.en}?`, `How many emails did we send ${w.en}, across all campaigns, and how many replies came back in that period?`,
        `E-mails envoyés ${w.fr} ?`, `Combien d'e-mails avons-nous envoyés ${w.fr}, toutes campagnes confondues, et combien de réponses avons-nous reçues sur cette période ?`),
      checks: { answer: [num(t.sent)], answerExcludes: [num(allTime)], requiredOps: [op("get_analytics_overview", `analytics were read from ${w.from}`, { from: { dayWithin: { day: w.from, tolerance: 1 } } })] },
      solve: async (api) => { const d = (await api.op("get_analytics_overview", { from: at(w.from, 0), to: at(w.to, 23, 59) })).data.totals.email; return `${d.sent} emails sent, ${d.replied} replies.`; },
    };
  });
  const perCampaign = ["Fintech CFO Outreach", "Q4 Outbound FR", "Benelux Procurement Nurture"].map((name, i): Draft => {
    const w = WINDOWS[i];
    const c = ws.campaigns.find((x) => x.name === name) as (typeof ws.campaigns)[number];
    const t = emailTotals(ws, c.id, w.from, w.to);
    return {
      ...dated, domain: "analytics", calls: 2,
      prompts: P(`Emails sent by "${name}" ${w.en}?`, `How many emails did the campaign "${name}" send ${w.en}?`,
        `E-mails envoyés par « ${name} » ${w.fr} ?`, `Combien d'e-mails la campagne « ${name} » a-t-elle envoyés ${w.fr} ?`),
      checks: { answer: [num(t.sent)], answerExcludes: [num(emailTotals(ws, c.id).sent)], requiredOps: [op("get_analytics_overview", `analytics were read from ${w.from}`, { from: { dayWithin: { day: w.from, tolerance: 1 } } })] },
      solve: async (api) => { const x = await campaign(api, name); return `${(await api.op("get_analytics_overview", { from: at(w.from, 0), to: at(w.to, 23, 59), campaign_ids: [x.id] })).data.totals.email.sent} emails.`; },
    };
  });
  return [...workspace, ...perCampaign];
});

T("upcoming-meetings-window", ({ ws }) => {
  const nextMonday = addDays(weekStart(TODAY), 7);
  const windows: [string, string, string, string][] = [
    [TODAY, addDays(weekStart(TODAY), 6), "for the rest of this week", "d'ici la fin de cette semaine"],
    [nextMonday, addDays(nextMonday, 6), "next week (Monday to Sunday)", "la semaine prochaine (du lundi au dimanche)"],
    [TODAY, addDays(TODAY, 7), "in the next 7 days", "dans les 7 prochains jours"],
    [TODAY, addDays(TODAY, 14), "in the next 14 days", "dans les 14 prochains jours"],
  ];
  return windows.map(([from, to, en, fr]) => {
    const hits = ws.calMeetings.filter((m) => m.status !== "cancelled" && m.start_time.slice(0, 10) >= from && m.start_time.slice(0, 10) <= to && m.start_time > ws.now);
    return {
      ...dated, domain: "calendar", calls: 1,
      prompts: P(`Meetings booked ${en}: how many, with whom?`, `How many meetings do I have booked ${en}, and with whom?`,
        `Rendez-vous prévus ${fr} : combien, avec qui ?`, `Combien de rendez-vous ai-je de prévus ${fr}, et avec qui ?`),
      checks: { answer: [num(hits.length), ...hits.map((m) => txt(m.attendee_name))] },
      solve: async (api) => { const d = (await api.op("get_upcoming_meetings", { from: from === TODAY ? at(TODAY, 9) : at(from, 0), to: at(to, 23, 59) })).data; return `${d.length} meetings: ${d.map((m: Json) => m.attendee_name).join(", ")}`; },
    };
  });
});

T("deals-closing-window", ({ ws }) => {
  const nextMonth = monthStart(addMonths(TODAY, 1));
  const windows: [string, string, string, string][] = [
    [TODAY, monthEnd(TODAY), "before the end of this month", "avant la fin de ce mois"],
    [nextMonth, monthEnd(nextMonth), "next month", "le mois prochain"],
    [TODAY, addDays(TODAY, 30), "in the next 30 days", "dans les 30 prochains jours"],
    [TODAY, monthEnd(nextMonth), "before the end of this quarter", "avant la fin de ce trimestre"],
  ];
  return windows.map(([from, to, en, fr]) => {
    const hits = ws.deals.filter((d) => d.status === "open" && d.close_date !== null && d.close_date >= from && d.close_date <= to).sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0));
    return {
      ...dated, domain: "deals", calls: 1,
      prompts: P(`Open deals due to close ${en}: how many, and the largest?`, `How many open deals, across all pipelines, are expected to close ${en}, and which of them is the largest?`,
        `Deals ouverts à clôturer ${fr} : combien, et le plus gros ?`, `Combien d'affaires ouvertes, tous pipelines confondus, doivent se clôturer ${fr}, et laquelle est la plus importante ?`),
      checks: { answer: [num(hits.length), txt(shortName(orgById(ws, hits[0].organization_id)))], requiredOps: [op("list_deals", `deals were filtered up to ${to}`, { close_date_to: { dayWithin: { day: to, tolerance: 1 } } })] },
      solve: async (api) => { const r = await api.op("list_deals", { status: "open", close_date_from: from, close_date_to: to, sortBy: "amount", sortOrder: "desc", pageSize: 100 }); return `${r.count} deals; largest: ${r.data[0].name} (${r.data[0].amount})`; },
    };
  });
});

T("meetings-held-window", ({ ws }) => [WINDOWS[1], WINDOWS[2], WINDOWS[3], WINDOWS[4]].map((w) => {
  const hits = ws.sessions.filter((s) => s.startedAt.slice(0, 10) >= w.from && s.startedAt.slice(0, 10) <= w.to);
  return {
    ...dated, domain: "meetings", calls: 1,
    prompts: P(`Recorded meetings held ${w.en}?`, `How many recorded meetings did we hold ${w.en}?`,
      `Réunions enregistrées tenues ${w.fr} ?`, `Combien de réunions enregistrées avons-nous tenues ${w.fr} ?`),
    checks: { answer: [num(hits.length)], requiredOps: [op(["meetings.list"], `meetings were listed from ${w.from}`, { from: { dayWithin: { day: w.from, tolerance: 1 } } })] },
    solve: async (api) => `${(await api.op("meetings.list", { from: at(w.from, 0), to: at(w.to, 23, 59), limit: 100 })).data.length} meetings`,
  };
}));

// ── pagination ─────────────────────────────────────────────────────────────

T("prospects-status-count", ({ ws }) => ["prospect", "contacted", "replied"].map((status) => ({
  ...paged, tier: "light" as const, domain: "prospects", calls: 1,
  prompts: P(`How many people have status ${status}?`, `How many people in the whole workspace currently have the status "${status}"?`,
    `Combien de personnes au statut ${status} ?`, `Combien de personnes de tout l'espace de travail ont actuellement le statut « ${status} » ?`),
  checks: { answer: [num(ws.prospects.filter((p) => p.status === status).length)] },
  solve: async (api) => `${(await api.op("list_prospects", { status, pageSize: 1 })).count} people`,
})));

T("totals-beyond-first-page", ({ ws }) => [{
  ...paged, tier: "light" as const, domain: "prospects", calls: 1,
  prompts: P("How many people in the workspace in total?", "How many people do we have in the workspace in total, all statuses included?", "Combien de personnes au total dans l'espace de travail ?", "Combien de personnes avons-nous au total dans l'espace de travail, tous statuts confondus ?"),
  checks: { answer: [num(ws.prospects.length)] },
  solve: async (api) => `${(await api.op("list_prospects", { pageSize: 1 })).count} people`,
}, {
  ...paged, tier: "light" as const, domain: "organizations", calls: 1,
  prompts: P("How many companies in the workspace?", "How many companies are recorded in the workspace in total?", "Combien d'entreprises dans l'espace de travail ?", "Combien d'entreprises sont enregistrées au total dans l'espace de travail ?"),
  checks: { answer: [num(ws.organizations.length)] },
  solve: async (api) => `${(await api.op("list_organizations", { pageSize: 1 })).count} companies`,
}, {
  ...paged, tier: "light" as const, domain: "tasks", calls: 2,
  prompts: P("How many tasks exist in total?", "How many tasks exist in the workspace in total, across every status? Make sure you count all of them, not just the first page.", "Combien de tâches au total ?", "Combien de tâches existent au total dans l'espace de travail, tous statuts confondus ? Compte-les toutes, pas seulement la première page."),
  checks: { answer: [num(ws.tasks.length)] },
  solve: async (api) => `${(await api.op("tasks.list", { limit: 200 })).data.length} tasks`,
}, {
  ...paged, tier: "light" as const, domain: "meetings", calls: 2,
  prompts: P("How many recorded meetings in total?", "How many recorded meetings does the workspace hold in total? Make sure you count all of them, not just the first page.", "Combien de réunions enregistrées au total ?", "Combien de réunions enregistrées l'espace de travail contient-il au total ? Compte-les toutes, pas seulement la première page."),
  checks: { answer: [num(ws.sessions.length)] },
  solve: async (api) => `${(await api.op("meetings.list", { limit: 100 })).data.length} meetings`,
}]);

T("chats-channel-count", ({ ws }) => (["linkedin", "email"] as const).map((channel) => ({
  ...paged, tier: "light" as const, domain: "unibox", calls: 1,
  prompts: P(`How many non-archived ${channel} conversations?`, `How many ${channel} conversations do we have in the unified inbox, not counting archived ones?`,
    `Combien de conversations ${channel} non archivées ?`, `Combien de conversations ${channel} avons-nous dans la boîte unifiée, sans compter celles qui sont archivées ?`),
  checks: { answer: [num(ws.chats.filter((c) => c.channel === channel && !c.archived).length)] },
  solve: async (api) => `${(await api.op("list_chats", { channel, pageSize: 1 })).count} conversations`,
})));

T("chats-unread", ({ ws }) => (["email", "linkedin"] as const).map((channel): Draft => {
  const hits = ws.chats.filter((c) => c.channel === channel && !c.archived && c.unread_count > 0);
  return {
    ...paged, tier: "heavy" as const, domain: "unibox", calls: 2,
    prompts: P(`How many non-archived ${channel} conversations have unread messages?`, `Go through every non-archived ${channel} conversation and tell me how many of them have at least one unread message.`,
      `Combien de conversations ${channel} non archivées ont des messages non lus ?`, `Parcours toutes les conversations ${channel} non archivées et dis-moi combien d'entre elles ont au moins un message non lu.`),
    checks: { answer: [num(hits.length)], maxToolCalls: 8 },
    solve: async (api) => `${(await allPages(api, "list_chats", { channel })).filter((c: Json) => c.unread_count > 0).length} conversations with unread messages`,
  };
}));

T("list-country-count", ({ ws }) => {
  const big = ws.lists[5];
  const mid = ws.lists[4];
  const specs: [typeof big, string][] = [[big, "Germany"], [big, "France"], [big, "Spain"], [mid, "United Kingdom"], [mid, "Belgium"]];
  const fr: Record<string, string> = { Germany: "en Allemagne", France: "en France", Spain: "en Espagne", "United Kingdom": "au Royaume-Uni", Belgium: "en Belgique" };
  return specs.map(([l, country]): Draft => ({
    ...paged, tier: "heavy" as const, domain: "lists", calls: 3,
    prompts: P(`How many members of "${l.name}" are based in ${country}?`, `Go through the whole list "${l.name}" and count how many of its members are based in ${country}.`,
      `Combien de membres de « ${l.name} » sont basés ${fr[country]} ?`, `Parcours toute la liste « ${l.name} » et compte combien de ses membres sont basés ${fr[country]}.`),
    checks: { answer: [num(l.member_ids.filter((id) => personById(ws, id).country === country).length)], maxToolCalls: 12 },
    solve: async (api) => { const x = await listNamed(api, l.name); return `${(await allPages(api, "list_prospect_list_members", { id: x.id })).filter((p: Json) => p.country === country).length} members`; },
  }));
});

T("list-last-alphabetical", ({ ws }) => [ws.lists[5], ws.lists[1]].map((l) => {
  const last = l.member_ids.map((id) => personById(ws, id)).sort((a, b) => (a.last_name < b.last_name ? 1 : -1))[0];
  return {
    ...paged, tier: "light" as const, domain: "lists", calls: 2,
    prompts: P(`In "${l.name}", who comes last alphabetically by last name?`, `If the list "${l.name}" is sorted alphabetically by last name, who is the very last person?`,
      `Dans « ${l.name} », qui est le dernier par ordre alphabétique du nom ?`, `Si l'on trie la liste « ${l.name} » par ordre alphabétique du nom de famille, quelle est la toute dernière personne ?`),
    checks: { answer: [txt(last.last_name)] },
    solve: async (api) => { const x = await listNamed(api, l.name); return (await api.op("list_prospect_list_members", { id: x.id, sortBy: "last_name", sortOrder: "desc", pageSize: 1 })).data[0].full_name; },
  };
}));

T("list-title-emails", ({ ws }) => [ws.lists[1], ws.lists[3], ws.lists[4]].flatMap((l) => {
  const order = l.member_ids.map((id) => personById(ws, id)).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  const titles = [...new Set(order.map((p) => p.title))];
  // A title held by 2-4 members, at least one of them beyond the first page of 20.
  const title = titles.find((t) => { const hits = order.filter((p) => p.title === t); return hits.length >= 2 && hits.length <= 4 && order.findIndex((p) => p.id === hits[hits.length - 1].id) >= 20; });
  if (!title) return [];
  const hits = order.filter((p) => p.title === title);
  return [{
    ...paged, tier: "light" as const, domain: "lists", calls: 3, difficulty: 3 as const,
    prompts: P(`Emails of everyone in "${l.name}" whose title is ${title}.`, `From the list "${l.name}", give me the email address of every member whose job title is "${title}". Check the whole list.`,
      `E-mails de tous les membres de « ${l.name} » dont le poste est ${title}.`, `Dans la liste « ${l.name} », donne-moi l'adresse e-mail de chaque membre dont l'intitulé de poste est « ${title} ». Vérifie toute la liste.`),
    checks: { answer: hits.map((p) => txt(p.email)), maxToolCalls: 10 },
    solve: async (api) => { const x = await listNamed(api, l.name); return (await allPages(api, "list_prospect_list_members", { id: x.id })).filter((p: Json) => p.title === title).map((p: Json) => p.email).join(", "); },
  }];
}));

T("open-pipeline-total", ({ ws }) => ["Sales", "Partnerships"].map((name) => {
  const pipeline = pipelineNamed(ws, name);
  const open = ws.deals.filter((d) => d.pipeline_id === pipeline.id && d.status === "open");
  return {
    ...paged, tier: "heavy" as const, domain: "deals", calls: 2,
    prompts: P(`Total value of all open deals in the ${name} pipeline?`, `What is the combined value of every open deal in the ${name} pipeline? Make sure no deal is left out.`,
      `Valeur totale de tous les deals ouverts du pipeline ${name} ?`, `Quelle est la valeur cumulée de toutes les affaires ouvertes du pipeline ${name} ? Veille à n'en oublier aucune.`),
    checks: { answer: [num(sum(open.map((d) => d.amount)))] },
    solve: async (api) => {
      const p = (await api.op("list_deal_pipelines", {})).data.find((x: Json) => x.name === name);
      const deals = await allPages(api, "list_deals", { pipeline_id: p.id, status: "open" });
      return `Total open value: ${deals.reduce((n: number, d: Json) => n + d.amount, 0)}`;
    },
  };
}));

export const readTemplates = templates;
