import {
  getWorkspaceProfileSettings,
  putWorkspaceProfileSettings,
  resolveBearerToken,
  responseBodyText,
} from "../repository";

import {
  getWorkspaceProfileToolSchema,
  updateWorkspaceProfileToolSchema,
} from "./schema";

export function registerWorkspaceProfileTools(server: {
  registerTool: (
    name: string,
    config: Record<string, unknown>,
    handler: (input: any) => Promise<{
      content: Array<{ type: "text"; text: string }>;
    }>,
  ) => void;
}): void {
  server.registerTool(
    "get_workspace_profile",
    {
      title: "Get workspace profile",
      description:
        "Fetch workspace profile settings (company info) for the authenticated workspace via DigitalCrew API. Uses the MCP connection Authorization: Bearer token when set.",
      inputSchema: getWorkspaceProfileToolSchema,
      annotations: { readOnlyHint: true },
    },
    async (input) => {
      try {
        const token = resolveBearerToken(
          typeof input.bearer_token === "string" ? input.bearer_token : undefined,
        );
        const res = await getWorkspaceProfileSettings(token);
        const text = await responseBodyText(res);
        if (!res.ok) {
          return {
            content: [
              {
                type: "text",
                text: `Workspace profile request failed (${res.status}): ${text || res.statusText}`,
              },
            ],
            isError: true,
          };
        }
        return {
          content: [{ type: "text", text }],
        };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        return {
          content: [{ type: "text", text: `Error: ${msg}` }],
          isError: true,
        };
      }
    },
  );

  server.registerTool(
    "update_workspace_profile",
    {
      title: "Update workspace profile",
      description:
        "Overwrite the workspace's company profile (PUT). ADMIN ONLY: needs a personal API key created by a current workspace admin, or a signed-in admin; the shared Max MCP key, keys with no owner and keys created by a non-admin get 403. Every call REPLACES company_name, company_website_url and company_description with what you send (all three are required; read get_workspace_profile first and resend what must stay). agent_settings is merged by top-level key (icp_rules, assignment_rules, risk_thresholds... each replaced whole when sent); omit it to leave the stored config untouched. Fields not sent are not cleared. Max currently ignores industry, company_size, main_products_services and key_customer_pain_points on this route: they are required here but stored values do not change. Returns {data: profile}.",
      inputSchema: updateWorkspaceProfileToolSchema,
      annotations: { idempotentHint: true },
    },
    async (input) => {
      try {
        const { bearer_token, ...payload } = input;
        const token = resolveBearerToken(
          typeof bearer_token === "string" ? bearer_token : undefined,
        );
        const res = await putWorkspaceProfileSettings(token, payload);
        const text = await responseBodyText(res);
        if (!res.ok) {
          return {
            content: [
              {
                type: "text",
                text: `Workspace profile update failed (${res.status}): ${text || res.statusText}`,
              },
            ],
            isError: true,
          };
        }
        return {
          content: [{ type: "text", text }],
        };
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        return {
          content: [{ type: "text", text: `Error: ${msg}` }],
          isError: true,
        };
      }
    },
  );
}
