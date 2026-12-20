import { z } from "zod";
import { withToken } from "../shared";

export const listAccountsSchema = z.object({ ...withToken });

export const getAccountSchema = z.object({
  ...withToken,
  id: z.guid().describe("Account UUID"),
});

/**
 * Signature appended by Max to outbound email from this account. Mail is sent
 * through the provider API, which never applies the mailbox's own
 * Gmail/Outlook signature — this is the only signature a recipient sees.
 */
const emailSignatureSchema = z.object({
  enabled: z.boolean().optional().describe("Off by default; nothing is appended until true"),
  mode: z.enum(["template", "html"]).optional().describe("'template' renders a preset from fields; 'html' sends html verbatim (sanitized)"),
  template_id: z.enum(["name_only", "minimal", "professional", "full"]).optional()
    .describe("Preset layout. name_only/minimal emit no links, professional up to 2, full up to 4 — cold outreach tolerates ~2"),
  fields: z.object({
    full_name: z.string().max(120).optional(),
    job_title: z.string().max(120).optional(),
    company: z.string().max(120).optional(),
    phone: z.string().max(40).optional(),
    website: z.string().max(300).optional(),
    linkedin_url: z.string().max(300).optional(),
    booking_url: z.string().max(300).optional(),
  }).optional().describe("Values the selected preset renders; fields outside it are dropped"),
  html: z.string().max(20_000).optional().describe("Custom-HTML mode only; sanitized server-side"),
  text: z.string().max(4_000).optional().describe("Plain-text counterpart for custom HTML; derived from html when omitted"),
});

export const updateAccountSchema = z.object({
  ...withToken,
  id: z.guid().describe("Account UUID"),
  config: z.object({
    sender_name: z.string().optional(),
    timezone: z.string().optional(),
    working_hours: z.object({
      start_hour: z.number().int().min(0).max(23),
      end_hour: z.number().int().min(0).max(23),
    }).optional(),
    signature: emailSignatureSchema.optional().describe("Email accounts only"),
    instagram_account_type: z.enum(["personal", "business", "creator"]).nullable().optional()
      .describe("Instagram accounts only: personal, business or creator. Saved as set by hand, so detection on a later reconnect keeps it; null clears it so Max detects it again. Sending limits are the same for every type."),
  }).describe("Account config to update"),
});

export const disconnectAccountSchema = z.object({
  ...withToken,
  account_id: z.guid().describe("Account UUID to disconnect"),
});

export const getAccountRateLimitsSchema = z.object({
  ...withToken,
  id: z.guid().describe("Account UUID"),
});

export const updateAccountRateLimitSchema = z.object({
  ...withToken,
  id: z.guid().describe("Rate-limit row UUID"),
  daily_limit: z.number().int().min(0).optional().describe("Daily sending cap"),
  weekly_limit: z.number().int().min(0).optional().describe("Weekly sending cap"),
});

export const hostedAuthLinkSchema = z.object({
  ...withToken,
  type: z.enum(["create", "reconnect"]).describe("'create' for new, 'reconnect' for existing"),
  reconnect_account_id: z.string().trim().min(1).optional().describe("Required when type=reconnect: the account's provider_account_id (from list_accounts/get_account), not the row UUID"),
  providers: z.array(z.enum(["LINKEDIN", "WHATSAPP", "INSTAGRAM", "GOOGLE", "GOOGLE_OAUTH", "OUTLOOK", "MAIL"])).optional().describe("Whitelist of providers. INSTAGRAM must be requested on its own (not combined with others)."),
  success_redirect_url: z.string().optional(),
  failure_redirect_url: z.string().optional(),
});

export const syncAccountsSchema = z.object({ ...withToken });

export const listAccountSharesSchema = z.object({
  ...withToken,
  account_id: z.guid().describe("Account UUID"),
});
