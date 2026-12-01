import { describe,it,expect } from 'vitest';
import { decodeCodeToolResult,registerCodeTools } from './code-tools';
import type { McpServer as Registrar } from '../../features/pilot-tools/shared';
describe('code execution MCP bridge',()=>{
 it('preserves envelope, bare JSON and multi-content payloads',()=>{
  const wrap=(text:string)=>({content:[{type:'text',text}]});
  expect(decodeCodeToolResult(wrap('{"data":{"id":"one"}}'))).toEqual({data:{id:'one'}});
  expect(decodeCodeToolResult(wrap('[1,2]'))).toEqual([1,2]);
  expect(decodeCodeToolResult(wrap('plain text'))).toBe('plain text');
  const multi={content:[{type:'text',text:'a'},{type:'text',text:'b'}]};expect(decodeCodeToolResult(multi)).toBe(multi);
  expect(()=>decodeCodeToolResult({...wrap('invalid schema'),isError:true})).toThrow('invalid schema');
 });
 it('loops through broker calls with catch recovery and captures output',async()=>{
  let handler:Parameters<Registrar['registerTool']>[2]|undefined;
  const calls:string[]=[];
  registerCodeTools({registerTool(name,_config,h){expect(name).toBe('execute_code');handler=h;}},async(name)=>{calls.push(name);if(name==='bad')throw Error('missing');return {data:{id:name}};},()=>100);
  const output=await handler!({code:'try { await tools.call("bad", {}); } catch (e) { print("recovered"); } const out=[]; for (const id of ["a","b"]) out.push((await tools.call(id, {})).data.id); return out;'});
  expect(output.isError).toBe(false);
  const parsed=JSON.parse((output.content[0] as {text:string}).text).data;
  expect(parsed.result).toEqual(['a','b']);expect(parsed.logs).toContain('recovered');expect(calls).toEqual(['bad','a','b']);
 });
});
