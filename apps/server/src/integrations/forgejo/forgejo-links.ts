import {
  LinkDescription,
  UnfurlPattern,
} from '../../core/integration/registry/integration-provider.interface';
import { CANONICAL_PATH } from '../../core/integration/utils/canonical-path';
import { escapeForRegex } from '../../core/integration/utils/integration.utils';

// Kinds of Forgejo links that get a card; the value is stored by the core as
// the pattern type.
export const FORGEJO_LINK = {
  pullCommit: 'forgejo-pull-commit',
  pull: 'forgejo-pull',
  issue: 'forgejo-issue',
  commit: 'forgejo-commit',
  file: 'forgejo-file',
  pullsList: 'forgejo-pulls-list',
  issuesList: 'forgejo-issues-list',
  releasesList: 'forgejo-releases-list',
  repo: 'forgejo-repo',
} as const;

export type ForgejoLinkType = (typeof FORGEJO_LINK)[keyof typeof FORGEJO_LINK];

// First path segments Forgejo keeps for its own pages: no user or
// organization can have these names.
const RESERVED_SEGMENTS = [
  '-',
  'admin',
  'api',
  'assets',
  'avatars',
  'explore',
  'login',
  'notifications',
  'org',
  'repo',
  'user',
];
const NAME = '([a-zA-Z0-9_.-]+)';
const SHA = '([a-f0-9]{7,64})';
const END = '(?:[/?#]|$)';
const QUERY_AT_END = '/?(?:\\?[^#]*)?$';

// Groups: 1 owner, 2 repository, then the ones named for each kind.
export function buildForgejoPatterns(baseUrl: string): UnfurlPattern[] {
  const reserved = RESERVED_SEGMENTS.map(escapeForRegex).join('|');
  const repo = `^${escapeForRegex(baseUrl)}${CANONICAL_PATH}/(?!(?:${reserved})/)${NAME}/${NAME}`;
  const pattern = (type: ForgejoLinkType, tail: string): UnfurlPattern => ({
    type,
    regex: new RegExp(repo + tail),
  });
  return [
    // 3 number, 4 sha
    pattern(FORGEJO_LINK.pullCommit, `/pulls/(\\d+)/commits/${SHA}${END}`),
    // 3 number
    pattern(FORGEJO_LINK.pull, `/pulls/(\\d+)${END}`),
    pattern(FORGEJO_LINK.issue, `/issues/(\\d+)${END}`),
    // 3 sha
    pattern(FORGEJO_LINK.commit, `/commit/${SHA}${END}`),
    // 3 branch, tag or commit, 4 its first segment, 5 path, 6 and 7 lines
    pattern(
      FORGEJO_LINK.file,
      '/src/(branch|tag|commit)/([^/?#]+)/([^?#]+?)(?:\\?[^#]*)?(?:#L(\\d+)(?:-L(\\d+))?)?$',
    ),
    pattern(FORGEJO_LINK.pullsList, `/pulls${QUERY_AT_END}`),
    pattern(FORGEJO_LINK.issuesList, `/issues${QUERY_AT_END}`),
    pattern(FORGEJO_LINK.releasesList, `/releases(?:/[^?#]*)?${QUERY_AT_END}`),
    pattern(FORGEJO_LINK.repo, QUERY_AT_END),
  ];
}

// API path of a repository. The patterns already refuse "." and ".."; this
// keeps any other caller from walking out of /repos.
export function repoApiPath(owner: string, repo: string): string {
  if ([owner, repo].some((name) => name === '.' || name === '..')) {
    throw new Error('Forgejo repository path has a dot segment');
  }
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

export function fileLabel(
  path: string,
  startLine?: number,
  endLine?: number,
): string {
  const name = path.split('/').pop() || path;
  if (!startLine) return name;
  return endLine
    ? `${name}#L${startLine}-L${endLine}`
    : `${name}#L${startLine}`;
}

// What a member who has not connected Forgejo yet sees on the card.
export function describeForgejoLink(
  type: string,
  match: RegExpMatchArray,
): LinkDescription | null {
  const repo = `${match[1]}/${match[2]}`;
  switch (type) {
    case FORGEJO_LINK.pull:
      return { title: `Pull request #${match[3]}`, description: repo };
    case FORGEJO_LINK.pullCommit:
      return { title: `Commit ${match[4].slice(0, 7)}`, description: repo };
    case FORGEJO_LINK.issue:
      return { title: `Issue #${match[3]}`, description: repo };
    case FORGEJO_LINK.commit:
      return { title: `Commit ${match[3].slice(0, 7)}`, description: repo };
    case FORGEJO_LINK.file:
      return { title: fileLabel(match[5]), description: repo };
    case FORGEJO_LINK.pullsList:
      return { title: 'Pull requests', description: repo };
    case FORGEJO_LINK.issuesList:
      return { title: 'Issues', description: repo };
    case FORGEJO_LINK.releasesList:
      return { title: 'Releases', description: repo };
    case FORGEJO_LINK.repo:
      return { title: repo };
    default:
      return null;
  }
}
