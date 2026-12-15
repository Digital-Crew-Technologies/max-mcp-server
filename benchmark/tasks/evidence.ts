// A stated value only counts when the run actually read the place it lives.
// For every task graded on its answer, the generator requires at least one
// successful read among the operations of the task's domain. That closes the
// gap of value-containment grading: a small number can appear in an unrelated
// answer by coincidence, an unread record cannot.
//
// The families are deliberately wide (any reasonable route to the data) so
// that a correct run through a different operation is not penalised.

const SEARCH = ["search_workspace"];

export const EVIDENCE: Record<string, string[]> = {
  prospects: ["list_prospects", "get_prospect", "search_prospect_lists", "list_prospect_campaigns", "list_prospect_list_members", ...SEARCH],
  organizations: ["list_organizations", "get_organization", ...SEARCH],
  lists: ["list_prospect_lists", "get_prospect_list", "list_prospect_list_members", "list_prospect_list_member_ids", "list_campaigns", "get_campaign", ...SEARCH],
  campaigns: ["list_campaigns", "get_campaign", "get_campaign_stats", "get_campaign_audience", "list_campaign_audience_prospects", "get_analytics_overview", "get_campaign_engagement_summary", ...SEARCH],
  deals: ["list_deals", "get_deal", "get_deal_board_totals", "list_deal_stage_events", ...SEARCH],
  tasks: ["tasks.list", "tasks.get", ...SEARCH],
  meetings: ["meetings.list", "meetings.get", "meetings.get_summary"],
  calendar: ["get_upcoming_meetings", "get_availability", "meetings.list_calendar"],
  meetinglinks: ["list_meeting_links", "get_meeting_link", "list_meeting_link_submissions"],
  unibox: ["list_chats", "get_chat", "list_chat_messages"],
  inbox: ["get_inbox_autopilot_status", "list_inbox_drafts"],
  accounts: ["list_accounts", "get_account", "get_account_rate_limits"],
  deliverability: ["list_warmups", "get_warmup_deliverability"],
  social: ["social_inmail_balance"],
  analytics: ["get_analytics_overview", "get_dashboard_kpis", "get_campaign_stats", "get_campaign_engagement_summary", "get_funnel_stage_leads"],
  enrichment: ["get_enrichment_credits", "fullenrich_get_job", "get_contact_enrichment_job", "claire_data", "list_prospects", "get_prospect"],
  claire: ["claire_search", "claire_data"],
  generate: ["suggest_campaign_ideas"],
  linkedin: ["linkedin.find_profile", "linkedin.get_profile", "linkedin.search_people", "linkedin.get_own_profile", "linkedin.list_connections", "list_prospects", "get_prospect"],
  workspace: ["get_current_workspace", "list_workspace_members", "get_workspace_wallet", "get_workspace_profile"],
  profile: ["get_workspace_profile"],
  intent: ["list_intent_signals", "list_signal_proposals"],
  icp: ["list_icps", "get_icp", "get_default_icp"],
  automations: ["automation_list", "automation_get"],
  webhooks: ["pipeline_webhook_list", "pipeline_webhook_list_deliveries"],
  drafts: ["agent_draft_list", "agent_draft_get"],
  views: ["list_saved_views"],
  classification: ["get_classification_summary", "list_prospect_rankings", "list_prospects"],
  salesos: ["list_sales_os_crew", "list_sales_os_desktop_items"],
  pipeline: ["pipeline_list_stages", "pipeline_get_pipeline", "pipeline_list_pipelines"],
  crm: ["crm_status"],
  hiring: ["list_hiring_monitors", "get_hiring_monitor"],
  activities: ["list_activities"],
  memory: ["search_memory_graph"],
};
