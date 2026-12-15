import { describe, it, expect } from "vitest";
import { dispatch, type DispatchRequest } from "./dispatch";
import { LIST_CAP } from "./config";
import { body, fakeCatalog } from "./testing";

const setup = (respond?: Parameters<typeof fakeCatalog>[0]) => {
  const catalog = fakeCatalog(respond);
  const call = (request: Partial<DispatchRequest> & { operation: unknown }) =>
    dispatch(catalog.index, catalog.search, { readOnly: false, ...request });
  return { ...catalog, call };
};

describe("dispatcher: running an operation", () => {
  it("validates, calls the operation's own handler, and compacts the result", async () => {
    const { call, calls } = setup(() => ({ data: { id: "d1", name: "Acme", notes: null, tags: [] } }));
    const result = await call({ operation: "deals.create_deal", arguments: { name: "Acme" } });
    expect(result.isError).toBeUndefined();
    expect(result.content[0].text).toBe('{"data":{"id":"d1","name":"Acme"}}');
    // The grouped handler strips `action`; the operation receives its own args.
    expect(calls).toEqual([{ action: "create_deal", input: { name: "Acme" } }]);
  });

  it("passes upstream errors through untouched", async () => {
    const { index, search } = fakeCatalog();
    index.byId.get("unibox.list_chats")!.invoke = async () => ({
      content: [{ type: "text", text: "API error (404): not found" }],
      isError: true,
    });
    const result = await dispatch(index, search, { operation: "unibox.list_chats", readOnly: true });
    expect(result).toEqual({ content: [{ type: "text", text: "API error (404): not found" }], isError: true });
  });

  it("accepts arguments sent as a JSON string, and none at all", async () => {
    const { call, calls } = setup();
    await call({ operation: "deals.create_deal", arguments: '{"name":"Acme"}' });
    await call({ operation: "unibox.list_chats" });
    expect(calls.map((c) => c.input)).toEqual([{ name: "Acme" }, {}]);
  });

  it("converts strings the schema wanted as number, boolean or array", async () => {
    const { call, calls } = setup();
    const result = await call({
      operation: "deals.create_deal",
      arguments: { name: "Acme", amount: "1200.5", won: "true", tags: '["a","b"]' },
    });
    expect(result.isError).toBeUndefined();
    expect(calls[0].input).toEqual({ name: "Acme", amount: 1200.5, won: true, tags: ["a", "b"] });
  });

  it("caps a paginated read before calling it and returns the next page call", async () => {
    const { call, calls } = setup(() => ({
      data: Array.from({ length: LIST_CAP }, (_, i) => ({ id: `d${i}` })),
      total: 90,
    }));
    const result = await call({ operation: "deals.list_deals", arguments: { limit: 100 }, readOnly: true });
    expect(calls[0].input).toEqual({ limit: LIST_CAP });
    expect(body(result)._page).toEqual({
      shown: LIST_CAP,
      total: 90,
      list: "data",
      next: { operation: "deals.list_deals", arguments: { limit: LIST_CAP, offset: LIST_CAP } },
    });
  });

  it("pages an unpaginated read with skip", async () => {
    const { call } = setup(() => ({ data: Array.from({ length: 30 }, (_, i) => ({ id: `d${i}` })) }));
    const first = body(await call({ operation: "deals.get_deal_board", readOnly: true }));
    const next = (first._page as { next: { operation: string; arguments: object; skip: number } }).next;
    const second = body(await call({ ...next, readOnly: true }));
    expect((second.data as Array<{ id: string }>).map((d) => d.id)).toEqual(["d25", "d26", "d27", "d28", "d29"]);
  });
});

describe("dispatcher: errors a weak model can recover from", () => {
  it("names a missing required field, what it expects, and shows a valid call", async () => {
    const { call, calls } = setup();
    const result = await call({ operation: "unibox.send_chat_message", arguments: { chat_id: "c1" } });
    expect(result.isError).toBe(true);
    expect(calls).toEqual([]);
    expect(body(result)).toMatchObject({
      error: "invalid_arguments",
      operation: "unibox.send_chat_message",
      problems: [{ field: "text", problem: "missing (required)", expected: "string" }],
      required: ["chat_id", "text"],
      example: {
        operation: "unibox.send_chat_message",
        arguments: { chat_id: "<chat_id>", text: "<text>" },
      },
    });
    // Never a bare Zod dump.
    expect(result.content[0].text).not.toMatch(/invalid_type|ZodError|"path"/);
  });

  it("names a wrong type and a value outside the enum", async () => {
    const { call } = setup();
    const result = await call({
      operation: "deals.create_deal",
      arguments: { name: 12, stage: "closed" },
    });
    expect(body(result).problems).toEqual([
      { field: "name", problem: "wrong type: got number", expected: "string" },
      { field: "stage", problem: 'value not allowed: got "closed"', expected: 'one of "new" | "qualified"' },
    ]);
  });

  it("rejects an unknown field, suggests the right one and lists the allowed fields", async () => {
    const { call, calls } = setup();
    const result = await call({ operation: "deals.create_deal", arguments: { deal_name: "Acme" } });
    expect(calls).toEqual([]);
    const b = body(result);
    expect(b.problems).toEqual([
      { field: "deal_name", problem: "unknown field", expected: 'did you mean "name"?' },
      { field: "name", problem: "missing (required)", expected: "string" },
    ]);
    expect(b.allowed_fields).toEqual(["name", "amount", "tags", "won", "stage"]);
    expect(b.example).toEqual({ operation: "deals.create_deal", arguments: { name: "<name>" } });
  });

  it("reports an unknown field and a missing one in the same answer", async () => {
    const { call } = setup();
    const b = body(await call({ operation: "unibox.send_chat_message", arguments: { chat: "c1", text: "hi" } }));
    expect(b.problems).toEqual([
      { field: "chat", problem: "unknown field", expected: 'did you mean "chat_id"?' },
      { field: "chat_id", problem: "missing (required)", expected: "string" },
    ]);
  });

  it("returns the closest ids for an unknown operation", async () => {
    const { call } = setup();
    const b = body(await call({ operation: "deals.create_del", arguments: {} }));
    expect(b.error).toBe("unknown_operation");
    expect((b.closest as Array<{ id: string }>)[0].id).toBe("deals.create_deal");
    expect((b.closest as Array<{ purpose: string }>)[0].purpose).toMatch(/Create a deal/);
  });

  it("explains a missing operation id and arguments that are not an object", async () => {
    const { call } = setup();
    expect(body(await call({ operation: undefined })).error).toBe("missing_operation");
    const b = body(await call({ operation: "deals.create_deal", arguments: [1, 2] }));
    expect(b.problems).toEqual([
      { field: "(arguments)", problem: "wrong type: got array", expected: "a JSON object of the operation's fields" },
    ]);
    const notJson = body(await call({ operation: "deals.create_deal", arguments: "{name:" }));
    expect((notJson.problems as Array<{ problem: string }>)[0].problem).toBe("not valid JSON");
  });

  it("turns a handler that throws into an error result", async () => {
    const { index, search } = fakeCatalog();
    index.byId.get("unibox.list_chats")!.invoke = async () => {
      throw new Error("boom");
    };
    const result = await dispatch(index, search, { operation: "unibox.list_chats", readOnly: true });
    expect(body(result)).toEqual({ error: "operation_failed", operation: "unibox.list_chats", message: "boom" });
  });
});

describe("read-only dispatcher", () => {
  it("runs reads", async () => {
    const { call, calls } = setup();
    expect((await call({ operation: "unibox.list_chats", readOnly: true })).isError).toBeUndefined();
    expect(calls).toHaveLength(1);
  });

  it("refuses every operation not classified as a read, without calling it", async () => {
    const { call, calls, index } = setup();
    for (const op of index.operations.filter((o) => !o.readOnly)) {
      const result = await call({ operation: op.id, arguments: {}, readOnly: true });
      expect(result.isError, op.id).toBe(true);
      expect(body(result).error, op.id).toBe("not_a_read");
      expect(String(body(result).fix)).toContain("run_operation");
    }
    expect(calls).toEqual([]);
  });

  it("refuses skip on a write", async () => {
    const { call, calls } = setup();
    const result = await call({ operation: "deals.create_deal", arguments: { name: "A" }, skip: 25 });
    expect(body(result).error).toBe("invalid_skip");
    expect(calls).toEqual([]);
  });
});
