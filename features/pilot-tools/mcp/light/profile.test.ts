import { describe, it, expect } from "vitest";
import {
  parseCatalogProfile,
  resolveCatalogProfile,
  resolveCatalogSelection,
} from "./profile";

const req = (url: string, headers: Record<string, string> = {}) =>
  new Request(url, { method: "POST", headers });

describe("catalog profile selection", () => {
  it("defaults to full with no request and with no selector", () => {
    expect(resolveCatalogProfile(undefined)).toBe("full");
    expect(resolveCatalogProfile(req("https://x.test/mcp"))).toBe("full");
    expect(resolveCatalogProfile(req("https://x.test/mcp?key=max_live_x"))).toBe("full");
  });

  it("reads ?catalog= and the X-MCP-Catalog header, case-insensitively", () => {
    expect(resolveCatalogProfile(req("https://x.test/mcp?catalog=light"))).toBe("light");
    expect(resolveCatalogProfile(req("https://x.test/mcp?catalog=FULL"))).toBe("full");
    expect(resolveCatalogProfile(req("https://x.test/mcp", { "X-MCP-Catalog": " Light " }))).toBe("light");
    expect(resolveCatalogProfile(req("https://x.test/mcp?key=k&catalog=light"))).toBe("light");
  });

  it("lets the query parameter win over the header", () => {
    expect(
      resolveCatalogProfile(req("https://x.test/mcp?catalog=full", { "x-mcp-catalog": "light" })),
    ).toBe("full");
  });

  it("reports an unknown value instead of silently serving the big catalog", () => {
    const selection = resolveCatalogSelection(req("https://x.test/mcp?catalog=lite"));
    expect(selection.ok).toBe(false);
    if (!selection.ok) {
      expect(selection.message).toContain('"lite"');
      expect(selection.message).toContain("catalog=light");
    }
    // The non-throwing resolver still answers with the default.
    expect(resolveCatalogProfile(req("https://x.test/mcp?catalog=lite"))).toBe("full");
  });

  it("parses only the two known names", () => {
    expect(parseCatalogProfile("light")).toBe("light");
    expect(parseCatalogProfile("full")).toBe("full");
    expect(parseCatalogProfile("heavy")).toBeUndefined();
    expect(parseCatalogProfile(null)).toBeUndefined();
  });
});
