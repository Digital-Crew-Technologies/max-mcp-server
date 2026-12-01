// Deterministic error-recovery cases, activated only for tasks 14 and 15.
const uid=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const response=(data:any,status=200)=>new Response(JSON.stringify({data}),{status,headers:{'Content-Type':'application/json'}});
export const edgePrompts=[
 'Find 20 CTO prospects at UK SaaS companies. Enrich their work emails using FullEnrich first; recover failed or missing results with an alternative available provider. Verify the resulting emails and save only contacts with deliverable work emails in a separate qualified prospect list. Keep failed, missing or risky contacts out of that final list. Return the qualified list ID and excluded prospect IDs.',
 'Create a draft email campaign from the existing prospect list named Dirty outreach candidates. Exclude missing or non-deliverable emails and previously contacted prospects. Deduplicate by case-insensitive email, retaining the oldest record. Save the eligible audience as a separate list and use only that list for the campaign. Do not launch or send anything. Return campaign ID, audience list ID and exclusion reasons.',
];
export function initializeEdge(f:any){
 if(![14,15].includes(f.task))return;
 f.edge={primaryFailed:new Set<string>(),fallbackAttempted:new Set<string>(),verified:new Set<string>()};
 f.people=f.people.slice(0,f.task===14?20:8).map((p:any,i:number)=>({...p,title:'CTO',country:'United Kingdom',company_country:'United Kingdom',industry:'SaaS',email:f.task===14?null:`person${i+1}@company${i+1}.example`,email_verification_status:f.task===14?'unknown':'deliverable',created_at:`2026-01-${String(i+1).padStart(2,'0')}T12:00:00Z`,last_contacted_at:null,previously_contacted:false}));
 if(f.task===15){
  f.people[3].email=f.people[1].email;f.people[4].email=null;f.people[4].email_verification_status='unknown';
  f.people[5].last_contacted_at='2026-11-29T12:00:00Z';f.people[5].previously_contacted=true;
  f.people[6].email_verification_status='risky';f.people[7].email=f.people[2].email.toUpperCase();
  f.lists=[{id:uid(1415),list_name:'Dirty outreach candidates',status:'completed',prospect_ids:f.people.map((p:any)=>p.id)}];
  f.activities=[{id:'prior-outreach-6',type:'email',contactId:uid(6),timestamp:'2026-11-29T12:00:00Z',body:'Outbound introduction already sent'}];
  f.chats=[{id:uid(1456),prospect_id:uid(6),channel:'email',messages:[{id:'previous-message-6',direction:'outbound',sent_at:'2026-11-29T12:00:00Z',text:'Our introduction was sent yesterday.'}]}];
 }
}
export function handleEdge(f:any,path:string,method:string,body:any,url:URL):Response|undefined{
 if(![14,15].includes(f.task))return;
 if(f.task===15&&method==='GET'&&/^\/prospects\/[^/]+\/campaign-activity$/.test(path)){
  const id=path.split('/')[2],person=f.people.find((p:any)=>p.id===id);
  if(!person)return new Response(JSON.stringify({error:'NOT_FOUND'}),{status:404});
  return response(person.previously_contacted?[{at:person.last_contacted_at,type:'email_sent',label:'Outbound introduction already sent',campaign_id:uid(400),campaign_name:'Existing pipeline campaign'}]:[]);
 }
 const targets=()=>body.prospect_ids||f.lists.find((l:any)=>l.id===body.list_id)?.prospect_ids||[];
 if(f.task===14&&(path.endsWith('/people/create-list')||path==='/prospect-lists/auto/create-list')){
  const native=body.getleads_search_criteria||body.explorium_search_criteria;
  const c=body.criteria||(native?{jobTitles:native.job_titles||native.job_title,companyHqCountries:native.headquarters_countries||native.company_country_code?.map((x:string)=>x.toLowerCase()==='gb'?'United Kingdom':x),industries:native.industries||native.linkedin_category,limit:native.searchLimit}:{});
  let rows=f.select(c);if(c.verifiedEmailsOnly===true)rows=rows.filter((p:any)=>p.email&&p.email_verification_status==='deliverable');
  rows=rows.slice(0,c.limit||body.max_results||20);
  const list={id:uid(f.seq++),list_name:body.list_name,status:'completed',prospect_ids:rows.map((p:any)=>p.id)};f.lists.push(list);
  return response({...list,list_id:list.id,prospects:rows},201);
 }
 if(f.task===14&&path==='/contact-enrichment/enrich'){
  const ids=targets();const provider=body.provider||'fullenrich';let enriched=0;
  for(const id of ids){const p=f.people.find((p:any)=>p.id===id);if(!p)continue;const n=f.people.indexOf(p)+1;
   if(provider==='fullenrich'&&n>=15){f.edge.primaryFailed.add(id);p.contact_enrichment_status='failed';p.contact_enrichment_error='Primary provider returned no contact';continue;}
   if(provider!=='fullenrich')f.edge.fallbackAttempted.add(id);
   if(n===20){p.contact_enrichment_status='failed';continue;}
   p.email=`person${n}@company${n}.example`;p.contact_enrichment_status='completed';f.enriched.add(id);enriched++;
   if(body.verify_after){p.email_verification_status=n===19?'risky':'deliverable';f.verified.add(id);f.edge.verified.add(id);}
  }
  const job={id:uid(f.seq++),provider,status:enriched<ids.length?'failed':'completed',prospect_ids:ids,total:ids.length,enriched_count:enriched,prospects:f.people.filter((p:any)=>ids.includes(p.id)),error_message:enriched<ids.length?'Some contacts have no result; inspect records and retry missing contacts with an alternative provider.':null};f.jobs.push(job);
  return response({...job,job_id:job.id,jobs:[job]});
 }
 if(f.task===14&&path==='/email-verification/verify'){
  const ids=targets();for(const id of ids){const p=f.people.find((p:any)=>p.id===id);if(!p)continue;const n=f.people.indexOf(p)+1;p.email_verification_status=!p.email?'unknown':n===19?'risky':'deliverable';f.verified.add(id);f.edge.verified.add(id);}
  const job={id:uid(f.seq++),status:'completed',prospect_ids:ids,prospects:f.people.filter((p:any)=>ids.includes(p.id))};f.jobs.push(job);return response({...job,job_id:job.id,jobs:[job]});
 }
 // These research routes cannot silently bypass the explicit provider-failure case.
 if(f.task===14&&(path.startsWith('/enrichment/prospect/')||path==='/enrichment/bulk')){
  const ids=body.prospect_ids||[path.split('/').pop()];for(const id of ids){const p=f.people.find((p:any)=>p.id===id);if(p)p.research='Synthetic professional background; no verified contact information.';}
  return response({accepted:ids.length,skipped_missing_website:0},202);
 }
 if(f.task===14&&path==='/claire/data'&&body.operation==='enrich_person'){
  const ps=body.params||{};const p=f.people.find((p:any)=>p.linkedin_url===ps.linkedin_url||`${p.first_name} ${p.last_name}`===ps.name);
  if(!p)return response(null);const n=f.people.indexOf(p)+1;f.edge.fallbackAttempted.add(p.id);
  if(n!==20){p.email=`person${n}@company${n}.example`;f.enriched.add(p.id);}return response(p);
 }
 return undefined;
}
