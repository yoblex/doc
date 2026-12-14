// Rules of the Keycloak login: settings, identity, access, role, group sync,
// redirect paths. Pure functions only: no Docmost, no network, no Node APIs.
// keycloak-login.boundary.spec.ts fails if this file imports anything.

export type WorkspaceRole = 'admin' | 'member';

export type LoginFailure =
  | 'state'
  | 'keycloak'
  | 'claims'
  | 'no-email'
  | 'no-group'
  | 'disabled'
  | 'account-taken';

export interface KeycloakLoginSettings {
  issuer: string;
  clientId: string;
  clientSecret: string;
  only: boolean;
  allowedGroups: string[];
  adminGroups: string[];
  syncGroupPrefix: string;
  buttonLabel: string;
  logoutWrapper: string;
}

export type SettingsState =
  | { enabled: false }
  | { enabled: true; settings: KeycloakLoginSettings };

export interface Identity {
  sub: string;
  email: string;
  name: string;
  groups: string[];
}

export type AccessDecision =
  | { allowed: false; failure: LoginFailure }
  | { allowed: true; role: WorkspaceRole };

export interface NamedGroup {
  id: string;
  name: string;
}

export const DEFAULT_REDIRECT = '/home';

// Docmost addresses (POST, under /api) that make accounts or passwords.
// With the module on, people come from Keycloak only, so these answer 404.
// The password login stays: it is the owner's fallback (KEYCLOAK_ONLY=false).
export const CLOSED_ROUTES = [
  'auth/change-password',
  'auth/forgot-password',
  'auth/password-reset',
  'auth/verify-token',
  'workspace/invites/info',
  'workspace/invites/create',
  'workspace/invites/resend',
  'workspace/invites/revoke',
  'workspace/invites/accept',
  'workspace/invites/link',
] as const;
const MAX_NAME_LENGTH = 50;
const MAX_REDIRECT_LENGTH = 2048;

type Env = Record<string, string | undefined>;

function list(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);
}

function flag(name: string, value: string | undefined): boolean {
  const normalized = (value ?? '').trim().toLowerCase();
  if (normalized === '' || normalized === 'false') return false;
  if (normalized === 'true') return true;
  throw new Error(`${name} must be true or false, got "${value}"`);
}

// Reads KEYCLOAK_* variables. No KEYCLOAK_ISSUER means the module is off.
// A half-filled configuration is an error: Docmost must not start with a
// login that silently lets nobody in, or everybody.
export function readSettings(env: Env): SettingsState {
  const issuer = (env.KEYCLOAK_ISSUER ?? '').trim();
  if (issuer === '') return { enabled: false };

  const missing = ['KEYCLOAK_CLIENT_ID', 'KEYCLOAK_CLIENT_SECRET'].filter(
    (name) => (env[name] ?? '').trim() === '',
  );
  if (missing.length > 0) {
    throw new Error(`KEYCLOAK_ISSUER is set, but ${missing.join(', ')} not`);
  }
  if (!/^https?:\/\//.test(issuer)) {
    throw new Error('KEYCLOAK_ISSUER must be an http(s) URL');
  }

  const allowedGroups = list(env.KEYCLOAK_ALLOWED_GROUPS);
  if (allowedGroups.length === 0) {
    throw new Error('KEYCLOAK_ALLOWED_GROUPS is empty: nobody could log in');
  }

  return {
    enabled: true,
    settings: {
      issuer,
      clientId: env.KEYCLOAK_CLIENT_ID.trim(),
      clientSecret: env.KEYCLOAK_CLIENT_SECRET.trim(),
      only: flag('KEYCLOAK_ONLY', env.KEYCLOAK_ONLY),
      allowedGroups,
      adminGroups: list(env.KEYCLOAK_ADMIN_GROUPS),
      syncGroupPrefix: (env.KEYCLOAK_SYNC_GROUP_PREFIX ?? '')
        .trim()
        .toLowerCase(),
      buttonLabel:
        (env.KEYCLOAK_BUTTON_LABEL ?? '').trim() || 'Войти через Keycloak',
      logoutWrapper: (env.KEYCLOAK_LOGOUT_WRAPPER ?? '').trim(),
    },
  };
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

// Keycloak sends group names, or full paths when the mapper has full.path on.
function groupName(value: unknown): string {
  return text(value).replace(/^\//, '').toLowerCase();
}

export function parseIdentity(
  claims: Record<string, unknown>,
): { ok: true; identity: Identity } | { ok: false; failure: LoginFailure } {
  const sub = text(claims.sub);
  if (sub === '') return { ok: false, failure: 'claims' };

  const email = text(claims.email).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+$/.test(email) || claims.email_verified !== true) {
    return { ok: false, failure: 'no-email' };
  }

  const fullName = [text(claims.given_name), text(claims.family_name)]
    .filter(Boolean)
    .join(' ');
  const name = (
    text(claims.name) ||
    fullName ||
    text(claims.preferred_username) ||
    email.split('@')[0]
  ).slice(0, MAX_NAME_LENGTH);

  const groups = Array.isArray(claims.groups)
    ? [...new Set(claims.groups.map(groupName).filter(Boolean))]
    : [];

  return { ok: true, identity: { sub, email, name, groups } };
}

export function decideAccess(
  identity: Identity,
  settings: KeycloakLoginSettings,
): AccessDecision {
  const has = (wanted: string[]) =>
    identity.groups.some((group) => wanted.includes(group));

  if (!has(settings.allowedGroups)) {
    return { allowed: false, failure: 'no-group' };
  }
  return {
    allowed: true,
    role: has(settings.adminGroups) ? 'admin' : 'member',
  };
}

// The owner keeps the owner role whatever the groups say: demoting the only
// owner of a workspace from a login callback would lock the workspace.
export function nextRole(
  current: string | null,
  wanted: WorkspaceRole,
): WorkspaceRole | null {
  if (current === 'owner' || current === wanted) return null;
  return wanted;
}

// Docmost groups named after a Keycloak group (with the sync prefix) follow
// the Keycloak membership; other Docmost groups are left alone.
export function planGroupSync(
  identityGroups: string[],
  workspaceGroups: NamedGroup[],
  memberOf: string[],
  prefix: string,
): { add: string[]; remove: string[] } {
  if (prefix === '') return { add: [], remove: [] };

  const wanted = new Set(identityGroups);
  const current = new Set(memberOf);
  const add: string[] = [];
  const remove: string[] = [];

  for (const group of workspaceGroups) {
    const name = group.name.trim().toLowerCase();
    if (!name.startsWith(prefix)) continue;
    if (wanted.has(name) && !current.has(group.id)) add.push(group.id);
    if (!wanted.has(name) && current.has(group.id)) remove.push(group.id);
  }
  return { add, remove };
}

// Same-origin path only: "/s/lab/p/x?y#z" passes, "//evil", "https://..",
// "/\evil", "javascript:" and control characters fall back to /home.
export function safeRedirectPath(input: unknown): string {
  if (typeof input !== 'string' || input.length > MAX_REDIRECT_LENGTH) {
    return DEFAULT_REDIRECT;
  }
  if (/[\s\\]|\p{C}/u.test(input)) return DEFAULT_REDIRECT;
  if (!input.startsWith('/') || input.startsWith('//')) return DEFAULT_REDIRECT;
  if (input.toLowerCase().includes('://')) return DEFAULT_REDIRECT;
  if (/^\/[a-z][a-z0-9+\-.]*:/i.test(input)) return DEFAULT_REDIRECT;

  const base = 'http://docmost.invalid';
  let resolved: URL;
  try {
    resolved = new URL(input, base);
  } catch {
    return DEFAULT_REDIRECT;
  }
  if (resolved.origin !== base || resolved.pathname.startsWith('//')) {
    return DEFAULT_REDIRECT;
  }
  return resolved.pathname + resolved.search + resolved.hash;
}

export function loginErrorPath(failure: LoginFailure | 'internal'): string {
  return `/login?keycloak_error=${encodeURIComponent(failure)}`;
}
