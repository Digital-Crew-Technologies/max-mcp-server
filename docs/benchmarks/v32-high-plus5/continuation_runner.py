"""Explicit +5 continuation experiment; original artifacts and harness remain unchanged."""
import pathlib,sys,json,time,uuid,copy,collections,hashlib,datetime,os
ROOT=pathlib.Path(__file__).resolve().parents[3]
sys.path.insert(0,str(ROOT/'scripts/benchmark-sales'))
from run import Worker,MODEL,fingerprint,Telemetry,http
REMINDER='Continue the original task. You have up to five additional rounds to finish any remaining requested work and provide the final result.'

def restore(worker,original,catalog,telemetry,trace,root,meta):
 started=time.time_ns();history=[{'role':'user','content':catalog['prompt']}];pending=collections.deque();seen=set();underlying_seen=set();verified=0;nested_verified=0;differences=[]
 for event in original['events']:
  if event['type']=='generation':
   assert not pending,'Unexecuted original function calls'
   assert event['http_status']==200,'Provider-error history needs separate recovery'
   output=event['response'].get('output',[]);history.extend(output);pending.extend(x for x in output if x.get('type')=='function_call')
  elif event['type']=='tool':
   call=pending.popleft();assert call['name']==event['name']
   actual=worker.request(command='call',name=event['name'],arguments=event['arguments']);assert actual['result']==event['result']['result'],('Replay result mismatch',verified)
   xs=actual.get('nested_calls',[]);ys=event['result'].get('nested_calls',[]);assert len(xs)==len(ys)
   for x,y in zip(xs,ys):
    assert x['name']==y['name'] and x['arguments']==y['arguments'] and x['result']['result']==y['result']['result'],'Nested replay mismatch'
    if not y['result']['result'].get('isError'):underlying_seen.add(json.dumps([y['name'],y['arguments'],y['result']['result']],sort_keys=True))
   nested_verified+=len(xs)
   xr=copy.deepcopy(actual['requests']);yr=copy.deepcopy(event['result']['requests']);assert len(xr)==len(yr)
   for x,y in zip(xr,yr):
    xb=x.get('body',{});yb=y.get('body',{})
    if xb.get('idempotency_key')!=yb.get('idempotency_key'):
     assert 'idempotency_key' not in json.dumps(event['arguments']);differences.append({'call':verified,'path':x['path'],'field':'handler-generated HTTP body.idempotency_key'});xb.pop('idempotency_key',None);yb.pop('idempotency_key',None)
    if x['path']=='/crm/list-activities' and xb.get('since')!=yb.get('since'):
     assert any(n['name']=='execute_operation' and n['arguments'].get('operation')=='crm.crm_pipeline_risk_scan' for n in ys), 'Only handler-derived risk-scan timestamps may differ'
     assert 'since' not in json.dumps(event['arguments'])
     assert xb['since'][:10]==yb['since'][:10], 'Replay crossed fixture day'
     differences.append({'call':verified,'path':x['path'],'field':'handler-derived HTTP body.since','original':yb['since'],'replayed':xb['since']});xb.pop('since');yb.pop('since')
   assert xr==yr,'Replay HTTP evidence mismatch'
   seen.add(json.dumps([event['name'],event['arguments'],event['result']['result']],sort_keys=True));verified+=1
   history.append({'type':'function_call_output','call_id':call['call_id'],'output':json.dumps(event['result']['result'])})
 assert not pending
 assert worker.request(command='score',final=original['final'])['checks']==original['score']['checks'],'Restored score mismatch'
 reminder=original['status']=='finished'
 if reminder:history.append({'role':'user','content':REMINDER})
 proof={'outer_results_verified':verified,'nested_results_verified':nested_verified,'transport_differences':differences,'original_checks_reproduced':True,'generic_reminder_added':reminder}
 telemetry.span(trace,uuid.uuid4().hex[:16],root,'Restore synthetic state','span',started,time.time_ns(),{'original_trace_id':original['trace_id'],'replayed_calls':verified},proof,meta)
 return history,seen,underlying_seen,proof,time.time_ns()-started

def continue_task(arch,task,telemetry,auth,directory,budget,original,reasoning_effort="high"):
    if reasoning_effort not in ["low","high"]:raise ValueError("Unsupported reasoning effort")
    worker=Worker(arch,task);trace=uuid.uuid4().hex;root=uuid.uuid4().hex[:16];start=time.time_ns();generation_count=0;tool_count=0;discovery_count=0;execution_count=0;tool_seconds=0;llm_seconds=0;cost=0;events=[];final='';status='round_limit';seen=set();duplicates=0;incorrect=0
    code_executions=0;underlying_calls=0;underlying_errors=0;underlying_seconds=0;underlying_duplicates=0;underlying_seen=set()
    totals={'input':0,'output':0,'total':0,'cached_input':0,'reasoning_output':0,'cache_write':0}
    meta={'run_name':f'sales-task-{task}-{arch}-plus5'+('-high' if reasoning_effort=='high' else ''),'reasoning_effort':reasoning_effort,'architecture':arch,'task':task,'fixture_fingerprint':fingerprint(),'optional_flags':False,'model_requested':MODEL,'notion_adjustment':'Final structured reports; no Notion publishing','simulated_services':True,'continued_from_trace_id':original['trace_id'],'additional_round_budget':5}
    def save(payload): (directory/f'task-{task}-{arch}.json').write_text(json.dumps(payload,indent=2)+'\n')
    try:
        catalog=worker.request(command='catalog')
        definitions=[{'type':'function','name':t['name'],'description':t.get('description',''),'parameters':t['inputSchema'],'strict':False} for t in catalog['tools']]
        history,seen,underlying_seen,replay_proof,replay_ns=restore(worker,original,catalog,telemetry,trace,root,meta)
        for extra_round in range(5):
            round_no=original['metrics']['llm_calls']+extra_round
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
                if original['metrics']['mcp_tool_calls']+tool_count>=100:status='tool_limit';break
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
                    if original['metrics']['underlying_operation_calls']+underlying_calls>100:raise RuntimeError('Worker exceeded underlying operation budget')
                history.append({'type':'function_call_output','call_id':call['call_id'],'output':json.dumps(result['result'])})
            if status=='tool_limit':break
        scored=worker.request(command='score',final=final)
        elapsed=(time.time_ns()-start-replay_ns)/1e9
        result={'original_trace_id':original['trace_id'],'replay_proof':replay_proof,'replay_seconds_including_telemetry':replay_ns/1e9,'status':status,'architecture':arch,'task':task,'model':MODEL,'reasoning_effort':reasoning_effort,'tool_definitions':len(definitions),'source_fingerprint':meta['fixture_fingerprint'],'metrics':{'tokens':totals,'inference_cost_usd':cost,'wall_seconds_including_telemetry':elapsed,'llm_seconds':llm_seconds,'tool_seconds':tool_seconds,'llm_calls':generation_count,'mcp_tool_calls':tool_count,'discovery_calls':discovery_count,'execution_calls':execution_count,'incorrect_calls':incorrect,'duplicate_call_proxy':duplicates},'score':{k:v for k,v in scored.items() if k!='calls'},'final':final,'trace_id':trace,'trace_url':f'{telemetry.base}/project/{telemetry.project}/traces/{trace}','events':events}
        if arch in ['V3','V3.1','V3.2']:result['metrics'].update(code_executions=code_executions,underlying_operation_calls=underlying_calls,underlying_operation_errors=underlying_errors,underlying_operation_seconds=underlying_seconds,underlying_duplicate_call_proxy=underlying_duplicates)
        telemetry.span(trace,root,None,meta['run_name'],'span',start,time.time_ns(),catalog['prompt'],{k:v for k,v in result.items() if k!='events'},meta,error=status!='finished')
        save(result)
        observations=telemetry.verify(trace,2+generation_count+tool_count+underlying_calls)
        result['langfuse_observations_verified']=len(observations);save(result)
        return result
    finally:worker.close()

if __name__=='__main__':
 source=pathlib.Path(json.loads(pathlib.Path('/workspace/scratch/v32-high-source.json').read_text())['source']);base=json.loads((source/'summary.json').read_text());assert len(base['results'])==15
 manifest=json.loads((source/'manifest.json').read_text());assert manifest['reasoning_effort']=='high' and manifest['source_fingerprint']==fingerprint()
 selected=[r for r in base['results'] if r['status']!='finished' or not r['score']['completed'] or not r['score']['valid_for_comparison']];assert all(r['score']['valid_for_comparison'] for r in selected),'Invalid simulator cases cannot be resolved by a turn extension'
 directory=source.parent/('continuation-'+datetime.datetime.now(datetime.timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')+'-'+uuid.uuid4().hex[:8]);directory.mkdir();pathlib.Path('/workspace/scratch/v32-high-plus5-source.json').write_text(json.dumps({'source':str(directory)}))
 manifest.update(tasks=[r['task'] for r in selected],original_source=str(source),experiment='Continue incomplete high tasks, up to5 additional rounds each',additional_llm_rounds_per_task=5,max_llm_calls_per_task='original consumed rounds +5',generic_reminder_for_finished_tasks=REMINDER,continuation_runner_sha256=hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest());(directory/'manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
 telemetry=Telemetry();auth={'Authorization':'Bearer '+os.environ['OPENROUTER_API_KEY'],'Content-Type':'application/json'};spent=base['total_cost_usd'];rows=[]
 for old in selected:
  assert manifest['source_fingerprint']==fingerprint();original=json.loads((source/f"task-{old['task']}-V3.2.json").read_text());print('Continuing task',old['task'],flush=True)
  result=continue_task('V3.2',old['task'],telemetry,auth,directory,3-spent,original);spent+=result['metrics']['inference_cost_usd'];rows.append({k:v for k,v in result.items() if k not in ['events','final']});(directory/'summary.json').write_text(json.dumps({'results':rows,'additional_cost_usd':spent-base['total_cost_usd'],'combined_batch_cost_usd':spent,'original_source':str(source)},indent=2)+'\n');print(json.dumps({'task':result['task'],'status':result['status'],'completed':result['score']['completed'],'valid':result['score']['valid_for_comparison'],'additional_llm_calls':result['metrics']['llm_calls'],'additional_cost':result['metrics']['inference_cost_usd']}),flush=True)
 print('Results: '+str(directory),flush=True)
