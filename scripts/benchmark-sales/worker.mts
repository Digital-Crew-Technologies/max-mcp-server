import { createInterface } from 'node:readline';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { registerWorkspaceProfileTools } from '../../features/workspace-profile/mcp/register';
import { registerPilotMcpTools } from '../../features/pilot-tools/mcp/register';
import type { McpServer as Registrar } from '../../features/pilot-tools/shared';
import { Fixture, prompts, systemPrompt } from './fixtures';
import { score } from './score';
import { buildDiscoveryCatalog, registerDiscoveryTools, type Registration } from './discovery';
import { registerBoundedTools } from './bounded-tools';
import { registerProgrammableTools } from './programmable-tools';
import { registerCodeTools, decodeCodeToolResult } from './code-tools';
import { registerMaxTieredTools } from './max-tiered-tools';
const architecture=process.argv[2];
if(!['V0','V1','V2','V2M','V3','V3.1','V3.2'].includes(architecture))throw Error('Unknown architecture');

// This process has no usable production credentials and NEVER forwards fetch.
for(const key of Object.keys(process.env))if(/TOKEN|SECRET|API_KEY|LANGFUSE/.test(key))delete process.env[key];
Object.assign(process.env,{APP_ENV:'staging',DIGITALCREW_API_BASE_URL:'https://max-benchmark.invalid',ALLOW_ENV_TOKEN_FALLBACK:'false',ENABLE_ADMIN_TOOLS:'false',ENABLE_WEBHOOK_SIMULATORS:'false',ENABLE_PURCHASE_TOOLS:'false',OBSERVABILITY:'off',GROUPED_TOOLS:architecture==='V0'?'false':'true'});
console.log=(...args)=>console.error(...args);
const task=Number(process.argv[3]||1);
if(!Number.isInteger(task)||task<1||task>prompts.length)throw Error('Unknown task');
const fixture=new Fixture(task);
globalThis.fetch=fixture.fetch;
const server=new McpServer({name:'sales-benchmark',version:'1'},{capabilities:{tools:{}}});
const registrations:Registration[]=[];
const adapter:Registrar={registerTool(name,config,handler){registrations.push({name,config});(server as unknown as Registrar).registerTool(name,config,handler);}};
registerWorkspaceProfileTools(adapter);registerPilotMcpTools(adapter);
const client=new Client({name:'sales-benchmark',version:'1'});
const [ct,st]=InMemoryTransport.createLinkedPair();await server.connect(st);await client.connect(ct);
const catalog:any[]=[];let cursor:string|undefined;
do{const r=await client.listTools(cursor?{cursor}:undefined);catalog.push(...r.tools);cursor=r.nextCursor;}while(cursor);
const wireCount=architecture==='V0'?447:46;
if(catalog.length!==wireCount)throw Error(`Catalogue changed: ${catalog.length} != ${wireCount}`);
const discovery=['V2','V3','V3.1','V3.2'].includes(architecture)?buildDiscoveryCatalog(registrations):undefined;
let exposedClient=client,exposedCatalog=catalog;
let discoveryServer:McpServer|undefined;
let underlyingAttempts=0;
let currentNestedCalls:any[]=[];
async function invokeCodeOperation(operation:string,args:Record<string,unknown>,preconditionError?:string){
  if(underlyingAttempts>=100)throw Error('Underlying operation budget exhausted');
  underlyingAttempts++;
  const start_ms=Date.now(),before=fixture.requests.length;
  let result:any;
  try{
    if(preconditionError)throw Error(preconditionError);
    const op=discovery!.operations.find(op=>op.id===operation);
    if(!op)throw Error(`Unknown operation: ${operation}`);
    const parsed=op.schema.safeParse(args);
    if(!parsed.success)throw Error(`Invalid arguments for ${operation}: ${parsed.error.issues.map(i=>`${i.path.join('.')}: ${i.message}`).join('; ')}`);
    result=await client.callTool({name:op.tool,arguments:{...parsed.data,...(op.action?{action:op.action}:{}),bearer_token:'fixture-token'}});
  }catch(error){result={isError:true,content:[{type:'text',text:String(error)}]};}
  const requests=fixture.requests.slice(before),end_ms=Date.now();
  fixture.observeToolResult(result,requests);
  currentNestedCalls.push({name:'execute_operation',arguments:{operation,arguments:args},result:{result,requests},start_ms,end_ms});
  return decodeCodeToolResult(result);
}
if(discovery){
  if(discovery.domains.length!==34||discovery.operations.length!==473)throw Error('V2 capability count changed');
  discoveryServer=new McpServer({name:'sales-benchmark-v2',version:'1'},{capabilities:{tools:{}}});
  const registrar=discoveryServer as unknown as Registrar;
  if(architecture==='V3.2')registerBoundedTools(registrar,discovery,invokeCodeOperation,()=>Math.max(0,100-underlyingAttempts),(id,args,message)=>invokeCodeOperation(id,args,message));
  else if(architecture==='V3.1')registerProgrammableTools(registrar,discovery,invokeCodeOperation,()=>Math.max(0,100-underlyingAttempts));
  else {
  const discoveryRegistrar:Registrar=architecture==='V3'?{registerTool(name,config,handler){if(name!=='execute_operation')registrar.registerTool(name,config,handler);}}:registrar;
  registerDiscoveryTools(discoveryRegistrar,discovery,async(op,args)=>client.callTool({name:op.tool,arguments:{...args,...(op.action?{action:op.action}:{}),bearer_token:'fixture-token'}}));
  if(architecture==='V3')registerCodeTools(registrar,invokeCodeOperation,()=>Math.max(0,100-underlyingAttempts));
  }
  exposedClient=new Client({name:'sales-benchmark-v2',version:'1'});
  const [outerClient,outerServer]=InMemoryTransport.createLinkedPair();
  await discoveryServer.connect(outerServer);await exposedClient.connect(outerClient);
  exposedCatalog=(await exposedClient.listTools()).tools;
}
// V2M: max-agent's own discovery (MAX_TOOL_TIERING), over the grouped catalog.
let maxTiered:Awaited<ReturnType<typeof registerMaxTieredTools>>|undefined;
if(architecture==='V2M'){
  discoveryServer=new McpServer({name:'sales-benchmark-v2m',version:'1'},{capabilities:{tools:{}}});
  maxTiered=await registerMaxTieredTools(discoveryServer as unknown as Registrar,catalog,async(domain,args)=>(await client.callTool({name:domain,arguments:{...args,bearer_token:'fixture-token'}})) as {content:Array<{type:'text';text:string}>;isError?:boolean});
  if(maxTiered.operationCount!==473)throw Error(`V2M capability count changed: ${maxTiered.operationCount}`);
  exposedClient=new Client({name:'sales-benchmark-v2m',version:'1'});
  const [outerClient,outerServer]=InMemoryTransport.createLinkedPair();
  await discoveryServer.connect(outerServer);await exposedClient.connect(outerClient);
  exposedCatalog=(await exposedClient.listTools()).tools;
}
const discoveryArchitecture=Boolean(discovery||maxTiered);
const calls:any[]=[];
const discoveredDomains=new Set<string>(),discoveredSchemas=new Set<string>();
async function call(name:string,args:Record<string,unknown>){
  const start=performance.now(),before=fixture.requests.length;
  if(['V3','V3.1','V3.2'].includes(architecture))currentNestedCalls=[];
  let result:any;try{result=await exposedClient.callTool({name,arguments:{...args,...(discoveryArchitecture?{}:{bearer_token:'fixture-token'})}});}catch(e){result={isError:true,content:[{type:'text',text:String(e)}]};}
  if(!['V3','V3.1','V3.2'].includes(architecture)||!['execute_code','execute'].includes(name))fixture.observeToolResult(result,fixture.requests.slice(before));
  const out={name,arguments:args,result,elapsed_ms:performance.now()-start,requests:fixture.requests.slice(before),call_kind:discoveryArchitecture?(['execute_operation','execute_code','execute','invoke'].includes(name)?'execution':'discovery'):'execution'};
  if(['V3','V3.1','V3.2'].includes(architecture))Object.assign(out,{nested_calls:currentNestedCalls});
  calls.push(out);return out;
}

for await(const line of createInterface({input:process.stdin,crlfDelay:Infinity})){
  try{
    const msg=JSON.parse(line);let out:any;
    if(msg.command==='catalog')out={tools:exposedCatalog,prompt:prompts[fixture.task-1],system:systemPrompt+(architecture==='V3.2'?'\nV3.2 has search and execute. First use search metadata mode: code explicitly filters and sorts catalogue metadata by relevance, returning ordered IDs. Default8 candidates; page or search again as needed. Then use search schemas mode with operations:[exact IDs], max2 per call. Only described operations can execute. Process intermediate data inside JavaScript, returning compact next-decision fields, IDs and errors (max16KiB), rather than raw datasets. No guest state or result cache persists; retain necessary IDs in the conversation. Same100 underlying attempts/task.':architecture==='V3.1'?'\nV3.1 provides search and execute. Both accept JavaScript async function bodies and expose catalogue, the complete operation array with id, domain, description and inputSchema. Search can filter and return metadata or schemas but cannot call operations. Execute can inspect catalogue and await tools.call(id,args), which returns parsed MCP JSON preserving data envelopes. Use exact available IDs and schemas; return or print results. Each call has fresh state with no process, filesystem, network or packages. Maximum 100 underlying attempts per task, including invalid calls.':architecture==='V3'?'\nV3 uses hierarchical discovery and sandboxed JavaScript. Available domains (names, purpose, operation counts):\n'+JSON.stringify(discovery!.domains)+'\nUse list_operations then get_operation_schema for exact operation IDs before execute_code. Never guess operation IDs or fields. Reuse returned schemas. execute_code takes a JavaScript async function body with await tools.call("domain.operation", args). It returns the original parsed JSON, usually {data:...}; inspect its shape. Batch dependent work with loops and conditionals, catch errors for recovery, and return or print useful results. Each execution has fresh state; no process, filesystem, network or packages. Maximum 100 underlying attempts across this task, including invalid calls.':maxTiered?'\n'+maxTiered.instructions:discovery?'\nV2 uses hierarchical discovery. Available domains (names, purpose, operation counts):\n'+JSON.stringify(discovery.domains)+'\nUse list_operations, then get_operation_schema, then execute_operation. Request schemas only for exact operation IDs returned by list_operations; never guess IDs from domain names or naming patterns. Execute only operations whose schemas you have retrieved, using their exact argument names, required fields and allowed values. If an operation is missing or rejected, inspect the available operation list and schema instead of inventing alternatives. Reuse schemas already returned.':''),domains:discovery?.domains,operation_count:473};
    else if(msg.command==='call'){
      let name=msg.name,args={...msg.arguments};
      // Scripted reference only: exercise real discovery calls before execution.
      if(msg.canonical&&maxTiered){
        // Scripted reference for V2M: the discovery path Max's model takes.
        let tool=name,action:string|undefined=args.action as string|undefined;
        if(!catalog.some(t=>t.name===tool)){const group=catalog.find(t=>t.inputSchema.properties?.action?.enum?.includes(name));if(!group)throw Error(`No canonical mapping for ${name}`);tool=group.name;action=name;}
        const id=maxTiered.operationId(tool,action);
        if(!discoveredDomains.has(tool)){await call('request_tools',{domains:[tool]});discoveredDomains.add(tool);}
        if(!discoveredSchemas.has(id)){await call('get_operation_schema',{operations:[id]});discoveredSchemas.add(id);}
        delete args.action;name='invoke';args={domain:tool,...(action?{action}:{}),args};
      }else if(msg.canonical&&discovery){
        const op=discovery.operations.find(op=>op.action&&op.tool===name&&op.action===args.action)||discovery.operations.find(op=>op.name===name);
        if(!op)throw Error(`No V2 mapping for ${name}`);
        if(architecture==='V3.2'){
          if(!discoveredSchemas.has(op.id)){await call('search',{mode:'metadata',code:`return catalogue.filter(x=>x.id===${JSON.stringify(op.id)}).map(x=>x.id);`});await call('search',{mode:'schemas',operations:[op.id]});discoveredSchemas.add(op.id);}
        }else if(architecture==='V3.1'){
          if(!discoveredSchemas.has(op.id)){await call('search',{code:`return catalogue.filter(x => x.id === ${JSON.stringify(op.id)});`});discoveredSchemas.add(op.id);}
        }else{
        if(!discoveredDomains.has(op.domain)){await call('list_operations',{domain:op.domain});discoveredDomains.add(op.domain);}
        if(!discoveredSchemas.has(op.id)){await call('get_operation_schema',{operations:[op.id]});discoveredSchemas.add(op.id);}
        }
        delete args.action;
        if(['V3','V3.1','V3.2'].includes(architecture)){name=architecture==='V3'?'execute_code':'execute';args={code:`return await tools.call(${JSON.stringify(op.id)}, ${JSON.stringify(args)});`};}
        else{name='execute_operation';args={operation:op.id,arguments:args};}
      }else if(msg.canonical&&!catalog.some(t=>t.name===name)){
        const group=catalog.find(t=>t.inputSchema.properties?.action?.enum?.includes(name));
        if(!group)throw Error(`No canonical mapping for ${name}`);args={...args,action:name};name=group.name;
      }
      out=await call(name,args);
      // Reference-only compatibility: live callers always receive the code envelope.
      if(msg.canonical&&['V3','V3.1','V3.2'].includes(architecture)&&!out.result.isError){
        const envelope=JSON.parse(out.result.content[0].text);
        out={...out,result:{content:[{type:'text',text:JSON.stringify(envelope.data.result)}]}};
      }
    }else if(msg.command==='score')out={...score(fixture,msg.final||''),calls,unsupported:fixture.unsupported,violations:fixture.violations};
    else if(msg.command==='state')out={people:fixture.people,lists:fixture.lists,tasks:fixture.tasks,campaigns:fixture.campaigns,unsupported:fixture.unsupported,...(task>=6?{organizations:fixture.organizations,savedOrganizations:(fixture as any).savedOrganizations,meetings:(fixture as any).meetings,icp:(fixture as any).icp,companyCandidates:(fixture as any).companyCandidates,drafts:(fixture as any).drafts}:{})};
    else throw Error('Unknown worker command');
    process.stdout.write('BENCH_RPC '+JSON.stringify({ok:true,...out})+'\n');
  }catch(error){process.stdout.write('BENCH_RPC '+JSON.stringify({ok:false,error:String(error)})+'\n');}
}
if(discoveryServer){await exposedClient.close();await discoveryServer.close();}
await client.close();await server.close();
