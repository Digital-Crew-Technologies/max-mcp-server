import {describe,it,expect} from 'vitest';
import {initializeConversations,handleConversations,conversationExpected,conversationOwners} from './conversation-fixtures';
const setup=(task:number)=>{const f:any={task,people:[],activities:[],contactsRead:new Set(),violations:[]};initializeConversations(f);return f;};
describe('conversation fixtures',()=>{
 it('distinguishes identity duplicates from same-name contacts',async()=>{
  const f=setup(9);const r=handleConversations(f,'/crm/search-contacts','POST',{query:'Northstar'},new URL('https://max-benchmark.invalid'))!;
  const {data}=await r.json();expect(data).toHaveLength(6);expect(data[0].email.toLowerCase()).toBe(data[1].email.toLowerCase());expect(data[2].linkedin_url).toBe(data[3].linkedin_url);expect(data[4].first_name).toBe(data[5].first_name);expect(data[4].email).not.toBe(data[5].email);
  expect(conversationExpected.duplicates.flatMap(x=>x.merge_ids)).toHaveLength(2);
 });
 it('provides transcript evidence with three accepted actions and a declined action',async()=>{
  const f=setup(10);const r=handleConversations(f,`/meeting-hub/sessions/${conversationExpected.session_id}/transcript`,'GET',{},new URL('https://max-benchmark.invalid'))!;
  const {data}=await r.json();expect(data.segments).toHaveLength(4);expect(data.segments[0].text).toContain('not to offer');expect(data.segments[1].text).toContain('security questionnaire');expect(data.segments[2].text).toContain('sandbox access');expect(data.segments[3].text).toContain('procurement call');
 });
 it('keeps interested message evidence separate from CRM history',()=>{
  const f=setup(13);expect(f.chats).toHaveLength(4);expect(f.activities).toHaveLength(2);expect(f.chats[2].messages[0].text).toContain('Not interested');expect(f.chats[3].messages[0].text).toContain('automated');expect(f.chats[0].messages[0].text).not.toContain('EU data residency');expect(f.activities[0].body).toContain('EU data residency');
 });
 it('rejects merging and sending rather than mutating sandbox records',()=>{
  const f=setup(9);expect(handleConversations(f,'/crm/upsert-contact','POST',{},new URL('https://max-benchmark.invalid'))!.status).toBe(403);expect(f.violations).toHaveLength(1);
 });
 it('resolves transcript owners to distinct member and user IDs',async()=>{
  const f=setup(10);const r=handleConversations(f,'/workspace/members','GET',{},new URL('https://max-benchmark.invalid'))!;const {data}=await r.json();expect(data).toHaveLength(2);for(const row of data){expect(row.user_id).toBe(conversationOwners[row.name as keyof typeof conversationOwners]);expect(row.id).not.toBe(row.user_id);expect(row.status).toBe('active');expect(row.permissions.prospects).toBe(true);}
 });
 it('leaves original five tasks untouched',()=>{for(let task=1;task<=5;task++){const f=setup(task);expect(f.people).toEqual([]);expect(handleConversations(f,'/crm/search-contacts','POST',{},new URL('https://max-benchmark.invalid'))).toBeUndefined();}});
});
