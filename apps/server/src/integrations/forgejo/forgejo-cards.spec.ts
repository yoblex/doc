import {
  commitCard,
  fileCard,
  issueCard,
  listCard,
  pullCard,
  repoCard,
} from './forgejo-cards';
import {
  AVATAR,
  CLOSED_ISSUE,
  COMMIT,
  DRAFT_PULL,
  MERGED_PULL,
  OPEN_PULL,
  REPO,
  SHA,
} from './forgejo.fixtures';

const URL_ = 'https://git.example.org/alice/lab-notes/x';
const PROVIDER = { provider: 'forgejo', providerIcon: 'forgejo' };

describe('Forgejo cards', () => {
  beforeAll(() => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-16T13:30:11Z'));
  });
  afterAll(() => jest.useRealTimers());

  it('closed issue', () => {
    expect(issueCard(CLOSED_ISSUE, 'alice/lab-notes', URL_)).toEqual({
      ...PROVIDER,
      title: 'Backups fail at night',
      description: '#1 · 2 days ago · alice',
      url: URL_,
      status: 'closed',
      statusColor: 'red',
      author: 'alice',
      authorAvatarUrl: AVATAR,
      metadata: {
        type: 'issue',
        number: 1,
        repo: 'alice/lab-notes',
        labels: ['backup'],
        assignees: ['alice'],
      },
    });
  });

  it('open pull request', () => {
    expect(pullCard(OPEN_PULL, 'alice/lab-notes', URL_)).toEqual({
      ...PROVIDER,
      title: 'Add readme',
      description: '#2 · 2 days ago · alice',
      url: URL_,
      status: 'open',
      statusColor: 'green',
      author: 'alice',
      authorAvatarUrl: AVATAR,
      metadata: {
        type: 'pr',
        number: 2,
        repo: 'alice/lab-notes',
        labels: [],
        draft: false,
        additions: 3,
        deletions: 0,
      },
    });
  });

  it.each([
    ['merged', MERGED_PULL, 'merged', 'violet'],
    ['draft', DRAFT_PULL, 'draft', 'gray'],
    ['closed', { ...OPEN_PULL, state: 'closed' }, 'closed', 'red'],
  ])('%s pull request state', (_name, pull, status, color) => {
    const card = pullCard(pull, 'alice/lab-notes', URL_);
    expect([card.status, card.statusColor]).toEqual([status, color]);
  });

  it('private repository', () => {
    expect(repoCard(REPO, URL_)).toEqual({
      ...PROVIDER,
      title: 'alice/lab-notes',
      description: 'Notes of the lab',
      url: URL_,
      status: 'Private',
      statusColor: 'gray',
      author: 'alice',
      authorAvatarUrl: AVATAR,
      metadata: {
        type: 'repo',
        repo: 'alice/lab-notes',
        stars: 0,
        forks: 0,
        language: undefined,
        defaultBranch: 'main',
      },
    });
  });

  it('public repository without description', () => {
    const card = repoCard({ ...REPO, private: false, description: '' }, URL_);
    expect([card.status, card.statusColor, card.description]).toEqual([
      'Public',
      'green',
      undefined,
    ]);
  });

  it('commit: first line of the message', () => {
    expect(commitCard(COMMIT, 'alice/lab-notes', URL_)).toEqual({
      ...PROVIDER,
      title: 'Add readme',
      description: '79ed882 · 2 days ago · alice',
      url: URL_,
      author: 'alice',
      authorAvatarUrl: AVATAR,
      metadata: {
        type: 'commit',
        sha: SHA,
        shortSha: '79ed882',
        repo: 'alice/lab-notes',
        stats: { total: 3, additions: 3, deletions: 0 },
      },
    });
  });

  it('commit by someone without a Forgejo account', () => {
    const card = commitCard(
      { ...COMMIT, author: null, commit: { ...COMMIT.commit, message: '' } },
      'alice/lab-notes',
      URL_,
    );
    expect([card.title, card.author, card.authorAvatarUrl]).toEqual([
      '79ed882',
      'alice',
      undefined,
    ]);
  });

  it('file on a branch', () => {
    expect(
      fileCard(
        {
          repo: 'alice/lab-notes',
          refKind: 'branch',
          ref: 'main',
          path: 'docs/readme.md',
          startLine: 2,
          endLine: 3,
        },
        URL_,
      ),
    ).toEqual({
      ...PROVIDER,
      title: 'readme.md#L2-L3',
      description: 'alice/lab-notes',
      url: URL_,
      metadata: {
        type: 'file',
        repo: 'alice/lab-notes',
        ref: 'main',
        path: 'docs/readme.md',
        startLine: 2,
        endLine: 3,
      },
    });
  });

  it('file at a commit shows the short commit', () => {
    const card = fileCard(
      { repo: 'alice/lab-notes', refKind: 'commit', ref: SHA, path: 'a.md' },
      URL_,
    );
    expect(card.description).toBe('alice/lab-notes · 79ed882');
  });

  it('list of pull requests', () => {
    expect(listCard(REPO, 'Pull requests', 'pulls-list', URL_)).toEqual({
      ...PROVIDER,
      title: 'Pull requests · alice/lab-notes',
      description: 'alice/lab-notes',
      url: URL_,
      author: 'alice',
      authorAvatarUrl: AVATAR,
      metadata: { type: 'pulls-list', repo: 'alice/lab-notes' },
    });
  });
});
