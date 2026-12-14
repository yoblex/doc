import api from "@/lib/api-client";

export type ApiKeyScope = "read" | "write";
export const API_KEY_LIFETIMES = [30, 90, 365] as const;
export type ApiKeyLifetime = (typeof API_KEY_LIFETIMES)[number];

export interface ApiKey {
  id: string;
  name: string | null;
  scopes: ApiKeyScope[];
  createdAt: string;
  expiresAt: string | null;
  lastUsedAt: string | null;
  creator: { id: string; name: string | null; email: string };
}

export interface NewApiKey {
  name: string;
  scope: ApiKeyScope;
  days: ApiKeyLifetime;
}

export async function listApiKeys(): Promise<ApiKey[]> {
  const req = await api.post<{ items: ApiKey[] }>("/api-keys");
  return req.data.items;
}

export async function createApiKey(
  input: NewApiKey,
): Promise<{ apiKey: ApiKey; token: string }> {
  const req = await api.post<{ apiKey: ApiKey; token: string }>(
    "/api-keys/create",
    input,
  );
  return req.data;
}

export async function revokeApiKey(id: string): Promise<void> {
  await api.post("/api-keys/revoke", { id });
}
