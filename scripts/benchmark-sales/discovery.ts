import { z } from 'zod';
import type { McpServer as Registrar } from '../../features/pilot-tools/shared';

export type Registration = { name: string; config: Record<string, unknown> };
export type Operation = {
  id: string; domain: string; name: string; description: string;
  tool: string; action?: string; schema: z.ZodObject; inputSchema: Record<string, unknown>;
};
export type DiscoveryCatalog = ReturnType<typeof buildDiscoveryCatalog>;
const standaloneDomains: Record<string, string> = {
  get_workspace_profile: 'workspace', update_workspace_profile: 'workspace',
  prospect_list_meetings: 'meetings', prospect_list_tasks: 'tasks',
};

/** Derived from the enabled production registrations, never a second tool catalogue. */
export function buildDiscoveryCatalog(registrations: Registration[]) {
  const operations: Operation[] = [];
  const descriptions = new Map<string, string>();
  for (const { name, config } of registrations) {
    const domain = standaloneDomains[name] ?? (name.startsWith('fullenrich_') ? 'fullenrich' : name);
    const description = String(config.description ?? '');
    const union = config._strictInputSchema;
    if (union instanceof z.ZodDiscriminatedUnion) {
      descriptions.set(domain, description.split('\n\nActions')[0]);
      for (const branch of union.options) {
        const object = branch as z.ZodObject;
        const action = String((object.shape.action as z.ZodLiteral).value);
        const schema = object.omit({ action: true });
        const line = description.split('\n').find(line => line.trim().startsWith(`• ${action} — `));
        operations.push({ id: `${domain}.${action}`, domain, name: action,
          description: line?.split(' — ').slice(1).join(' — ') || action,
          tool: name, action, schema,
          inputSchema: z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown> });
      }
    } else {
      const input = config.inputSchema;
      const schema = input instanceof z.ZodObject ? input : z.object((input ?? {}) as z.ZodRawShape);
      if (!descriptions.has(domain)) descriptions.set(domain, description.split('\n')[0]);
      operations.push({ id: `${domain}.${name}`, domain, name, description, tool: name, schema,
        inputSchema: z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }) as Record<string, unknown> });
    }
  }
  descriptions.set('fullenrich', 'Contact and company lookups: emails, phones, identity, LinkedIn, career, education, location, company and job status.');
  if (new Set(operations.map(op => op.id)).size !== operations.length) throw new Error('Duplicate discovery operation');
  const domains = [...new Set(operations.map(op => op.domain))].sort().map(name => ({
    name, description: descriptions.get(name) || name,
    operation_count: operations.filter(op => op.domain === name).length,
  }));
  return { domains, operations };
}

/** Four real MCP entry points. Execution delegates to the unchanged production handler. */
export function registerDiscoveryTools(
  server: Registrar, catalog: DiscoveryCatalog,
  invoke: (operation: Operation, args: Record<string, unknown>) => Promise<unknown>,
) {
  const result = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify({ data }) }] });
  const failure = (message: string) => ({ isError: true, content: [{ type: 'text' as const, text: message }] });
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true };
  server.registerTool('list_domains', {
    description: 'List available domains and their purpose. No operation schemas are returned.',
    inputSchema: {}, annotations: readOnly,
  }, async () => result(catalog.domains));
  server.registerTool('list_operations', {
    description: 'List operation IDs and descriptions in a domain. Then request the schemas you need with get_operation_schema.',
    inputSchema: { domain: z.string() }, annotations: readOnly,
  }, async input => {
    const operations = catalog.operations.filter(op => op.domain === input.domain);
    return operations.length ? result(operations.map(({ id, description }) => ({ id, description }))) : failure(`Unknown domain: ${input.domain}`);
  });
  server.registerTool('get_operation_schema', {
    description: 'Get exact input schemas for one or more discovered operation IDs. Reuse returned schemas throughout the conversation.',
    inputSchema: { operations: z.array(z.string()).min(1).max(50) }, annotations: readOnly,
  }, async input => {
    const ids = input.operations as string[];
    const operations = ids.map(id => catalog.operations.find(op => op.id === id));
    if (operations.some(op => !op)) return failure(`Unknown operations: ${ids.filter((_, i) => !operations[i]).join(', ')}`);
    return result(operations.map(op => ({ id: op!.id, description: op!.description, inputSchema: op!.inputSchema })));
  });
  server.registerTool('execute_operation', {
    description: 'Execute one operation with its exact schema arguments. Get its schema first; do not invent operation IDs or arguments. Original validation, authorization and write restrictions apply.',
    inputSchema: { operation: z.string(), arguments: z.record(z.string(), z.unknown()) },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
  }, async input => {
    const op = catalog.operations.find(op => op.id === input.operation);
    if (!op) return failure(`Unknown operation: ${input.operation}`);
    const parsed = op.schema.safeParse(input.arguments);
    if (!parsed.success) return failure(`Invalid arguments for ${op.id}: ${parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; ')}`);
    // The original schema and handler are used by the inner MCP server. Never
    // replace business validation with the generic wrapper's record schema.
    return await invoke(op, parsed.data) as Awaited<ReturnType<Parameters<Registrar['registerTool']>[2]>>;
  });
}
