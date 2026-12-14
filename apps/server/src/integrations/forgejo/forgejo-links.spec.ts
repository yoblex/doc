import {
  buildForgejoPatterns,
  describeForgejoLink,
  fileLabel,
  FORGEJO_LINK,
  repoApiPath,
} from './forgejo-links';

const BASE = 'https://git.example.org';
const SHA = '79ed882d1b4ec38526ccb953c1740320381f2b04';
const REPO = `${BASE}/alice/lab-notes`;

// The core takes the first pattern that matches, in this order.
function firstMatch(url: string, base = BASE) {
  for (const pattern of buildForgejoPatterns(base)) {
    const match = url.match(pattern.regex);
    if (match) return { type: pattern.type, groups: match.slice(1) };
  }
  return null;
}

describe('buildForgejoPatterns', () => {
  it.each([
    [`${REPO}/pulls/2`, FORGEJO_LINK.pull, ['alice', 'lab-notes', '2']],
    [`${REPO}/pulls/2/files`, FORGEJO_LINK.pull, ['alice', 'lab-notes', '2']],
    [
      `${REPO}/pulls/2#issuecomment-7`,
      FORGEJO_LINK.pull,
      ['alice', 'lab-notes', '2'],
    ],
    [
      `${REPO}/pulls/2/commits/${SHA}`,
      FORGEJO_LINK.pullCommit,
      ['alice', 'lab-notes', '2', SHA],
    ],
    [`${REPO}/issues/1`, FORGEJO_LINK.issue, ['alice', 'lab-notes', '1']],
    [`${REPO}/issues/1?x=1`, FORGEJO_LINK.issue, ['alice', 'lab-notes', '1']],
    [`${REPO}/commit/${SHA}`, FORGEJO_LINK.commit, ['alice', 'lab-notes', SHA]],
    [
      `${REPO}/src/branch/main/docs/readme.md#L2-L3`,
      FORGEJO_LINK.file,
      ['alice', 'lab-notes', 'branch', 'main', 'docs/readme.md', '2', '3'],
    ],
    [
      `${REPO}/src/commit/${SHA}/readme.md#L5`,
      FORGEJO_LINK.file,
      ['alice', 'lab-notes', 'commit', SHA, 'readme.md', '5', undefined],
    ],
    [`${REPO}/pulls`, FORGEJO_LINK.pullsList, ['alice', 'lab-notes']],
    [
      `${REPO}/issues?state=closed`,
      FORGEJO_LINK.issuesList,
      ['alice', 'lab-notes'],
    ],
    [
      `${REPO}/releases/tag/v1.0`,
      FORGEJO_LINK.releasesList,
      ['alice', 'lab-notes'],
    ],
    [REPO, FORGEJO_LINK.repo, ['alice', 'lab-notes']],
    [`${REPO}/`, FORGEJO_LINK.repo, ['alice', 'lab-notes']],
  ])('%s is %s', (url, type, groups) => {
    const found = firstMatch(url);
    expect(found?.type).toBe(type);
    expect(found?.groups.slice(0, groups.length)).toEqual(groups);
  });

  it.each([
    ['another host', 'https://github.com/alice/lab-notes/pulls/2'],
    [
      'a host that only starts the same',
      'https://git.example.org.evil.test/a/b',
    ],
    ['a page of Forgejo itself', `${BASE}/explore/repos`],
    ['user settings', `${BASE}/user/settings`],
    ['the API', `${BASE}/api/v1/repos/alice/lab-notes`],
    ['a dot segment', `${BASE}/alice/../bob/lab-notes/issues/1`],
    ['an encoded dot segment', `${BASE}/alice/%2e%2e/lab-notes/issues/1`],
    ['a number glued to text', `${REPO}/issues/1abc`],
    ['repository settings', `${REPO}/settings`],
    ['an owner alone', `${BASE}/alice`],
  ])('%s gets no card', (_case, url) => {
    expect(firstMatch(url)).toBeNull();
  });

  it('works under a path prefix', () => {
    const base = 'https://example.org/forgejo';
    expect(firstMatch(`${base}/alice/lab-notes/issues/1`, base)?.type).toBe(
      FORGEJO_LINK.issue,
    );
    expect(firstMatch('https://example.org/alice/lab-notes', base)).toBeNull();
  });
});

describe('describeForgejoLink', () => {
  function describeUrl(url: string) {
    const pattern = buildForgejoPatterns(BASE).find((p) => p.regex.test(url))!;
    return describeForgejoLink(pattern.type, url.match(pattern.regex)!);
  }

  it.each([
    [
      `${REPO}/pulls/2`,
      { title: 'Pull request #2', description: 'alice/lab-notes' },
    ],
    [
      `${REPO}/pulls/2/commits/${SHA}`,
      { title: 'Commit 79ed882', description: 'alice/lab-notes' },
    ],
    [`${REPO}/issues/1`, { title: 'Issue #1', description: 'alice/lab-notes' }],
    [
      `${REPO}/commit/${SHA}`,
      { title: 'Commit 79ed882', description: 'alice/lab-notes' },
    ],
    [
      `${REPO}/src/branch/main/docs/readme.md`,
      { title: 'readme.md', description: 'alice/lab-notes' },
    ],
    [
      `${REPO}/pulls`,
      { title: 'Pull requests', description: 'alice/lab-notes' },
    ],
    [`${REPO}/issues`, { title: 'Issues', description: 'alice/lab-notes' }],
    [`${REPO}/releases`, { title: 'Releases', description: 'alice/lab-notes' }],
    [REPO, { title: 'alice/lab-notes' }],
  ])('%s', (url, expected) => {
    expect(describeUrl(url)).toEqual(expected);
  });

  it('knows nothing of other types', () => {
    expect(describeForgejoLink('github-pr', ['', 'a', 'b'])).toBeNull();
  });
});

describe('repoApiPath', () => {
  it('encodes the names', () => {
    expect(repoApiPath('alice', 'lab notes')).toBe('/repos/alice/lab%20notes');
  });

  it.each([['.'], ['..']])('refuses %s', (name) => {
    expect(() => repoApiPath('alice', name)).toThrow('dot segment');
  });
});

describe('fileLabel', () => {
  it('names the file and its lines', () => {
    expect([
      fileLabel('docs/readme.md'),
      fileLabel('docs/readme.md', 5),
      fileLabel('docs/readme.md', 2, 3),
    ]).toEqual(['readme.md', 'readme.md#L5', 'readme.md#L2-L3']);
  });
});
