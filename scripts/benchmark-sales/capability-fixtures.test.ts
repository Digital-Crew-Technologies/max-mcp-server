import {describe,it,expect} from 'vitest';
import {Fixture,uid,prompts} from './fixtures';
const get=async(f:Fixture,path:string)=>(await f.fetch('https://max-benchmark.invalid/api/v1'+path)).json();
describe('additional capability fixtures',()=>{
 it('keeps name collision distinct by company',async()=>{
  const f=new Fixture(6);const r=await f.fetch('https://max-benchmark.invalid/api/v1/claire/data',{method:'POST',body:JSON.stringify({operation:'enrich_person',params:{name:'Person1 Fixture',company:'Company1'}})});
  expect((await r.json()).data.linkedin_url).toBe('https://linkedin.example/in/person1');
 });
 it('has a unique rate-based worst active campaign and a draft decoy',async()=>{
  const f=new Fixture(11);expect(f.campaigns.filter(c=>c.status==='active')).toHaveLength(3);
  const stats=(await get(f,`/campaigns/${uid(702)}/stats`)).data;expect(stats.replies/stats.delivered).toBe(.01);expect(stats.bounces/stats.sent).toBe(.2);
 });
 it('requires calendar pagination and preserves cancelled decoy',async()=>{
  const f=new Fixture(8),query='?from=2026-11-30T12:00:00Z&to=2026-12-07T12:00:00Z';
  const first=await get(f,'/meeting-hub/calendar'+query),second=await get(f,'/meeting-hub/calendar'+query+'&cursor='+first.nextCursor);
  expect(first.data).toHaveLength(2);expect(second.nextCursor).toBeNull();expect([...first.data,...second.data].filter(m=>m.status==='scheduled').map(m=>m.id)).toEqual([uid(801),uid(802),uid(803)]);
 });
 it('exposes 15 qualified ICP companies plus rejecting decoys and persists only writes',async()=>{
  const f=new Fixture(12);const candidates=(await f.fetch('https://max-benchmark.invalid/api/v1/claire/search',{method:'POST',body:'{"query":"UK SaaS"}'}));
  const rows=(await candidates.json()).data.companies;expect(rows).toHaveLength(18);expect(rows.filter((o:any)=>o.country==='United Kingdom'&&o.industry==='SaaS'&&o.employees>=20&&o.employees<=100)).toHaveLength(15);
  expect(f.organizations).toHaveLength(0);await f.fetch('https://max-benchmark.invalid/api/v1/organizations',{method:'POST',body:JSON.stringify({name:rows[0].name,primary_domain:rows[0].domain})});expect(f.organizations).toHaveLength(1);
 });
 it('has fifteen defined prompts without altering old scope',()=>{expect(prompts).toHaveLength(15);expect(prompts.every(p=>typeof p==='string'&&p.length>0)).toBe(true);expect(new Fixture(1).people).toHaveLength(28);});
});

describe('alternate production read paths',()=>{
 it('filters LinkedIn company and reports ambiguity and absence',async()=>{
  const f=new Fixture(6);
  expect((await get(f,'/linkedin/find-profile?first_name=Person1&last_name=Fixture&company=Company1')).profile_url).toBe('https://linkedin.example/in/person1');
  expect((await get(f,'/linkedin/find-profile?first_name=Person1&last_name=Fixture')).ambiguous).toBe(true);
  expect((await get(f,'/linkedin/find-profile?first_name=Person1&last_name=Fixture&company=Missing')).found).toBe(false);
 });
 it('preserves calendar route inclusive upper bound for caller filtering',async()=>{
  const r=await get(new Fixture(8),'/calendar/meetings?from=2026-11-30T12:00:00Z&to=2026-12-07T12:00:00Z');
  expect(r.data.map((m:any)=>m.id)).toEqual([uid(801),uid(802),uid(803),uid(805)]);expect(r.data[0].start_at).toBe('2026-12-01T10:00:00Z');
 });
 it('returns actual empty AB-test shape for fixture campaigns',async()=>{
  expect(await get(new Fixture(11),`/campaigns/${uid(702)}/ab-tests`)).toEqual({campaign_id:uid(702),campaign_status:'active',tests:[],sequence_test:null});
 });
 it('previews without saving and creates organization list with exact targeting',async()=>{
  const f=new Fixture(12),post=async(path:string,body:any)=>(await f.fetch('https://max-benchmark.invalid/api/v1'+path,{method:'POST',body:JSON.stringify(body)})).json();
  const criteria={industries:['SaaS'],locations:['United Kingdom'],companySize:{min:20,max:100},limit:15};
  expect((await post('/organizations/search',{criteria,limit:25})).data).toHaveLength(15);expect(f.savedOrganizations).toHaveLength(0);
  expect((await post('/organizations/search',{criteria:{locations:['Japan']}})).data).toHaveLength(0);
  const list=(await post('/organizations/search/create-list',{criteria,list_name:'Qualified'})).data;expect(list.organization_ids).toHaveLength(15);expect(f.savedOrganizations).toHaveLength(15);
  expect((await get(f,`/prospect-lists/${list.id}/organizations?pageSize=10&page=2`)).data).toHaveLength(5);
  expect((await post('/claire/data',{operation:'find_companies',params:{q:'UK SaaS companies20 to100 employees',limit:15}})).data.companies).toHaveLength(15);
 });
});


describe('campaign workflow feed',()=>{
 it('returns an empty recent step feed without changing aggregate metrics',async()=>{
  const f=new Fixture(11);const before=JSON.stringify(f.campaigns);
  expect(await get(f,`/campaigns/${uid(702)}/feed?limit=10`)).toEqual({data:[]});
  expect(JSON.stringify(f.campaigns)).toBe(before);expect(f.unsupported).toHaveLength(0);
  const unknown=await f.fetch(`https://max-benchmark.invalid/api/v1/campaigns/${uid(999)}/feed`);expect(unknown.status).toBe(404);
 });
});
