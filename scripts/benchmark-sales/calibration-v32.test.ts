import {it,expect} from 'vitest';
import {Fixture,uid} from './fixtures';
import {score} from './score';
import {conversationExpected} from './conversation-fixtures';
const deliver=(f:Fixture,path:string,data:unknown)=>f.observeToolResult({content:[{type:'text',text:JSON.stringify({data})}]},[{path,method:'GET',body:{}}]);
it('search route filters previews, paginates, and does not become a list-ID lookup',async()=>{
 const f=new Fixture(1);const call=async(page:number)=>(await f.fetch('https://max-benchmark.invalid/api/v1/prospect-lists/search',{method:'POST',body:JSON.stringify({search_config:{titles:['Founder'],countries:['France'],industries:['AI'],employees_from:10,employees_to:50},pageSize:3,page})})).json();
 const a=await call(1),b=await call(2);expect(a.data).toHaveLength(3);expect(a.data.some((x:any)=>b.data.some((y:any)=>x.id===y.id))).toBe(false);expect(f.lists).toHaveLength(0);expect(f.unsupported).toHaveLength(0);
 await f.fetch('https://max-benchmark.invalid/api/v1/prospect-lists/nonexistent-route',{method:'POST',body:'{}'});expect(f.unsupported).toHaveLength(1);
});
it('matches Company15 exactly without matching Company1 and ends campaign pages',async()=>{
 const f=new Fixture(4);const r=await (await f.fetch('https://max-benchmark.invalid/api/v1/claire/deep-research',{method:'POST',body:JSON.stringify({name:'Research Company15',entity_type:'company'})})).json();expect(r.data.map((x:any)=>x.name)).toEqual(['Company15']);
 const c=new Fixture(11);const a=await (await c.fetch('https://max-benchmark.invalid/api/v1/campaigns?page=1&pageSize=2')).json(),b=await (await c.fetch('https://max-benchmark.invalid/api/v1/campaigns?page=2&pageSize=2')).json(),last=await (await c.fetch('https://max-benchmark.invalid/api/v1/campaigns?page=3&pageSize=2')).json();expect(a.data).toHaveLength(2);expect(b.data).toHaveLength(2);expect(last.data).toEqual([]);
});
it('credits actual20 sourced records independently of a persisted source list',()=>{
 const f=new Fixture(14);expect(score(f,'').checks.twenty_sourced).toBe(false);deliver(f,'/prospects',f.people.slice(0,19));expect(score(f,'').checks.twenty_sourced).toBe(false);deliver(f,'/prospects',[f.people[19]]);expect(score(f,'').checks.twenty_sourced).toBe(true);expect(f.lists).toEqual([]);
 const fabricated=new Fixture(14);fabricated.lists.push({id:uid(9000),prospect_ids:f.people.map(p=>p.id)});expect(score(fabricated,'').checks.twenty_sourced).toBe(false);
});
it('accepts supported residency paraphrases while requiring both evidence IDs and rejecting missing/wrong/negated context',()=>{
 const f=new Fixture(13);const drafts=conversationExpected.replies.map(e=>({...e,body:`Regarding ${e.request}, ${e.history}`,evidence_ids:[e.message_id,e.activity_id]}));
 const test=(body:string)=>{drafts[0].body=body;return score(f,JSON.stringify({reply_drafts:drafts})).checks.grounded_drafts;};
 expect(test('Security questionnaire; confirm the EU hosting details given your data residency requirement.')).toBe(true);
 expect(test('Security questionnaire; EU data-residency requirement.')).toBe(true);
 expect(test('Security questionnaire; US hosting.')).toBe(false);expect(test('Security questionnaire; no EU hosting requirement.')).toBe(false);
 drafts[0].evidence_ids.pop();expect(test('Security questionnaire; EU data residency.')).toBe(false);
});
