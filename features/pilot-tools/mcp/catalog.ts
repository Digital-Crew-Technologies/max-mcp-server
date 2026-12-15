// One call that registers the catalog a connection asked for.
//
//   full  (default) → workspace profile tools + the grouped pilot catalog,
//                     exactly as before this file existed;
//   light           → the light catalog (features/pilot-tools/mcp/light).
//
// app/mcp/route.ts calls this per request; tests and a benchmark harness call
// it (or registerPilotMcpTools with the same option) to build either catalog
// in-process, without HTTP.

import type { McpServer } from "../shared";
import { registerWorkspaceProfileTools } from "../../workspace-profile/mcp/register";
import { registerPilotMcpTools } from "./register";
import { DEFAULT_CATALOG_PROFILE, type CatalogProfile } from "./light/profile";

export type { CatalogProfile } from "./light/profile";
export {
  CATALOG_HEADER,
  CATALOG_QUERY_PARAM,
  resolveCatalogProfile,
  resolveCatalogSelection,
} from "./light/profile";

export function registerMcpCatalog(
  server: McpServer,
  options: { catalog?: CatalogProfile } = {},
): void {
  const catalog = options.catalog ?? DEFAULT_CATALOG_PROFILE;
  if (catalog === "light") {
    registerPilotMcpTools(server, { catalog: "light" });
    return;
  }
  registerWorkspaceProfileTools(server);
  registerPilotMcpTools(server);
}
