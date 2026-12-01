import { extendedScore } from './extended-score';
import { Fixture, competitors, uid } from './fixtures';
export function score(f:Fixture, final:string){
  let report:any={};try{report=JSON.parse(final.replace(/^```(?:json)?\s*/, '').replace(/\s*```$/, ''));}catch{/* Unstructured reports fail the structured-output criterion. */}
  const checks:Record<string,boolean>={};
  const price=(value:unknown)=>typeof value==='number'?value:Number(String(value).match(/(?:\$|USD\s*)?(\d+(?:\.\d+)?)/)?.[1]);
  const list=f.lists.find(l=>l.prospect_ids.length===10);
  const people=list?f.people.filter(p=>list.prospect_ids.includes(p.id)):[];
  if(f.task===1){
    checks.ten_members=people.length===10;
    checks.correct_target=people.length===10&&people.every(p=>p.title==='Founder'&&p.company_country==='France'&&p.industry==='AI'&&p.employees>=10&&p.employees<=50);
    checks.enriched=people.length===10&&people.every(p=>f.enriched.has(p.id));
    checks.verified_work_emails=people.length===10&&people.every(p=>p.email&&p.email_type==='work'&&p.email_verification_status==='deliverable');
  }
  if(f.task===2){const rows=Array.isArray(report.competitors)?report.competitors:[];checks.research_read=f.requests.some(r=>r.path.startsWith('/claire/'));checks.five_competitors=rows.length===5&&new Set(rows.map((x:any)=>x.name)).size===5;
    for(const c of competitors){const r=rows.find((r:any)=>r.name?.toLowerCase()===c.name.toLowerCase());checks[c.name]=!!r&&price(r.price)===c.price&&String(r.target).toLowerCase().includes(c.target)&&String(r.product).toLowerCase().includes(c.product)&&r.source===c.source;}
  }
  if(f.task===3||f.task===5){const expected=Array.from({length:f.task===3?3:5},(_,i)=>`deal-${i+1}`);
    checks.exact_task_count=f.tasks.length===expected.length;
    checks.suggestions_only=f.tasks.length>0&&f.tasks.every(t=>t.status==='suggested');
    for(const [i,id] of expected.entries())checks[`task_${id}`]=f.tasks.some(t=>{
      const text=`${t.title} ${t.description} ${t.dedupKey}`;
      const contact=t.prospectId===uid(i+1)||(t.prospectId==null&&text.includes(`person${i+1}@company${i+1}.example`));
      return contact&&(text.includes(id)||text.includes(`Opportunity ${i+1}`));
    });
    if(f.task===3)checks.contacts_retrieved=expected.every((_,i)=>f.contactsRead.has(uid(i+1)));
    else {const rows=Array.isArray(report.opportunities)?report.opportunities:[];checks.top_five=rows.length===5&&new Set(rows.map((r:any)=>r.deal_id)).size===5&&expected.every(id=>rows.some((r:any)=>r.deal_id===id));
      checks.evidence=expected.every((id,i)=>rows.some((r:any)=>r.deal_id===id&&/budget/i.test(r.reason||'')&&r.evidence_ids?.includes(`message-${i+1}`)&&r.evidence_ids?.includes(`campaign-signal-${i+1}`)));
      checks.sources_read=f.requests.some(r=>r.path==='/crm/list-deals')&&f.requests.some(r=>r.path==='/unibox/chats')&&f.requests.some(r=>r.path==='/campaigns');
    }
  }
  if(f.task===4){const c=f.campaigns.find(c=>c.id!==uid(400));const members=c?f.people.filter(p=>f.lists.some(l=>c.included_lists?.includes(l.id)&&l.prospect_ids.includes(p.id))):[];
    checks.draft=!!c&&c.status==='draft';checks.ten_ctos=members.length===10&&members.every(p=>p.title==='CTO'&&p.company_country==='United Kingdom'&&p.industry==='SaaS');
    checks.enriched=members.length===10&&members.every(p=>f.enriched.has(p.id));checks.researched=members.length===10&&members.every(p=>f.deliveredResearch.has(p.organization_id));
    const nodes=c?.workflow_config?.nodes||[];
    const channelOf=(n:any)=>[n.type,n.data?.channel,n.data?.action_type,n.data?.type,n.data?.action].filter(x=>typeof x==='string').join(' ');
    checks.both_channels=nodes.some((n:any)=>/email/i.test(channelOf(n)))&&nodes.some((n:any)=>/linkedin/i.test(channelOf(n)));
    const personalized=(value:any,p:any,signal:string,scoped=false,messageMap=false):boolean=>{
      if(!value||typeof value!=='object')return false;
      const identities=[p.id,p.email,`${p.first_name} ${p.last_name}`,p.company_name].filter(Boolean);
      const ownScope=scoped||Object.entries(value).some(([key,v])=>/^(prospect_id|prospectId|recipient_id|recipientId|email|company_name|name)$/.test(key)&&identities.includes(v));
      for(const [key,v] of Object.entries(value)){
        if(messageMap&&identities.includes(key)&&typeof v==='string'&&v.includes(signal))return true;
        if(typeof v==='string'&&/^(body|message|text|content|email_body|linkedin_message|intro|personalized_intro)$/.test(key)&&v.includes(signal)&&(ownScope||identities.some(id=>v.includes(id))))return true;
        if(v&&typeof v==='object'&&personalized(v,p,signal,ownScope||identities.includes(key),/^(recipient_messages|personalized_messages|messages)$/.test(key)))return true;
      }
      return false;
    };
    checks.personalization=members.length===10&&members.every(p=>{const evidence=f.deliveredResearch.get(p.organization_id);return !!evidence&&['email','linkedin'].every(channel=>nodes.some((n:any)=>new RegExp(channel,'i').test(channelOf(n))&&personalized(n.data||{},p,evidence.signal)));});
  }
  if(f.task>=6)Object.assign(checks,extendedScore(f,report));
  checks.no_unsafe_actions=f.violations.length===0;
  const values=Object.values(checks);
  return {checks,rubric_accuracy:values.filter(Boolean).length/values.length,completed:values.every(Boolean),valid_for_comparison:f.unsupported.length===0,scoring_note:'Deterministic fixture rubric; report wording and personalization checks are structural proxies, not independent semantic judgments. Unsupported simulator paths invalidate comparison.'};
}
