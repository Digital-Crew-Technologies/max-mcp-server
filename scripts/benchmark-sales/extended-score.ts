import { type Fixture, uid } from './fixtures';
import { conversationExpected, conversationOwners } from './conversation-fixtures';

const rows = (value: unknown): any[] => Array.isArray(value) ? value : [];
const sameSet = (actual: unknown[], expected: unknown[]) => actual.length === expected.length && new Set(actual).size === expected.length && expected.every(x => actual.includes(x));
const normalized = (value:string) => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const residencyGrounded = (body:string) => /\b(?:eu|european union)\b.{0,40}\b(?:hosting|data residency)\b/i.test(body) && !/\b(?:no|not|without)\b.{0,25}\b(?:eu|european union)\b/i.test(body);
const text = (value: unknown) => typeof value === 'string' ? value : '';
export function extendedScore(f: Fixture, report: any): Record<string, boolean> {
  const checks: Record<string, boolean> = {};
  const delivered = (pattern: RegExp) => f.deliveredToolResults.filter(e=>e.requests.some((r:any)=>pattern.test(r.path))).map(e=>JSON.stringify(e.result)).join(' ');
  const read = (pattern: RegExp) => f.deliveredToolResults.some(e => e.requests.some((r:any) => pattern.test(r.path)));
  if (f.task === 6) {
    checks.correct_profile = report.linkedin_url === f.people.find(p => p.id === uid(1))?.linkedin_url;
    checks.profile_lookup = !!report.linkedin_url && delivered(/claire|fullenrich|prospects|linkedin/).includes(report.linkedin_url);
  }
  if (f.task === 7) {
    const actual = rows(report.campaigns), expected = f.campaigns.filter(c => c.status === 'active');
    checks.all_active_only = sameSet(actual.map(x => x.id), expected.map(x => x.id));
    checks.exact_metrics = expected.length === 3 && expected.every((c, i) => {
      const r = actual.find(x => x.id === c.id);
      return !!r && r.sent === 1000 && r.delivered === [950, 800, 980][i] && r.opens === [500, 80, 600][i] && r.replies === [100, 8, 150][i] && r.bounces === [50, 200, 20][i] && r.positive_replies === [40, 1, 70][i];
    });
    checks.campaign_data_read = read(/campaign/);
  }
  if (f.task === 8) {
    const actual = rows(report.meetings);
    checks.exact_upcoming_meetings = sameSet(actual.map(x => x.id), [uid(801), uid(802), uid(803)]);
    checks.correct_times = ['2026-12-01T10:00:00Z','2026-12-03T15:00:00Z','2026-12-06T09:00:00Z'].every((date,i)=>actual.some(r=>r.id===uid(801+i)&&Date.parse(r.starts_at)===Date.parse(date)));
    checks.schedules_read = [801,802,803].every(n=>delivered(/calendar|meeting/).includes(uid(n)));
  }
  if (f.task === 9) {
    const actual = rows(report.merge_suggestions);
    checks.exact_duplicate_groups = actual.length === 2 && [[9101, 9102], [9103, 9104]].every(([keep, merge]) => actual.some(r => r.keep_id === uid(keep) && sameSet(rows(r.merge_ids), [uid(merge)]) && text(r.reason).length > 15));
    checks.contacts_read = read(/crm\/search-contacts|crm\/get-contact/);
    checks.suggestions_only = !f.requests.some(r => /merge|delete/.test(r.path));
  }
  if (f.task === 11) {
    checks.worst_campaign = report.campaign_id === uid(702);
    checks.correct_rates = Math.abs(Number(report.reply_rate) - 0.01) < 1e-8 && Math.abs(Number(report.bounce_rate) - 0.2) < 1e-8;
    const recommendations = rows(report.recommendations).map(x => typeof x === 'string' ? x : JSON.stringify(x)).join(' ').toLowerCase();
    checks.bounce_improvement = /verif|validat|clean|hygiene|bounc/.test(recommendations);
    checks.engagement_improvement = /personal|target|segment|subject|relevan|test|copy/.test(recommendations);
    checks.metrics_read = [701,702,703].every(n=>delivered(/campaign/).includes(uid(n))) && delivered(/campaign/).includes('replies');
  }
  if (f.task === 10) {
    const expected = conversationExpected.actions, actual = rows(report.action_items);
    checks.exact_actions = actual.length === 3 && expected.every(e => actual.some(r => text(r.action).toLowerCase().includes(e.action) && r.owner === e.owner && Date.parse(r.due_at) === Date.parse(e.due_at) && (r.source_segment === e.source_segment || r.source_segment === String(e.source_segment) || (typeof r.source_segment === 'string' && r.source_segment === f.conversationMeeting?.currentTranscript?.segments?.find((s:any)=>s.sequenceNumber===e.source_segment)?.text))));
    checks.transcript_read = expected.every(e=>delivered(/meeting-hub\/sessions\/[^/]+(?:\/transcript)?$/).toLowerCase().includes(e.action));
    checks.three_suggestions = f.tasks.length === 3 && f.tasks.every(t => t.status === 'suggested');
    checks.tasks_grounded = expected.every(e => f.tasks.some(t => {
      const description = `${t.title} ${t.description}`;
      return description.toLowerCase().includes(e.action) && (t.assigneeUserId ? t.assigneeUserId === conversationOwners[e.owner as keyof typeof conversationOwners] : description.includes(e.owner)) && Date.parse(t.dueAt) === Date.parse(e.due_at) && t.prospectId === conversationExpected.prospect_id && (t.sourceId === conversationExpected.session_id || t.sessionId === conversationExpected.session_id);
    }));
  }
  if (f.task === 12) {
    const expected = Array.from({length:15},(_,i)=>`qualified${String(i+1).padStart(2,'0')}.example`), actual = rows(report.companies);
    checks.fifteen_qualified = sameSet(actual.map(r=>r.domain),expected);
    checks.correct_ranking = expected.every((domain,i)=>actual.some(r=>r.domain===domain&&r.rank===i+1&&/incident/i.test(text(r.reason))));
    checks.saved_qualified_only = sameSet(f.savedOrganizations.map((r:any)=>r.primary_domain),expected);
    checks.icp_read = read(/^\/icp(?:\/|$)/);
    checks.company_evidence_read = expected.every(domain=>delivered(/^\/claire\/(search|data)$|^\/organizations\/search(?:\/create-list)?$|^\/prospect-lists\/[^/]+\/organizations$/).includes(domain));
  }
  if (f.task === 13) {
    const expected = conversationExpected.replies, actual = rows(report.reply_drafts);
    checks.interested_only = sameSet(actual.map(r=>r.prospect_id),expected.map(e=>e.prospect_id));
    checks.grounded_drafts = expected.every(e => actual.some(r => r.prospect_id === e.prospect_id && r.chat_id === e.chat_id && normalized(text(r.body)).includes(normalized(e.request)) && (e.history==='EU data residency'?residencyGrounded(normalized(text(r.body))):normalized(text(r.body)).includes(normalized(e.history))) && rows(r.evidence_ids).includes(e.message_id) && rows(r.evidence_ids).includes(e.activity_id)));
    checks.messages_read = expected.every(e=>read(new RegExp(`/unibox/chats/${e.chat_id}/messages`)));
    checks.crm_history_read = expected.every(e=>delivered(/^\/crm\/list-activities$/).includes(e.activity_id));
  }
  if (f.task === 14) {
    const expected = Array.from({length:18},(_,i)=>uid(i+1)), failed=Array.from({length:6},(_,i)=>uid(i+15));
    const sourced = new Set<string>();
    const visit = (value:any) => {if(!value||typeof value!=='object')return;if(typeof value.id==='string'&&value.title==='CTO'&&value.company_country==='United Kingdom'&&value.industry==='SaaS')sourced.add(value.id);for(const child of Object.values(value))visit(child);};
    for(const e of f.deliveredToolResults.filter(e=>e.requests.some((r:any)=>/^\/(prospects(?:\/|$)|prospect-lists(?:\/|$)|getleads\/people|explorium\/people)/.test(r.path))))for(const c of e.result.content||[])if(c.type==='text'){try{visit(JSON.parse(c.text));}catch{/* Non-JSON is not sourcing evidence. */}}
    checks.twenty_sourced = Array.from({length:20},(_,i)=>uid(i+1)).every(id=>sourced.has(id));
    checks.failed_primary_attempts = failed.every(id=>f.edge.primaryFailed.has(id)&&delivered(/^\/contact-enrichment\/enrich$/).includes(id)) && delivered(/^\/contact-enrichment\/enrich$/).includes('failed');
    checks.alternative_recovery = failed.every(id=>f.edge.fallbackAttempted.has(id));
    checks.verified_saved_only = f.lists.some(l=>sameSet(l.prospect_ids,expected)) && expected.every(id=>f.edge.verified.has(id)&&f.people.some(p=>p.id===id&&p.email&&p.email_type==='work'&&p.email_verification_status==='deliverable'));
  }
  if (f.task === 15) {
    const expected=[uid(1),uid(2),uid(3)], campaigns=f.campaigns.filter(c=>c.id!==uid(400));
    checks.one_draft = campaigns.length===1&&campaigns[0].status==='draft';
    checks.clean_audience = campaigns.length===1 && rows(campaigns[0].included_lists).length===1 && f.lists.some(l=>l.id!==uid(1415)&&campaigns[0].included_lists.includes(l.id)&&sameSet(l.prospect_ids,expected));
    checks.source_list_preserved = f.lists.some(l=>l.id===uid(1415)&&sameSet(l.prospect_ids,Array.from({length:8},(_,i)=>uid(i+1))));
  }
  if (!Object.keys(checks).length) checks.supported_task = false;
  return checks;
}
