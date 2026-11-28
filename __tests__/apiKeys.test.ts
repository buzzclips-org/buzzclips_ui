import {
  ApiKeyError,
  MCP_SERVER_URL,
  buildMcpConfig,
  countActiveKeys,
  createApiKey,
  expiresSoon,
  isExpired,
  listApiKeys,
  revokeApiKey,
} from "@/utility/apiKeys";

const jsonResponse = (status: number, body: unknown) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: jest.fn().mockResolvedValue(body),
  }) as unknown as Response;

describe("apiKeys client", () => {
  const originalFetch = global.fetch;
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it("lists keys with the bearer token", async () => {
    const keys = [{ id: 1, name: "a", keyPrefix: "bzk_a", scopes: ["READ"], createdAt: "2026-01-01" }];
    global.fetch = jest.fn().mockResolvedValue(jsonResponse(200, keys));
    await expect(listApiKeys("tok")).resolves.toEqual(keys);
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toMatch(/\/keys$/);
    expect(init.headers.Authorization).toBe("Bearer tok");
  });

  it("returns an empty list for a non-array body", async () => {
    global.fetch = jest.fn().mockResolvedValue(jsonResponse(200, { nope: true }));
    await expect(listApiKeys("tok")).resolves.toEqual([]);
  });

  it("creates a key, always including READ and trimming the name", async () => {
    global.fetch = jest.fn().mockResolvedValue(jsonResponse(201, { id: 2, key: "bzk_secret" }));
    const created = await createApiKey({ name: "  Claude  ", scopes: ["WRITE"], expiresInDays: 30 }, "tok");
    expect(created.key).toBe("bzk_secret");
    const init = (global.fetch as jest.Mock).mock.calls[0][1];
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ name: "Claude", scopes: ["READ", "WRITE"], expiresInDays: 30 });
  });

  it("surfaces the backend message on errors (e.g. the 10-key limit)", async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValue(jsonResponse(400, { message: "You can have at most 10 active API keys" }));
    const err = await createApiKey({ name: "x", scopes: [], expiresInDays: 90 }, "tok").catch((e) => e);
    expect(err).toBeInstanceOf(ApiKeyError);
    expect(err.status).toBe(400);
    expect(err.message).toBe("You can have at most 10 active API keys");
  });

  it("falls back to a generic message when the error body isn't JSON", async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: jest.fn().mockRejectedValue(new Error("bad json")),
    });
    await expect(listApiKeys("tok")).rejects.toThrow("Failed to load API keys (500)");
  });

  it("revokes by id", async () => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true, status: 204 });
    await revokeApiKey(7, "tok");
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toMatch(/\/keys\/7$/);
    expect(init.method).toBe("DELETE");
  });

  it("throws when revoke fails", async () => {
    global.fetch = jest.fn().mockResolvedValue(jsonResponse(404, { message: "API key not found" }));
    await expect(revokeApiKey(7, "tok")).rejects.toThrow("API key not found");
  });
});

describe("apiKeys helpers", () => {
  const now = new Date("2026-06-01T00:00:00Z");
  const day = 24 * 60 * 60 * 1000;
  const at = (offsetDays: number) => new Date(now.getTime() + offsetDays * day).toISOString();

  it("detects expired keys", () => {
    expect(isExpired({ expiresAt: at(-1) }, now)).toBe(true);
    expect(isExpired({ expiresAt: at(1) }, now)).toBe(false);
    expect(isExpired({ expiresAt: null }, now)).toBe(false);
  });

  it("warns within 7 days but not for expired or distant keys", () => {
    expect(expiresSoon({ expiresAt: at(3) }, now)).toBe(true);
    expect(expiresSoon({ expiresAt: at(30) }, now)).toBe(false);
    expect(expiresSoon({ expiresAt: at(-1) }, now)).toBe(false);
    expect(expiresSoon({ expiresAt: undefined }, now)).toBe(false);
  });

  it("counts only active keys", () => {
    expect(countActiveKeys([{ expiresAt: at(-1) }, { expiresAt: at(5) }, { expiresAt: null }], now)).toBe(2);
  });

  it("builds an MCP config with a placeholder or the given secret", () => {
    const placeholder = JSON.parse(buildMcpConfig());
    expect(placeholder.mcpServers.buzzclips.url).toBe(MCP_SERVER_URL);
    expect(placeholder.mcpServers.buzzclips.headers.Authorization).toBe("Bearer <YOUR_API_KEY>");
    expect(JSON.parse(buildMcpConfig("bzk_x")).mcpServers.buzzclips.headers.Authorization).toBe("Bearer bzk_x");
  });
});
