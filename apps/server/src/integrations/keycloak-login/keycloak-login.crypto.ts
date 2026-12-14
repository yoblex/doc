import { createHmac, timingSafeEqual } from 'node:crypto';

// What the browser carries between /login and /callback. Signed, not
// encrypted: the PKCE verifier is useless without the code Keycloak gives
// to the same browser, and the signature stops anyone from forging state.
export interface LoginState {
  state: string;
  nonce: string;
  verifier: string;
  redirect: string;
  expiresAt: number;
}

const STATE_PURPOSE = 'docmost-keycloak-login:state:v1';
const SERVICE_PURPOSE = 'docmost-keycloak-login:service-session:v1';

function mac(secret: string, purpose: string, payload: string): Buffer {
  return createHmac('sha256', secret).update(`${purpose}.${payload}`).digest();
}

function sameBytes(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

export function sealLoginState(state: LoginState, secret: string): string {
  const payload = Buffer.from(JSON.stringify(state)).toString('base64url');
  const signature = mac(secret, STATE_PURPOSE, payload).toString('base64url');
  return `${payload}.${signature}`;
}

function isLoginState(value: unknown): value is LoginState {
  const v = value as Partial<LoginState> | null;
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof v.state === 'string' &&
    typeof v.nonce === 'string' &&
    typeof v.verifier === 'string' &&
    typeof v.redirect === 'string' &&
    typeof v.expiresAt === 'number'
  );
}

export function openLoginState(
  sealed: string | undefined,
  secret: string,
  now: number,
): LoginState | null {
  const [payload, signature, extra] = (sealed ?? '').split('.');
  if (!payload || !signature || extra !== undefined) return null;

  const expected = mac(secret, STATE_PURPOSE, payload);
  if (!sameBytes(Buffer.from(signature, 'base64url'), expected)) return null;

  let state: unknown;
  try {
    state = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!isLoginState(state) || state.expiresAt <= now) return null;
  return state;
}

// The key a script inside the container shows to get a service session.
// Derived from APP_SECRET, so only root on the host can compute it.
export function serviceKey(secret: string): string {
  return mac(secret, SERVICE_PURPOSE, 'key').toString('hex');
}

export function isServiceKey(given: unknown, secret: string): boolean {
  if (typeof given !== 'string' || given.length === 0) return false;
  return sameBytes(Buffer.from(given), Buffer.from(serviceKey(secret)));
}
