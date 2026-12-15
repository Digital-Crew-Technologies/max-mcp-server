import { describe, expect, it } from "vitest";

import { registerWorkspaceProfileTools } from "./register";

function descriptionOf(name: string): string {
  const found = new Map<string, Record<string, unknown>>();
  registerWorkspaceProfileTools({
    registerTool(n: string, config: Record<string, unknown>) {
      found.set(n, config);
    },
  } as Parameters<typeof registerWorkspaceProfileTools>[0]);
  const config = found.get(name);
  if (!config) throw new Error(`tool "${name}" was not registered`);
  return String(config.description);
}

describe("update_workspace_profile description", () => {
  // max-agent: PUT /api/v1/workspace-profile-settings →
  // requireWorkspaceAdmin(gate, { allowApiKey: true }) → requireApiKeyOwnerAdmin.
  it("says which API keys max-agent admits", () => {
    const text = descriptionOf("update_workspace_profile");
    expect(text).toContain("personal API key created by a current workspace admin");
    expect(text).toContain("shared Max MCP key");
    expect(text).toContain("403");
  });

  it("says the PUT overwrites the three core fields", () => {
    const text = descriptionOf("update_workspace_profile");
    expect(text).toContain("REPLACES company_name, company_website_url and company_description");
    expect(text).toContain("omit it to leave the stored config untouched");
  });
});
