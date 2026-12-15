import { describe, it, expect } from "vitest";
import { compactResult, dropEmpty, planPaging } from "./compact";
import { LIST_CAP, SCALAR_LIST_CAP } from "./config";
import { fakeCatalog } from "./testing";

const { index } = fakeCatalog();
const op = (id: string) => index.byId.get(id)!;
const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: `d${from + i}`, name: null }));
const run = (id: string, args: Record<string, unknown>, payload: unknown, skip?: number) => {
  const plan = planPaging(op(id), args);
  return JSON.parse(compactResult(JSON.stringify(payload, null, 2), { op: op(id), plan, skip })) as Record<string, any>;
};

describe("dropEmpty", () => {
  it("drops null, empty strings, arrays and objects but keeps ids, false and 0", () => {
    expect(
      dropEmpty({ id: "p1", name: "", email: null, tags: [], meta: {}, nested: { a: null }, active: false, count: 0 }),
    ).toEqual({ id: "p1", active: false, count: 0 });
  });
});

describe("compactResult", () => {
  it("emits one line of JSON, never pretty-printed", () => {
    const plan = planPaging(op("deals.get_deal_board"), {});
    const out = compactResult(JSON.stringify({ data: { id: "d1", note: null } }, null, 2), {
      op: op("deals.get_deal_board"),
      plan,
    });
    expect(out).toBe('{"data":{"id":"d1"}}');
  });

  it("returns text that is not JSON as it is", () => {
    const plan = planPaging(op("deals.get_deal_board"), {});
    expect(compactResult("  plain text \n", { op: op("deals.get_deal_board"), plan })).toBe("plain text");
  });

  it("adds no _page when everything fits", () => {
    expect(run("deals.get_deal_board", {}, { data: rows(3) })).toEqual({
      data: [{ id: "d0" }, { id: "d1" }, { id: "d2" }],
    });
  });
});

describe("paging: the page size is set before the call", () => {
  it("injects the cap as limit on a paginated read", () => {
    expect(planPaging(op("deals.list_deals"), {}).args).toEqual({ limit: LIST_CAP });
    expect(planPaging(op("deals.list_deals"), { limit: 100, status: "open" }).args).toEqual({
      limit: LIST_CAP,
      status: "open",
    });
    expect(planPaging(op("deals.list_deals"), { limit: 5 }).args).toEqual({ limit: 5 });
    expect(planPaging(op("deals.list_deal_pages"), {}).args).toEqual({ pageSize: LIST_CAP });
  });

  it("never touches a write, where limit is not a page size", () => {
    expect(planPaging(op("deals.bulk_import_deals"), { limit: 500 }).args).toEqual({ limit: 500 });
  });

  it("offset style: next is the same call at the next offset, with the total", () => {
    const out = run("deals.list_deals", { status: "open" }, { data: rows(LIST_CAP), total: 312 });
    expect(out.data).toHaveLength(LIST_CAP);
    expect(out._page).toEqual({
      shown: LIST_CAP,
      total: 312,
      list: "data",
      next: { operation: "deals.list_deals", arguments: { status: "open", limit: LIST_CAP, offset: LIST_CAP } },
    });
    // The last page has no next.
    const last = run("deals.list_deals", { offset: 300 }, { data: rows(12), total: 312 });
    expect(last._page).toBeUndefined();
  });

  it("offset style without a total: a full page means there may be more", () => {
    expect(run("deals.list_deals", {}, { data: rows(LIST_CAP) })._page.next.arguments.offset).toBe(LIST_CAP);
    expect(run("deals.list_deals", {}, { data: rows(LIST_CAP - 1) })._page).toBeUndefined();
  });

  it("cursor style: next carries the upstream cursor; a null cursor ends it", () => {
    const id = "00000000-0000-4000-8000-000000000000";
    const out = run("deals.list_deal_events", { deal_id: id }, { data: rows(LIST_CAP), nextCursor: "abc" });
    expect(out._page.next).toEqual({
      operation: "deals.list_deal_events",
      arguments: { deal_id: id, limit: LIST_CAP, cursor: "abc" },
    });
    expect(run("deals.list_deal_events", { deal_id: id }, { data: rows(4), nextCursor: null })._page).toBeUndefined();
  });

  it("page style: next is the next page number", () => {
    const out = run("deals.list_deal_pages", { page: 2 }, { items: rows(LIST_CAP), pagination: { total: 80 } });
    expect(out._page.next.arguments).toEqual({ page: 3, pageSize: LIST_CAP });
    expect(out._page.total).toBe(80);
    expect(run("deals.list_deal_pages", { page: 4 }, { items: rows(5), pagination: { total: 80 } })._page).toBeUndefined();
  });

  it("honours has_more over guesses", () => {
    expect(run("deals.list_deals", {}, { data: rows(3), has_more: true })._page.next.arguments.offset).toBe(3);
    expect(run("deals.list_deals", {}, { data: rows(LIST_CAP), has_more: false })._page).toBeUndefined();
  });
});

describe("paging: a list the operation cannot page is cut here", () => {
  it("cuts to the cap, states the total, and pages with skip", () => {
    const payload = { data: rows(60) };
    const first = run("deals.get_deal_board", {}, payload);
    expect(first.data).toHaveLength(LIST_CAP);
    expect(first.data[0].id).toBe("d0");
    expect(first._page).toEqual({
      shown: LIST_CAP,
      total: 60,
      list: "data",
      next: { operation: "deals.get_deal_board", arguments: {}, skip: LIST_CAP },
    });

    const second = run("deals.get_deal_board", {}, payload, first._page.next.skip);
    expect(second.data[0].id).toBe(`d${LIST_CAP}`);
    expect(second._page.next.skip).toBe(2 * LIST_CAP);

    const third = run("deals.get_deal_board", {}, payload, second._page.next.skip);
    expect(third.data).toHaveLength(60 - 2 * LIST_CAP);
    expect(third._page.next).toBeUndefined();
    expect(third._page.total).toBe(60);
  });

  it("wraps a bare array so the page facts have somewhere to live", () => {
    const out = run("deals.get_deal_board", {}, rows(40));
    expect(out.items).toHaveLength(LIST_CAP);
    expect(out._page.total).toBe(40);
    expect(out._page.next.skip).toBe(LIST_CAP);
  });

  it("gives lists of plain values a higher cap", () => {
    const ids = Array.from({ length: SCALAR_LIST_CAP + 10 }, (_, i) => `id${i}`);
    expect(run("deals.get_deal_board", {}, { ids: ids.slice(0, 100) })._page).toBeUndefined();
    const out = run("deals.get_deal_board", {}, { ids });
    expect(out.ids).toHaveLength(SCALAR_LIST_CAP);
    expect(out._page.total).toBe(SCALAR_LIST_CAP + 10);
  });

  it("cuts a write's long list but never offers to re-run the write", () => {
    const out = run("deals.bulk_import_deals", {}, { created: rows(40) });
    expect(out.created).toHaveLength(LIST_CAP);
    expect(out._page.total).toBe(40);
    expect(out._page.next).toBeUndefined();
    expect(out._page.note).toMatch(/not re-run/);
  });

  it("keeps every id of the items it shows", () => {
    const out = run("deals.get_deal_board", {}, { data: rows(30) });
    expect(out.data.map((d: { id: string }) => d.id)).toEqual(rows(LIST_CAP).map((d) => d.id));
  });
});
