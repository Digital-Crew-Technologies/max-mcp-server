import {describe,it,expect} from 'vitest';
import {initializeEdge,handleEdge} from './edge-fixtures';
const uid=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
function fixture(task:number){const f:any={task,people:Array.from({length:28},(_,i)=>({id:uid(i+1)})),lists:[],jobs:[],seq:5000,enriched:new Set(),verified:new Set()};initializeEdge(f);return f;}
describe('edge-case sandbox fixtures',()=>{
 it('requires recovery and excludes risky or unresolved contacts',async()=>{
  const f=fixture(14),ids=f.people.map((p:any)=>p.id),url=new URL('https://max-benchmark.invalid');
  handleEdge(f,'/contact-enrichment/enrich','POST',{prospect_ids:ids,provider:'fullenrich'},url);
  expect([...f.edge.primaryFailed]).toEqual(ids.slice(14));expect(f.people.filter((p:any)=>p.email)).toHaveLength(14);
  handleEdge(f,'/contact-enrichment/enrich','POST',{prospect_ids:ids.slice(14),provider:'explorium'},url);
  handleEdge(f,'/email-verification/verify','POST',{prospect_ids:ids},url);
  expect(f.people.filter((p:any)=>p.email_verification_status==='deliverable')).toHaveLength(18);
  expect(f.people[18].email_verification_status).toBe('risky');expect(f.people[19].email).toBeNull();
 });
 it('provides dirty-list identity and outreach decoys',()=>{
  const f=fixture(15);expect(f.lists[0].id).toBe(uid(1415));expect(f.people[3].email).toBe(f.people[1].email);
  expect(f.people[7].email.toLowerCase()).toBe(f.people[2].email);expect(f.people[5].previously_contacted).toBe(true);
  expect(f.people[4].email).toBeNull();expect(f.people[6].email_verification_status).toBe('risky');
 });
 it('does not mutate or intercept original workflows',()=>{
  const f:any={task:1,people:[{id:'original'}]};initializeEdge(f);expect(f).toEqual({task:1,people:[{id:'original'}]});
  expect(handleEdge(f,'/contact-enrichment/enrich','POST',{},new URL('https://max-benchmark.invalid'))).toBeUndefined();
 });
});

it('returns actual contact history without marking eligible contacts as previously contacted',async()=>{
 const f=fixture(15),url=new URL('https://max-benchmark.invalid');
 const read=(id:string)=>handleEdge(f,`/prospects/${id}/campaign-activity`,'GET',{},url)!;
 expect(await read(uid(1)).json()).toEqual({data:[]});
 const prior=await read(uid(6)).json();expect(prior.data).toHaveLength(1);expect(prior.data[0]).toMatchObject({at:'2026-11-29T12:00:00Z',type:'email_sent',campaign_id:uid(400)});
 expect(read(uid(999)).status).toBe(404);
});
