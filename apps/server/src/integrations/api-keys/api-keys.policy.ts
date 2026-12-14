// Rules of API keys: who manages them, what a new key may be, when a key
// still works. Pure functions only: no Docmost, no network, no Node APIs.
// api-keys.boundary.spec.ts fails if this file imports anything.

export type ApiKeyScope = 'read' | 'write';
export const API_KEY_SCOPES: readonly ApiKeyScope[] = ['read', 'write'];

export const API_KEY_LIFETIMES_DAYS = [30, 90, 365] as const;
export type ApiKeyLifetimeDays = (typeof API_KEY_LIFETIMES_DAYS)[number];

export const API_KEY_NAME_MAX_LENGTH = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

// Keys are created, listed and revoked by admins and the owner only, and a
// key stops working once its author is neither.
const KEY_ROLES = ['owner', 'admin'];

export function canHoldApiKeys(role: string | null | undefined): boolean {
  return KEY_ROLES.includes(role ?? '');
}

// The stored scopes as one value: write includes read. Anything unknown
// reads as no scope, so the key is refused.
export function keyScope(stored: unknown): ApiKeyScope | null {
  if (!Array.isArray(stored)) return null;
  if (stored.includes('write')) return 'write';
  if (stored.includes('read')) return 'read';
  return null;
}

// What JwtAuthGuard reads: a write key passes everywhere, a read key only
// where a route allows reading.
export function scopesFor(scope: ApiKeyScope): ApiKeyScope[] {
  return scope === 'write' ? ['read', 'write'] : ['read'];
}

export function expiryFrom(now: Date, days: ApiKeyLifetimeDays): Date {
  return new Date(now.getTime() + days * DAY_MS);
}

export type KeyRefusal =
  | 'unknown'
  | 'revoked'
  | 'expired'
  | 'no-scope'
  | 'author-gone'
  | 'author-role';

export interface StoredKey {
  creatorId: string;
  workspaceId: string;
  deletedAt: Date | null;
  expiresAt: Date | null;
  scopes: unknown;
}

export interface KeyAuthor {
  id: string;
  role: string | null;
  disabled: boolean;
}

export type KeyDecision =
  | { ok: true; scope: ApiKeyScope }
  | { ok: false; refusal: KeyRefusal };

// A token is signed by Docmost, but the key behind it may have been revoked,
// may have run out, or its author may have lost the right to hold keys.
export function checkKey(
  key: StoredKey | undefined,
  token: { sub: string; workspaceId: string },
  author: KeyAuthor | undefined,
  now: Date,
): KeyDecision {
  if (
    !key ||
    key.creatorId !== token.sub ||
    key.workspaceId !== token.workspaceId
  ) {
    return { ok: false, refusal: 'unknown' };
  }
  if (key.deletedAt) return { ok: false, refusal: 'revoked' };
  if (!key.expiresAt || key.expiresAt.getTime() <= now.getTime()) {
    return { ok: false, refusal: 'expired' };
  }
  const scope = keyScope(key.scopes);
  if (!scope) return { ok: false, refusal: 'no-scope' };
  if (!author || author.disabled) return { ok: false, refusal: 'author-gone' };
  if (!canHoldApiKeys(author.role)) {
    return { ok: false, refusal: 'author-role' };
  }
  return { ok: true, scope };
}

// Last use is written at most once a minute: every API call would
// otherwise be a database write.
const LAST_USED_STEP_MS = 60 * 1000;

export function shouldTouchLastUsed(
  lastUsedAt: Date | null,
  now: Date,
): boolean {
  return (
    !lastUsedAt || now.getTime() - lastUsedAt.getTime() >= LAST_USED_STEP_MS
  );
}
