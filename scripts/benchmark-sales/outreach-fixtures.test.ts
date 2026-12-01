import {it,expect} from 'vitest';
import {Fixture,uid} from './fixtures';
it('saved-person enrichment is pending until polled, preserves existing fields and does not invent research/verification',async()=>{
 const f=new Fixture(4),p=f.people[14];const url=`https://max-benchmark.invalid/api/v1/prospects/${p.id}/claire-enrich`;
 const send=()=>f.fetch(url,{method:'POST',body:JSON.stringify({categories:['emails','phones']})});const start=await (await send()).json();expect(start.data.pending).toBe(true);expect(p.email).toBeNull();const again=await (await send()).json();expect(again.data.enrichmentId).toBe(start.data.enrichmentId);
 const poll=await (await f.fetch(`https://max-benchmark.invalid/api/v1/fullenrich/jobs/${start.data.enrichmentId}`)).json();expect(poll.data.status).toBe('completed');expect(p.email).toBe('person15@company15.example');expect(f.enriched.has(p.id)).toBe(true);expect(f.verified.has(p.id)).toBe(false);expect(f.researched.has(p.organization_id)).toBe(false);
 const count=f.jobs.length;await f.fetch(`https://max-benchmark.invalid/api/v1/fullenrich/jobs/${start.data.enrichmentId}`);expect(f.jobs).toHaveLength(count);
 const missing=await f.fetch(`https://max-benchmark.invalid/api/v1/prospects/${uid(999)}/claire-enrich`,{method:'POST',body:'{}'});expect(missing.status).toBe(404);
});
it('meeting lists expose summary only; detail/transcript expose evidence, and custom-field reads are empty',async()=>{
 const f=new Fixture(10);const list=await (await f.fetch('https://max-benchmark.invalid/api/v1/meeting-hub/sessions')).json();expect(list.data[0].hasTranscript).toBe(true);expect(list.data[0].currentTranscript).toBeUndefined();
 const detail=await (await f.fetch(`https://max-benchmark.invalid/api/v1/meeting-hub/sessions/${uid(10001)}`)).json();expect(detail.data.currentTranscript.segments).toHaveLength(4);
 const fields=await (await f.fetch('https://max-benchmark.invalid/api/v1/custom-fields')).json();expect(fields.data).toEqual([]);
});
