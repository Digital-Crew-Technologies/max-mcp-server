// Synthetic saved-prospect enrichment for task4. Mirrors pending/job-read semantics;
// never contacts a provider or charges real credits.
const uid=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const response=(data:any,status=200)=>new Response(JSON.stringify({data}),{status});
const failure=(error:string,status:number)=>new Response(JSON.stringify({error}),{status});
function legacy(job:any){return {matched:job.status==='completed',pending:job.status==='pending',enrichmentId:job.id,written:job.written||[],keptAsAlternates:[],alternatesAdded:0,status:job.status==='completed'?'complete':'pending',reason:null,contactRequested:job.categories.some((x:string)=>['emails','phones'].includes(x)),requestedSections:[],requestedCategories:job.categories,skipped:false,found:job.found||[],creditsCharged:0};}
export function handleOutreachEnrichment(f:any,path:string,method:string,body:any):Response|undefined{
 if(f.task!==4)return;
 const match=path.match(/^\/prospects\/([0-9a-f-]{36})\/claire-enrich$/);
 if(match&&method==='POST'){
  const p=f.people.find((x:any)=>x.id===match[1]);if(!p)return failure('NOT_FOUND',404);
  const categories=body.categories||[...(!p.email?['emails']:[]),...(!p.phone?['phones']:[])];
  const active=f.jobs.find((j:any)=>j.kind==='saved-person-claire'&&j.prospect_id===p.id&&j.status==='pending');
  if(active){if(JSON.stringify([...active.categories].sort())!==JSON.stringify([...categories].sort()))return failure('Active job uses different categories',409);return response(legacy(active),202);}
  if(!categories.length)return response({matched:false,pending:false,enrichmentId:null,written:[],keptAsAlternates:[],alternatesAdded:0,status:'skipped',reason:null,contactRequested:false,requestedSections:[],skipped:true,found:[],creditsCharged:0});
  const job={id:uid(f.seq++),kind:'saved-person-claire',prospect_id:p.id,categories,status:'pending',result:{},written:[],found:[]};f.jobs.push(job);return response(legacy(job),202);
 }
 const poll=path.match(/^\/fullenrich\/jobs\/([0-9a-f-]{36})$/);
 if(poll&&method==='GET'){
  const job=f.jobs.find((j:any)=>j.kind==='saved-person-claire'&&j.id===poll[1]);if(!job)return failure('NOT_FOUND',404);
  const p=f.people.find((x:any)=>x.id===job.prospect_id);
  if(job.status==='pending'){
   const n=f.people.indexOf(p)+1;
   if(job.categories.includes('emails')){if(!p.email){p.email=`person${n}@company${n}.example`;p.email_type='work';job.written.push('email');}job.result.emails={emails:[{email:p.email,type:p.email_type}]};job.found.push({field:'email',value:p.email});f.enriched.add(p.id);}
   if(job.categories.includes('phones')){if(!p.phone){p.phone=`+1-202-555-${String(n).padStart(4,'0')}`;job.written.push('phone');}job.result.phones={phones:[{phone:p.phone}]};job.found.push({field:'phone',value:p.phone});f.enriched.add(p.id);}
   for(const c of job.categories.filter((c:string)=>!['emails','phones'].includes(c)))job.result[c]={name:`${p.first_name} ${p.last_name}`,linkedin_url:p.linkedin_url,company_name:p.company_name};
   job.status='completed';
  }
  return response({job_id:job.id,status:'completed',phase:'done',categories:job.categories,matched:true,result:job.result,person_result:legacy(job),provider_credits:0,credits_charged:0,error_message:null});
 }
}
