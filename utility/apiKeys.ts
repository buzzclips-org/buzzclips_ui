import { api_instance } from "@/global";

/** Public MCP endpoint that AI assistants connect to. */
export const MCP_SERVER_URL = "https://buzzclips.app/api/mcp";

/** Backend cap on simultaneously active keys per user. */
export const MAX_ACTIVE_API_KEYS = 10;

/** Warn in the UI when a key expires within this many days. */
export const EXPIRY_WARNING_DAYS = 7;

export const EXPIRY_OPTIONS_DAYS = [30, 90, 365] as const;
export const DEFAULT_EXPIRY_DAYS = 90;

export type ApiKeyScope = "READ" | "WRITE" | "UPLOAD";

export const API_KEY_SCOPES: { value: ApiKeyScope; label: string; description: string; locked?: boolean }[] = [
  { value: "READ", label: "Read", description: "Search and view videos, channels, playlists", locked: true },
  { value: "WRITE", label: "Write", description: "Comment, like, subscribe, manage playlists" },
  { value: "UPLOAD", label: "Upload", description: "Upload videos (private by default)" },
];

export interface ApiKeyDTO {
  id: number;
  name: string;
  /** Display prefix, e.g. "bzk_AbCd1234" — the full secret is never returned after creation. */
  keyPrefix: string;
  scopes: ApiKeyScope[];
  createdAt: string;
  expiresAt?: string | null;
  lastUsedAt?: string | null;
}

export interface CreateApiKeyPayload {
  name: string;
  scopes: ApiKeyScope[];
  expiresInDays: number;
}

/** Returned once on creation; `key` is the full `bzk_…` secret. */
export interface CreatedApiKeyDTO extends ApiKeyDTO {
  key: string;
}

export class ApiKeyError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiKeyError";
    this.status = status;
  }
}

async function errorFrom(res: Response, fallback: string): Promise<ApiKeyError> {
  let message = fallback;
  try {
    const body = await res.json();
    if (body && typeof body.message === "string" && body.message.trim()) {
      message = body.message.trim();
    }
  } catch {
    // non-JSON body — keep fallback
  }
  return new ApiKeyError(message, res.status);
}

function authHeaders(token: string, json = false): Record<string, string> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (json) headers["Content-Type"] = "application/json";
  return headers;
}

export async function listApiKeys(token: string): Promise<ApiKeyDTO[]> {
  const res = await fetch(`${api_instance}/keys`, {
    headers: authHeaders(token),
    cache: "no-store",
  });
  if (!res.ok) throw await errorFrom(res, `Failed to load API keys (${res.status})`);
  const data = await res.json();
  return Array.isArray(data) ? data : [];
}

export async function createApiKey(
  payload: CreateApiKeyPayload,
  token: string
): Promise<CreatedApiKeyDTO> {
  const scopes = Array.from(new Set<ApiKeyScope>(["READ", ...payload.scopes]));
  const res = await fetch(`${api_instance}/keys`, {
    method: "POST",
    headers: authHeaders(token, true),
    body: JSON.stringify({ ...payload, name: payload.name.trim(), scopes }),
  });
  if (!res.ok) throw await errorFrom(res, `Failed to create API key (${res.status})`);
  return res.json();
}

export async function revokeApiKey(id: number, token: string): Promise<void> {
  const res = await fetch(`${api_instance}/keys/${encodeURIComponent(String(id))}`, {
    method: "DELETE",
    headers: authHeaders(token),
  });
  if (!res.ok) throw await errorFrom(res, `Failed to revoke API key (${res.status})`);
}

export function isExpired(key: Pick<ApiKeyDTO, "expiresAt">, now: Date = new Date()): boolean {
  return !!key.expiresAt && new Date(key.expiresAt).getTime() <= now.getTime();
}

export function expiresSoon(
  key: Pick<ApiKeyDTO, "expiresAt">,
  now: Date = new Date(),
  days: number = EXPIRY_WARNING_DAYS
): boolean {
  if (!key.expiresAt || isExpired(key, now)) return false;
  return new Date(key.expiresAt).getTime() - now.getTime() <= days * 24 * 60 * 60 * 1000;
}

export function countActiveKeys(keys: Pick<ApiKeyDTO, "expiresAt">[], now: Date = new Date()): number {
  return keys.filter((k) => !isExpired(k, now)).length;
}

/** MCP client config snippet; `secret` is an API key or a short-lived token. */
export function buildMcpConfig(secret?: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        buzzclips: {
          type: "http",
          url: MCP_SERVER_URL,
          headers: { Authorization: `Bearer ${secret || "<YOUR_API_KEY>"}` },
        },
      },
    },
    null,
    2
  );
}
