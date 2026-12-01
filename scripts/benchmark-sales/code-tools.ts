import { z } from 'zod';
import type { McpServer as Registrar } from '../../features/pilot-tools/shared';
import { executeSandbox } from './code-sandbox';

/** Decode one MCP JSON text payload without dropping its data envelope. */
export function decodeCodeToolResult(result: any): unknown {
  if (result?.isError) throw new Error((result.content || []).map((c:any)=>c.text || '').join('\n') || 'Operation failed');
  const content=result?.content;
  if(Array.isArray(content)&&content.length===1&&content[0].type==='text') {
    try{return JSON.parse(content[0].text);}catch{return content[0].text;}
  }
  return result;
}

export function registerCodeTools(server:Registrar,invoke:(operation:string,args:Record<string,unknown>)=>Promise<unknown>,remaining:()=>number) {
  server.registerTool('execute_code', {
    description:'Run JavaScript async function body in an isolated sandbox. Call discovered operations with await tools.call("domain.operation", arguments), using their fetched schemas. Calls return parsed MCP JSON preserving its data envelope. Return a concise result or use print(value). You can loop, filter, aggregate and catch tool errors. Fresh state each execution; no filesystem, process, network or package access. Maximum 10-second guest runtime, 100 underlying calls per task, 32 MiB sandbox memory and 256 KiB combined RPC/log/result transfer budget. Any already-started tool finishes before the execution returns. Original operation validation and write restrictions apply.',
    inputSchema:{code:z.string().min(1).max(100000)},
    annotations:{readOnlyHint:false,destructiveHint:true,idempotentHint:false},
  },async input=>{
    const output=await executeSandbox(input.code as string,{invoke,timeoutMs:10000,maxToolCalls:remaining(),maxOutputBytes:256*1024,memoryLimitBytes:32*1024*1024});
    return {isError:!!output.error,content:[{type:'text' as const,text:JSON.stringify({data:output})}]};
  });
}
