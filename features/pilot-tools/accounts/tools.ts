import { callApi, strip, toolHints, type McpServer } from "../shared";
import * as repo from "./repository";
import * as S from "./schema";

export function registerAccountTools(server: McpServer): void {
  server.registerTool("list_accounts", {
    title: "List accounts",
    description: "List all connected LinkedIn, WhatsApp, Instagram and email accounts — name, email, status, daily limits.",
    inputSchema: S.listAccountsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.listAccounts(t)));

  server.registerTool("get_account", {
    title: "Get account",
    description: "Get full details of a connected account — provider, channel, config, sync status.",
    inputSchema: S.getAccountSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getAccount(t, input.id)));

  server.registerTool("update_account", {
    title: "Update account config",
    description: "Update account sender name, timezone, working hours, email signature, and Instagram account type.",
    inputSchema: S.updateAccountSchema,
    ...toolHints.idempotent,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.updateAccount(t, input.id, { config: input.config })));

  server.registerTool("disconnect_account", {
    title: "Disconnect account",
    description: "Disconnect a LinkedIn, WhatsApp, Instagram or email account from the workspace. To reconnect, the user signs in to Max and uses the Accounts page (hosted_auth_link needs a signed-in user session, not a workspace API key).",
    inputSchema: S.disconnectAccountSchema,
    ...toolHints.destructive,
  }, async (input) => callApi(input.bearer_token, (t) => repo.disconnectAccount(t, input.account_id)));

  server.registerTool("get_account_rate_limits", {
    title: "Get account rate limits",
    description: "Get daily/weekly sending limits and current usage for a specific account.",
    inputSchema: S.getAccountRateLimitsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getAccountRateLimits(t, input.id)));

  server.registerTool("update_account_rate_limit", {
    title: "Update account rate limit",
    description: "Update daily or weekly sending cap for a specific rate-limit row.",
    inputSchema: S.updateAccountRateLimitSchema,
    ...toolHints.idempotent,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.updateAccountRateLimit(t, input.id, strip(input, "bearer_token", "id"))));

  server.registerTool("hosted_auth_link", {
    title: "Generate hosted auth link",
    description: "Generate a short-lived URL for the user to connect a LinkedIn, WhatsApp, Instagram or email account via Unipile hosted auth (request INSTAGRAM on its own). Requires a signed-in Max user session: calls made with a workspace API key (max_live_...) get 403, so tell the user to connect from the Accounts page in Max instead. For type=reconnect, pass the account's provider_account_id.",
    inputSchema: S.hostedAuthLinkSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.hostedAuthLink(t, strip(input, "bearer_token"))));

  server.registerTool("sync_accounts", {
    title: "Sync accounts with Unipile",
    description: "Reconcile the workspace's connected accounts with Unipile: import accounts missing from Max, refresh statuses, remove duplicates, link done-for-you mailboxes. Safe to re-run; returns counts per pass and a message saying to run again when a large workspace was only partly synced.",
    inputSchema: S.syncAccountsSchema,
    ...toolHints.idempotent,
  }, async (input) => callApi(input.bearer_token, (t) => repo.syncAccounts(t)));

  server.registerTool("list_account_shares", {
    title: "List account shares",
    description: "List the other workspaces a connected account is shared with (they see its live conversations). Returns share rows with the campaign/direct conversation flags.",
    inputSchema: S.listAccountSharesSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.listAccountShares(t, input.account_id)));
}
