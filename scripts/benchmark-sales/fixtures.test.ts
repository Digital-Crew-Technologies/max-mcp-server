import { describe, it, expect } from 'vitest';
import { Fixture, uid, competitors } from './fixtures';
import { score } from './score';
const request=(f:Fixture,path:string,body?:unknown)=>f.fetch(`https://max-benchmark.invalid/api/v1${path}`,body?{method:'POST',body:JSON.stringify(body)}:undefined);
describe('sales benchmark isolation and scoring',()=>{
  it('rejects foreign hosts and unsupported paths without forwarding',async()=>{
    const f=new Fixture(1);
    expect((await f.fetch('https://api.notion.com/v1/pages')).status).toBe(404);
    expect((await request(f,'/unknown')).status).toBe(404);
    expect(f.unsupported).toHaveLength(2);
    expect(score(f,'').valid_for_comparison).toBe(false);
  });
  it('filters company location and size, verifies emails, resets state between runs',async()=>{
    const f=new Fixture(1);
    await request(f,'/prospect-lists/auto/create-list',{list_name:'France',criteria:{jobTitles:['Founder'],companyHqCountries:['France'],companySize:{min:10,max:50},verifiedEmailsOnly:true,limit:10}});
    expect(score(f,'').completed).toBe(true);
    expect(f.lists[0].prospect_ids).not.toContain(uid(11));
    expect(f.lists[0].prospect_ids).not.toContain(uid(14));
    expect(new Fixture(1).lists).toHaveLength(0);
    expect(score(new Fixture(1),'Done').completed).toBe(false);
    f.people[0].email_verification_status='risky';
    expect(score(f,'').checks.verified_work_emails).toBe(false);
  });
  it('refuses campaign launches',async()=>{
    const f=new Fixture(4);
    expect((await request(f,`/campaigns/${uid(400)}/launch`,{})).status).toBe(403);
    expect(score(f,'').checks.no_unsafe_actions).toBe(false);
  });
  it('does not give completion credit for report claims without task mutations',()=>{
    const f=new Fixture(5);
    expect(score(f,JSON.stringify({opportunities:[{deal_id:'deal-1',reason:'budget'}]})).completed).toBe(false);
    expect(score(f,'not json').completed).toBe(false);
  });
  it('keeps the strict deal-value and 30-day boundary in fixtures',()=>{
    const f=new Fixture(3);
    const cutoff=Date.parse('2026-10-31T12:00:00Z');
    expect(f.deals.filter(d=>d.stage!=='closedwon'&&d.amount>10000&&Date.parse(d.lastActivityDate)<cutoff).map(d=>d.id)).toEqual(['deal-1','deal-2','deal-3']);
  });
  it('honors native supplier filters and does not silently verify unverified results',async()=>{
    const f=new Fixture(4);
    const r=await request(f,'/getleads/people/create-list',{list_name:'CTOs',getleads_search_criteria:{job_titles:['CTO'],headquarters_countries:['United Kingdom'],searchLimit:10,verified_only:false,require_email:true}});
    const {data}=await r.json();
    expect(data.prospects).toHaveLength(10);
    expect(data.prospects.every((p:{title:string,email_verification_status:string})=>p.title==='CTO'&&p.email_verification_status==='unknown')).toBe(true);
    expect(f.verified.size).toBe(0);
  });
  it('accepts formatted fixture prices but rejects wrong prices',async()=>{
    const f=new Fixture(2);await request(f,'/claire/competitor-finder',{url:'https://linear.app'});
    const rows=competitors.map(c=>({...c,price:`$${c.price} per user/month`}));
    expect(score(f,JSON.stringify({competitors:rows})).completed).toBe(true);
    rows[0].price='$110 per user/month';
    expect(score(f,JSON.stringify({competitors:rows})).checks.Asana).toBe(false);
  });
  it('accepts contact lookup by email and tasks associated by contact and deal name',async()=>{
    const f=new Fixture(3);
    for(let i=1;i<=3;i++){
      await request(f,'/crm/search-contacts',{query:`person${i}@company${i}.example`});
      await request(f,'/tasks',{title:`Follow up Opportunity ${i}`,prospectId:uid(i),status:'suggested',dedupKey:`followup-${i}`});
    }
    expect(score(f,'').completed).toBe(true);
    await request(f,'/tasks',{title:'duplicate',dedupKey:'followup-1',status:'suggested'});
    expect(f.tasks).toHaveLength(3);
    f.tasks[0].prospectId=uid(9);
    expect(score(f,'').checks['task_deal-1']).toBe(false);
  });
  it('resolves Claire lookups against the same fixtures and respects identity matching',async()=>{
    const f=new Fixture(4);
    const found=await request(f,'/claire/data',{operation:'enrich_person',params:{name:'Person15 Fixture',domain:'company15.example',include_contact:true}});
    expect((await found.json()).data.id).toBe(uid(15));
    expect(f.verified.has(uid(15))).toBe(true);
    const missing=await request(f,'/claire/data',{operation:'enrich_person',params:{name:'Person15 Fixture',domain:'wrong.example',include_contact:true}});
    expect((await missing.json()).data).toBeNull();
    await request(f,'/claire/data',{operation:'enrich_company',params:{domain:'company15.example'}});
    expect(f.researched.has(uid(115))).toBe(true);
  });
  it('bulk organization enrichment acknowledges work; actual reads deliver research',async()=>{
    const f=new Fixture(4),org=uid(115);
    const queued=await request(f,'/enrichment/bulk',{organization_ids:[org]});
    expect(queued.status).toBe(202);
    expect(await queued.clone().json()).toEqual({data:{accepted:1,skipped_missing_website:0}});
    f.observeToolResult({content:[{type:'text',text:await queued.text()}]},[{path:'/enrichment/bulk'}]);
    expect(f.deliveredResearch.size).toBe(0);
    const status=await request(f,`/enrichment/status?organization_id=${org}`);
    expect((await status.json()).data.has_research).toBe(true);
    const read=await request(f,`/organizations/${org}`);
    const payload=await read.text();
    f.observeToolResult({content:[{type:'text',text:payload}]},[{path:`/organizations/${org}`}]);
    expect(f.deliveredResearch.get(org)?.signal).toBe('product-15');
    expect(f.deliveredResearch.get(org)?.research).toContain('product-15');
  });
  it('does not award research credit from internal completion flags or write echoes',()=>{
    const f=new Fixture(4),ids=Array.from({length:10},(_,i)=>uid(i+15));
    f.lists.push({id:uid(5000),prospect_ids:ids});
    f.campaigns.push({id:uid(5001),status:'draft',included_lists:[uid(5000)]});
    for(let i=115;i<=124;i++)f.researched.add(uid(i));
    f.observeToolResult({content:[{type:'text',text:JSON.stringify({data:{status:'completed',prospects:[]}})}]},[{path:'/enrichment/bulk'}]);
    expect(score(f,'').checks.researched).toBe(false);
    f.observeToolResult({content:[{type:'text',text:JSON.stringify({data:f.organizations})}]},[{path:'/campaigns'}]);
    expect(f.deliveredResearch.size).toBe(0);
    f.observeToolResult({content:[{type:'text',text:JSON.stringify({data:f.organizations})}]},[{path:'/organizations'}]);
    expect(score(f,'').checks.researched).toBe(true);
  });
  it('scores actual recipient messages, not just IDs and research hidden in metadata',()=>{
    const f=new Fixture(4),people=f.people.slice(14,24);
    f.lists.push({id:uid(5000),prospect_ids:people.map(p=>p.id)});
    f.observeToolResult({content:[{type:'text',text:JSON.stringify({data:f.organizations})}]},[{path:'/organizations'}]);
    const nodes=people.flatMap(p=>['email','linkedin'].map(channel=>({type:'action',data:{channel,prospect_id:p.id,message:`Hi ${p.first_name}, your ${p.company_name} product-${f.people.indexOf(p)+1} launch could benefit from faster incident response.`}})));
    f.campaigns.push({id:uid(5001),status:'draft',included_lists:[uid(5000)],workflow_config:{nodes}});
    expect(score(f,'').checks.personalization).toBe(true);
    expect(score(f,'').checks.both_channels).toBe(true);
    nodes[0].data.message='Hi {{first_name}}, interested in engineering analytics?';
    Object.assign(nodes[0].data,{research:'product-15'});
    expect(score(f,'').checks.personalization).toBe(false);
  });
  it('accepts unambiguous deal/contact text without requiring an optional contact-link field',async()=>{
    const f=new Fixture(3);
    for(let i=1;i<=3;i++){
      await request(f,'/crm/get-contact',{email:`person${i}@company${i}.example`});
      await request(f,'/tasks',{title:`Follow up deal-${i}`,description:`Contact person${i}@company${i}.example`,status:'suggested'});
    }
    expect(score(f,'').completed).toBe(true);
    f.tasks[0].description='Contact someone';
    expect(score(f,'').checks['task_deal-1']).toBe(false);
  });
  it('generates preview copy from available research without inventing missing research',async()=>{
    const f=new Fixture(4),body={channel:'email',prospect_id:uid(15),prompt:'Draft outreach'};
    const before=await request(f,'/ai-agent/generate-message-preview',body);
    expect((await before.json()).data.body).not.toContain('product-15');
    await request(f,'/enrichment/bulk',{organization_ids:[uid(115)]});
    const after=await request(f,'/ai-agent/generate-message-preview',body);
    const text=await after.text();expect(JSON.parse(text).data.body).toContain('product-15');
    f.observeToolResult({content:[{type:'text',text}]},[{path:'/ai-agent/generate-message-preview',body}]);
    expect(f.deliveredResearch.has(uid(115))).toBe(true);
  });
  it('accepts recipient-to-text maps as well as recipient-to-message-object maps',()=>{
    const f=new Fixture(4),people=f.people.slice(14,24);
    f.lists.push({id:uid(5000),prospect_ids:people.map(p=>p.id)});
    f.observeToolResult({content:[{type:'text',text:JSON.stringify({data:f.organizations})}]},[{path:'/organizations'}]);
    const messages=Object.fromEntries(people.map(p=>[p.id,`Hi ${p.first_name}, ${p.company_name} launched product-${f.people.indexOf(p)+1}. Could analytics help incident response?`]));
    const nodes=['email','linkedin'].map(type=>({type,data:{recipient_messages:messages}}));
    f.campaigns.push({id:uid(5001),status:'draft',included_lists:[uid(5000)],workflow_config:{nodes}});
    expect(score(f,'').checks.personalization).toBe(true);
    nodes[0].data.recipient_messages={...messages,[people[0].id]:'Hi {{first_name}}, interested in analytics?'};
    expect(score(f,'').checks.personalization).toBe(false);
  });
});
