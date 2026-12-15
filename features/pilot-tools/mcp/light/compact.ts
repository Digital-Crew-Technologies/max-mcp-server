// Compact results for the light profile.
//
//   • one line of JSON, never pretty-printed;
//   • null, "", [] and {} are dropped (ids, false and 0 are kept);
//   • a list is cut to LIST_CAP items and the result says how many there are
//     and the exact call that returns the next page (`_page.next`).
//
// Paging is exact, not advisory. For an operation with its own paging
// arguments the page size is set to the cap BEFORE the call, so upstream pages
// and shown pages are the same pages and `next` is the upstream cursor, page
// or offset. A list that is still too long (an operation with no paging) is
// cut here and `next` carries `skip`, which the dispatcher applies to a fresh
// call of the same read.

import { LIST_CAP, SCALAR_LIST_CAP } from "./config";
import type { Operation } from "./operations";

type Args = Record<string, unknown>;

const SIZE_KEYS = ["limit", "pageSize", "page_size", "per_page"];
const POSITION_KEYS = ["cursor", "page", "offset"] as const;
type PositionKey = (typeof POSITION_KEYS)[number];

export type PagingPlan = {
  args: Args;
  sizeKey?: string;
  positionKey?: PositionKey;
  size?: number;
};

/**
 * Decide the page size to send. Only reads with a position argument are
 * touched: on a write, `limit` can mean "how many leads to buy".
 */
export function planPaging(op: Operation, args: Args): PagingPlan {
  if (!op.readOnly) return { args };
  const positionKey = POSITION_KEYS.find((k) => op.fields.includes(k));
  const sizeKey = SIZE_KEYS.find((k) => op.fields.includes(k));
  if (!positionKey) return { args };
  if (!sizeKey) return { args, positionKey };

  const asked = typeof args[sizeKey] === "number" ? (args[sizeKey] as number) : undefined;
  if (asked !== undefined && asked <= LIST_CAP) return { args, sizeKey, positionKey, size: asked };

  const clamped = { ...args, [sizeKey]: LIST_CAP };
  // A schema that does not allow the cap (a fixed page size) keeps its own.
  if (!op.validate(clamped).success && op.validate(args).success) {
    return { args, sizeKey, positionKey, size: asked };
  }
  return { args: clamped, sizeKey, positionKey, size: LIST_CAP };
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/** Drop null, empty strings, empty arrays and empty objects, recursively. */
export function dropEmpty(value: unknown): unknown {
  if (Array.isArray(value)) {
    const kept = value.map(dropEmpty).filter((v) => v !== undefined);
    return kept.length > 0 ? kept : undefined;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const kept = dropEmpty(v);
      if (kept !== undefined) out[k] = kept;
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }
  if (value === null || value === undefined || value === "") return undefined;
  return value;
}

type ListRef = {
  path: string[];
  length: number;
  set: (next: unknown[]) => void;
  items: unknown[];
};

/** Arrays at the root, one level down and two levels down — the list results. */
function findLists(root: unknown): ListRef[] {
  const out: ListRef[] = [];
  const visit = (node: unknown, path: string[], set: (v: unknown[]) => void) => {
    if (Array.isArray(node)) {
      out.push({ path, length: node.length, set, items: node });
      return;
    }
    if (!isPlainObject(node) || path.length >= 2) return;
    for (const [k, v] of Object.entries(node)) {
      visit(v, [...path, k], (next) => {
        node[k] = next;
      });
    }
  };
  return (visit(root, [], () => undefined), out);
}

const capFor = (items: unknown[]) =>
  items.every((i) => i === null || typeof i !== "object") ? SCALAR_LIST_CAP : LIST_CAP;

const TOTAL_KEYS = ["total", "total_count", "totalCount", "total_items", "totalItems"];
const MORE_KEYS = ["has_more", "hasMore", "has_next", "hasNext", "hasNextPage", "has_next_page"];
const CURSOR_KEYS = ["nextCursor", "next_cursor", "next_page_token", "nextPageToken", "endCursor"];
const ENVELOPE_KEYS = ["pagination", "meta", "page_info", "pageInfo", "paging"];

function envelopeValue(raw: unknown, keys: string[]): unknown {
  if (!isPlainObject(raw)) return undefined;
  for (const scope of [raw, ...ENVELOPE_KEYS.map((k) => raw[k])]) {
    if (!isPlainObject(scope)) continue;
    for (const k of keys) {
      if (scope[k] !== undefined && scope[k] !== null && scope[k] !== "") return scope[k];
    }
  }
  return undefined;
}

export type CompactContext = {
  op: Operation;
  /** The arguments actually sent (after planPaging). */
  plan: PagingPlan;
  /** Items to skip in a list cut here. Reads only. */
  skip?: number;
};

type Page = {
  list?: string;
  shown: number;
  total?: number;
  next?: { operation: string; arguments: Args; skip?: number };
  note?: string;
};

/** Compact a handler's text result. Text that is not JSON is returned trimmed. */
export function compactResult(text: string, ctx: CompactContext): string {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return text.trim();
  }
  if (raw === null || typeof raw !== "object") return JSON.stringify(raw);

  const { op, plan } = ctx;
  const skip = op.readOnly ? Math.max(0, ctx.skip ?? 0) : 0;
  // Envelope facts are read before empties are dropped: `nextCursor: null`
  // means "last page", and that is information.
  const upstreamTotal = envelopeValue(raw, TOTAL_KEYS);
  const upstreamMore = envelopeValue(raw, MORE_KEYS);
  const upstreamCursor = envelopeValue(raw, CURSOR_KEYS);

  let value = dropEmpty(raw);
  if (value === undefined) return Array.isArray(raw) ? "[]" : "{}";

  let rootList: unknown[] | undefined;
  const lists = findLists(value);
  const main = [...lists].sort((a, b) => b.length - a.length)[0];
  let page: Page | undefined;

  // 1. Cut anything still longer than the cap.
  let cutMain = false;
  for (const list of lists) {
    const cap = capFor(list.items);
    if (list.length <= cap && skip === 0) continue;
    if (list.length <= cap && list !== main) continue;
    const shown = list.items.slice(skip, skip + cap);
    if (list.path.length === 0) rootList = shown;
    else list.set(shown);
    if (list === main) {
      cutMain = true;
      const end = skip + shown.length;
      page = { shown: shown.length, total: list.length };
      if (list.path.length > 0) page.list = list.path.join(".");
      if (end < list.length) {
        if (op.readOnly) page.next = { operation: op.id, arguments: plan.args, skip: end };
        else page.note = "List cut. A write is not re-run to page; read the rest with a read operation.";
      } else if (skip === 0) {
        page = undefined;
      }
    }
  }

  // 2. Otherwise follow the operation's own paging.
  if (!cutMain && main && op.readOnly && plan.positionKey) {
    const n = main.length;
    const total = typeof upstreamTotal === "number" ? upstreamTotal : undefined;
    const more = typeof upstreamMore === "boolean" ? upstreamMore : undefined;
    const size = plan.size;
    let next: Args | undefined;
    if (plan.positionKey === "cursor") {
      if (typeof upstreamCursor === "string" || typeof upstreamCursor === "number") {
        next = { ...plan.args, cursor: upstreamCursor };
      }
    } else if (plan.positionKey === "page") {
      const current = typeof plan.args.page === "number" ? plan.args.page : 1;
      const hasMore =
        more ?? (total !== undefined && size ? current * size < total : size ? n >= size : false);
      if (hasMore && n > 0) next = { ...plan.args, page: current + 1 };
    } else {
      const offset = typeof plan.args.offset === "number" ? plan.args.offset : 0;
      const hasMore = more ?? (total !== undefined ? offset + n < total : size ? n >= size : false);
      if (hasMore && n > 0) next = { ...plan.args, offset: offset + n };
    }
    if (next) {
      page = { shown: n, next: { operation: op.id, arguments: next } };
      if (total !== undefined) page.total = total;
      if (main.path.length > 0) page.list = main.path.join(".");
    }
  }

  if (rootList) value = page ? { items: rootList } : rootList;
  if (page && isPlainObject(value)) value = { ...value, _page: page };
  return JSON.stringify(value);
}
