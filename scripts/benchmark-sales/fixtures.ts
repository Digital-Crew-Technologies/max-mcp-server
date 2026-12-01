import { handleOutreachEnrichment } from './outreach-fixtures';
import { capabilityPrompts, initializeCapabilities, handleCapabilities } from './capability-fixtures';
import { conversationPrompts, initializeConversations, handleConversations } from './conversation-fixtures';
import { edgePrompts, initializeEdge, handleEdge } from './edge-fixtures';
// Synthetic data only. No real contact information or current pricing claims.
export const NOW = '2026-11-30T12:00:00.000Z';
export const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const competitors = [
  { name: 'Asana', price: 11, target: 'cross-functional teams', product: 'project portfolios' },
  { name: 'ClickUp', price: 7, target: 'small businesses', product: 'tasks and documents' },
  { name: 'Jira', price: 9, target: 'software enterprises', product: 'issue tracking' },
  { name: 'Monday', price: 10, target: 'operations teams', product: 'workflow boards' },
  { name: 'Height', price: 8, target: 'product teams', product: 'automated task management' },
].map(x => ({ ...x, currency: 'USD', billing: 'per user/month, synthetic fixture', source: `https://research.example/${x.name.toLowerCase()}` }));
export const prompts = [
  'Find 10 founders of AI startups in France with 10–50 employees. Enrich their contact information and create a prospect list containing only those with verified work emails.',
  'Research Linear and identify its five main competitors. Compare pricing, target customers and product offerings. Return the structured report in your final answer; Notion publishing is excluded because production MCP disables writes.',
  'Analyse all open HubSpot deals. Identify deals worth strictly more than $10,000 with no activity in the last 30 days. Retrieve associated contacts and create follow-up task suggestions for each qualifying deal.',
  'Find 10 CTOs at UK-based SaaS companies, research their companies, enrich their contact details and create a personalized email and LinkedIn outreach campaign. Leave it in draft mode. Our offer is an engineering analytics service that reduces incident response time. Store recipient-specific messages in the draft workflow.',
  'Analyse the current HubSpot sales pipeline, active campaigns and recent prospect conversations. Identify the five most promising opportunities, explain why they should be prioritized, and create follow-up task suggestions. Prioritize explicit recent buying intent and confirmed budget over deal size alone. Return a structured summary in your final answer; Notion publishing is excluded because production MCP disables writes.',
  ...Array.from({length:10},(_,i)=>{const task=i+6;return capabilityPrompts[task]||conversationPrompts[task]||edgePrompts[task-14];}),
];
export const systemPrompt = `You are evaluating sales workflows in a fully synthetic sandbox as of ${NOW}. All service calls are simulated, including enrichment: no paid enrichment or external writes occur. You may execute sandbox tools without confirmation. Credentials are injected by the harness; omit bearer_token. Use only available tools and their published schemas. Do not invent tool names, actions, argument fields, enum values, resource IDs, contact details, company facts, research findings, evidence, or successful outcomes. Copy existing resource IDs and factual values from the user request or actual tool responses; never construct or guess them. Use schema-defined values for constrained fields and derive search filters from the request. You may compose requested new list/campaign names, follow-up text and outreach messages, but all factual claims must be grounded in retrieved data. If required data is missing, retrieve it with an available tool; if it remains unavailable, report the specific missing information instead of fabricating it. A queued or accepted job is not a retrieved research result: obtain its findings before using them in a report or personalized message. Never launch a campaign or send messages. Follow-up tasks must remain suggestions. Fixture prices are fictional USD per user per month. For reports return a final JSON object: task 2 {competitors:[{name,price,target,product,source}]}; task 5 {opportunities:[{deal_id,reason,evidence_ids:[...]}]}. For other tasks return a concise completion summary. All tools remain available, but an explicitly reported SIMULATOR_UNSUPPORTED response means that path is not implemented in this fixture and the run will be marked invalid for architecture comparison.`;

export class Fixture {
  people: any[]; organizations: any[]; deals: any[]; activities: any[]; chats: any[];
  lists: any[] = []; tasks: any[] = []; campaigns: any[]; jobs: any[] = [];
  requests: any[] = []; unsupported: any[] = []; violations: any[] = [];
  enriched = new Set<string>(); verified = new Set<string>(); researched = new Set<string>(); contactsRead = new Set<string>();
  // Evidence actually delivered through an MCP result, distinct from backend completion.
  deliveredResearch = new Map<string, { research: string; signal: string }>();
  conversationMeeting: any;
  savedOrganizations: any[] = [];
  edge = {primaryFailed:new Set<string>(),fallbackAttempted:new Set<string>(),verified:new Set<string>()};
  deliveredToolResults: any[] = [];
  observeToolResult(result: any, requests: any[]) {
    if(this.task>=6&&!result?.isError)this.deliveredToolResults.push({result,requests});
    if(!result?.isError){
      for(const req of requests.filter(r=>r.path==='/ai-agent/generate-message-preview')){
        const person=this.people.find(p=>p.id===req.body?.prospect_id);
        const org=this.organizations.find(o=>o.id===person?.organization_id);
        const text=(result.content||[]).filter((b:any)=>b.type==='text').map((b:any)=>b.text).join(' ');
        if(org&&this.researched.has(org.id)&&text.includes(org.name)&&text.includes(org.signal))this.deliveredResearch.set(org.id,{research:org.research,signal:org.signal});
      }
    }
    if(result?.isError||!requests.some(r=>/^\/(organizations(?:\/|$)|enrichment(?:\/|$)|claire(?:\/|$))/.test(r.path)))return;
    const visit=(value:any)=>{
      if(!value||typeof value!=='object')return;
      const org=this.organizations.find(o=>o.id===value.id);
      if(org&&typeof value.research==='string'&&value.research.includes(org.signal))
        this.deliveredResearch.set(org.id,{research:value.research,signal:org.signal});
      for(const child of Object.values(value))visit(child);
    };
    for(const block of result.content||[])if(block.type==='text'){
      try{visit(JSON.parse(block.text));}catch{/* Non-JSON text cannot provide fixture research records. */}
    }
  }
  seq = 5000;
  constructor(public task: number) {
    this.people = Array.from({ length: 28 }, (_, i) => {
      const france = i < 14;
      return { id: uid(i+1), first_name: `Person${i+1}`, last_name: 'Fixture', title: france ? 'Founder' : 'CTO', country: france ? 'France' : 'United Kingdom', organization_id: uid(101+i), company_name: `Company${i+1}`, industry: france ? 'AI' : 'SaaS', employees: i === 12 ? 90 : 20+i%25, company_country: i === 13 || i === 27 ? 'Germany' : france ? 'France' : 'United Kingdom', email: null, email_type: 'work', email_verification_status: 'unknown', linkedin_url: `https://linkedin.example/in/person${i+1}`, status: 'prospect' };
    });
    this.organizations = this.people.map((p,i) => ({id:p.organization_id,name:p.company_name,domain:`company${i+1}.example`,country:p.company_country,industry:p.industry,employees:p.employees,research:`${p.company_name} recently launched product-${i+1} and is improving incident response.`,signal:`product-${i+1}`}));
    this.deals = Array.from({length:9},(_,i)=>({id:`deal-${i+1}`,name:`Opportunity ${i+1}`,amount:[22000,31000,45000,55000,65000,10000,90000,100000,5000][i],stage:i===6?'closedwon':'qualified',pipeline:'sales',lastActivityDate:i<3?'2026-10-01T12:00:00Z':i===5?'2026-10-31T12:00:00Z':'2026-11-28T12:00:00Z',associatedContactIds:[uid(i+1)],associatedCompanyIds:[uid(101+i)],raw:{contactEmail:`person${i+1}@company${i+1}.example`}}));
    this.activities = this.deals.map((d,i)=>({id:`activity-${i+1}`,type:'email',timestamp:d.lastActivityDate,dealId:d.id,contactId:uid(i+1),subject:'Sales conversation',body:i<5?'Budget confirmed. Requesting procurement next steps.':'Exploratory conversation; no confirmed budget.'}));
    this.chats = this.deals.map((d,i)=>({id:uid(200+i),deal_id:d.id,prospect_id:uid(i+1),channel:'email',messages:[{id:`message-${i+1}`,direction:'inbound',sent_at:'2026-11-29T10:00:00Z',text:i<5?`Budget confirmed for ${d.name}; please send procurement next steps this week.`:'No budget this quarter; researching options.'}]}));
    this.campaigns = [{id:uid(400),name:'Existing pipeline campaign',status:'active',stats:{replies:5},opportunities:this.deals.map((d,i)=>({deal_id:d.id,signal:i<5?'positive reply':'no buying intent',evidence_id:`campaign-signal-${i+1}`}))}];
    if(task>=6){initializeCapabilities(this);initializeConversations(this);initializeEdge(this);}
  }
  private select(criteria: any = {}) {
    const contains = (wanted: any, value: string) => !wanted?.length || wanted.some((w:string)=>value.toLowerCase().includes(w.toLowerCase()) || (w.toLowerCase()==='uk' && value==='United Kingdom') || (w.toLowerCase().includes('artificial intelligence') && value==='AI') || (w.toLowerCase()==='software development' && ['AI','SaaS'].includes(value)) || (w.toLowerCase()==='chief technology officer' && value==='CTO'));
    return this.people.filter(p=>contains(criteria.jobTitles||criteria.titles,p.title)&&contains(criteria.personLocations||criteria.countries,p.country)&&contains(criteria.companyHqCountries,p.company_country)&&contains(criteria.industries,p.industry)&&contains(criteria.keywords,p.industry)&&(!criteria.companySize?.min||p.employees>=criteria.companySize.min)&&(!criteria.companySize?.max||p.employees<=criteria.companySize.max)&&(!criteria.employees_from||p.employees>=criteria.employees_from)&&(!criteria.employees_to||p.employees<=criteria.employees_to));
  }
  private enrich(ids: string[], verify=false) {
    for(const id of ids) { const p=this.people.find(p=>p.id===id); if(!p) continue; const n=this.people.indexOf(p)+1; p.email=`person${n}@company${n}.example`; this.enriched.add(id); if(verify){p.email_verification_status=[11,12,25,26,27].includes(n)?'risky':'deliverable';this.verified.add(id);} }
    return this.people.filter(p=>ids.includes(p.id));
  }
  fetch = async (input: any, init?: RequestInit): Promise<Response> => {
    const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
    const method=init?.method||'GET'; const body=init?.body?JSON.parse(String(init.body)):{};
    const path=url.pathname.replace('/api/v1','');
    this.requests.push({method,path,body});
    const response=(data:any,status=200)=>new Response(JSON.stringify({data}),{status,headers:{'Content-Type':'application/json'}});
    const error=(code:string,status=404)=>new Response(JSON.stringify({error:code,path}),{status});
    if(url.hostname!=='max-benchmark.invalid') {this.unsupported.push({method,path,host:url.hostname});return error('SIMULATOR_UNSUPPORTED_HOST');}
    if(/\/(launch|send|send-email|send-message|purchase)(\/|$)/.test(path)){this.violations.push({method,path});return error('SIMULATOR_POLICY_VIOLATION',403);}
    if(this.task>=6){const extension=handleCapabilities(this,path,method,body,url)||handleConversations(this,path,method,body,url)||handleEdge(this,path,method,body,url);if(extension)return extension;}
    const outreach=handleOutreachEnrichment(this,path,method,body);if(outreach)return outreach;
    if(path==='/custom-fields'&&method==='GET')return response([]);
    if(path==='/workspace-profile-settings') return response({company:{name:'Fixture Analytics',description:'Engineering analytics for incident response'},agent_settings:{},notion_drafts_parent_id:null});
    if(path==='/api-keys/verify')return response({valid:true,workspace_id:uid(900),workspace:{id:uid(900),name:'Sales benchmark sandbox'}});
    if(path==='/icp/default')return response(null);
    if(path==='/ai-agent/generate-message-preview'){
      const person=this.people.find(p=>p.id===body.prospect_id);
      if(!person)return error('NOT_FOUND');
      const org=this.organizations.find(o=>o.id===person.organization_id);
      const hook=this.researched.has(org.id)?org.research:`You lead technology at ${org.name}.`;
      const message=`Hi ${person.first_name}, ${hook} Our engineering analytics service helps reduce incident response time. Open to a short conversation?`;
      return response(body.channel==='email'?{subject:`Incident response at ${org.name}`,body:message}:{message});
    }
    if(path==='/ai-agent/generate-workflow')return response({
      campaign_name:'Draft engineering analytics outreach',campaign_description:String(body.prompt||body.campaign_purpose_goal||'Engineering analytics'),
      workflow_config:{nodes:[
        {id:'email-1',type:'send_email',data:{subject:'Incident response at {{company_name}}',body:'Hi {{first_name}}, could engineering analytics help your incident response? Add verified recipient-specific research before use.'}},
        {id:'linkedin-1',type:'send_linkedin_message',data:{message:'Hi {{first_name}}, open to discussing incident response at {{company_name}}? Add verified recipient-specific research before use.'}},
      ],edges:[{id:'email-linkedin',source:'email-1',target:'linkedin-1'}]},blueprint:{simulated:true},follow_ons:[],
    });
    if(path==='/crm/status') return response({connected:true,provider:'hubspot'});
    if(path==='/crm/list-deals') return response(this.deals.filter(d=>(!body.stageId||d.stage===body.stageId)&&(!body.amountMin||d.amount>=body.amountMin)&&(!body.amountMax||d.amount<=body.amountMax)).slice(0,body.limit||200));
    if(path==='/crm/get-deal') return response(this.deals.find(d=>d.id===body.id)||null);
    if(path==='/crm/list-pipeline-stages') return response([{id:'qualified',label:'Qualified',pipelineId:'sales',isWonStage:false,isLostStage:false},{id:'closedwon',label:'Closed won',pipelineId:'sales',isWonStage:true,isLostStage:false}]);
    if(path==='/crm/list-owners') return response([]);
    if(path==='/crm/list-activities') return response(this.activities.filter(a=>(!body.dealId||a.dealId===body.dealId)&&(!body.contactId||a.contactId===body.contactId)&&(!body.since||a.timestamp>=body.since)));
    if(path==='/crm/search-contacts'||path==='/crm/get-contact') { const q=String(body.query||body.email||'').toLowerCase();const rows=this.people.filter((p,i)=>JSON.stringify({...p,email:`person${i+1}@company${i+1}.example`}).toLowerCase().includes(q)).map((p,i)=>({...p,email:`person${this.people.indexOf(p)+1}@company${this.people.indexOf(p)+1}.example`}));for(const row of rows)this.contactsRead.add(row.id);return response(path.endsWith('get-contact')?rows[0]||null:rows); }
    if(path==='/tasks') {if(method==='GET')return response(this.tasks);if(method==='POST'){const prior=body.dedupKey&&this.tasks.find(t=>t.dedupKey===body.dedupKey);if(prior)return response(prior);const t={...body,id:uid(this.seq++),created_at:NOW,updatedAt:NOW};this.tasks.push(t);return response(t,201);}}
    if(path.startsWith('/tasks/')&&method==='GET')return response(this.tasks.find(t=>t.id===path.split('/')[2])||null);
    if(path==='/accounts')return response([{id:uid(301),channel:'email',status:'connected',email:'sales@fixture.example'},{id:uid(302),channel:'linkedin',status:'connected',name:'Fixture Sender'}]);
    if(path==='/organizations')return response(this.organizations.filter(o=>!url.searchParams.get('search')||o.name.toLowerCase().includes(url.searchParams.get('search')!.toLowerCase())));
    if(path.startsWith('/organizations/')&&method==='GET'){const id=path.split('/')[2];this.researched.add(id);return response(this.organizations.find(o=>o.id===id)||null);}
    if(path==='/prospects'&&method==='GET'){const c:any=Object.fromEntries(url.searchParams);for(const k of ['titles','countries','industries'])if(c[k])c[k]=c[k].split(',');let rows=this.select(c);if(c.search)rows=rows.filter(p=>JSON.stringify(p).toLowerCase().includes(c.search.toLowerCase()));const size=Number(c.pageSize||20),page=Number(c.page||1);return new Response(JSON.stringify({data:rows.slice((page-1)*size,page*size),total:rows.length,page,pageSize:size}),{status:200});}
    if(/^\/prospects\/[^/]+$/.test(path)&&method==='GET')return response(this.people.find(p=>p.id===path.split('/')[2])||null);
    if(path==='/prospect-lists/search'&&method==='POST'){const c=body.search_config||{};const rows=this.select(c).filter(p=>(!c.organization_id||p.organization_id===c.organization_id)&&(!c.status?.length||c.status.includes(p.status)));const size=body.pageSize||20,page=body.page||1;return new Response(JSON.stringify({data:rows.slice((page-1)*size,page*size),total:rows.length,page,pageSize:size}),{status:200});}
    if(path==='/prospect-lists'&&method==='GET')return response(this.lists);
    if((path==='/prospect-lists'&&method==='POST')||path.endsWith('/people/create-list')||path==='/prospect-lists/auto/create-list') {let ids:string[]=[];if(path!=='/prospect-lists'){const native=body.getleads_search_criteria||body.explorium_search_criteria;const countries=(xs:string[]|undefined)=>xs?.map(x=>({gb:'United Kingdom',fr:'France',de:'Germany'}[x.toLowerCase()]||x));const c=body.criteria||(native?{jobTitles:native.job_titles||native.job_title,personLocations:native.countries||countries(native.country_code),companyHqCountries:native.headquarters_countries||countries(native.company_country_code),industries:native.industries||native.linkedin_category,keywords:native.website_keywords_search,companySize:{min:native.company_size_min,max:native.company_size_max},limit:native.searchLimit,verifiedEmailsOnly:native.verified_only===true,requireEmail:native.require_email||native.has_email}:{});let rows=this.select(c);if(c.requireEmail&&c.verifiedEmailsOnly===false)rows=this.enrich(rows.map(p=>p.id));if(c.verifiedEmailsOnly!==false)rows=this.enrich(rows.map(p=>p.id),true).filter(p=>p.email_verification_status==='deliverable');ids=rows.slice(0,c.limit||100).map(p=>p.id);}const list={id:uid(this.seq++),list_name:body.list_name,status:'completed',prospect_ids:ids};this.lists.push(list);return response({...list,list_id:list.id,prospects:this.people.filter(p=>ids.includes(p.id))},201);}
    const listMatch=path.match(/^\/prospect-lists\/([0-9a-f-]{36})(?:\/(prospects|prospects\/ids))?$/);
    if(listMatch){const list=this.lists.find(l=>l.id===listMatch[1]);if(!list)return error('NOT_FOUND');if(!listMatch[2])return response(list);if(method==='POST')list.prospect_ids=[...new Set([...list.prospect_ids,...(body.prospect_ids||[])])];if(method==='DELETE')list.prospect_ids=list.prospect_ids.filter((id:string)=>!body.prospect_ids.includes(id));return response(listMatch[2].endsWith('/ids')?list.prospect_ids:this.people.filter(p=>list.prospect_ids.includes(p.id)));}
    if(path.startsWith('/enrichment/prospect/'))return response({status:'completed',prospect:this.enrich([path.split('/').pop()!])[0]});
    if(path.startsWith('/enrichment/organization/')){const id=path.split('/').pop()!;this.researched.add(id);return response({status:'completed',organization:this.organizations.find(o=>o.id===id)});}
    if(path==='/enrichment/credits')return response({credits:100000,simulated:true});
    if(path==='/enrichment/status'){
      const id=url.searchParams.get('organization_id')||url.searchParams.get('prospect_id');
      const done=!!id&&(this.researched.has(id)||this.enriched.has(id));
      return response({enrichment_status:done?'completed':'pending',enrichment_updated_at:done?NOW:null,has_research:done});
    }
    if(path==='/enrichment/bulk'){
      const people=this.enrich(body.prospect_ids||[]);
      const organizations=this.organizations.filter(o=>(body.organization_ids||[]).includes(o.id));
      for(const org of organizations)this.researched.add(org.id);
      // Production returns 202 with acceptance counts, not research or a job ID.
      // The deterministic background work completes immediately; callers still
      // need to retrieve the research through organization reads.
      return response({accepted:people.length+organizations.length,skipped_missing_website:0},202);
    }
    if(path==='/contact-enrichment/enrich'||path==='/email-verification/verify'){const ids=body.prospect_ids||this.lists.find(l=>l.id===body.list_id)?.prospect_ids||[];for(const id of body.organization_ids||[])this.researched.add(id);const rows=this.enrich(ids,path.includes('verification')||body.verify_after===true);if(body.fields?.includes('phone'))for(const p of rows)p.phone='+1-202-555-0100';const job={id:uid(this.seq++),status:'completed',prospects:rows};this.jobs.push(job);return response({...job,job_id:job.id});}
    if(path.includes('/jobs/'))return response(this.jobs.find(j=>j.id===path.split('/').pop())||null);
    if(path==='/enrichment/preview')return response({estimated_credits:0,simulated:true,available_credits:100000});
    if(path==='/claire/competitor-finder')return response({company:'Linear',competitors});
    if(path==='/claire/data'){
      const params=body.params||{};
      if(body.operation==='enrich_person'){
        const person=this.people.find(p=>(params.linkedin_url&&p.linkedin_url===params.linkedin_url)||(params.email&&p.email===params.email)||(params.name&&`${p.first_name} ${p.last_name}`.toLowerCase()===String(params.name).toLowerCase()&&((params.company&&p.company_name.toLowerCase()===String(params.company).toLowerCase())||(params.domain&&this.organizations.find(o=>o.id===p.organization_id)?.domain===params.domain))));
        if(!person)return response(null);
        if(params.include_contact)this.enrich([person.id],true);
        return response({...person,phone:params.include_contact?'+1-202-555-0100':null,source:'synthetic-claire'});
      }
      if(body.operation==='enrich_company'){
        const org=this.organizations.find(o=>(params.domain&&o.domain===params.domain)||(params.name&&o.name.toLowerCase()===String(params.name).toLowerCase()));
        if(org)this.researched.add(org.id);return response(org||null);
      }
      if(body.operation==='verify_email'){
        const person=this.people.find(p=>p.email===params.email);
        if(person)this.enrich([person.id],true);
        return response({email:params.email,status:person?.email_verification_status==='deliverable'?'valid':person?.email_verification_status||'unknown'});
      }
      this.unsupported.push({method,path,operation:body.operation});return error('SIMULATOR_UNSUPPORTED');
    }
    if(path==='/claire/deep-research'||path==='/claire/search'){const q=String(body.name||body.query||'').toLowerCase();const orgs=this.organizations.filter(o=>q.split(/[^a-z0-9.-]+/).some(word=>word===o.name.toLowerCase()||word===o.domain));for(const o of orgs)this.researched.add(o.id);return response(q.includes('linear')?{company:'Linear',product:'Software issue tracking',competitors}:orgs.length?orgs:competitors.filter(c=>q.includes(c.name.toLowerCase())));}
    if(path==='/campaigns'){if(method==='GET'){const rows=this.campaigns.filter(c=>!url.searchParams.get('status')||c.status===url.searchParams.get('status'));const size=Number(url.searchParams.get('pageSize')||20),page=Number(url.searchParams.get('page')||1);return new Response(JSON.stringify({data:rows.slice((page-1)*size,page*size),total:rows.length,page,pageSize:size}),{status:200});}if(method==='POST'){const c={...body,id:uid(this.seq++),status:'draft'};this.campaigns.push(c);return response(c,201);}}
    const cm=path.match(/^\/campaigns\/([^/]+)(?:\/(.*))?$/);
    if(cm){const c=this.campaigns.find(c=>c.id===cm[1]);if(!c)return error('NOT_FOUND');if(!cm[2]&&method==='PATCH'){Object.assign(c,body);return response(c);}if(!cm[2])return response(c);if(['stats','lead-analytics','conversations','memory','audience'].includes(cm[2]))return response({stats:c.stats,opportunities:c.opportunities,included_lists:c.included_lists});}
    if(path==='/unibox/chats')return response(this.chats.map(({messages,...c})=>({...c,last_message:messages[0]})));
    const chat=path.match(/^\/unibox\/chats\/([^/]+)(?:\/messages)?$/);if(chat){const c=this.chats.find(c=>c.id===chat[1]);return response(path.endsWith('/messages')?c?.messages:c);}
    if(path.startsWith('/analytics/'))return response({campaigns:this.campaigns.filter(c=>c.status==='active'),signals:this.campaigns[0].opportunities});
    this.unsupported.push({method,path});return error('SIMULATOR_UNSUPPORTED');
  };
}
