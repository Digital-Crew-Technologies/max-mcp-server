"""Bounded OpenRouter benchmark, with a Langfuse span for every model/tool call.

Usage: python scripts/benchmark-sales/run.py --live [--budget 3] [--task 1]
Always run preflight.py after modifying the harness. Standard library only.
"""
import argparse, base64, datetime, hashlib, json, os, pathlib, time, urllib.request, urllib.error, uuid
from preflight import Worker, fingerprint

OUT=pathlib.Path('/workspace/scratch/max-sales-benchmark')
MODEL='openai/gpt-6.1-terra'
def http(url,headers,body=None):
    request=urllib.request.Request(url,headers=headers,data=None if body is None else json.dumps(body).encode())
    try:
        with urllib.request.urlopen(request,timeout=180) as r:return r.status,json.load(r)
    except urllib.error.HTTPError as e:
        try: result=json.loads(e.read())
        except ValueError:result={'error':'HTTP response was not JSON'}
        return e.code,result

class Telemetry:
    def __init__(self):
        self.base=os.environ['LANGFUSE_BASE_URL'].rstrip('/')
        token=base64.b64encode((os.environ['LANGFUSE_PUBLIC_KEY']+':'+os.environ['LANGFUSE_SECRET_KEY']).encode()).decode()
        self.headers={'Authorization':'Basic '+token,'Content-Type':'application/json','x-langfuse-ingestion-version':'4'}
        status,data=http(self.base+'/api/public/projects',self.headers)
        if status!=200:raise RuntimeError('Langfuse authentication failed')
        self.project=data['data'][0]['id']
    def span(self,trace,span,parent,name,kind,start,end,inputs,outputs,meta,usage=None,cost=None,error=False):
        attrs={'langfuse.observation.type':kind,'langfuse.trace.name':meta['run_name'],'langfuse.environment':'benchmark','langfuse.observation.input':inputs,'langfuse.observation.output':outputs}
        attrs.update({'langfuse.observation.metadata.'+k:v for k,v in meta.items()})
        if kind=='generation':attrs['langfuse.observation.model.name']=MODEL
        if usage is not None:attrs['langfuse.observation.usage_details']=usage
        if cost is not None:attrs['langfuse.observation.cost_details']={'total':cost}
        if error:attrs['langfuse.observation.level']='ERROR'
        record={'traceId':trace,'spanId':span,'name':name,'kind':1,'startTimeUnixNano':str(start),'endTimeUnixNano':str(end),'attributes':[{'key':k,'value':{'stringValue':v if isinstance(v,str) else json.dumps(v)}} for k,v in attrs.items()]}
        if parent:record['parentSpanId']=parent
        if error:record['status']={'code':2,'message':'Benchmark call failed'}
        payload={'resourceSpans':[{'resource':{'attributes':[{'key':'service.name','value':{'stringValue':'max-sales-benchmark'}}]},'scopeSpans':[{'scope':{'name':'max-sales-benchmark'},'spans':[record]}]}]}
        status,result=http(self.base+'/api/public/otel/v1/traces',self.headers,payload)
        if status not in [200,202] or result.get('partialSuccess',{}).get('rejectedSpans',0):raise RuntimeError('Langfuse rejected a span; stopping benchmark')
    def verify(self,trace,expected):
        # Real-time observation API. Read all pages; never infer ingestion from HTTP alone.
        import urllib.parse
        last_readback_error=None
        for attempt in range(15):
            rows=[];cursor=None;retry_readback=False
            while True:
                query={'traceId':trace,'fromStartTime':datetime.datetime.now(datetime.timezone.utc).strftime('%Y-%m-%dT00:00:00Z'),'fields':'core,basic,usage,model,metadata','limit':100}
                if cursor:query['cursor']=cursor
                status,data=http(self.base+'/api/public/v2/observations?'+urllib.parse.urlencode(query),self.headers)
                if status!=200:
                    if status in [408,425,429] or 500<=status<600:
                        last_readback_error=f'HTTP {status}';retry_readback=True;break
                    raise RuntimeError(f'Langfuse observation readback failed: HTTP {status}')
                rows.extend(data.get('data',[]));cursor=data.get('meta',{}).get('cursor')
                if not cursor:break
            if not retry_readback and len(rows)>=expected:return rows
            time.sleep(2)
        raise RuntimeError(f'Langfuse readback incomplete after retries: {len(rows)}/{expected}; last transient error: {last_readback_error}')

def run(arch,task,telemetry,auth,directory,budget,reasoning_effort="low"):
    if reasoning_effort not in ["low","high"]:raise ValueError("Unsupported reasoning effort")
    worker=Worker(arch,task);trace=uuid.uuid4().hex;root=uuid.uuid4().hex[:16];start=time.time_ns();generation_count=0;tool_count=0;discovery_count=0;execution_count=0;tool_seconds=0;llm_seconds=0;cost=0;events=[];final='';status='round_limit';seen=set();duplicates=0;incorrect=0
    code_executions=0;underlying_calls=0;underlying_errors=0;underlying_seconds=0;underlying_duplicates=0;underlying_seen=set()
    totals={'input':0,'output':0,'total':0,'cached_input':0,'reasoning_output':0,'cache_write':0}
    meta={'run_name':f'sales-task-{task}-{arch}'+('-high' if reasoning_effort=='high' else ''),'reasoning_effort':reasoning_effort,'architecture':arch,'task':task,'fixture_fingerprint':fingerprint(),'optional_flags':False,'model_requested':MODEL,'notion_adjustment':'Final structured reports; no Notion publishing','simulated_services':True}
    def save(payload): (directory/f'task-{task}-{arch}.json').write_text(json.dumps(payload,indent=2)+'\n')
    try:
        catalog=worker.request(command='catalog')
        definitions=[{'type':'function','name':t['name'],'description':t.get('description',''),'parameters':t['inputSchema'],'strict':False} for t in catalog['tools']]
        history=[{'role':'user','content':catalog['prompt']}]
        for round_no in range(20):
            if cost>=budget:status='budget_limit';break
            body={'model':MODEL,'instructions':catalog['system'],'input':history,'tools':definitions,'reasoning':{'effort':reasoning_effort},'max_output_tokens':6000,'store':False,'provider':{'only':['openai'],'ignore':['openai/flex','openai/fast'],'allow_fallbacks':False,'require_parameters':True}}
            begin=time.time_ns();code,response=http('https://openrouter.ai/api/v1/responses',auth,body);end=time.time_ns();llm_seconds+=(end-begin)/1e9;generation_count+=1
            usage=response.get('usage') or {};current_cost=usage.get('cost');bad=code!=200 or bool(response.get('error'))
            simple={k:usage.get(k+'_tokens',0) for k in ['input','output','total']}
            for k,v in simple.items():totals[k]+=v
            totals['cached_input']+=usage.get('input_tokens_details',{}).get('cached_tokens',0)
            totals['cache_write']+=usage.get('input_tokens_details',{}).get('cache_write_tokens',0)
            totals['reasoning_output']+=usage.get('output_tokens_details',{}).get('reasoning_tokens',0)
            if current_cost is not None:cost+=current_cost
            generation=uuid.uuid4().hex[:16]
            event={'type':'generation','round':round_no,'http_status':code,'response':response,'elapsed_seconds':(end-begin)/1e9};events.append(event)
            # Definitions are logged on every generation, matching the actual request.
            telemetry.span(trace,generation,root,f'LLM {round_no+1}','generation',begin,end,body,response,{**meta,'raw_usage':usage},simple,current_cost,error=bad)
            save({'status':'running','events':events,'cost_usd':cost,'trace_id':trace})
            if bad:status='provider_error';break
            if current_cost is None:status='missing_cost_accounting';break
            output=response.get('output',[]);history.extend(output)
            calls=[x for x in output if x.get('type')=='function_call']
            if not calls:
                final='\n'.join(c.get('text','') for item in output for c in item.get('content',[]) if c.get('type')=='output_text');status='finished';break
            for call in calls:
                if tool_count>=100:status='tool_limit';break
                tool_count+=1;begin=time.time_ns()
                try:
                    args=json.loads(call['arguments']);result=worker.request(command='call',name=call['name'],arguments=args)
                except (ValueError,RuntimeError) as e:
                    args={'raw_arguments':call.get('arguments')};result={'result':{'isError':True,'content':[{'type':'text','text':str(e)}]},'requests':[]}
                end=time.time_ns();tool_seconds+=(end-begin)/1e9
                bad=result['result'].get('isError',False);incorrect+=int(bad)
                call_kind=result.get('call_kind','discovery' if arch in ['V2','V3','V3.1','V3.2'] and call['name'] not in ['execute_operation','execute_code','execute'] else 'execution')
                discovery_count+=int(call_kind=='discovery');execution_count+=int(call_kind=='execution')
                # Conservative proxy: identical successful calls with identical results.
                signature=json.dumps([call['name'],args,result['result']],sort_keys=True)
                repeat=signature in seen and not bad and not any('/jobs/' in r['path'] for r in result.get('requests',[]));duplicates+=int(repeat);seen.add(signature)
                event={'type':'tool','name':call['name'],'arguments':args,'result':result,'duplicate_proxy':repeat,'elapsed_seconds':(end-begin)/1e9};events.append(event)
                outer_span=uuid.uuid4().hex[:16]
                telemetry.span(trace,outer_span,generation,call['name'],'tool',begin,end,args,result,{**meta,'action':args.get('action'),'operation':args.get('operation'),'call_kind':call_kind,'duplicate_proxy':repeat},error=bad)
                if arch in ['V3','V3.1','V3.2']:
                    code_executions+=int(call['name'] in ['execute_code','execute'])
                    for nested in result.get('nested_calls',[]):
                        nested_begin=int(nested['start_ms']*1_000_000);nested_end=int(nested['end_ms']*1_000_000)
                        if nested_end<nested_begin:raise RuntimeError('Invalid nested operation timestamps')
                        nested_bad=bool(nested['result']['result'].get('isError',False))
                        nested_signature=json.dumps([nested['name'],nested['arguments'],nested['result']['result']],sort_keys=True)
                        nested_repeat=nested_signature in underlying_seen and not nested_bad and not any('/jobs/' in request['path'] for request in nested['result'].get('requests',[]))
                        underlying_duplicates+=int(nested_repeat)
                        if not nested_bad:underlying_seen.add(nested_signature)
                        underlying_calls+=1;underlying_errors+=int(nested_bad);underlying_seconds+=(nested_end-nested_begin)/1e9
                        telemetry.span(trace,uuid.uuid4().hex[:16],outer_span,nested['name'],'tool',nested_begin,nested_end,nested['arguments'],nested['result'],{**meta,'operation':nested['arguments'].get('operation'),'call_kind':'underlying_operation','duplicate_proxy':nested_repeat},error=nested_bad)
                    if underlying_calls>100:raise RuntimeError('Worker exceeded underlying operation budget')
                history.append({'type':'function_call_output','call_id':call['call_id'],'output':json.dumps(result['result'])})
            if status=='tool_limit':break
        scored=worker.request(command='score',final=final)
        elapsed=(time.time_ns()-start)/1e9
        result={'status':status,'architecture':arch,'task':task,'model':MODEL,'reasoning_effort':reasoning_effort,'tool_definitions':len(definitions),'source_fingerprint':meta['fixture_fingerprint'],'metrics':{'tokens':totals,'inference_cost_usd':cost,'wall_seconds_including_telemetry':elapsed,'llm_seconds':llm_seconds,'tool_seconds':tool_seconds,'llm_calls':generation_count,'mcp_tool_calls':tool_count,'discovery_calls':discovery_count,'execution_calls':execution_count,'incorrect_calls':incorrect,'duplicate_call_proxy':duplicates},'score':{k:v for k,v in scored.items() if k!='calls'},'final':final,'trace_id':trace,'trace_url':f'{telemetry.base}/project/{telemetry.project}/traces/{trace}','events':events}
        if arch in ['V3','V3.1','V3.2']:result['metrics'].update(code_executions=code_executions,underlying_operation_calls=underlying_calls,underlying_operation_errors=underlying_errors,underlying_operation_seconds=underlying_seconds,underlying_duplicate_call_proxy=underlying_duplicates)
        telemetry.span(trace,root,None,meta['run_name'],'span',start,time.time_ns(),catalog['prompt'],{k:v for k,v in result.items() if k!='events'},meta,error=status!='finished')
        save(result)
        observations=telemetry.verify(trace,1+generation_count+tool_count+underlying_calls)
        result['langfuse_observations_verified']=len(observations);save(result)
        return result
    finally:worker.close()

if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('--live',action='store_true');parser.add_argument('--budget',type=float,default=3);tasks_group=parser.add_mutually_exclusive_group();tasks_group.add_argument('--task',type=int,choices=range(1,16));tasks_group.add_argument('--tasks',type=int,nargs='+',choices=range(1,16));parser.add_argument('--architectures',nargs='+',choices=['V0','V1','V2','V2M','V3','V3.1','V3.2'],default=['V0','V1']);parser.add_argument('--reasoning-effort',choices=['low','high'],default='low');args=parser.parse_args()
    selected_tasks=args.tasks or ([args.task] if args.task else list(range(1,16)))
    if len(set(selected_tasks))!=len(selected_tasks):parser.error('Duplicate task IDs')
    if len(set(args.architectures))!=len(args.architectures):parser.error('Duplicate architectures')
    if args.budget<=0:parser.error('Budget must be positive')
    if not args.live:parser.error('Use --live to make billable model requests, after preflight.py succeeds.')
    ready=json.loads((OUT/'readiness.json').read_text())
    if not ready['ready'] or ready['source_fingerprint']!=fingerprint():raise RuntimeError('Offline readiness missing or stale; run preflight.py first')
    covered={(r['task'],r['architecture']) for r in ready.get('results',[]) if r.get('completed') and r.get('valid_for_comparison')}
    required={(task,arch) for task in selected_tasks for arch in args.architectures}
    if not required.issubset(covered):raise RuntimeError(f'Offline readiness missing successful reference cases: {sorted(required-covered)}')
    for key in ['OPENROUTER_API_KEY','LANGFUSE_PUBLIC_KEY','LANGFUSE_SECRET_KEY','LANGFUSE_BASE_URL']:
        if not os.environ.get(key):raise RuntimeError(f'Missing {key}')
    auth={'Authorization':'Bearer '+os.environ['OPENROUTER_API_KEY'],'Content-Type':'application/json'}
    status,_=http('https://openrouter.ai/api/v1/auth/key',auth)
    if status!=200:raise RuntimeError('OpenRouter authentication failed')
    telemetry=Telemetry();directory=OUT/('run-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')+'-'+uuid.uuid4().hex[:8]);directory.mkdir()
    frozen_fingerprint=ready['source_fingerprint']
    (directory/'manifest.json').write_text(json.dumps({'source_fingerprint':frozen_fingerprint,'architectures':args.architectures,'tasks':selected_tasks,'budget_usd':args.budget,'model':MODEL,'reasoning_effort':args.reasoning_effort,'max_output_tokens':6000,'max_llm_calls_per_task':20,'max_mcp_calls_per_task':100,**({'max_underlying_operation_calls_per_task':100} if any(a in ['V3','V3.1','V3.2'] for a in args.architectures) else {}),'ENABLE_ADMIN_TOOLS':False,'ENABLE_WEBHOOK_SIMULATORS':False,'ENABLE_PURCHASE_TOOLS':False,'cache_control':'provider default; cache usage measured','code_runtime':{a:{'operation_dispatch':'serial','tool_result_cache':False,**({'metadata_default_candidates':8,'metadata_max_candidates':16,'metadata_response_bytes':6144,'schema_batch_operations':2,'schema_response_bytes':24576,'execution_response_bytes':16384} if a=='V3.2' else {})} for a in args.architectures if a in ['V3','V3.1','V3.2']}},indent=2)+'\n')
    results=[];spent=0
    for task in selected_tasks:
        for arch in (args.architectures if task%2 else list(reversed(args.architectures))):
            if fingerprint()!=frozen_fingerprint:raise RuntimeError('Harness changed during the batch; refusing to mix revisions')
            if spent>=args.budget:raise RuntimeError('Run budget exhausted')
            print(f'Starting task {task} {arch}',flush=True)
            r=run(arch,task,telemetry,auth,directory,args.budget-spent,args.reasoning_effort);spent+=r['metrics']['inference_cost_usd'];results.append({k:v for k,v in r.items() if k not in ['events','final']})
            (directory/'summary.json').write_text(json.dumps({'results':results,'total_cost_usd':spent,'limitations':['One run per task/architecture, not a statistical benchmark','Synthetic services and fixture-based accuracy','Duplicate-call proxy is not a minimum-call oracle','Tasks 2/5 return reports instead of Notion publishing','Budget checked between requests; one request may exceed remaining budget']},indent=2)+'\n')
            print(json.dumps({k:v for k,v in results[-1].items() if k in ['task','architecture','status','metrics','score','trace_url']}),flush=True)
    print('Results: '+str(directory),flush=True)
