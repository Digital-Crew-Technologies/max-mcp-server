import { z } from "zod";
import { withToken } from "../shared";

export const generateWorkflowSchema = z.object({
  ...withToken,
  prompt: z.string().max(2000).optional().describe("Freeform prompt describing the campaign sequence"),
  campaign_purpose_goal: z.string().max(500).optional(),
  specific_target_audience: z.string().max(500).optional(),
  main_value_proposition_hook: z.string().max(500).optional(),
  primary_call_to_action: z.string().max(500).optional(),
});

export const generateMessagePreviewSchema = z.object({
  ...withToken,
  channel: z.enum(["email", "linkedin_inmail", "linkedin_message"]).describe("Message channel"),
  prompt: z.string().min(1).max(4000).describe("Instructions for the message"),
  prospect_id: z.guid().describe("Prospect UUID to personalize for"),
  model: z.string().optional(),
  temperature: z.number().min(0).max(1).optional(),
});

// Mirrors max-agent's suggestCampaignIdeasRequestSchema (.strict() upstream —
// unknown keys are a 400, so only these fields are sent).
export const suggestCampaignIdeasSchema = z.object({
  ...withToken,
  audience_summary: z
    .string()
    .max(2000)
    .optional()
    .describe("Compact sample of the target audience: roles, industries, companies."),
  company_summary: z
    .string()
    .max(2000)
    .optional()
    .describe("Your own company context (offer, positioning) as prose."),
  list_name: z.string().max(200).optional().describe("Prospect list name the ideas are for."),
  limit: z.number().int().min(3).max(8).optional().describe("Number of ideas, 3-8."),
});

export const generateStepPromptSchema = z.object({
  ...withToken,
  channel: z
    .enum([
      "send_email",
      "send_linkedin_message",
      "send_linkedin_inmail",
      "send_whatsapp_message",
      "send_instagram_message",
      "send_physical_mail",
    ])
    .describe("The step's channel."),
  current_prompt: z.string().max(4000).optional().describe("The step's current prompt, to improve it."),
  campaign_brief: z.string().max(2000).optional().describe("What the campaign is about."),
  campaign_name: z.string().max(200).optional(),
  step_number: z.number().int().min(1).max(50).optional().describe("Position of this step (1-based)."),
  step_count: z.number().int().min(1).max(50).optional().describe("Total message steps in the campaign."),
  previous_prompts: z
    .array(z.string().max(1000))
    .max(8)
    .optional()
    .describe("Prompts of the earlier steps, so this one does not repeat them."),
  audience_summary: z.string().max(2000).optional().describe("Who the campaign targets."),
  locale: z.enum(["en", "fr", "zh"]).optional().describe("Language to write the prompt in."),
});
