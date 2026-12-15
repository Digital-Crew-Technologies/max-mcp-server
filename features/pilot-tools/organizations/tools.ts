import { callApi, omitKey, strip, toolHints, type McpServer } from "../shared";
import * as repo from "./repository";
import * as S from "./schema";

export function registerOrganizationTools(server: McpServer): void {
  server.registerTool("list_organizations", {
    title: "List organizations",
    description: "List all organizations/companies — search by name or domain, filter by industry/country.",
    inputSchema: S.listOrganizationsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.listOrganizations(t, omitKey(input, "bearer_token"))));

  server.registerTool("get_organization", {
    title: "Get organization",
    description: "Get full details of an organization — domain, industry, employee count, funding, social URLs.",
    inputSchema: S.getOrganizationSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getOrganization(t, input.id)));

  server.registerTool("create_organization", {
    title: "Create organization",
    description: "Create a new organization/company record.",
    inputSchema: S.createOrganizationSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.createOrganization(t, strip(input, "bearer_token"))));

  server.registerTool("update_organization", {
    title: "Update organization",
    description: "Update an organization's fields (partial update).",
    inputSchema: S.updateOrganizationSchema,
    ...toolHints.idempotent,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.updateOrganization(t, input.id, strip(input, "bearer_token", "id"))));

  server.registerTool("delete_organization", {
    title: "Delete organization",
    description: "Delete an organization. Linked prospects get organization_id = null.",
    inputSchema: S.deleteOrganizationSchema,
    ...toolHints.destructive,
  }, async (input) => callApi(input.bearer_token, (t) => repo.deleteOrganization(t, input.id)));

  server.registerTool("bulk_import_organizations", {
    title: "Bulk import organizations",
    description: "Import multiple organizations. Deduplicates by domain. Returns imported/existing/failed counts.",
    inputSchema: S.bulkImportOrganizationsSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.bulkImportOrganizations(t, { organizations: input.organizations })));

  server.registerTool("bulk_delete_organizations", {
    title: "Bulk delete organizations",
    description: "Delete multiple organizations. Set deleteProspects=true to cascade-delete linked prospects.",
    inputSchema: S.bulkDeleteOrganizationsSchema,
    ...toolHints.destructive,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.bulkDeleteOrganizations(t, strip(input, "bearer_token"))));

  server.registerTool("get_organization_geo_stats", {
    title: "Get organization geo stats",
    description: "Geographic distribution of the workspace's organizations: { total, located, byCountry: [{ country, count }], byCity: [{ city, country, count }] }.",
    inputSchema: S.getOrganizationGeoSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getOrganizationGeoStats(t)));

  server.registerTool("get_organization_geo_points", {
    title: "Get organization map points",
    description: "The workspace's organizations geocoded from city/country to lat/lng: { points: [{ id, name, city, country, lat, lng, precision }], capped }. Ungeocodable ones are omitted; capped=true means the list was truncated.",
    inputSchema: S.getOrganizationGeoSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getOrganizationGeoPoints(t)));

  server.registerTool("get_organization_share_link", {
    title: "Get organization share link",
    description: "Read an organization's public share link: { data: { token, enabled, view_count, ... } | null }. Public URL is <app>/share/<token>. Owner or workspace admin only.",
    inputSchema: S.organizationShareLinkSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) => repo.getOrganizationShareLink(t, input.id)));

  server.registerTool("create_organization_share_link", {
    title: "Create organization share link",
    description: "PUBLISHES the organization: enables an 'anyone with the link' URL (<app>/share/<token>) viewable without login. Re-enables the same token if one existed. Owner or workspace admin only; confirm with the user first.",
    inputSchema: S.organizationShareLinkSchema,
    ...toolHints.idempotent,
  }, async (input) => callApi(input.bearer_token, (t) => repo.createOrganizationShareLink(t, input.id)));

  server.registerTool("revoke_organization_share_link", {
    title: "Revoke organization share link",
    description: "Disable an organization's public share link — anyone holding the URL loses access immediately. Owner or workspace admin only.",
    inputSchema: S.organizationShareLinkSchema,
    ...toolHints.destructive,
  }, async (input) => callApi(input.bearer_token, (t) => repo.revokeOrganizationShareLink(t, input.id)));

  // ── Company selections ─────────────────────────────────────────────────────

  server.registerTool("add_organizations_to_list", {
    title: "Add companies to a company list",
    description: "Add companies to an existing company list (list_id) or to a new one (list_name). A new list is created on every call with list_name, so do not retry blindly. Returns {data: list, added, not_found, total}.",
    inputSchema: S.addOrganizationsToListSchema,
  }, async (input) => {
    if ((input.list_id === undefined) === (input.list_name === undefined)) {
      return { content: [{ type: "text" as const, text: "Error: Give either list_id or list_name, not both." }], isError: true };
    }
    return callApi(input.bearer_token, (t) =>
      repo.addOrganizationsToList(t, strip(input, "bearer_token")));
  });

  server.registerTool("find_people_at_organizations", {
    title: "Find people at chosen companies (costs credits)",
    description: "Build a people list from companies already in the workspace, filtered by job title, seniority, department or location. The default source CHARGES CREDITS (about 1 per person found, up to companies × max_per_company); a LinkedIn source costs none. The list fills in the background: follow it with the lists tool. Returns {data: list, targeted, skipped_without_domain, not_found, dropped_filters, notes}. 402 INSUFFICIENT_CREDITS when the balance is short.",
    inputSchema: S.findPeopleAtOrganizationsSchema,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.findPeopleAtOrganizations(t, strip(input, "bearer_token"))));

  server.registerTool("list_organization_ids", {
    title: "List organization IDs",
    description: "IDs of every company in the workspace matching the directory's search and filters, unpaginated, for bulk actions (add_organizations_to_list, find_people_at_organizations, bulk delete...). Returns {ids, count, truncated} (ids capped at limit). 403 with {fields} when a filter uses a column the key's role cannot read.",
    inputSchema: S.listOrganizationIdsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.listOrganizationIds(t, omitKey(input, "bearer_token"))));

  server.registerTool("list_organization_people_ids", {
    title: "List the people ids of companies",
    description: "Ids of every person in the workspace who works at the given companies, to pass to another tool (add to a list or a campaign, enrich...). Returns {ids, truncated, organizations}.",
    inputSchema: S.listOrganizationPeopleIdsSchema,
    ...toolHints.readOnly,
  }, async (input) => callApi(input.bearer_token, (t) =>
    repo.listOrganizationPeopleIds(t, strip(input, "bearer_token"))));
}
