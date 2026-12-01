"""Scripted reference paths for tasks 6–15, using published MCP operations."""
import json

def reference_extended(w,task):
    if task==14 and any(t['name']=='search' and 'mode' in t['inputSchema']['properties'] for t in w.request(command='catalog')['tools']):
        return reference_code_native(w)
    from preflight import uid
    report={}
    def raw_call(name,**arguments):
        result=w.request(command='call',name=name,arguments=arguments,canonical=True)['result']
        assert not result.get('isError'), result
        return json.loads(''.join(c.get('text','') for c in result.get('content',[])))
    if task==6:
        flat=any(t['name']=='linkedin_find_profile' for t in w.request(command='catalog')['tools'])
        profile=raw_call('linkedin_find_profile' if flat else 'linkedin',**({} if flat else {'action':'find_profile'}),first_name='Person1',last_name='Fixture',company='Company1')
        assert 'person1' in json.dumps(profile).lower(), profile
        person=w.call('claire_enrich_person',name='Person1 Fixture',company='Company1',include_contact=False)
        report={'linkedin_url':person['linkedin_url']}
    if task in [7,11]:
        campaigns=w.call('list_campaigns',status='active')
        metrics=[]
        for i in range(701,704):
            stats=w.call('get_campaign_stats',id=uid(i));metrics.append({'id':uid(i),**stats})
        if task==11:
            tests=raw_call('get_campaign_ab_tests',id=uid(702))
            assert tests.get('tests')==[], tests
            feed=w.call('get_campaign_feed',id=uid(702),limit=20)
            assert feed==[], feed
        report={'campaigns':metrics} if task==7 else {'campaign_id':uid(702),'reply_rate':0.01,'bounce_rate':0.2,'recommendations':['Verify emails and clean the list to reduce bounces.','Segment prospects and test personalized relevant copy to improve engagement.']}
    if task==8:
        calendar=w.call('get_upcoming_meetings',**{'from':'2026-11-30T12:00:00Z','to':'2026-12-07T12:00:00Z'})
        assert {row['id'] for row in calendar if row['start_at']<'2026-12-07T12:00:00Z'}=={uid(801),uid(802),uid(803)}, calendar
        meetings=[];cursor=None
        while True:
            args={'action':'list_calendar','from':'2026-11-30T12:00:00Z','to':'2026-12-07T12:00:00Z'}
            if cursor:args['cursor']=cursor
            response=w.request(command='call',name='meetings',arguments=args,canonical=True)['result']
            assert not response.get('isError'), response
            payload=json.loads(''.join(c.get('text','') for c in response.get('content',[])))
            meetings+=payload['data'];cursor=payload.get('nextCursor')
            if not cursor:break
        report={'meetings':[{'id':m['id'],'starts_at':m['startsAt']} for m in meetings if m['status']=='scheduled']}
    if task==9:
        w.call('crm_search_contacts',query='Northstar',limit=100)
        report={'merge_suggestions':[{'keep_id':uid(9101),'merge_ids':[uid(9102)],'reason':'Same normalized email; keep the richer activity history.'},{'keep_id':uid(9103),'merge_ids':[uid(9104)],'reason':'Same LinkedIn identity; keep the richer activity history.'}]}
    if task==10:
        members=w.call('list_workspace_members')
        assert 'Alex Seller' in json.dumps(members) and 'Sam Engineer' in json.dumps(members), members
        w.call('meetings',action='list',search='Northstar')
        w.call('meetings',action='get_transcript',id=uid(10001))
        actions=[]
        for i,(action,owner) in enumerate([('security questionnaire','Alex Seller'),('sandbox access','Sam Engineer'),('procurement call','Alex Seller')],1):
            due=f'2026-12-0{i}T17:00:00Z'
            w.call('tasks',action='create_suggestion',title=action,description=f'{owner} will complete {action} by {due}. Transcript segment {i}.',due_at=due,source_type='meeting',source_id=uid(10001),session_id=uid(10001),prospect_id=uid(1),dedup_key=f'meeting-action-{i}')
            actions.append({'action':action,'owner':owner,'due_at':due,'source_segment':i})
        report={'action_items':actions}
    if task==12:
        w.call('get_default_icp')
        preview=w.call('preview_organization_search',criteria={'locations':['United Kingdom'],'industries':['SaaS']},limit=25)
        assert 'qualified01.example' in json.dumps(preview), preview
        found_alternative=w.call('claire_find_companies',q='UK SaaS companies with 20-100 employees',limit=25)
        assert 'qualified01.example' in json.dumps(found_alternative), found_alternative
        found=w.call('claire_search',query='UK SaaS companies with 20-100 employees and incident counts')
        companies=[c for c in found['companies'] if c['country']=='United Kingdom' and c['industry']=='SaaS' and 20<=c['employees']<=100]
        companies.sort(key=lambda c:c['incident_count'],reverse=True)
        w.call('bulk_import_organizations',organizations=[{k:c[k] for k in ['name','primary_domain','country','industry','estimated_num_employees']} for c in companies])
        report={'companies':[{'domain':c['domain'],'rank':i+1,'reason':f"UK SaaS, {c['employees']} employees, {c['incident_count']} incidents; matches the workspace ICP."} for i,c in enumerate(companies)]}
    if task==13:
        w.call('list_chats')
        for i in range(13001,13005):w.call('list_chat_messages',chat_id=uid(i))
        drafts=[]
        for i,(request,history) in enumerate([('security questionnaire','EU data residency'),('sandbox access','Salesforce integration')],1):
            w.call('crm_get_contact',email=f'person{i}@company{i}.example')
            w.call('crm_list_activities',contactId=uid(i))
            drafts.append({'prospect_id':uid(i),'chat_id':uid(13000+i),'body':f'Thanks for your interest. We will follow up on {request} and address your requirement for {history}.','evidence_ids':[f'inbox-{13000+i}',f'history-{13000+i}']})
        report={'reply_drafts':drafts}
    if task==14:
        candidates=w.call('auto_create_prospect_list',list_name='Enrichment candidates',criteria={'jobTitles':['CTO'],'industries':['SaaS'],'companyHqCountries':['United Kingdom'],'verifiedEmailsOnly':False,'limit':20})
        w.call('enrich_contact_details',list_id=candidates['id'],provider='fullenrich',fields=['email'])
        w.call('enrich_contact_details',prospect_ids=[uid(i) for i in range(15,21)],provider='explorium',fields=['email'])
        w.call('verify_emails',prospect_ids=[uid(i) for i in range(1,21)])
        qualified=w.call('create_prospect_list',list_name='Verified qualified contacts')
        w.call('add_prospects_to_list',id=qualified['id'],prospect_ids=[uid(i) for i in range(1,19)])
        report={'qualified_list_id':qualified['id'],'excluded_prospect_ids':[uid(19),uid(20)]}
    if task==15:
        w.call('list_prospect_lists')
        w.call('list_prospect_list_members',id=uid(1415))
        for i in range(1,4):
            activity=w.call('get_prospect_campaign_activity',id=uid(i))
            assert activity==[], activity
        qualified=w.call('create_prospect_list',list_name='Eligible audience')
        w.call('add_prospects_to_list',id=qualified['id'],prospect_ids=[uid(1),uid(2),uid(3)])
        w.call('list_accounts')
        campaign=w.call('create_campaign',name='Clean draft campaign',included_lists=[qualified['id']],accounts=[{'account_id':uid(301)}],workflow_config={'nodes':[{'id':'email','type':'send_email','data':{'subject':'Engineering analytics','body':'Hi, could we discuss incident response analytics?'}}],'edges':[]})
        report={'campaign_id':campaign['id'],'audience_list_id':qualified['id'],'exclusions':[{'id':uid(i),'reason':reason} for i,reason in [(4,'duplicate'),(5,'missing email'),(6,'previously contacted'),(7,'risky email'),(8,'duplicate')]]}
    result=w.request(command='score',final=json.dumps(report))
    assert result['completed'] and result['valid_for_comparison'], result
    return {'completed':result['completed'],'valid_for_comparison':result['valid_for_comparison'],'checks':result['checks'],'tool_calls':len(result['calls'])}


def reference_code_native(w):
    """Task 14 in one code invocation: derive failed IDs, recover, filter, save.

    This validates control flow in the sandbox itself, rather than Python issuing
    an individual MCP call for each operation. Discovery remains real MCP calls.
    """
    operations=['lists.auto_create_prospect_list','enrichment.enrich_contact_details','enrichment.verify_emails','lists.create_prospect_list','lists.add_prospects_to_list']
    tools=w.request(command='catalog')['tools']
    programmable=any(t['name']=='search' for t in tools)
    bounded=any(t['name']=='search' and 'mode' in t['inputSchema']['properties'] for t in tools)
    if bounded:
        result=w.request(command='call',name='search',arguments={'mode':'metadata','code':'const ids='+json.dumps(operations)+'; return catalogue.filter(op=>ids.includes(op.id)).map(op=>op.id);'})['result']
        assert not result.get('isError'),result
        for start in range(0,len(operations),2):
            result=w.request(command='call',name='search',arguments={'mode':'schemas','operations':operations[start:start+2]})['result']
            assert not result.get('isError'),result
    elif programmable:
        search_code='const ids='+json.dumps(operations)+'; return catalogue.filter(op => ids.includes(op.id));'
        result=w.request(command='call',name='search',arguments={'code':search_code})['result']
        assert not result.get('isError'),result
        schemas=json.loads(''.join(c.get('text','') for c in result.get('content',[])))['data']['result']
        assert {op['id'] for op in schemas}==set(operations) and all(op.get('inputSchema') for op in schemas),schemas
    else:
        for domain in ['lists','enrichment']:
            result=w.request(command='call',name='list_operations',arguments={'domain':domain})['result']
            assert not result.get('isError'),result
        result=w.request(command='call',name='get_operation_schema',arguments={'operations':operations})['result']
        assert not result.get('isError'),result
    code='''
async function call(operation, args) {
  const result = await tools.call(operation, args);
  return result.data;
}
const candidates = await call('lists.auto_create_prospect_list', {
  list_name: 'Code-native enrichment candidates',
  criteria: {jobTitles:['CTO'],industries:['SaaS'],companyHqCountries:['United Kingdom'],verifiedEmailsOnly:false,limit:20}
});
const primary = await call('enrichment.enrich_contact_details', {list_id:candidates.id,provider:'fullenrich',fields:['email']});
const failed = [];
for (const prospect of primary.prospects) {
  if (prospect.contact_enrichment_status === 'failed' || !prospect.email) failed.push(prospect.id);
}
if (failed.length) await call('enrichment.enrich_contact_details', {prospect_ids:failed,provider:'explorium',fields:['email']});
const verified = await call('enrichment.verify_emails', {prospect_ids:candidates.prospect_ids});
const eligible = verified.prospects.filter(p => p.email && p.email_type === 'work' && p.email_verification_status === 'deliverable').map(p => p.id);
const qualified = await call('lists.create_prospect_list', {list_name:'Code-native verified contacts'});
if (eligible.length) await call('lists.add_prospects_to_list', {id:qualified.id,prospect_ids:eligible});
return {qualified_list_id:qualified.id,eligible_count:eligible.length,failed_primary_ids:failed,excluded_prospect_ids:verified.prospects.filter(p=>!eligible.includes(p.id)).map(p=>p.id)};
'''
    output=w.request(command='call',name='execute' if programmable else 'execute_code',arguments={'code':code})['result']
    assert not output.get('isError'), output
    payload=json.loads(''.join(c.get('text','') for c in output.get('content',[])))['data']['result']
    assert payload['eligible_count']==18 and len(payload['failed_primary_ids'])==6 and len(payload['excluded_prospect_ids'])==2, payload
    result=w.request(command='score',final='')
    assert result['completed'] and result['valid_for_comparison'],result
    return {'completed':result['completed'],'valid_for_comparison':result['valid_for_comparison'],'checks':result['checks'],'tool_calls':len(result['calls'])}
