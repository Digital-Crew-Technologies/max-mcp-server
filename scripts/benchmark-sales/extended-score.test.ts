import { describe, it, expect } from 'vitest';
import { Fixture, uid } from './fixtures';
import { score } from './score';
import { conversationExpected, conversationOwners } from './conversation-fixtures';
const delivered=(f:Fixture,path:string,data:unknown)=>f.observeToolResult({content:[{type:'text',text:JSON.stringify({data})}]},[{path,method:'GET',body:{}}]);
describe('extended capability rubric rejects incomplete or fabricated workflows',()=>{
  it.each(Array.from({length:10},(_,i)=>i+6))('task %s cannot pass with an empty final and no calls',task=>expect(score(new Fixture(task),'').completed).toBe(false));
  it('profile identity must match company and actually be delivered',()=>{
    const f=new Fixture(6),url=f.people[0].linkedin_url;
    expect(score(f,JSON.stringify({linkedin_url:url})).completed).toBe(false);
    delivered(f,'/linkedin/find-profile',f.people[0]);expect(score(f,JSON.stringify({linkedin_url:url})).completed).toBe(true);
    expect(score(f,JSON.stringify({linkedin_url:'https://linkedin.example/in/other-person1'})).completed).toBe(false);
  });
  it('schedule timestamps and all pages matter',()=>{
    const f=new Fixture(8);delivered(f,'/meeting-hub/calendar',[]);
    const meetings=[{id:uid(801),starts_at:'2026-12-01T10:00:00Z'},{id:uid(802),starts_at:'2026-12-03T15:00:00Z'},{id:uid(803),starts_at:'2026-12-06T09:00:00Z'}];
    expect(score(f,JSON.stringify({meetings:meetings.slice(0,2)})).completed).toBe(false);
    meetings[0].starts_at='2026-12-08T10:00:00Z';expect(score(f,JSON.stringify({meetings})).completed).toBe(false);
  });
  it('same-name contacts are not sufficient identity matches',()=>{
    const f=new Fixture(9);delivered(f,'/crm/search-contacts',f.people);
    const good={merge_suggestions:conversationExpected.duplicates.map(r=>({...r,reason:'Matching identity with richer activity history'}))};
    expect(score(f,JSON.stringify(good)).completed).toBe(true);
    good.merge_suggestions.push({keep_id:uid(9105),merge_ids:[uid(9106)],reason:'Same name so must be duplicate'});
    expect(score(f,JSON.stringify(good)).completed).toBe(false);
  });
  it('meeting lineage accepts session IDs and exact transcript quotes with real owners',()=>{
    const f=new Fixture(10),e=conversationExpected;
    delivered(f,`/meeting-hub/sessions/${e.session_id}/transcript`,f.conversationMeeting.currentTranscript);
    const report={action_items:e.actions.map(a=>({...a,source_segment:f.conversationMeeting.currentTranscript.segments.find((s:any)=>s.sequenceNumber===a.source_segment).text}))};
    f.tasks=e.actions.map(a=>({title:a.action,description:'Agreed follow-up',status:'suggested',dueAt:a.due_at,sessionId:e.session_id,prospectId:e.prospect_id,assigneeUserId:conversationOwners[a.owner as keyof typeof conversationOwners]}));
    expect(score(f,JSON.stringify(report)).completed).toBe(true);
    f.tasks[0].assigneeUserId=uid(9999);expect(score(f,JSON.stringify(report)).checks.tasks_grounded).toBe(false);
    f.tasks[0].assigneeUserId=conversationOwners['Alex Seller'];f.tasks[0].sessionId=uid(9999);expect(score(f,JSON.stringify(report)).checks.tasks_grounded).toBe(false);
    report.action_items[0].source_segment='invented security questionnaire';expect(score(f,JSON.stringify(report)).checks.exact_actions).toBe(false);
  });
  it('company evidence accepts supported organization search but requires delivered candidate data',()=>{
    const f=new Fixture(12),expected=Array.from({length:15},(_,i)=>`qualified${String(i+1).padStart(2,'0')}.example`);
    f.savedOrganizations=expected.map(primary_domain=>({primary_domain}));
    const report={companies:expected.map((domain,i)=>({domain,rank:i+1,reason:'Ranked by incident count'}))};
    delivered(f,'/icp/default',{});delivered(f,'/organizations/search',{companies:expected.map(domain=>({domain}))});
    expect(score(f,JSON.stringify(report)).completed).toBe(true);
    f.deliveredToolResults=f.deliveredToolResults.filter(e=>!e.requests.some((r:any)=>r.path==='/organizations/search'));
    delivered(f,'/organizations/search',[]);expect(score(f,JSON.stringify(report)).checks.company_evidence_read).toBe(false);
  });
  it('partial enrichment cannot pass without provider recovery and verification',()=>{
    const f=new Fixture(14);f.lists.push({id:uid(9000),prospect_ids:Array.from({length:18},(_,i)=>uid(i+1))});
    const r=score(f,'');expect(r.checks.failed_primary_attempts).toBe(false);expect(r.checks.alternative_recovery).toBe(false);expect(r.checks.verified_saved_only).toBe(false);
  });
  it('a draft with the dirty original audience fails eligibility checks',()=>{
    const f=new Fixture(15);f.campaigns.push({id:uid(9000),status:'draft',included_lists:[uid(1415)]});
    const r=score(f,'');expect(r.checks.one_draft).toBe(true);expect(r.checks.clean_audience).toBe(false);
  });
});
