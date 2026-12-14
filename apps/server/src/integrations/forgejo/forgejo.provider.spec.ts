import { Logger } from '@nestjs/common';
import { IntegrationRegistry } from '../../core/integration/registry/integration-registry';
import { ForgejoApi } from './forgejo-api';
import { ForgejoProvider } from './forgejo.provider';
import {
  CLOSED_ISSUE,
  COMMIT,
  MERGED_PULL,
  REPO,
  SHA,
  USER,
} from './forgejo.fixtures';

const BASE = 'https://git.example.org';
const LINK = `${BASE}/alice/lab-notes`;

// Answers by API path, as a Forgejo server would.
const ANSWERS: Record<string, unknown> = {
  '/user': USER,
  '/repos/alice/lab-notes': REPO,
  '/repos/alice/lab-notes/issues/1': CLOSED_ISSUE,
  '/repos/alice/lab-notes/pulls/3': MERGED_PULL,
  [`/repos/alice/lab-notes/git/commits/${SHA}`]: COMMIT,
};

function build(url: string | undefined) {
  if (url === undefined) delete process.env.INTEGRATION_FORGEJO_URL;
  else process.env.INTEGRATION_FORGEJO_URL = url;
  const calls: string[] = [];
  const api = {
    get: jest.fn(async (base: string, token: string, path: string) => {
      calls.push(`${base} ${token} ${path}`);
      if (!(path in ANSWERS)) throw new Error(`no answer for ${path}`);
      return ANSWERS[path];
    }),
  };
  const provider = new ForgejoProvider(api as unknown as ForgejoApi);
  return { provider, calls };
}

async function unfurl(provider: ForgejoProvider, url: string) {
  const pattern = provider.getUnfurlPatterns().find((p) => p.regex.test(url));
  if (!pattern) return null;
  return provider.unfurl({
    url,
    accessToken: 't0k',
    match: url.match(pattern.regex)!,
    patternType: pattern.type,
    userId: 'u1',
    integrationId: 'i1',
  });
}

describe('ForgejoProvider', () => {
  const original = process.env.INTEGRATION_FORGEJO_URL;
  afterEach(() => {
    if (original === undefined) delete process.env.INTEGRATION_FORGEJO_URL;
    else process.env.INTEGRATION_FORGEJO_URL = original;
    jest.restoreAllMocks();
  });

  describe('without INTEGRATION_FORGEJO_URL', () => {
    it('is not offered and matches no link', () => {
      const { provider } = build(undefined);
      const registry = new IntegrationRegistry();
      registry.register(provider);
      expect(registry.getAvailableIntegrations()).toEqual([]);
      expect(provider.definition.oauth).toBeUndefined();
      expect(provider.getUnfurlPatterns()).toEqual([]);
      expect(provider.getUnfurlHosts()).toEqual([]);
      expect(() => provider.getOAuthConfig()).toThrow(
        'INTEGRATION_FORGEJO_URL',
      );
    });

    it('treats a bad address as none and says so', () => {
      const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const { provider } = build('git.example.org');
      expect(provider.definition.hidden).toBe(true);
      expect(warn).toHaveBeenCalledWith(
        expect.stringContaining('INTEGRATION_FORGEJO_URL'),
      );
    });
  });

  describe('with INTEGRATION_FORGEJO_URL', () => {
    it('is offered with read-only OAuth on that server', () => {
      const { provider } = build(`${BASE}/`);
      const registry = new IntegrationRegistry();
      registry.register(provider);
      expect(registry.getAvailableIntegrations().map((d) => d.type)).toEqual([
        'forgejo',
      ]);
      const expected = {
        authUrl: `${BASE}/login/oauth/authorize`,
        tokenUrl: `${BASE}/login/oauth/access_token`,
        scopes: ['read:repository', 'read:issue', 'read:user'],
      };
      expect(provider.definition.oauth).toEqual(expected);
      expect(provider.getOAuthConfig()).toEqual(expected);
      expect(provider.getUnfurlHosts()).toEqual(['git.example.org']);
    });

    it('is not found by URL alone: the core asks the installed integrations', () => {
      const { provider } = build(BASE);
      const registry = new IntegrationRegistry();
      registry.register(provider);
      expect(registry.findUnfurlProvider(`${LINK}/issues/1`)).toBeNull();
    });

    it('reads the account behind a token', async () => {
      const { provider, calls } = build(BASE);
      expect(
        await provider.resolveAccount({
          accessToken: 't0k',
          tokenResponse: {},
        }),
      ).toEqual({ id: '1', username: 'alice' });
      expect(calls).toEqual([`${BASE} t0k /user`]);
    });

    it.each([
      [
        `${LINK}/issues/1`,
        '/repos/alice/lab-notes/issues/1',
        'Backups fail at night',
      ],
      [`${LINK}/pulls/3`, '/repos/alice/lab-notes/pulls/3', 'Add b'],
      [
        `${LINK}/commit/${SHA}`,
        `/repos/alice/lab-notes/git/commits/${SHA}`,
        'Add readme',
      ],
      [
        `${LINK}/pulls/3/commits/${SHA}`,
        `/repos/alice/lab-notes/git/commits/${SHA}`,
        'Add readme',
      ],
      [LINK, '/repos/alice/lab-notes', 'alice/lab-notes'],
      [`${LINK}/issues`, '/repos/alice/lab-notes', 'Issues · alice/lab-notes'],
      [
        `${LINK}/releases`,
        '/repos/alice/lab-notes',
        'Releases · alice/lab-notes',
      ],
    ])('%s reads %s with the member token', async (url, path, title) => {
      const { provider, calls } = build(BASE);
      const card = await unfurl(provider, url);
      expect(card?.title).toBe(title);
      expect(card?.url).toBe(url);
      expect(calls).toEqual([`${BASE} t0k ${path}`]);
    });

    it('makes a file card from the link alone', async () => {
      const { provider, calls } = build(BASE);
      const card = await unfurl(provider, `${LINK}/src/branch/main/a/b.md#L4`);
      expect(card?.title).toBe('b.md#L4');
      expect(calls).toEqual([]);
    });

    it('leaves other servers alone', async () => {
      const { provider } = build(BASE);
      expect(
        await unfurl(provider, 'https://other.example.org/a/b/issues/1'),
      ).toBeNull();
    });

    it('refuses a pattern type it does not know', async () => {
      const { provider } = build(BASE);
      await expect(
        provider.unfurl({
          url: LINK,
          accessToken: 't0k',
          match: LINK.match(/(alice)\/(lab-notes)/)!,
          patternType: 'forgejo-wiki',
          userId: 'u1',
          integrationId: 'i1',
        }),
      ).rejects.toThrow('Unknown Forgejo link type');
    });
  });
});
