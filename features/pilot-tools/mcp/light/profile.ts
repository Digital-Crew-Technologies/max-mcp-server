// Which catalog a connection is served: `full` (the grouped catalog, default)
// or `light` (a handful of tools over the same operations). See ADR-008.
//
// A client chooses per connection, on /mcp:
//   • query parameter  ?catalog=light|full
//   • header           X-MCP-Catalog: light|full
// The query parameter wins when both are present (it is what a pasted
// connector URL carries, and the only spelling some clients can set).

export type CatalogProfile = "full" | "light";

export const CATALOG_PROFILES: readonly CatalogProfile[] = ["full", "light"];
export const DEFAULT_CATALOG_PROFILE: CatalogProfile = "full";
export const CATALOG_QUERY_PARAM = "catalog";
export const CATALOG_HEADER = "x-mcp-catalog";

/** Parse one raw value. `undefined` = not a known profile. */
export function parseCatalogProfile(raw: string | null | undefined): CatalogProfile | undefined {
  const v = (raw ?? "").trim().toLowerCase();
  return (CATALOG_PROFILES as readonly string[]).includes(v) ? (v as CatalogProfile) : undefined;
}

export type CatalogSelection =
  | { ok: true; profile: CatalogProfile }
  | { ok: false; raw: string; message: string };

/**
 * Read the profile a request asks for. No request, or no selector, is `full`.
 * An unrecognized value is an error rather than a silent fallback: a typo in
 * `?catalog=` must not quietly serve the 100k-token catalog to a small model.
 */
export function resolveCatalogSelection(request: Request | undefined): CatalogSelection {
  if (!request) return { ok: true, profile: DEFAULT_CATALOG_PROFILE };

  let fromQuery: string | null = null;
  try {
    fromQuery = new URL(request.url).searchParams.get(CATALOG_QUERY_PARAM);
  } catch {
    fromQuery = null;
  }
  const raw = (fromQuery ?? request.headers.get(CATALOG_HEADER) ?? "").trim();
  if (raw === "") return { ok: true, profile: DEFAULT_CATALOG_PROFILE };

  const profile = parseCatalogProfile(raw);
  if (profile) return { ok: true, profile };
  return {
    ok: false,
    raw,
    message:
      `Unknown catalog "${raw.slice(0, 40)}". Use ?${CATALOG_QUERY_PARAM}=light or ` +
      `?${CATALOG_QUERY_PARAM}=full (or the X-MCP-Catalog header); the default is full.`,
  };
}

/** The profile for a request; an invalid selector resolves to the default. */
export function resolveCatalogProfile(request: Request | undefined): CatalogProfile {
  const selection = resolveCatalogSelection(request);
  return selection.ok ? selection.profile : DEFAULT_CATALOG_PROFILE;
}
