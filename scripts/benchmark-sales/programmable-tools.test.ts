import { describe,it,expect } from 'vitest';
import { registerProgrammableTools,programmableCatalogue } from './programmable-tools';
import { buildDiscoveryCatalog,type Registration } from './discovery';
import { registerWorkspaceProfileTools } from '../../features/workspace-profile/mcp/register';
import { registerPilotMcpTools } from '../../features/pilot-tools/mcp/register';
import type { McpServer as Registrar } from '../../features/pilot-tools/shared';
function catalog(){
 const flags={GROUPED_TOOLS:'true',ENABLE_ADMIN_TOOLS:'false',ENABLE_PURCHASE_TOOLS:'false',ENABLE_WEBHOOK_SIMULATORS:'false'};
 const saved=Object.fromEntries(Object.keys(flags).map(k=>[k,process.env[k]]));Object.assign(process.env,flags);
 const registrations:Registration[]=[];
 try{const server:Registrar={registerTool(name,config){registrations.push({name,config});}};registerWorkspaceProfileTools(server);registerPilotMcpTools(server);return buildDiscoveryCatalog(registrations);}
 finally{for(const [k,v] of Object.entries(saved)){if(v===undefined)delete process.env[k];else process.env[k]=v;}}
}
describe('programmable catalogue interface',()=>{
 it('exposes exactly search/execute and preserves every operation/schema',async()=>{
  const c=catalog(),entries=programmableCatalogue(c);expect(entries).toHaveLength(473);expect(new Set(entries.map(e=>e.domain)).size).toBe(34);
  expect(entries.map(e=>e.id)).toEqual(c.operations.map(e=>e.id));expect(entries.every((e,i)=>e.inputSchema===c.operations[i].inputSchema)).toBe(true);
  const handlers=new Map<string,Parameters<Registrar['registerTool']>[2]>();let invokes=0;
  registerProgrammableTools({registerTool(n,_c,h){handlers.set(n,h);}},c,async()=>{invokes++;return {data:'value'};},()=>100);
  expect([...handlers.keys()]).toEqual(['search','execute']);
  const r=await handlers.get('search')!({code:'return catalogue.filter(x=>x.id === "tasks.create_suggestion");'});const data=JSON.parse((r.content[0] as {text:string}).text).data;
  expect(data.result[0].inputSchema.required).toContain('title');expect(invokes).toBe(0);
  const blocked=await handlers.get('search')!({code:'return await tools.call("tasks.create_suggestion",{title:"forbidden"});'});expect(blocked.isError).toBe(true);expect(invokes).toBe(0);
  const executed=await handlers.get('execute')!({code:'return {count:catalogue.length,value:await tools.call("tasks.create_suggestion",{title:"allowed"})};'});
  expect(JSON.parse((executed.content[0] as {text:string}).text).data.result).toEqual({count:473,value:{data:'value'}});expect(invokes).toBe(1);
 });
 it('search output does not persist guest globals or catalogue edits',async()=>{
  const handlers=new Map<string,Parameters<Registrar['registerTool']>[2]>();registerProgrammableTools({registerTool(n,_c,h){handlers.set(n,h);}},catalog(),async()=>null,()=>100);
  await handlers.get('search')!({code:'globalThis.leaked=42; try{catalogue.splice(0);}catch(e){} return catalogue.length;'});
  const r=await handlers.get('execute')!({code:'return {leaked:typeof leaked,count:catalogue.length};'});
  expect(JSON.parse((r.content[0] as {text:string}).text).data.result).toEqual({leaked:'undefined',count:473});
 });
});
