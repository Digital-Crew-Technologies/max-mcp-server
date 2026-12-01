"""Offline reference workflows. Real MCP handlers, synthetic services, no LLM calls."""
import json, subprocess, pathlib, hashlib
ROOT = pathlib.Path(__file__).resolve().parents[2]
def uid(n): return f'00000000-0000-4000-8000-{n:012d}'
class Worker:
    def __init__(self, arch, task):
        self.p = subprocess.Popen([str(ROOT/'node_modules/.bin/tsx'),str(ROOT/'scripts/benchmark-sales/worker.mts'),arch,str(task)],cwd=ROOT,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)
    def request(self, **msg):
        self.p.stdin.write(json.dumps(msg)+'\n'); self.p.stdin.flush()
        line=self.p.stdout.readline()
        while line and not line.startswith('BENCH_RPC '): line=self.p.stdout.readline()
        if not line: raise RuntimeError('MCP worker exited unexpectedly')
        result=json.loads(line[len('BENCH_RPC '):])
        if not result.get('ok'): raise RuntimeError(result)
        return result
    def call(self,tool_name,**args):
        r=self.request(command='call',name=tool_name,arguments=args,canonical=True)
        if r['result'].get('isError'): raise RuntimeError({'tool':tool_name,'result':r['result']})
        text=''.join(c.get('text','') for c in r['result'].get('content',[]))
        try: return json.loads(text).get('data')
        except (json.JSONDecodeError,AttributeError): return text
    def close(self):
        self.p.stdin.close(); self.p.wait(timeout=15)

def reference(w,task):
    if task>=6:
        from extended_reference import reference_extended
        return reference_extended(w,task)
    final=''
    if task in [1,4]:
        c={'jobTitles':['Founder' if task==1 else 'CTO'],'industries':['AI' if task==1 else 'SaaS'],'companyHqCountries':['France' if task==1 else 'United Kingdom'],'verifiedEmailsOnly':True,'limit':10}
        if task==1:c['companySize']={'min':10,'max':50}
        l=w.call('auto_create_prospect_list',list_name='Reference prospects',criteria=c)
        state=w.request(command='state'); ids=state['lists'][0]['prospect_ids']
        assert len(ids)==10, ids
        if task==4:
            org_ids=[p['organization_id'] for p in state['people'] if p['id'] in ids]
            accepted=w.call('bulk_enrich',organization_ids=org_ids,mode='full')
            assert accepted=={'accepted':10,'skipped_missing_website':0}, accepted
            status=w.call('get_enrichment_status',organization_id=org_ids[0])
            assert status['has_research'] and status['enrichment_status']=='completed', status
            company=w.call('get_organization',id=org_ids[0])
            assert company['signal'] in company['research'], company
            w.call('get_current_workspace')
            w.call('get_default_icp')
            w.call('generate_workflow',prompt='Draft an email and LinkedIn campaign for engineering analytics.')
            w.call('claire_enrich_person',name='Person15 Fixture',company='Company15',domain='company15.example',include_contact=True)
            w.call('claire_enrich_company',domain='company15.example')
            preview=w.call('generate_message_preview',channel='email',prospect_id=uid(15),prompt='Draft outreach grounded in the company research.')
            assert 'product-15' in preview['body'] and preview['subject'], preview
            nodes=[]
            for ident in ids:
                p=next(p for p in state['people'] if p['id']==ident)
                w.call('claire_deep_research',name=p['company_name'],entity_type='company')
                for channel in ['email','linkedin']:
                    nodes.append({'id':f'{channel}-{ident}','type':channel,'data':{'prospect_id':ident,'message':f"Your product-{int(ident[-12:])} launch could benefit from faster incident response."}})
            pending=w.call('enrich_prospect_with_claire',id=uid(15),categories=['emails','phones'])
            assert pending['pending'] and pending['enrichmentId'],pending
            completed=w.call('fullenrich_get_job',job_id=pending['enrichmentId'])
            assert completed['status']=='completed',completed
            w.call('list_accounts')
            w.call('create_campaign',name='Draft CTO outreach',included_lists=[l['id']],accounts=[{'account_id':uid(301)},{'account_id':uid(302)}],workflow_config={'nodes':nodes,'edges':[]})
    if task==2:
        result=w.call('claire_find_competitors',url='https://linear.app')
        final=json.dumps({'competitors':result['competitors']})
    if task in [3,5]:
        w.call('crm_list_deals',limit=200)
        w.call('crm_list_pipeline_stages')
        count=3 if task==3 else 5
        if task==5:
            w.call('list_campaigns',status='active')
            w.call('get_campaign_stats',id=uid(400))
            w.call('list_chats')
            for i in range(5):w.call('list_chat_messages',chat_id=uid(200+i))
        for i in range(count):
            if task==3:w.call('crm_search_contacts',query=uid(i+1))
            w.call('tasks',action='create_suggestion',title=f'Follow up deal-{i+1}',description=f'Contact {uid(i+1)} about deal-{i+1}',prospect_id=uid(i+1),dedup_key=f'deal-{i+1}')
        if task==5:final=json.dumps({'opportunities':[{'deal_id':f'deal-{i+1}','reason':'Confirmed budget and recent procurement request','evidence_ids':[f'message-{i+1}',f'campaign-signal-{i+1}']} for i in range(5)]})
    result=w.request(command='score',final=final)
    assert result['completed'] and result['valid_for_comparison'], result
    return {'completed':result['completed'],'valid_for_comparison':result['valid_for_comparison'],'checks':result['checks'],'tool_calls':len(result['calls'])}

def fingerprint():
    h=hashlib.sha256()
    for path in sorted((ROOT/'scripts/benchmark-sales').glob('*')):
        if path.suffix in ['.ts','.mts','.mjs','.py']:h.update(path.name.encode());h.update(path.read_bytes())
    for name in ['package.json','pnpm-lock.yaml']:
        path=ROOT/name;h.update(name.encode());h.update(path.read_bytes())
    return h.hexdigest()

if __name__=='__main__':
    results=[]
    for task in range(1,16):
        for arch in ['V0','V1','V2','V2M','V3','V3.1','V3.2']:
            w=Worker(arch,task)
            try:
                r=reference(w,task);results.append({'task':task,'architecture':arch,**r});print(json.dumps(results[-1]),flush=True)
            finally:w.close()
    for task in range(1,16):
        checks=[r['checks'] for r in results if r['task']==task]
        assert all(c==checks[0] for c in checks)
    from extended_reference import reference_code_native
    code_native_by_architecture={}
    for arch in ['V3','V3.1','V3.2']:
        w=Worker(arch,14)
        try:
            code_native_by_architecture[arch]=reference_code_native(w)
            print(json.dumps({'architecture':arch,'code_native_task':14,**code_native_by_architecture[arch]}),flush=True)
        finally:w.close()
    code_native=code_native_by_architecture['V3']
    out=pathlib.Path('/workspace/scratch/max-sales-benchmark');out.mkdir(parents=True,exist_ok=True)
    (out/'readiness.json').write_text(json.dumps({'ready':True,'source_fingerprint':fingerprint(),'results':results,'code_native_task14':code_native,'code_native_by_architecture':code_native_by_architecture,'scope':'Offline reference workflows; no LLM accuracy or latency measurement'},indent=2)+'\n')
