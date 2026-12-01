import {describe,it,expect,vi} from 'vitest';
import {executeSandbox} from './code-sandbox';
const noop=async()=>({});
describe('QuickJS code sandbox',()=>{
 it('supports awaited calls, loops, returned JSON and logs',async()=>{
  const invoke=vi.fn(async (_op,args)=>({value:args.n*2}));
  const r=await executeSandbox("const values=[];for(let n=1;n<=3;n++) values.push((await tools.call('test.double',{n})).value);print('done',values.length);return values;",{invoke});
  expect(r.error).toBeUndefined();expect(r.result).toEqual([2,4,6]);expect(r.logs).toEqual(['done 3']);expect(invoke).toHaveBeenCalledTimes(3);
 });
 it('does not expose Node, filesystem, network or host Function constructors',async()=>{
  const r=await executeSandbox("return [typeof process,typeof require,typeof fetch,typeof WebSocket,typeof Buffer,typeof global,typeof Deno,typeof Bun,await tools.call.constructor('return typeof process')()];",{invoke:noop});
  expect(r.error).toBeUndefined();expect(r.result).toEqual(Array(9).fill('undefined'));
 });
 it('cannot import host modules',async()=>{
  const r=await executeSandbox("return await import('node:fs');",{invoke:noop});expect(r.error).toBeTruthy();
 });
 it('propagates tool errors so generated code can recover',async()=>{
  const r=await executeSandbox("try {await tools.call('bad',{});}catch(e){return e.message}",{invoke:async()=>{throw Error('Unknown operation')}});expect(r.result).toBe('Unknown operation');
 });
 it('interrupts infinite computation',async()=>{
  const r=await executeSandbox('while(true){}',{invoke:noop,timeoutMs:500});expect(r.error).toBeTruthy();
 });
 it('interrupts infinite microtasks and refuses zero call budget',async()=>{
  const r=await executeSandbox('while(true)await Promise.resolve();',{invoke:noop,timeoutMs:500});expect(r.error).toBeTruthy();
  const invoke=vi.fn(noop);const zero=await executeSandbox("await tools.call('x',{})",{invoke,maxToolCalls:0});expect(zero.error).toMatch(/tool-call limit/);expect(invoke).not.toHaveBeenCalled();
 });
 it('bounds output and guest memory',async()=>{
  const r=await executeSandbox("return 'x'.repeat(10000)",{invoke:noop,maxOutputBytes:1000});expect(r.error).toMatch(/output limit/);
  const oom=await executeSandbox("const a=[];while(true)a.push('x'.repeat(10000));",{invoke:noop,memoryLimitBytes:1024*1024,timeoutMs:1500});expect(oom.error).toBeTruthy();
 });
 it('limits calls and never executes queued work after return',async()=>{
  const invoke=vi.fn(async()=>({ok:true}));
  const r=await executeSandbox("for(let i=0;i<10;i++)await tools.call('x',{});",{invoke,maxToolCalls:2});expect(r.error).toMatch(/tool-call limit/);expect(invoke).toHaveBeenCalledTimes(2);
  const count=invoke.mock.calls.length;await new Promise(resolve=>setTimeout(resolve,30));expect(invoke).toHaveBeenCalledTimes(count);
 });
 it('rejects pending unawaited work and gives fresh globals per execution',async()=>{
  const r=await executeSandbox("tools.call('x',{});return 1;",{invoke:async()=>{await new Promise(resolve=>setTimeout(resolve,20));return {}}});expect(r.error).toMatch(/Unawaited/);
  await executeSandbox('globalThis.secret=12;return 1',{invoke:noop});expect((await executeSandbox('return typeof secret',{invoke:noop})).result).toBe('undefined');
 });
});

describe('programmable catalogue search',()=>{
 const catalogue=[{id:'crm.list',domain:'crm',description:'List contacts',inputSchema:{type:'object',properties:{limit:{type:'number'}},required:[]}},{id:'campaigns.create',domain:'campaigns',description:'Create campaign',inputSchema:{type:'object',required:['name']}}];
 it('filters and projects schemas without making broker calls',async()=>{
  const invoke=vi.fn(noop);const r=await executeSandbox("return catalogue.filter(x=>x.domain==='crm').map(x=>({id:x.id,schema:x.inputSchema}));",{invoke,catalogue,allowToolCalls:false});
  expect(r.error).toBeUndefined();expect(r.result).toEqual([{id:'crm.list',schema:catalogue[0].inputSchema}]);expect(invoke).not.toHaveBeenCalled();expect(r.toolCalls).toBe(0);
 });
 it('does not install the broker or tools in search mode',async()=>{
  const invoke=vi.fn(noop);const r=await executeSandbox("return [typeof tools,typeof __call,typeof process,typeof __catalogueJson]",{invoke,catalogue,allowToolCalls:false});expect(r.result).toEqual(Array(4).fill('undefined'));
  const bad=await executeSandbox("return await tools.call('crm.list',{})",{invoke,catalogue,allowToolCalls:false});expect(bad.error).toBeTruthy();expect(invoke).not.toHaveBeenCalled();
 });
 it('freezes nested schemas and prevents catalogue replacement',async()=>{
  const code="catalogue[0].id='wrong';catalogue[0].inputSchema.properties.limit.type='string';globalThis.catalogue=[];return [catalogue[0].id,catalogue[0].inputSchema.properties.limit.type,Object.isFrozen(catalogue)];";
  const first=await executeSandbox(code,{invoke:noop,catalogue,allowToolCalls:false});expect(first.result).toEqual(['crm.list','number',true]);
  expect(catalogue[0].id).toBe('crm.list');const second=await executeSandbox('return catalogue[0].id',{invoke:noop,catalogue,allowToolCalls:false});expect(second.result).toBe('crm.list');
 });
 it('treats catalogue text as inert JSON rather than injected JavaScript',async()=>{
  const payload="'); globalThis.compromised=true; //";const r=await executeSandbox('return [catalogue[0].description,typeof compromised]',{invoke:noop,catalogue:[{description:payload}],allowToolCalls:false});expect(r.result).toEqual([payload,'undefined']);
 });
 it('allows execution to inspect catalogue and invoke its operations',async()=>{
  const invoke=vi.fn(async()=>({count:2}));const r=await executeSandbox("return await tools.call(catalogue[0].id,{limit:2})",{invoke,catalogue});expect(r.result).toEqual({count:2});expect(invoke).toHaveBeenCalledWith('crm.list',{limit:2});
 });
 it('bounds search computation and returned data',async()=>{
  expect((await executeSandbox('while(true){}',{invoke:noop,catalogue,allowToolCalls:false,timeoutMs:500})).error).toBeTruthy();
  expect((await executeSandbox("return catalogue.map(x=>({...x,padding:'x'.repeat(10000)}))",{invoke:noop,catalogue,allowToolCalls:false,maxOutputBytes:500})).error).toMatch(/output limit/);
 });
 it('preserves the original no-catalogue execution mode',async()=>{
  const r=await executeSandbox('return [typeof catalogue,typeof tools.call]',{invoke:noop});expect(r.result).toEqual(['undefined','function']);
 });
});
