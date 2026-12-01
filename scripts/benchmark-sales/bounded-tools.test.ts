import {describe,it,expect} from 'vitest';
import {z} from 'zod';
import {registerBoundedTools,contextLimits} from './bounded-tools';
import type {DiscoveryCatalog} from './discovery';
import type {McpServer as Registrar} from '../../features/pilot-tools/shared';
function setup(invoke: (id:string,args:Record<string,unknown>)=>Promise<unknown>=async()=>({data:{id:'created-id'}})){
 const operations=Array.from({length:473},(_,i)=>({id:`domain.op${i}`,description:`Operation ${i} description`,inputSchema:{type:'object',properties:{value:{type:'string'}},required:['value']},schema:z.object({value:z.string()})}));
 const handlers=new Map<string,Parameters<Registrar['registerTool']>[2]>();
 registerBoundedTools({registerTool(n,_c,h){handlers.set(n,h);}}, {operations} as unknown as DiscoveryCatalog,invoke,()=>100);
 const call=async(name:string,args:Record<string,unknown>)=>{const raw=await handlers.get(name)!(args);const text=(raw.content[0] as {text:string}).text;return {raw,data:JSON.parse(text).data,size:Buffer.byteLength(text)};};
 const ready=async()=>{await call('search',{code:'return ["domain.op0"];'});await call('search',{mode:'schemas',operations:['domain.op0']});};
 return {handlers,call,ready,operations};
}
describe('bounded programmable discovery',()=>{
 it('paginates all473 metadata entries with default8; preserves model ranking without exposing schemas',async()=>{
  const {call,handlers}=setup();expect([...handlers.keys()]).toEqual(['search','execute']);
  const code='return catalogue.filter(x=>!x.inputSchema).sort((a,b)=>Number(b.id.slice(9))-Number(a.id.slice(9))).map(x=>x.id);';
  const r=await call('search',{code});expect(r.data.candidates).toHaveLength(8);expect(r.data.candidates[0].id).toBe('domain.op472');expect(r.data.next_offset).toBe(8);expect(r.size).toBeLessThanOrEqual(contextLimits.metadataBytes);expect(JSON.stringify(r.data)).not.toContain('inputSchema');
  const last=await call('search',{code,offset:472});expect(last.data.candidates).toHaveLength(1);expect(last.data.next_offset).toBeNull();
 });
 it('requires metadata selection then exact complete schemas, rejecting bypasses and oversized batches',async()=>{
  let calls=0;const {call,operations}=setup(async()=>{calls++;return null;});
  expect((await call('search',{mode:'schemas',operations:['domain.op0']})).raw.isError).toBe(true);
  expect((await call('execute',{code:'return await tools.call("domain.op0",{value:"x"});'})).raw.isError).toBe(true);expect(calls).toBe(0);
  expect((await call('search',{code:'return await tools.call("domain.op0",{});'})).raw.isError).toBe(true);
  await call('search',{code:'return ["domain.op0","domain.op1","domain.op2"];'});
  expect((await call('search',{mode:'schemas',operations:['domain.op0','domain.op1','domain.op2']})).raw.isError).toBe(true);
  const schema=await call('search',{mode:'schemas',operations:['domain.op0']});expect(schema.data.operations[0].inputSchema).toEqual(operations[0].inputSchema);
  operations[1].description='x'.repeat(25000);expect((await call('search',{mode:'schemas',operations:['domain.op1']})).raw.isError).toBe(true);
 });
 it('allows large intermediate data but bounds final output and preserves write receipts on overflow',async()=>{
  let calls=0;const {call,ready}=setup(async()=>{calls++;return {data:{id:'created-id',rows:Array.from({length:1000},()=>({text:'x'.repeat(30)}))}};});await ready();
  const small=await call('execute',{code:'const r=await tools.call("domain.op0",{value:"x"});return {id:r.data.id,count:r.data.rows.length};'});expect(small.raw.isError).toBe(false);expect(small.data.result).toEqual({id:'created-id',count:1000});
  const large=await call('execute',{code:'return await tools.call("domain.op0",{value:"x"});'});expect(large.raw.isError).toBe(true);expect(large.size).toBeLessThanOrEqual(contextLimits.executionBytes);expect(large.data.receipts).toEqual([{operation:'domain.op0',id:'created-id'}]);expect(calls).toBe(2);
  const logs=await call('execute',{code:'print("x".repeat(20000));return null;'});expect(logs.raw.isError).toBe(true);expect(logs.size).toBeLessThanOrEqual(contextLimits.executionBytes);
 });
 it('does not leak schemas, result state, or prior variables through execute',async()=>{
  const {call,ready}=setup();await ready();await call('execute',{code:'globalThis.saved=1;return 1;'});
  expect((await call('execute',{code:'return {catalogue:typeof catalogue,saved:typeof saved};'})).data.result).toEqual({catalogue:'undefined',saved:'undefined'});
 });
});
