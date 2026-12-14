// Answers of a throwaway Forgejo 17.0.3, cut to the fields the cards read.
import {
  ForgejoCommit,
  ForgejoIssue,
  ForgejoPull,
  ForgejoRepo,
  ForgejoUser,
} from './forgejo-cards';

export const AVATAR = 'https://git.example.org/avatars/2960a687c8031d3d';

export const USER: ForgejoUser = {
  id: 1,
  login: 'alice',
  full_name: '',
  avatar_url: AVATAR,
};

export const REPO: ForgejoRepo = {
  full_name: 'alice/lab-notes',
  description: 'Notes of the lab',
  private: true,
  owner: { id: 1, login: 'alice', avatar_url: AVATAR },
  stars_count: 0,
  forks_count: 0,
  language: '',
  default_branch: 'main',
};

export const CLOSED_ISSUE: ForgejoIssue = {
  number: 1,
  title: 'Backups fail at night',
  state: 'closed',
  user: { id: 1, login: 'alice', avatar_url: AVATAR },
  labels: [{ name: 'backup' }],
  assignees: [{ id: 1, login: 'alice', avatar_url: AVATAR }],
  created_at: '2026-12-14T13:30:11Z',
  updated_at: '2026-12-14T13:30:52Z',
};

export const OPEN_PULL: ForgejoPull = {
  number: 2,
  title: 'Add readme',
  state: 'open',
  merged: false,
  draft: false,
  additions: 3,
  deletions: 0,
  user: { id: 1, login: 'alice', avatar_url: AVATAR },
  labels: [],
  assignees: null,
  created_at: '2026-12-14T13:30:11Z',
  updated_at: '2026-12-14T13:30:11Z',
};

export const MERGED_PULL: ForgejoPull = {
  ...OPEN_PULL,
  number: 3,
  title: 'Add b',
  state: 'closed',
  merged: true,
};

export const DRAFT_PULL: ForgejoPull = {
  ...OPEN_PULL,
  number: 4,
  title: 'WIP: Add c',
  draft: true,
};

export const SHA = '79ed882d1b4ec38526ccb953c1740320381f2b04';

export const COMMIT: ForgejoCommit = {
  sha: SHA,
  commit: {
    message: 'Add readme\n\nLonger text',
    author: { name: 'alice', date: '2026-12-14T13:30:11Z' },
  },
  author: { id: 1, login: 'alice', avatar_url: AVATAR },
  stats: { total: 3, additions: 3, deletions: 0 },
};
