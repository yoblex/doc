import { UnfurlResult } from '../../core/integration/registry/integration-provider.interface';
import { relativeTime } from '../../core/integration/utils/relative-time';
import { fileLabel } from './forgejo-links';

// The parts of Forgejo API answers (/api/v1, Gitea format) a card shows.
export interface ForgejoUser {
  id?: number;
  login?: string;
  full_name?: string;
  avatar_url?: string;
}

export interface ForgejoRepo {
  full_name: string;
  description?: string;
  private?: boolean;
  owner?: ForgejoUser;
  stars_count?: number;
  forks_count?: number;
  language?: string;
  default_branch?: string;
}

export interface ForgejoIssue {
  number: number;
  title: string;
  state: string;
  user?: ForgejoUser;
  labels?: { name: string }[] | null;
  assignees?: ForgejoUser[] | null;
  created_at?: string;
  updated_at?: string;
}

export interface ForgejoPull extends ForgejoIssue {
  merged?: boolean;
  draft?: boolean;
  additions?: number;
  deletions?: number;
}

export interface ForgejoCommit {
  sha: string;
  commit?: { message?: string; author?: { name?: string; date?: string } };
  author?: ForgejoUser | null;
  stats?: { total?: number; additions?: number; deletions?: number };
}

export interface FileLink {
  repo: string;
  refKind: string;
  ref: string;
  path: string;
  startLine?: number;
  endLine?: number;
}

const PROVIDER = { provider: 'forgejo', providerIcon: 'forgejo' } as const;

// Colors as Forgejo shows them: open green, closed red, merged purple.
const STATE_COLOR: Record<string, string> = {
  open: 'green',
  closed: 'red',
  merged: 'violet',
  draft: 'gray',
};

function line(...parts: (string | undefined)[]): string {
  return parts.filter(Boolean).join(' · ');
}

function when(item: { updated_at?: string; created_at?: string }) {
  const at = item.updated_at ?? item.created_at;
  return at ? relativeTime(at) : undefined;
}

export function pullState(pull: ForgejoPull): string {
  if (pull.merged) return 'merged';
  if (pull.draft) return 'draft';
  return pull.state;
}

export function issueCard(
  issue: ForgejoIssue,
  repo: string,
  url: string,
): UnfurlResult {
  const author = issue.user?.login;
  return {
    ...PROVIDER,
    title: issue.title,
    description: line(`#${issue.number}`, when(issue), author),
    url,
    status: issue.state,
    statusColor: STATE_COLOR[issue.state] ?? 'gray',
    author,
    authorAvatarUrl: issue.user?.avatar_url,
    metadata: {
      type: 'issue',
      number: issue.number,
      repo,
      labels: (issue.labels ?? []).map((label) => label.name),
      assignees: (issue.assignees ?? []).map((user) => user.login),
    },
  };
}

export function pullCard(
  pull: ForgejoPull,
  repo: string,
  url: string,
): UnfurlResult {
  const author = pull.user?.login;
  const state = pullState(pull);
  return {
    ...PROVIDER,
    title: pull.title,
    description: line(`#${pull.number}`, when(pull), author),
    url,
    status: state,
    statusColor: STATE_COLOR[state] ?? 'gray',
    author,
    authorAvatarUrl: pull.user?.avatar_url,
    metadata: {
      type: 'pr',
      number: pull.number,
      repo,
      labels: (pull.labels ?? []).map((label) => label.name),
      draft: pull.draft === true,
      additions: pull.additions,
      deletions: pull.deletions,
    },
  };
}

export function repoCard(data: ForgejoRepo, url: string): UnfurlResult {
  return {
    ...PROVIDER,
    title: data.full_name,
    description: data.description?.slice(0, 200) || undefined,
    url,
    status: data.private ? 'Private' : 'Public',
    statusColor: data.private ? 'gray' : 'green',
    author: data.owner?.login,
    authorAvatarUrl: data.owner?.avatar_url,
    metadata: {
      type: 'repo',
      repo: data.full_name,
      stars: data.stars_count,
      forks: data.forks_count,
      language: data.language || undefined,
      defaultBranch: data.default_branch,
    },
  };
}

export function commitCard(
  data: ForgejoCommit,
  repo: string,
  url: string,
): UnfurlResult {
  const shortSha = data.sha.slice(0, 7);
  const author = data.author?.login ?? data.commit?.author?.name;
  const date = data.commit?.author?.date;
  return {
    ...PROVIDER,
    title: data.commit?.message?.split('\n')[0] || shortSha,
    description: line(shortSha, date ? relativeTime(date) : undefined, author),
    url,
    author,
    authorAvatarUrl: data.author?.avatar_url,
    metadata: {
      type: 'commit',
      sha: data.sha,
      shortSha,
      repo,
      stats: data.stats,
    },
  };
}

// Made from the link alone: the path and lines are in the address.
export function fileCard(file: FileLink, url: string): UnfurlResult {
  const ref = file.refKind === 'commit' ? file.ref.slice(0, 7) : undefined;
  return {
    ...PROVIDER,
    title: fileLabel(file.path, file.startLine, file.endLine),
    description: line(file.repo, ref),
    url,
    metadata: {
      type: 'file',
      repo: file.repo,
      ref: file.ref,
      path: file.path,
      startLine: file.startLine,
      endLine: file.endLine,
    },
  };
}

export function listCard(
  data: ForgejoRepo,
  title: string,
  type: string,
  url: string,
): UnfurlResult {
  return {
    ...PROVIDER,
    title: `${title} · ${data.full_name}`,
    description: data.full_name,
    url,
    author: data.owner?.login,
    authorAvatarUrl: data.owner?.avatar_url,
    metadata: { type, repo: data.full_name },
  };
}
