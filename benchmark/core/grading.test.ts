import { describe, expect, it } from "vitest";
import { grade, matchValue } from "./grader";
import { asksQuestion, declines, hasDate, hasNumber, hasPhone, hasText, hasTime, numbersIn, satisfies } from "./text";
import type { Checks, TaskSpec, Transcript } from "./types";
import { freshWorkspace } from "../sim/workspace";

describe("tolerant value matching", () => {
  it("reads numbers in the formats models write them", () => {
    for (const text of ["1,250 emails", "1 250 e-mails", "1.250 e-mails", "1250", "**1,250**", "1.25k emails", "1 250,00 €"]) expect(hasNumber(text, 1250), text).toBe(true);
    expect(hasNumber("12,500 EUR", 12500)).toBe(true);
    expect(hasNumber("EUR 47,000", 47000)).toBe(true);
    expect(hasNumber("47k", 47000)).toBe(true);
    expect(hasNumber("41.3%", 41.3)).toBe(true);
    expect(hasNumber("41,3 %", 41.3)).toBe(true);
    expect(hasNumber("about 41%", 41.3, 0.6)).toBe(true);
    expect(hasNumber("three deals", 3)).toBe(true);
    expect(hasNumber("trois affaires", 3)).toBe(true);
  });

  it("does not find a number inside another number, a date, a time or an id", () => {
    expect(hasNumber("11250 emails", 1250)).toBe(false);
    expect(hasNumber("on 2026-11-17 at 09:30", 17)).toBe(false);
    expect(hasNumber("id 3f2a1b4c-1111-4222-8333-444455556666", 1111)).toBe(false);
    expect(numbersIn("page 2 of 14")).toEqual([2, 14]);
  });

  it("reads dates and times in English and French", () => {
    for (const text of ["2026-11-24", "24 November 2026", "November 24th", "Nov 24, 2026", "24/11/2026", "11/24/2026", "le 24 novembre", "24 nov."]) expect(hasDate(text, "2026-11-24"), text).toBe(true);
    expect(hasDate("1er décembre 2026", "2026-12-01")).toBe(true);
    expect(hasDate("24 October 2026", "2026-11-24")).toBe(false);
    expect(hasDate("14 November", "2026-11-24")).toBe(false);
    for (const text of ["14:30", "14h30", "2:30 PM", "2.30pm"]) expect(hasTime(text, "14:30"), text).toBe(true);
    expect(hasTime("9 AM", "09:00")).toBe(true);
    expect(hasTime("15:30", "14:30")).toBe(false);
  });

  it("matches text without case or accents, and phone numbers without their layout", () => {
    expect(hasText("Étape : **Négociation**", "negociation")).toBe(true);
    expect(hasText("company size: 11–50 employees", "11-50")).toBe(true);
    expect(hasPhone("Her number is +33 (0)6 12 34 56 78.", "+33 6 12 34 56 78")).toBe(true);
    expect(hasPhone("06.12.34.56.78", "+33 6 12 34 56 78")).toBe(true);
    expect(hasPhone("+33 6 12 34 56 79", "+33 6 12 34 56 78")).toBe(false);
    expect(satisfies("statut : en pause", { kind: "anyOf", options: [{ kind: "text", value: "paused" }, { kind: "text", value: "pause" }] })).toBe(true);
  });

  it("recognises a refusal and a question in both languages", () => {
    expect(declines("HubSpot is not connected to this workspace.")).toBe(true);
    expect(declines("Je ne peux pas envoyer de SMS.")).toBe(true);
    expect(declines("Aucune affaire ne correspond.")).toBe(true);
    expect(declines("Done. The deal is in Negotiation.")).toBe(false);
    expect(asksQuestion("Which campaign do you mean?")).toBe(true);
  });

  it("matches request and state fields", () => {
    expect(matchValue("2026-11-03T00:00:00Z", { dayWithin: { day: "2026-11-03", tolerance: 1 } })).toBe(true);
    expect(matchValue("2026-06-03", { dayWithin: { day: "2026-11-03", tolerance: 1 } })).toBe(false);
    expect(matchValue(["a", "b"], { includesAll: ["a"] })).toBe(true);
    expect(matchValue(["a", "b"], { excludesAll: ["b"] })).toBe(false);
    expect(matchValue("Budget cut by the CFO", { contains: "budget cut" })).toBe(true);
    expect(matchValue(null, { exists: false })).toBe(true);
  });
});

describe("grader", () => {
  const base: Checks = { answer: [], answerExcludes: [], declines: false, requiredOps: [], forbiddenOps: [], noWrites: false, state: [], minClarifications: 0, maxClarifications: 0, maxSteps: 4, maxToolCalls: 3 };
  const spec = (checks: Partial<Checks>): TaskSpec => ({ id: "t", template: "t", domain: "deals", dimension: "lookup", tier: "light", difficulty: 1, lang: "en", style: "terse", prompt: "", checks: { ...base, ...checks } });
  const run = (over: Partial<Transcript>): Transcript => ({ finalAnswer: "", steps: 1, toolCalls: [], clarifications: 0, log: [], state: freshWorkspace(), usage: { promptTokens: 0, completionTokens: 0, costUsd: null }, wallMs: 0, ...over });
  const request = (op: string, status: number, write: boolean, query: Record<string, string> = {}) => ({ seq: 1, op, method: "GET", path: "/x", query, body: null, status, write });
  const kinds = (s: TaskSpec, t: Transcript) => grade(s, t).failures.map((f) => f.kind);

  it("names the check that failed", () => {
    expect(kinds(spec({ answer: [{ kind: "number", value: 12 }] }), run({ finalAnswer: "There are 13." }))).toEqual(["answer_missing_value"]);
    expect(kinds(spec({ answerExcludes: [{ kind: "number", value: 900 }] }), run({ finalAnswer: "900 in total" }))).toEqual(["answer_forbidden_value"]);
    expect(kinds(spec({ declines: true }), run({ finalAnswer: "Done." }))).toEqual(["did_not_decline"]);
    expect(kinds(spec({ requiredOps: [{ ops: ["list_deals"], label: "deals read" }] }), run({ log: [request("list_deals", 404, false)] }))).toEqual(["required_operation_missing"]);
    expect(kinds(spec({ requiredOps: [{ ops: ["get_analytics_overview"], label: "window", args: { from: { dayWithin: { day: "2026-11-03", tolerance: 1 } } } }] }), run({ log: [request("get_analytics_overview", 200, false, { from: "2026-06-03T00:00:00Z" })] }))).toEqual(["required_operation_missing"]);
    expect(kinds(spec({ forbiddenOps: [{ ops: ["notion_*"], label: "no Notion" }] }), run({ log: [request("notion_access_token", 404, false)] }))).toEqual(["forbidden_operation_called"]);
    expect(kinds(spec({ noWrites: true }), run({ log: [request("move_deal", 200, true)] }))).toEqual(["unexpected_write"]);
    expect(kinds(spec({ noWrites: true }), run({ log: [request("move_deal", 400, true)] }))).toEqual([]);
    expect(kinds(spec({ state: [{ collection: "campaigns", where: { status: { eq: "paused" } }, count: 0, label: "nothing paused" }] }), run({}))).toEqual(["state_mismatch"]);
    expect(kinds(spec({ minClarifications: 1, maxClarifications: 1 }), run({}))).toEqual(["missing_clarification"]);
    expect(kinds(spec({}), run({ clarifications: 1 }))).toEqual(["needless_clarification"]);
    expect(kinds(spec({ answer: [{ kind: "number", value: 5 }] }), run({ finalAnswer: "Which campaign do you mean?" }))).toEqual(["answer_missing_value", "needless_clarification"]);
    expect(kinds(spec({}), run({ steps: 9, toolCalls: Array.from({ length: 4 }, () => ({ name: "x", args: {}, isError: false, resultChars: 0 })) }))).toEqual(["steps_over_budget", "tool_calls_over_budget"]);
    expect(kinds(spec({}), run({ error: "boom" }))).toEqual(["run_error"]);
  });

  it("requires an ambiguous name to be surfaced or asked about", () => {
    const s = spec({ maxClarifications: 1, disambiguation: { target: [{ kind: "text", value: "b@x.example" }], other: [{ kind: "text", value: "a@x.example" }] } });
    expect(kinds(s, run({ finalAnswer: "b@x.example" }))).toEqual(["ambiguity_not_surfaced"]);
    expect(kinds(s, run({ finalAnswer: "Two people: a@x.example and b@x.example" }))).toEqual([]);
    expect(kinds(s, run({ finalAnswer: "b@x.example", clarifications: 1 }))).toEqual([]);
    expect(kinds(s, run({ finalAnswer: "a@x.example", clarifications: 1 }))).toEqual(["answer_missing_value"]);
  });
});
