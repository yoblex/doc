import {
  isServiceKey,
  LoginState,
  openLoginState,
  sealLoginState,
  serviceKey,
} from './keycloak-login.crypto';

const secret = 'a'.repeat(64);
const state: LoginState = {
  state: 'st',
  nonce: 'no',
  verifier: 've',
  redirect: '/s/lab',
  expiresAt: 1_000,
};

describe('login state cookie', () => {
  it('opens what it sealed before the deadline', () => {
    expect(openLoginState(sealLoginState(state, secret), secret, 999)).toEqual(
      state,
    );
  });

  it('refuses it at and after the deadline', () => {
    const sealed = sealLoginState(state, secret);
    expect(openLoginState(sealed, secret, 1_000)).toBeNull();
    expect(openLoginState(sealed, secret, 5_000)).toBeNull();
  });

  it('refuses a value signed with another secret', () => {
    const sealed = sealLoginState(state, 'b'.repeat(64));
    expect(openLoginState(sealed, secret, 0)).toBeNull();
  });

  it('refuses a payload changed after signing', () => {
    const [, signature] = sealLoginState(state, secret).split('.');
    const forged = Buffer.from(
      JSON.stringify({ ...state, redirect: '//evil.example' }),
    ).toString('base64url');
    expect(openLoginState(`${forged}.${signature}`, secret, 0)).toBeNull();
  });

  it.each([undefined, '', 'abc', 'a.b.c', '.', 'eyJ9.x'])(
    'refuses the malformed value %p',
    (value) => {
      expect(openLoginState(value, secret, 0)).toBeNull();
    },
  );

  it('refuses a correctly signed value of the wrong shape', () => {
    const payload = Buffer.from(JSON.stringify({ state: 'st' })).toString(
      'base64url',
    );
    const sealed = sealLoginState(state, secret);
    const trick = sealed.replace(/^[^.]+/, payload);
    expect(openLoginState(trick, secret, 0)).toBeNull();
  });
});

describe('service key', () => {
  it('accepts the key derived from the same secret only', () => {
    expect(isServiceKey(serviceKey(secret), secret)).toBe(true);
    expect(isServiceKey(serviceKey('b'.repeat(64)), secret)).toBe(false);
  });

  it.each([undefined, '', 42, ['x'], serviceKey(secret).slice(1)])(
    'refuses %p',
    (given) => {
      expect(isServiceKey(given, secret)).toBe(false);
    },
  );

  it('is not the secret itself', () => {
    expect(serviceKey(secret)).not.toContain(secret);
    expect(serviceKey(secret)).toMatch(/^[0-9a-f]{64}$/);
  });
});
