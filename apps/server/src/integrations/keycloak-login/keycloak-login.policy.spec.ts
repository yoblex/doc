import {
  decideAccess,
  KeycloakLoginSettings,
  loginErrorPath,
  nextRole,
  parseIdentity,
  planGroupSync,
  readSettings,
  safeRedirectPath,
} from './keycloak-login.policy';

const settings: KeycloakLoginSettings = {
  issuer: 'https://auth.example.test/realms/lab',
  clientId: 'docmost',
  clientSecret: 'secret',
  only: true,
  allowedGroups: ['wiki-admins', 'wiki-editors', 'wiki-viewers'],
  adminGroups: ['wiki-admins'],
  syncGroupPrefix: 'wiki-',
  buttonLabel: 'Войти через Keycloak',
  logoutWrapper: '',
};

const fullEnv = {
  KEYCLOAK_ISSUER: ' https://auth.example.test/realms/lab ',
  KEYCLOAK_CLIENT_ID: 'docmost',
  KEYCLOAK_CLIENT_SECRET: 'secret',
  KEYCLOAK_ONLY: 'true',
  KEYCLOAK_ALLOWED_GROUPS: 'Wiki-Admins, wiki-editors,,wiki-viewers',
  KEYCLOAK_ADMIN_GROUPS: 'wiki-admins',
  KEYCLOAK_SYNC_GROUP_PREFIX: 'WIKI-',
};

describe('readSettings', () => {
  it('turns the module off when no issuer is set', () => {
    expect(readSettings({})).toEqual({ enabled: false });
    expect(readSettings({ KEYCLOAK_ISSUER: '  ' })).toEqual({ enabled: false });
  });

  it('reads a full configuration, normalising lists and case', () => {
    expect(readSettings(fullEnv)).toEqual({ enabled: true, settings });
  });

  it('defaults to the password form staying available and no sync', () => {
    const state = readSettings({
      KEYCLOAK_ISSUER: 'https://auth.example.test/realms/lab',
      KEYCLOAK_CLIENT_ID: 'docmost',
      KEYCLOAK_CLIENT_SECRET: 'secret',
      KEYCLOAK_ALLOWED_GROUPS: 'wiki-editors',
    });
    expect(state).toEqual({
      enabled: true,
      settings: {
        ...settings,
        only: false,
        allowedGroups: ['wiki-editors'],
        adminGroups: [],
        syncGroupPrefix: '',
      },
    });
  });

  it.each([
    [{ KEYCLOAK_CLIENT_ID: '' }, /KEYCLOAK_CLIENT_ID/],
    [{ KEYCLOAK_CLIENT_SECRET: undefined }, /KEYCLOAK_CLIENT_SECRET/],
    [{ KEYCLOAK_ALLOWED_GROUPS: ' , ' }, /nobody could log in/],
    [{ KEYCLOAK_ISSUER: 'auth.example.test' }, /http\(s\) URL/],
    [{ KEYCLOAK_ONLY: 'yes' }, /KEYCLOAK_ONLY must be true or false/],
  ])('refuses a half-filled configuration %#', (patch, message) => {
    expect(() => readSettings({ ...fullEnv, ...patch })).toThrow(message);
  });
});

describe('parseIdentity', () => {
  const claims = {
    sub: 'sub-ipetrov',
    email: ' Work@Example.Test ',
    email_verified: true,
    name: 'Иван Петров',
    preferred_username: 'ipetrov',
    groups: ['/wiki-admins', 'VPN-Users', 'wiki-admins', ''],
  };

  it('takes sub, lower-case email, name and unique group names', () => {
    expect(parseIdentity(claims)).toEqual({
      ok: true,
      identity: {
        sub: 'sub-ipetrov',
        email: 'work@example.test',
        name: 'Иван Петров',
        groups: ['wiki-admins', 'vpn-users'],
      },
    });
  });

  it('builds the name from given and family name, then the login', () => {
    const named = (patch: object) => {
      const result = parseIdentity({ ...claims, name: undefined, ...patch });
      return result.ok === true ? result.identity.name : result.failure;
    };
    expect(named({ given_name: 'Иван', family_name: 'Петров' })).toBe(
      'Иван Петров',
    );
    expect(named({})).toBe('ipetrov');
    expect(named({ preferred_username: undefined })).toBe('work');
    expect(named({ given_name: 'А'.repeat(80) })).toBe('А'.repeat(50));
  });

  it('treats a missing groups claim as no groups', () => {
    const result = parseIdentity({ ...claims, groups: undefined });
    expect(result.ok && result.identity.groups).toEqual([]);
  });

  it.each([
    [{ sub: '' }, 'claims'],
    [{ sub: 42 }, 'claims'],
    [{ email: undefined }, 'no-email'],
    [{ email: 'not-an-email' }, 'no-email'],
    [{ email_verified: false }, 'no-email'],
    [{ email_verified: 'true' }, 'no-email'],
  ])('rejects %p as %s', (patch, failure) => {
    expect(parseIdentity({ ...claims, ...patch })).toEqual({
      ok: false,
      failure,
    });
  });
});

describe('decideAccess', () => {
  const identity = (groups: string[]) => ({
    sub: 's',
    email: 'e@example.test',
    name: 'n',
    groups,
  });

  it('lets in an admin group member as admin', () => {
    expect(
      decideAccess(identity(['wiki-admins', 'wiki-editors']), settings),
    ).toEqual({ allowed: true, role: 'admin' });
  });

  it('lets in editors and viewers as members', () => {
    expect(decideAccess(identity(['wiki-viewers']), settings)).toEqual({
      allowed: true,
      role: 'member',
    });
  });

  it('keeps out anybody without an allowed group', () => {
    expect(decideAccess(identity(['vpn-users']), settings)).toEqual({
      allowed: false,
      failure: 'no-group',
    });
    expect(decideAccess(identity([]), settings)).toEqual({
      allowed: false,
      failure: 'no-group',
    });
  });
});

describe('nextRole', () => {
  it.each([
    ['owner', 'member', null],
    ['owner', 'admin', null],
    ['admin', 'admin', null],
    ['member', 'member', null],
    ['member', 'admin', 'admin'],
    ['admin', 'member', 'member'],
    [null, 'member', 'member'],
  ])('%s wanted as %s becomes %s', (current, wanted, expected) => {
    expect(nextRole(current, wanted as 'admin' | 'member')).toBe(expected);
  });
});

describe('planGroupSync', () => {
  const groups = [
    { id: 'g-admins', name: 'wiki-admins' },
    { id: 'g-editors', name: 'Wiki-Editors' },
    { id: 'g-viewers', name: 'wiki-viewers' },
    { id: 'g-everyone', name: 'Everyone' },
    { id: 'g-manual', name: 'Writers' },
  ];

  it('adds missing synced groups and removes the ones Keycloak dropped', () => {
    expect(
      planGroupSync(
        ['wiki-editors', 'vpn-users'],
        groups,
        ['g-admins', 'g-everyone', 'g-manual'],
        'wiki-',
      ),
    ).toEqual({ add: ['g-editors'], remove: ['g-admins'] });
  });

  it('changes nothing when membership already matches', () => {
    expect(
      planGroupSync(['wiki-viewers'], groups, ['g-viewers'], 'wiki-'),
    ).toEqual({ add: [], remove: [] });
  });

  it('never touches groups outside the prefix or when sync is off', () => {
    expect(
      planGroupSync([], groups, ['g-everyone', 'g-manual'], 'wiki-'),
    ).toEqual({ add: [], remove: [] });
    expect(planGroupSync(['wiki-admins'], groups, [], '')).toEqual({
      add: [],
      remove: [],
    });
  });
});

describe('safeRedirectPath', () => {
  it.each([
    ['/s/lab/p/keycloak-abc', '/s/lab/p/keycloak-abc'],
    ['/s/lab/p/x?tab=1#h', '/s/lab/p/x?tab=1#h'],
    ['/s/lab/../home', '/s/home'],
    ['/%D0%B4%D0%BE%D0%BA', '/%D0%B4%D0%BE%D0%BA'],
  ])('keeps the same-origin path %s', (input, expected) => {
    expect(safeRedirectPath(input)).toBe(expected);
  });

  it.each([
    undefined,
    42,
    '',
    'home',
    '//evil.example',
    '/\\evil.example',
    'https://evil.example/',
    '/redirect?to=https://evil.example',
    '/javascript:alert(1)',
    '/ /space',
    '/tab\there',
    '/zero​width',
    '/' + 'a'.repeat(2048),
  ])('falls back to /home for %p', (input) => {
    expect(safeRedirectPath(input)).toBe('/home');
  });
});

describe('loginErrorPath', () => {
  it('puts the failure code into the login page address', () => {
    expect(loginErrorPath('no-group')).toBe('/login?keycloak_error=no-group');
  });
});
