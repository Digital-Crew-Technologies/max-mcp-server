import { z } from 'zod';
import type { McpServer as Registrar } from '../../features/pilot-tools/shared';
import type { DiscoveryCatalog } from './discovery';
import { executeSandbox } from './code-sandbox';

export const contextLimits = { candidates: 8, maxCandidates: 16, metadataBytes: 6144, schemaCount: 2, schemaBytes: 24576, executionBytes: 16384 };
const bytes = (value: unknown) => Buffer.byteLength(JSON.stringify(value));
const reply = (data: unknown, isError = false) => ({isError, content:[{type:'text' as const,text:JSON.stringify({data})}]});
export function registerBoundedTools(server: Registrar, catalog: DiscoveryCatalog, invoke: (id:string,args:Record<string,unknown>)=>Promise<unknown>, remaining:()=>number, reject?: (id:string,args:Record<string,unknown>,message:string)=>Promise<unknown>) {
  const metadata = catalog.operations.map(o=>({id:o.id,description:o.description.replace(/\s+/g,' ').slice(0,180)}));
  const visible = new Set<string>(), described = new Set<string>(); // Discovery permissions, not a result cache.
  server.registerTool('search', {
    description: 'Two modes. metadata (default): code is a JavaScript async body over catalogue containing only id and short description. Explicitly filter AND rank/sort candidates; return an ordered array of IDs. Example: const scored=catalogue.map(x=>({id:x.id,score:(/linkedin/i.test(x.id)?3:0)+(/profile/i.test(x.description)?1:0)})); return scored.filter(x=>x.score>0).sort((a,b)=>b.score-a.score).map(x=>x.id); Host pages results: default8, max16, use offset for more or search again. No schemas or operation calls in metadata mode. schemas mode: operations is 1–2 exact IDs returned by metadata search; returns their complete schemas, max24KiB. Never guesses or truncates schemas. All473 operations remain accessible through additional searches.',
    inputSchema:{mode:z.enum(['metadata','schemas']).default('metadata'),code:z.string().min(1).max(100000).optional(),operations:z.array(z.string()).min(1).max(2).optional(),offset:z.number().int().min(0).default(0),limit:z.number().int().min(1).max(16).default(8)},
    annotations:{readOnlyHint:true,destructiveHint:false,idempotentHint:true},
  }, async input=>{
    if(input.mode==='schemas') {
      const ids=input.operations as string[]|undefined;
      if(!ids?.length||ids.length>2||new Set(ids).size!==ids.length)return reply({error:'Select 1–2 distinct operation IDs.'},true);
      if(ids.some(id=>!visible.has(id)))return reply({error:'Retrieve candidate IDs in metadata mode first.'},true);
      const operations=ids.map(id=>{const o=catalog.operations.find(x=>x.id===id)!;return {id:o.id,description:o.description,inputSchema:o.inputSchema};});
      if(bytes({data:{operations}})>contextLimits.schemaBytes)return reply({error:'Schema batch exceeds24KiB. Request one operation at a time; schemas were not truncated.'},true);
      ids.forEach(id=>described.add(id));return reply({operations});
    }
    if(typeof input.code!=='string')return reply({error:'metadata mode requires code returning ranked IDs.'},true);
    const r=await executeSandbox(input.code,{catalogue:metadata,allowToolCalls:false,invoke:async()=>{throw Error('No operations in search');},timeoutMs:10000,maxToolCalls:0,maxOutputBytes:256*1024});
    if(r.error)return reply({error:r.error.slice(0,400)},true);
    if(!Array.isArray(r.result)||r.result.some(id=>typeof id!=='string'||!metadata.some(o=>o.id===id)))return reply({error:'Return an ordered array of existing catalogue IDs, using filter and relevance sorting. Metadata has no schemas.'},true);
    const ids=[...new Set(r.result as string[])],offset=Number(input.offset??0),limit=Number(input.limit??8);
    if(!Number.isInteger(offset)||offset<0||!Number.isInteger(limit)||limit<1||limit>16)return reply({error:'Invalid page bounds.'},true);
    const candidates=ids.slice(offset,offset+limit).map(id=>metadata.find(o=>o.id===id)!);
    const data={candidates,total:ids.length,next_offset:offset+candidates.length<ids.length?offset+candidates.length:null};
    if(bytes({data})>contextLimits.metadataBytes)return reply({error:'Metadata response exceeds6KiB. Reduce limit.'},true);
    candidates.forEach(o=>visible.add(o.id));return reply(data);
  });
  server.registerTool('execute', {
    description:'JavaScript async body. Call only operations whose schemas you retrieved: await tools.call(id,args). Original Zod schemas validate arguments. Parsed responses preserve data envelopes. Process intermediate data INSIDE this call: filter, join, loop and aggregate, then return only next-decision information, required IDs, counts and errors; avoid returning full records or repeating reads. Fresh sandbox each call; no persistence, cache, network or packages. Execution is serial. Combined return/log output max16KiB, internal RPC budget256KiB, 10s, 100 operation attempts/task. On an oversized return, operations may already have succeeded: compact receipts are returned; do not blindly repeat writes.',
    inputSchema:{code:z.string().min(1).max(100000)},annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false},
  },async input=>{
    const receipts: unknown[]=[];
    const r=await executeSandbox(input.code as string,{invoke:async(id,args)=>{
      if(!described.has(id)){const message=`Retrieve schema using search before executing ${id}`;if(reject)return reject(id,args,message);throw Error(message);}
      if(bytes(receipts)>10000)throw Error('Receipt budget reached; finish this execution and use returned IDs.');
      try {
        const value=await invoke(id,args);
        const record=value as any, data=record?.data??record;
        const ids=Object.fromEntries(['id','list_id','job_id','campaign_id','enrichmentId'].filter(k=>typeof data?.[k]==='string').map(k=>[k,Buffer.byteLength(data[k])<=256?data[k]:'[ID exceeds256-byte receipt limit; retrieve through a read operation]']));
        receipts.push({operation:id,...ids});return value;
      } catch(error){receipts.push({operation:id,error:String(error).slice(0,160)});throw error;}
    },timeoutMs:10000,maxToolCalls:remaining(),maxOutputBytes:256*1024,memoryLimitBytes:32*1024*1024});
    if(bytes({data:r})>contextLimits.executionBytes||r.error){
      return reply({error:r.error?.slice(0,400)||'Execution output exceeded16KiB. Return a smaller projection next time.',operations_may_have_succeeded:true,receipts,toolCalls:r.toolCalls,advice:'Use returned IDs. Do not repeat completed writes. Read only the additional fields needed.'},true);
    }
    return reply(r);
  });
}
