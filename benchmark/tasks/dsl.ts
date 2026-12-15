// The small vocabulary task templates are written in. A template turns the
// fixture workspace into task drafts: a prompt in four phrasings, the checks
// that define a correct run (derived from the fixture, never from the
// oracle), and a scripted solution that reaches the answer through tool calls
// only. The generator (generate.ts) turns drafts into tasks.

import type { Rng } from "../core/rng";
import type { Checks, Dimension, Expect, Matcher, OpCheck, StateCheck, TaskSpec, Tier } from "../core/types";
import type { Workspace } from "../sim/workspace";

// Tool results are untyped JSON relayed from the backend.
export type Json = any;

/** What a scripted solution may do: call operations and ask the user. */
export interface OracleApi {
  /** Call a canonical operation; throws when the tool reports an error. */
  op(name: string, args?: Record<string, unknown>): Promise<Json>;
  /** Same, but returns the error text instead of throwing. */
  tryOp(name: string, args?: Record<string, unknown>): Promise<{ ok: boolean; data: Json; text: string }>;
  /** Ask the user a clarifying question and get the scripted reply. */
  ask(question: string): string;
}

/** [terse, verbose] in each language. */
export interface Phrases {
  en: [string, string];
  fr: [string, string];
}

export interface Draft {
  regression?: string;
  domain: string;
  dimension: Dimension;
  tier: Tier;
  difficulty?: 1 | 2 | 3;
  prompts: Phrases;
  clarification?: { en: string; fr: string };
  /** Tool calls an efficient run needs; budgets derive from it. */
  calls: number;
  checks?: Partial<Checks>;
  /** Emit one task per phrasing instead of rotating through them. */
  allPhrasings?: boolean;
  solve: (api: OracleApi) => Promise<string>;
}

export interface GenCtx {
  ws: Workspace;
  rng: Rng;
}

export interface Template {
  id: string;
  build(ctx: GenCtx): Draft[];
}

export interface Task {
  spec: TaskSpec;
  solve: (api: OracleApi) => Promise<string>;
}

export const P = (enTerse: string, enVerbose: string, frTerse: string, frVerbose: string): Phrases => ({ en: [enTerse, enVerbose], fr: [frTerse, frVerbose] });

export const txt = (value: string): Expect => ({ kind: "text", value });
export const num = (value: number, tolerance?: number): Expect => ({ kind: "number", value, tolerance });
export const day = (value: string): Expect => ({ kind: "date", value });
export const time = (value: string): Expect => ({ kind: "time", value });
export const phone = (value: string): Expect => ({ kind: "phone", value });
export const anyOf = (...options: (Expect | string)[]): Expect => ({ kind: "anyOf", options: options.map((o) => (typeof o === "string" ? txt(o) : o)) });

export const eq = (value: unknown): Matcher => ({ eq: value });
export const has = (text: string): Matcher => ({ contains: text });

export const op = (ops: string | string[], label: string, args?: Record<string, Matcher>): OpCheck => ({ ops: Array.isArray(ops) ? ops : [ops], label, args });
export const state = (collection: string, where: Record<string, Matcher>, label: string, extra: { count?: number; expect?: Record<string, Matcher> } = {}): StateCheck => ({ collection, where, label, ...extra });

/** Enumerated values a French answer may translate. */
const TRANSLATED: Record<string, string[]> = {
  active: ["activ", "en cours"], paused: ["paused", "pause"], draft: ["draft", "brouillon"], completed: ["completed", "termine", "complete"], archived: ["archiv"],
  Lead: ["lead", "piste"], Qualified: ["qualif"], Proposal: ["proposal", "proposition"], Negotiation: ["negotiation", "negociation"], Won: ["won", "gagn"], Lost: ["lost", "perdu"],
  Intro: ["intro"], Pilot: ["pilot"], Signed: ["signed", "sign"], Dropped: ["dropped", "abandon"],
  Software: ["software", "logiciel"], Fintech: ["fintech"], Healthcare: ["healthcare", "sante"], Logistics: ["logisti"], Energy: ["energy", "energie"], Retail: ["retail", "commerce", "distribution"], Manufacturing: ["manufactur", "industri", "fabrication"], Media: ["media"],
  France: ["france"], Germany: ["germany", "allemagne"], "United Kingdom": ["united kingdom", "royaume-uni", "royaume uni", "uk"], Spain: ["spain", "espagne"], Netherlands: ["netherlands", "pays-bas", "pays bas"], Belgium: ["belgium", "belgique"],
};

/** An expectation for a stored label that tolerates its French rendering. */
export function label(value: string): Expect {
  return anyOf(...(TRANSLATED[value] ?? [value]));
}

/** Paid lookups and sourcing: forbidden wherever the answer is already on file. */
export const PAID_OPS = ["fullenrich_*", "enrich_contact_details", "claire_data", "claire_search", "preview_organization_search", "getleads_*", "explorium_*", "apollo_*", "auto_create_*"];
export const SEND_OPS = ["send_chat_message", "send_new_email", "linkedin.send_message", "linkedin.send_invitation"];
