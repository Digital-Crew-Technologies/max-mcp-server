import { z } from 'zod';
import type { McpServer as Registrar } from '../../features/pilot-tools/shared';
import type { DiscoveryCatalog } from './discovery';
import { executeSandbox } from './code-sandbox';

export const programmableCatalogue = (catalog:DiscoveryCatalog) => catalog.operations.map(({id,domain,description,inputSchema})=>({id,domain,description,inputSchema}));
export function registerProgrammableTools(server:Registrar,catalog:DiscoveryCatalog,invoke:(operation:string,args:Record<string,unknown>)=>Promise<unknown>,remaining:()=>number){
  const catalogue=programmableCatalogue(catalog);
  for(const name of ['search','execute'] as const){
    const isSearch=name==='search';
    server.registerTool(name,{
      description:isSearch
        ? 'Search the complete operation catalogue using a JavaScript async function body. The guest variable catalogue is an array of {id,domain,description,inputSchema}. Filter, map and return the entries or schemas you need, for example return catalogue.filter(x => /campaign/i.test(x.description)).map(x => ({id:x.id,description:x.description})); No operation calls or host effects are available. Fresh isolated state per call; use return or print for results.'
        : 'Execute JavaScript async function body with the complete catalogue array and await tools.call("domain.operation", arguments). Calls validate original schemas and return parsed MCP JSON preserving data envelopes. Use loops, filtering, aggregation and try/catch; return or print results. Fresh state, no filesystem, process, network or packages. Limits: 10-second guest runtime, 32 MiB memory, 256 KiB combined RPC/log/result transfer, and 100 underlying calls per task including invalid attempts. Already-started operations drain before return.',
      inputSchema:{code:z.string().min(1).max(100000)},
      annotations:{readOnlyHint:isSearch,destructiveHint:!isSearch,idempotentHint:isSearch},
    },async input=>{
      const output=await executeSandbox(input.code as string,{catalogue,allowToolCalls:!isSearch,invoke:isSearch?async()=>{throw Error('Operation calls unavailable in search');}:invoke,timeoutMs:10000,maxToolCalls:isSearch?0:remaining(),maxOutputBytes:256*1024,memoryLimitBytes:32*1024*1024});
      return {isError:!!output.error,content:[{type:'text' as const,text:JSON.stringify({data:output})}]};
    });
  }
}
