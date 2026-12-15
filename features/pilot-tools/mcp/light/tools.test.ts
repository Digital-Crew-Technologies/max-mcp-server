import { describe, it, expect } from "vitest";
import { z } from "zod";
import { registerGroupedTool, toolHints, type McpServer } from "../../shared";
import { LIGHT_MAX_TOKENS, LIGHT_TOOL, estimateTokens } from "./config";
import type { ToolResult } from "./operations";
import { body, fakeCatalog } from "./testing";
import { definitionChars, lightTools } from "./tools";

type Handler = (input: Record<string, unknown>) => Promise<ToolResult>;

function build(register: (server: McpServer) => void) {
  const tools = lightTools(() => undefined, register);
  const call = (name: string, input: Record<string, unknown> = {}) =>
    (tools.find((t) => t.name === name)!.handler as Handler)(input);
  return { tools, call, names: tools.map((t) => t.name) };
}

const noop = async (): Promise<ToolResult> => ({ content: [{ type: "text", text: "{}" }] });

describe("light tools", () => {
  it("publishes the four core tools, then the direct tools that exist", () => {
    const { names } = build(fakeCatalog().register);
    expect(names).toEqual([
      LIGHT_TOOL.search,
      LIGHT_TOOL.schemas,
      LIGHT_TOOL.read,
      LIGHT_TOOL.run,
      "get_workspace_profile",
      "list_deals",
      "list_chats",
    ]);
  });

  it("search with no arguments lists the domains", async () => {
    const { call } = build(fakeCatalog().register);
    const b = body(await call(LIGHT_TOOL.search));
    expect(b.domains).toEqual([
      { name: "deals", about: "Sales pipeline: deals and their stages.", operations: 6 },
      { name: "unibox", about: "Unified inbox: conversations and messages.", operations: 2 },
      { name: "get", operations: 1 },
    ].map((d) => expect.objectContaining(d)));
  });

  it("search returns ids, one-line purposes, the read flag and required fields", async () => {
    const { call } = build(fakeCatalog().register);
    const b = body(await call(LIGHT_TOOL.search, { query: "envoyer un message" }));
    expect((b.operations as unknown[])[0]).toEqual({
      id: "unibox.send_chat_message",
      purpose: "Send a message in a conversation.",
      read: false,
      required: ["chat_id", "text"],
    });
  });

  it("search by domain alone lists the whole domain; an unknown domain lists the valid ones", async () => {
    const { call } = build(fakeCatalog().register);
    const listed = body(await call(LIGHT_TOOL.search, { domain: "deals" }));
    expect(listed.operations).toHaveLength(6);
    const unknown = await call(LIGHT_TOOL.search, { domain: "billing" });
    expect(unknown.isError).toBe(true);
    expect(body(unknown)).toMatchObject({ error: "unknown_domain", domains: ["deals", "unibox", "get"] });
  });

  it("search that matches nothing says so and offers the domains", async () => {
    const { call } = build(fakeCatalog().register);
    const b = body(await call(LIGHT_TOOL.search, { query: "zzzqqq" }));
    expect(b.operations).toEqual([]);
    expect(b.domains).toEqual(["deals", "unibox", "get"]);
  });

  it("schemas are exact, batched, and come with a minimal valid example", async () => {
    const { call } = build(fakeCatalog().register);
    const b = body(
      await call(LIGHT_TOOL.schemas, { operations: ["deals.create_deal", "unibox.list_chats", "deals.nope"] }),
    );
    const [create, list, missing] = b.operations as Array<Record<string, any>>;
    expect(create).toMatchObject({
      id: "deals.create_deal",
      read: false,
      call: LIGHT_TOOL.run,
      example: { operation: "deals.create_deal", arguments: { name: "<name>" } },
    });
    expect(create.schema.required).toEqual(["name"]);
    expect(create.schema.properties.stage.enum).toEqual(["new", "qualified"]);
    expect(list).toMatchObject({ id: "unibox.list_chats", read: true, call: LIGHT_TOOL.read });
    expect(missing).toMatchObject({ id: "deals.nope", error: "unknown_operation" });
  });

  it("schemas never ask the model for the transport credential", async () => {
    const { call } = build(fakeCatalog().register);
    const b = body(await call(LIGHT_TOOL.schemas, { operations: ["deals.list_deals"] }));
    expect(JSON.stringify(b)).not.toContain("bearer_token");
  });

  it("schemas accept one id as a string and explain an empty request", async () => {
    const { call } = build(fakeCatalog().register);
    const one = body(await call(LIGHT_TOOL.schemas, { operations: "deals.create_deal, unibox.list_chats" }));
    expect((one.operations as unknown[]).length).toBe(2);
    const none = await call(LIGHT_TOOL.schemas, {});
    expect(none.isError).toBe(true);
    expect(body(none).error).toBe("missing_operations");
  });

  it("schemas return at most 10 per call and say what was left out", async () => {
    const { call } = build(fakeCatalog().register);
    const ids = Array.from({ length: 12 }, () => "deals.create_deal");
    const b = body(await call(LIGHT_TOOL.schemas, { operations: ids }));
    expect(b.operations).toHaveLength(10);
    expect(String(b.note)).toContain("other 2");
  });

  it("dispatchers accept fields written next to `operation` instead of inside `arguments`", async () => {
    const catalog = fakeCatalog();
    const { call } = build(catalog.register);
    await call(LIGHT_TOOL.run, { operation: "deals.create_deal", name: "Acme" });
    expect(catalog.calls).toEqual([{ action: "create_deal", input: { name: "Acme" } }]);
  });

  it("get_data refuses a write; run_operation runs it", async () => {
    const catalog = fakeCatalog();
    const { call } = build(catalog.register);
    const refused = await call(LIGHT_TOOL.read, { operation: "deals.create_deal", arguments: { name: "A" } });
    expect(body(refused).error).toBe("not_a_read");
    expect(catalog.calls).toEqual([]);
    await call(LIGHT_TOOL.run, { operation: "deals.create_deal", arguments: { name: "A" } });
    expect(catalog.calls).toHaveLength(1);
  });

  it("a direct tool validates and runs like the dispatcher", async () => {
    const catalog = fakeCatalog(() => ({ company_name: "Acme", website: null }));
    const { call } = build(catalog.register);
    const result = await call("get_workspace_profile", {});
    expect(result.content[0].text).toBe('{"company_name":"Acme"}');
    const wrong = await call("get_workspace_profile", { nope: 1 });
    expect(body(wrong).error).toBe("invalid_arguments");
  });
});

describe("direct tools are data-driven", () => {
  const withComposites = (extraShape: Record<string, z.ZodTypeAny> = {}, alternate = true) => (server: McpServer) => {
    const deals = [
      {
        action: "get_pipeline_review",
        title: "Pipeline review",
        description: "Review the pipeline: totals by stage and deals at risk.",
        inputShape: { pipeline_id: z.uuid().optional().describe("Pipeline to review"), ...extraShape },
        ...toolHints.readOnly,
        handler: noop,
      },
      {
        action: "pipeline_review",
        title: "Pipeline review (other spelling)",
        description: "Same review under another id.",
        inputShape: {},
        ...toolHints.readOnly,
        handler: noop,
      },
    ];
    registerGroupedTool(server, "deals", "Deals.", alternate ? deals : deals.slice(0, 1));
    registerGroupedTool(server, "prospects", "People.", [
      {
        action: "lookup_contact",
        title: "Contact lookup",
        description: "Find a contact and return a compact card.",
        inputShape: { q: z.string().min(1) },
        // No readOnlyHint: a direct tool must be a declared read.
        handler: noop,
      },
    ]);
  };

  it("publishes a listed operation when it is registered, under its tool name, once", () => {
    const { tools, names } = build(withComposites());
    expect(names).toEqual([
      LIGHT_TOOL.search,
      LIGHT_TOOL.schemas,
      LIGHT_TOOL.read,
      LIGHT_TOOL.run,
      "get_pipeline_review",
    ]);
    const schema = z.toJSONSchema(tools[4].config.inputSchema as z.ZodTypeAny, { target: "draft-7" }) as Record<string, any>;
    expect(schema.properties.pipeline_id).toMatchObject({ type: "string", format: "uuid", description: "Pipeline to review" });
    expect(schema.properties).not.toHaveProperty("bearer_token");
  });

  it("skips a listed operation that is not a declared read", () => {
    expect(build(withComposites()).names).not.toContain("lookup_contact");
  });

  it("skips a direct tool that would break the token budget — it stays reachable by id", async () => {
    const huge: Record<string, z.ZodTypeAny> = {};
    for (let i = 0; i < 120; i += 1) {
      huge[`filter_${i}`] = z.string().optional().describe("A long description of this filter. ".repeat(5));
    }
    const { tools, names, call } = build(withComposites(huge, false));
    expect(names).not.toContain("get_pipeline_review");
    expect(estimateTokens(definitionChars(tools))).toBeLessThanOrEqual(LIGHT_MAX_TOKENS);
    const reached = await call(LIGHT_TOOL.read, { operation: "deals.get_pipeline_review" });
    expect(reached.isError).toBeUndefined();
  });
});
