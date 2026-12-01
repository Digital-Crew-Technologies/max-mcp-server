import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import { registerWorkspaceProfileTools } from '../../features/workspace-profile/mcp/register';
import { registerPilotMcpTools } from '../../features/pilot-tools/mcp/register';
import type { McpServer as Registrar } from '../../features/pilot-tools/shared';
import { buildDiscoveryCatalog, registerDiscoveryTools, type Registration } from './discovery';

function capture() {
  const flags={GROUPED_TOOLS:'true',ENABLE_ADMIN_TOOLS:'false',ENABLE_PURCHASE_TOOLS:'false',ENABLE_WEBHOOK_SIMULATORS:'false'};
  const saved=Object.fromEntries(Object.keys(flags).map(k=>[k,process.env[k]]));
  const rows:Registration[]=[];
  Object.assign(process.env,flags);
  try {
    const recorder:Registrar={registerTool(name,config){rows.push({name,config});}};
    registerWorkspaceProfileTools(recorder);registerPilotMcpTools(recorder);
    return rows;
  } finally { for(const [k,v] of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;} }
}
describe('V2 discovery catalogue',()=>{
  it('covers every enabled group branch and standalone tool exactly once',()=>{
    const rows=capture(),catalog=buildDiscoveryCatalog(rows);
    expect(rows).toHaveLength(46);expect(catalog.domains).toHaveLength(34);expect(catalog.operations).toHaveLength(473);
    const expected=rows.flatMap(({name,config})=>config._strictInputSchema instanceof z.ZodDiscriminatedUnion?config._strictInputSchema.options.map(b=>`${name}:${String((b as z.ZodObject).shape.action.value)}`):[name]);
    expect(catalog.operations.map(op=>op.action?`${op.tool}:${op.action}`:op.tool).sort()).toEqual(expected.sort());
    expect(catalog.operations.filter(op=>op.domain==='fullenrich')).toHaveLength(9);
    expect(catalog.operations.find(op=>op.name==='prospect_list_tasks')?.domain).toBe('tasks');
    expect(catalog.operations.find(op=>op.name==='update_workspace_profile')?.domain).toBe('workspace');
  });
  it('returns action-specific required fields instead of a permissive group union',()=>{
    const catalog=buildDiscoveryCatalog(capture());
    const create=catalog.operations.find(op=>op.id==='campaigns.create_campaign')!;
    expect(create.inputSchema.required).toEqual(expect.arrayContaining(['name','included_lists','accounts']));
    expect(create.inputSchema.properties).not.toHaveProperty('action');
    expect(create.schema.safeParse({name:'missing required fields'}).success).toBe(false);
    const tasks=catalog.operations.find(op=>op.id==='tasks.create_suggestion')!;
    expect(tasks.inputSchema.required).toContain('title');
    for(const op of catalog.operations)expect(op.inputSchema.type).toBe('object');
  });
  it('exposes four tools, hides schemas in operation lists and rejects unknown IDs',async()=>{
    const catalog=buildDiscoveryCatalog(capture());
    const handlers=new Map<string,Parameters<Registrar['registerTool']>[2]>();
    let invoked=false;
    registerDiscoveryTools({registerTool(name,_config,handler){handlers.set(name,handler);}},catalog,async()=>{invoked=true;return {content:[{type:'text',text:'executed'}]};});
    expect([...handlers.keys()]).toEqual(['list_domains','list_operations','get_operation_schema','execute_operation']);
    const listed=await handlers.get('list_operations')!({domain:'crm'});
    expect(JSON.stringify(listed)).toContain('crm.crm_list_deals');
    expect(JSON.stringify(listed)).not.toContain('inputSchema');
    const schemas=await handlers.get('get_operation_schema')!({operations:['tasks.create_suggestion','campaigns.create_campaign']});
    expect(JSON.stringify(schemas)).toContain('inputSchema');
    const rejected=await handlers.get('execute_operation')!({operation:'admin.unknown',arguments:{}});
    expect(rejected.isError).toBe(true);expect(invoked).toBe(false);
    const invalid=await handlers.get('execute_operation')!({operation:'tasks.create_suggestion',arguments:{}});
    expect(invalid.isError).toBe(true);expect(invoked).toBe(false);
  });
});
