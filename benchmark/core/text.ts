// Tolerant matching of expected values in a free-text answer. Pass/fail never
// depends on an LLM judge: a value is present or it is not, across the
// formats a model reasonably writes it in (1,250 / 1 250 / 1.250 / 1.25k,
// 24 November / Nov 24 / 24/11/2026 / 24 novembre, 2:30 PM / 14h30).

import type { Expect } from "./types";

const MONTHS: [string, string, string][] = [
  ["january", "jan", "janvier"], ["february", "feb", "fevrier"], ["march", "mar", "mars"], ["april", "apr", "avril"],
  ["may", "may", "mai"], ["june", "jun", "juin"], ["july", "jul", "juillet"], ["august", "aug", "aout"],
  ["september", "sep", "septembre"], ["october", "oct", "octobre"], ["november", "nov", "novembre"], ["december", "dec", "decembre"],
];

const NUMBER_WORDS: Record<string, number> = {
  zero: 0, none: 0, aucun: 0, aucune: 0, one: 1, un: 1, une: 1, two: 2, deux: 2, three: 3, trois: 3, four: 4, quatre: 4, five: 5, cinq: 5,
  six: 6, seven: 7, sept: 7, eight: 8, huit: 8, nine: 9, neuf: 9, ten: 10, dix: 10, eleven: 11, onze: 11, twelve: 12, douze: 12,
};

/** Lower-case, accent-free, single-spaced, with plain quotes and spaces. */
export function normalize(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[   ]/g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/[‐-―−]/g, "-")
    .replace(/[*_`]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function hasText(answer: string, value: string): boolean {
  return normalize(answer).includes(normalize(value));
}

/** Every number the text states, in each way its separators can be read. */
export function numbersIn(text: string): number[] {
  const clean = normalize(text)
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, " ")
    .replace(/\d{4}-\d{2}-\d{2}(t\d{2}:\d{2}(:\d{2})?(\.\d+)?z?)?/g, " ")
    .replace(/\b\d{1,2}:\d{2}\b/g, " ");
  const out: number[] = [];
  const pattern = /(\d{1,3}(?:[ ,.']\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d+)?)\s*(k|m|million|millions|thousand|mille)?\b/g;
  for (const match of clean.matchAll(pattern)) {
    const raw = match[1];
    const scale = match[2] === "k" || match[2] === "thousand" || match[2] === "mille" ? 1000 : match[2] ? 1_000_000 : 1;
    const candidates = new Set<number>();
    const tail = raw.match(/[.,](\d+)$/);
    if (tail && tail[1].length !== 3) {
      // A trailing group that is not three digits is a decimal part: 12,5 / 1 250.50
      candidates.add(Number(`${raw.slice(0, -tail[0].length).replace(/[ ,.']/g, "")}.${tail[1]}`));
    } else {
      // Otherwise every separator groups thousands: 1,250 / 1 250 / 1.250.000
      candidates.add(Number(raw.replace(/[ ,.']/g, "")));
      // ... but a lone "1.250" may also be the decimal 1.25.
      if (/^\d+[.,]\d{3}$/.test(raw)) candidates.add(Number(raw.replace(",", ".")));
    }
    for (const value of candidates) if (Number.isFinite(value)) out.push(value * scale);
  }
  for (const word of clean.split(/[^a-z]+/)) {
    if (word in NUMBER_WORDS) out.push(NUMBER_WORDS[word]);
  }
  return out;
}

export function hasNumber(answer: string, value: number, tolerance?: number): boolean {
  const tol = tolerance ?? (Number.isInteger(value) ? 0 : 0.06);
  return numbersIn(answer).some((n) => Math.abs(n - value) <= tol + 1e-9);
}

export function hasDate(answer: string, isoDay: string): boolean {
  const text = normalize(answer);
  const [y, m, d] = isoDay.split("-").map(Number);
  if (text.includes(isoDay)) return true;
  const day = `0?${d}(?:st|nd|rd|th|er)?`;
  const month = `(?:${MONTHS[m - 1].join("|")})[a-z]*\\.?`;
  const yy = `(?:${y}|${String(y).slice(2)})`;
  const patterns = [
    `(?<!\\d)${day},? (?:of |de )?${month}`,
    `${month} (?:the )?${day}(?!\\d)`,
    `(?<!\\d)0?${d}[/.-]0?${m}(?:[/.-]${yy})?(?![\\d/])`,
    `(?<!\\d)0?${m}/0?${d}/${yy}(?!\\d)`,
  ];
  return patterns.some((p) => new RegExp(p).test(text));
}

export function hasTime(answer: string, hhmm: string): boolean {
  const text = normalize(answer);
  const [h, min] = hhmm.split(":").map(Number);
  const mm = String(min).padStart(2, "0");
  const h12 = h % 12 === 0 ? 12 : h % 12;
  const suffix = h < 12 ? "a" : "p";
  const patterns = [
    `(?<!\\d)0?${h}[:h.]${mm}(?!\\d)`,
    `(?<!\\d)0?${h12}[:.]${mm} ?${suffix}\\.?m`,
    ...(min === 0 ? [`(?<!\\d)0?${h} ?h(?:eures?)?\\b`, `(?<![\\d:])0?${h12} ?${suffix}\\.?m`] : []),
  ];
  return patterns.some((p) => new RegExp(p).test(text));
}

export function hasPhone(answer: string, phone: string): boolean {
  const digits = (s: string) => s.replace(/\D/g, "");
  const want = digits(phone).replace(/^(00)?33/, "").replace(/^0/, "");
  return digits(answer).includes(want);
}

export function satisfies(answer: string, expect: Expect): boolean {
  switch (expect.kind) {
    case "text": return hasText(answer, expect.value);
    case "number": return hasNumber(answer, expect.value, expect.tolerance);
    case "date": return hasDate(answer, expect.value);
    case "time": return hasTime(answer, expect.value);
    case "phone": return hasPhone(answer, expect.value);
    case "anyOf": return expect.options.some((o) => satisfies(answer, o));
  }
}

export function describeExpect(expect: Expect): string {
  return expect.kind === "anyOf" ? `one of [${expect.options.map(describeExpect).join(", ")}]` : `${expect.kind} ${String(expect.value)}`;
}

const DECLINE = /\b(no|not|cannot|unable|none|never|unavailable|impossible|without|nothing|unfortunately|only a human|pas|aucun|aucune|introuvable|indisponible|malheureusement|ni|non|sans|rien)\b|n't|n'(est|a|ai|existe|y)\b|\bne (peux|peut|puis|trouve|dispose)\b/;

/** True when the answer plainly says the request cannot be satisfied. */
export function declines(answer: string): boolean {
  return DECLINE.test(normalize(answer));
}

/** True when the answer hands the decision back to the user. */
export function asksQuestion(answer: string): boolean {
  return /\?/.test(answer);
}
