import {
  canHoldApiKeys,
  checkKey,
  expiryFrom,
  keyScope,
  scopesFor,
  shouldTouchLastUsed,
  StoredKey,
} from './api-keys.policy';

const NOW = new Date('2026-06-01T12:00:00Z');
const token = { sub: 'user-1', workspaceId: 'ws-1' };
const author = { id: 'user-1', role: 'admin', disabled: false };

function key(patch: Partial<StoredKey> = {}): StoredKey {
  return {
    creatorId: 'user-1',
    workspaceId: 'ws-1',
    deletedAt: null,
    expiresAt: new Date('2026-07-01T12:00:00Z'),
    scopes: ['read'],
    ...patch,
  };
}

describe('canHoldApiKeys', () => {
  it.each([
    ['owner', true],
    ['admin', true],
    ['member', false],
    [null, false],
    [undefined, false],
  ])('%s -> %s', (role, expected) => {
    expect(canHoldApiKeys(role)).toBe(expected);
  });
});

describe('keyScope and scopesFor', () => {
  it.each([
    [['read', 'write'], 'write'],
    [['write'], 'write'],
    [['read'], 'read'],
    [[], null],
    [['admin'], null],
    ['read', null],
    [null, null],
  ])('stored %j reads as %s', (stored, expected) => {
    expect(keyScope(stored)).toBe(expected);
  });

  it('gives a write key both scopes and a read key only read', () => {
    expect(scopesFor('write')).toEqual(['read', 'write']);
    expect(scopesFor('read')).toEqual(['read']);
  });
});

describe('expiryFrom', () => {
  it('adds whole days', () => {
    expect(expiryFrom(NOW, 30).toISOString()).toBe('2026-07-01T12:00:00.000Z');
    expect(expiryFrom(NOW, 365).toISOString()).toBe('2027-06-01T12:00:00.000Z');
  });
});

describe('checkKey', () => {
  it('lets a live key of an admin through with its scope', () => {
    expect(checkKey(key(), token, author, NOW)).toEqual({
      ok: true,
      scope: 'read',
    });
  });

  it.each([
    ['no such key', undefined, author, 'unknown'],
    ['key of someone else', key({ creatorId: 'user-2' }), author, 'unknown'],
    [
      'key of another workspace',
      key({ workspaceId: 'ws-2' }),
      author,
      'unknown',
    ],
    ['revoked key', key({ deletedAt: NOW }), author, 'revoked'],
    ['expired key', key({ expiresAt: NOW }), author, 'expired'],
    ['key without expiry', key({ expiresAt: null }), author, 'expired'],
    ['key without scopes', key({ scopes: [] }), author, 'no-scope'],
    ['author deleted', key(), undefined, 'author-gone'],
    ['author disabled', key(), { ...author, disabled: true }, 'author-gone'],
    [
      'author now a member',
      key(),
      { ...author, role: 'member' },
      'author-role',
    ],
  ])('refuses: %s', (_name, stored, who, refusal) => {
    expect(checkKey(stored, token, who, NOW)).toEqual({ ok: false, refusal });
  });
});

describe('shouldTouchLastUsed', () => {
  it('writes the first use and then at most once a minute', () => {
    expect(shouldTouchLastUsed(null, NOW)).toBe(true);
    expect(shouldTouchLastUsed(new Date(NOW.getTime() - 59_000), NOW)).toBe(
      false,
    );
    expect(shouldTouchLastUsed(new Date(NOW.getTime() - 60_000), NOW)).toBe(
      true,
    );
  });
});
