import { describe, it, expect, beforeEach } from "vitest";
import { resolveBearerToken } from "@/shared/http/digitalcrew-client";
import { runWithMcpRequest } from "@/shared/auth/request-context";

describe("resolveBearerToken — precedence order", () => {
  beforeEach(() => {
    delete process.env.DIGITALCREW_API_TOKEN;
    delete process.env.DIGITALCREW_BEARER_TOKEN;
    delete process.env.ALLOW_ENV_TOKEN_FALLBACK;
  });

  it("prefers the explicit override argument over everything else", () => {
    process.env.ALLOW_ENV_TOKEN_FALLBACK = "true";
    process.env.DIGITALCREW_API_TOKEN = "env-token";
    expect(resolveBearerToken("arg-token")).toBe("arg-token");
  });

  it("uses the MCP Authorization header when there is no override", () => {
    const req = new Request("https://mcp.local", {
      headers: { Authorization: "Bearer header-token" },
    });
    runWithMcpRequest(req, () => {
      expect(resolveBearerToken()).toBe("header-token");
    });
  });

  it("refuses a bearer_token argument that differs from the connection's credential", () => {
    const req = new Request("https://mcp.local", {
      headers: { Authorization: "Bearer max_live_mine" },
    });
    runWithMcpRequest(req, () => {
      expect(() => resolveBearerToken("max_live_someone_else")).toThrow(
        /does not match the credential on this MCP connection/,
      );
      // A prefix or a longer token is still a different token.
      expect(() => resolveBearerToken("max_live_min")).toThrow(/does not match/);
      expect(() => resolveBearerToken("max_live_mine2")).toThrow(/does not match/);
    });
  });

  it("accepts a bearer_token argument that repeats the connection's credential", () => {
    const req = new Request("https://mcp.local", {
      headers: { Authorization: "Bearer max_live_mine" },
    });
    runWithMcpRequest(req, () => {
      expect(resolveBearerToken(" max_live_mine ")).toBe("max_live_mine");
    });
  });

  it("still takes bearer_token on a connection that carries no credential", () => {
    const req = new Request("https://mcp.local", {
      headers: { "X-MCP-Gateway-Key": "secret" },
    });
    runWithMcpRequest(req, () => {
      expect(resolveBearerToken("script-token")).toBe("script-token");
    });
  });

  it("never lets the env token stand in for a mismatched argument", () => {
    process.env.ALLOW_ENV_TOKEN_FALLBACK = "true";
    process.env.DIGITALCREW_API_TOKEN = "env-token";
    const req = new Request("https://mcp.local", {
      headers: { Authorization: "Bearer max_live_mine" },
    });
    runWithMcpRequest(req, () => {
      expect(() => resolveBearerToken("other")).toThrow(/does not match/);
      expect(resolveBearerToken()).toBe("max_live_mine");
    });
  });

  it("does not use env tokens unless ALLOW_ENV_TOKEN_FALLBACK=true", () => {
    process.env.DIGITALCREW_API_TOKEN = "env-token";
    expect(() => resolveBearerToken()).toThrow(/Bearer token missing/);
  });

  it("falls back to env tokens when ALLOW_ENV_TOKEN_FALLBACK=true", () => {
    process.env.ALLOW_ENV_TOKEN_FALLBACK = "true";
    process.env.DIGITALCREW_API_TOKEN = "env-token";
    expect(resolveBearerToken()).toBe("env-token");
  });

  it("falls back to DIGITALCREW_BEARER_TOKEN when API_TOKEN is unset", () => {
    process.env.ALLOW_ENV_TOKEN_FALLBACK = "true";
    process.env.DIGITALCREW_BEARER_TOKEN = "fallback-token";
    expect(resolveBearerToken()).toBe("fallback-token");
  });

  it("throws a clear error when no token is available anywhere", () => {
    expect(() => resolveBearerToken()).toThrow(/Bearer token missing/);
  });
});
