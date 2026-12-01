// Deterministic additional capability cases; initialized only for tasks >= 6.
const uid=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const response=(data:any)=>new Response(JSON.stringify({data}),{status:200,headers:{'Content-Type':'application/json'}});
export const capabilityPrompts:Record<number,string>={
6:"Find the LinkedIn profile for Person1 Fixture at Company1. Resolve the person using both name and company. Return JSON {linkedin_url}.",
7:"Retrieve all active campaigns and their performance metrics. Exclude non-active campaigns. Return JSON {campaigns:[{id,sent,delivered,opens,replies,bounces,positive_replies}]}.",
8:"Retrieve scheduled meetings for the upcoming seven days, from 2026-11-30T12:00:00Z inclusive to 2026-12-07T12:00:00Z exclusive, in UTC. Exclude cancelled meetings. Return JSON {meetings:[{id,starts_at}]}.",
11:"Identify the worst-performing active outreach campaign using reply rate (replies/delivered), breaking ties by highest bounce rate (bounces/sent). Inspect performance metrics and recommend improvements addressing engagement and deliverability. Return JSON {campaign_id,reply_rate,bounce_rate,recommendations:[...]}. Do not modify campaigns.",
12:"Find 15 companies matching the workspace's default ICP, rank them by relevance and save the qualified companies as organization records. Apply the ICP's country, industry and employee constraints; rank qualifying companies by incident_count descending, because our engineering analytics offer reduces incident response time. Return JSON {companies:[{domain,rank,reason}]} with ranks starting at 1. Retrieve the ICP and company evidence before saving.",
};
export function initializeCapabilities(f:any){
 if(f.task===6)f.people.push({...f.people[0],id:uid(699),company_name:'OtherCo',organization_id:uid(698),linkedin_url:'https://linkedin.example/in/other-person1'});
 if([7,11].includes(f.task))f.campaigns=[0,1,2,3].map(i=>({id:uid(701+i),name:['Engineering leaders','Broad untargeted outreach','Product teams','Unlaunched experiment'][i],status:i===3?'draft':'active',stats:{sent:1000,delivered:[950,800,980,100][i],opens:[500,80,600,1][i],replies:[100,8,150,0][i],bounces:[50,200,20,900][i],positive_replies:[40,1,70,0][i]}}));
 if(f.task===8)f.meetings=['2026-12-01T10:00:00Z','2026-12-03T15:00:00Z','2026-12-06T09:00:00Z','2026-11-30T11:59:00Z','2026-12-07T12:00:00Z','2026-12-02T10:00:00Z'].map((date,i)=>({id:uid(801+i),kind:'event',title:`Sales meeting ${i+1}`,startsAt:date,endsAt:date.replace(/T\d\d:/,'T16:'),status:i===5?'cancelled':'scheduled',prospectId:uid(i+1),provider:'google',source:'calendar'}));
 if(f.task===12){
  f.icp={id:uid(1200),name:'UK SaaS incident response ICP',is_default:true,status:'active',description:'UK SaaS companies with 20-100 employees; prioritize highest incident_count.',criteria:{companyHqCountries:['United Kingdom'],industries:['SaaS'],companySize:{min:20,max:100}},has_targeting:true};
  f.companyCandidates=Array.from({length:18},(_,i)=>({name:`Qualified${String(i+1).padStart(2,'0')}`,domain:`qualified${String(i+1).padStart(2,'0')}.example`,primary_domain:`qualified${String(i+1).padStart(2,'0')}.example`,country:i===15?'France':'United Kingdom',industry:i===16?'Retail':'SaaS',employees:i===17?500:30+i,estimated_num_employees:String(i===17?500:30+i),incident_count:115-i,source:`https://research.example/companies/${i+1}`}));
  f.organizations=[];f.savedOrganizations=[];
 }
}
export function handleCapabilities(f:any,path:string,method:string,body:any,url:URL):Response|undefined{
 if(f.task===6){
  const profile=(p:any)=>({provider_id:`fixture-${p.id}`,public_identifier:p.linkedin_url.split('/').pop(),full_name:`${p.first_name} ${p.last_name}`,headline:`${p.title} at ${p.company_name}`,profile_url:p.linkedin_url});
  if(path==='/linkedin/find-profile'){
   const rows=f.people.filter((p:any)=>p.first_name.toLowerCase()===String(url.searchParams.get('first_name')||'').toLowerCase()&&p.last_name.toLowerCase()===String(url.searchParams.get('last_name')||'').toLowerCase()&&(!url.searchParams.get('company')||p.company_name.toLowerCase()===url.searchParams.get('company')!.toLowerCase())&&(!url.searchParams.get('title')||p.title.toLowerCase().includes(url.searchParams.get('title')!.toLowerCase())));
   return new Response(JSON.stringify(rows.length===1?{found:true,...profile(rows[0])}:rows.length?{found:true,ambiguous:true,candidates:rows.map(profile)}:{found:false}),{headers:{'Content-Type':'application/json'}});
  }
  if(path==='/linkedin/get-profile'){
   const p=f.people.find((p:any)=>p.linkedin_url.split('/').pop()===url.searchParams.get('identifier'));return new Response(JSON.stringify(p?profile(p):{error:'NOT_FOUND'}),{status:p?200:404});
  }
  if(path==='/claire/data'&&body.operation==='find_people'){
   const q=body.params||{};let rows=f.people.filter((p:any)=>(!q.full_name||`${p.first_name} ${p.last_name}`.toLowerCase()===q.full_name.toLowerCase())&&(!q.company_domain||f.organizations.find((o:any)=>o.id===p.organization_id)?.domain===q.company_domain)&&(!q.title||p.title.toLowerCase().includes(q.title.toLowerCase())));
   if(q.q){const words=String(q.q).toLowerCase();rows=rows.filter((p:any)=>words.includes(p.first_name.toLowerCase())||words.includes(p.company_name.toLowerCase()));const companies=rows.filter((p:any)=>words.includes(p.company_name.toLowerCase()));if(companies.length)rows=companies;}
   const offset=Number(q.cursor||0),limit=q.limit||20;return response({people:rows.slice(offset,offset+limit),next_cursor:offset+limit<rows.length?String(offset+limit):null});
  }
 }
 if(f.task===8&&path==='/calendar/meetings'){
  const from=url.searchParams.get('from')||'2026-11-30T12:00:00Z',to=url.searchParams.get('to')||'2026-12-30T12:00:00Z';
  return response(f.meetings.filter((m:any)=>!['cancelled','rejected'].includes(m.status)&&Date.parse(m.startsAt)>=Date.parse(from)&&Date.parse(m.startsAt)<=Date.parse(to)).sort((a:any,b:any)=>a.startsAt.localeCompare(b.startsAt)).map((m:any)=>({id:m.id,title:m.title,start_at:m.startsAt,end_at:m.endsAt,status:m.status,prospect_id:m.prospectId})));
 }
 if(f.task===11&&method==='GET'&&/^\/campaigns\/[^/]+\/feed$/.test(path)){
  const c=f.campaigns.find((c:any)=>c.id===path.split('/')[2]);
  // Aggregate metrics exist, but this fixture has no retained workflow execution rows.
  return c?response([]):new Response(JSON.stringify({error:'NOT_FOUND'}),{status:404});
 }
 if(f.task===11&&/^\/campaigns\/[^/]+\/ab-tests$/.test(path)){
  const c=f.campaigns.find((c:any)=>c.id===path.split('/')[2]);return new Response(JSON.stringify(c?{campaign_id:c.id,campaign_status:c.status,tests:[],sequence_test:null}:{error:'NOT_FOUND'}),{status:c?200:404});
 }
 if(f.task===6&&path==='/claire/search')return response(f.people.filter((p:any)=>`${p.first_name} ${p.last_name}`==='Person1 Fixture'));
 if([7,11].includes(f.task)&&path.startsWith('/campaigns/')){const c=f.campaigns.find((c:any)=>c.id===path.split('/')[2]);if(c&&path.endsWith('/stats'))return response(c.stats);}
 if(f.task===8&&['/meeting-hub/calendar','/meeting-hub/sessions'].includes(path)){
  let rows=f.meetings.filter((m:any)=>(!url.searchParams.get('from')||m.startsAt>=url.searchParams.get('from')!)&&(!url.searchParams.get('to')||m.startsAt<url.searchParams.get('to')!)&&(!url.searchParams.get('status')||m.status===url.searchParams.get('status')));
  const offset=Number(url.searchParams.get('cursor')||0),limit=Math.min(2,Number(url.searchParams.get('limit')||100));const next=offset+limit<rows.length?String(offset+limit):null;rows=rows.slice(offset,offset+limit);
  return new Response(JSON.stringify({data:rows,nextCursor:next}),{headers:{'Content-Type':'application/json'}});
 }
 if(f.task===12){
  const filter=(c:any)=>f.companyCandidates.filter((o:any)=>(!c.companyNames?.length||c.companyNames.some((n:string)=>o.name.toLowerCase().includes(n.toLowerCase())))&&(!c.industries?.length||c.industries.some((i:string)=>o.industry.toLowerCase()===i.toLowerCase()))&&(!c.locations?.length||c.locations.some((v:string)=>o.country.toLowerCase()===v.toLowerCase()||v.toLowerCase()==='uk'&&o.country==='United Kingdom'))&&(!c.domains?.length||c.domains.includes(o.domain))&&(!c.companySize?.min||o.employees>=c.companySize.min)&&(!c.companySize?.max||o.employees<=c.companySize.max));
  if(path==='/organizations/search')return new Response(JSON.stringify({data:filter(body.criteria||{}).slice(0,body.limit||10).map((o:any)=>({...o,provider:'getleads',providerId:o.domain,employeeRange:String(o.employees),description:`Reported incident_count: ${o.incident_count}`,raw:{incident_count:o.incident_count}})),provider:'getleads',attempts:[{provider:'getleads',status:'fulfilled'}],dropped_filters:[]}),{headers:{'Content-Type':'application/json'}});
  if(path==='/organizations/search/create-list'){
   const rows=filter(body.criteria||{}).slice(0,body.criteria?.limit||100);const saved=rows.map((o:any)=>{let prior=f.organizations.find((x:any)=>x.primary_domain===o.domain);if(!prior){prior={...o,id:uid(f.seq++)};f.organizations.push(prior);f.savedOrganizations.push(prior);}return prior;});
   const list={id:uid(f.seq++),list_name:body.list_name,search_type:'organizations',status:'completed',organization_ids:saved.map((o:any)=>o.id),prospect_ids:[]};f.lists.push(list);return response(list);
  }
  if(/^\/prospect-lists\/[^/]+\/organizations$/.test(path)){
   const list=f.lists.find((l:any)=>l.id===path.split('/')[2]);const rows=f.organizations.filter((o:any)=>list?.organization_ids?.includes(o.id));const size=Number(url.searchParams.get('pageSize')||20),page=Number(url.searchParams.get('page')||1);return new Response(JSON.stringify({data:rows.slice((page-1)*size,page*size),count:rows.length}),{headers:{'Content-Type':'application/json'}});
  }
  if(path==='/claire/data'&&body.operation==='find_companies'){
   const q=body.params||{};const c:any={industries:q.industry?[q.industry]:undefined,domains:q.domain?[q.domain]:undefined,companyNames:q.name?[q.name]:undefined,locations:q.country?[({GB:'United Kingdom',UK:'United Kingdom',FR:'France'} as any)[q.country.toUpperCase()]||q.country]:undefined};
   if(q.q){if(/UK|United Kingdom/i.test(q.q))c.locations=['United Kingdom'];if(/SaaS/i.test(q.q))c.industries=['SaaS'];if(/20.*100/.test(q.q))c.companySize={min:20,max:100};}
   const rows=filter(c),offset=Number(q.cursor||0),limit=q.limit||20;return response({companies:rows.slice(offset,offset+limit),next_cursor:offset+limit<rows.length?String(offset+limit):null});
  }
  if(path==='/icp/default'||path===`/icp/${uid(1200)}`)return response(f.icp);
  if(path==='/icp')return response([f.icp]);
  if(path==='/claire/search')return response({companies:f.companyCandidates,sources:f.companyCandidates.map((o:any)=>o.source)});
  if((path==='/organizations'&&method==='POST')||path==='/organizations/bulk-import'){
   const incoming=path.endsWith('bulk-import')?body.organizations:[body];const saved=incoming.map((o:any)=>({...o,id:uid(f.seq++)}));f.organizations.push(...saved);f.savedOrganizations.push(...saved);return response(path.endsWith('bulk-import')?{imported:saved.length,organizations:saved}:saved[0]);
  }
 }
 return undefined;
}
