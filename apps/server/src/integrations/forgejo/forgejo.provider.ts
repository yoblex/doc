import { Injectable, Logger } from '@nestjs/common';
import {
  IntegrationDefinition,
  IntegrationProvider,
  LinkDescription,
  OAuthConfig,
  ProviderAccount,
  ResolveAccountOpts,
  UnfurlOpts,
  UnfurlPattern,
  UnfurlResult,
} from '../../core/integration/registry/integration-provider.interface';
import {
  normalizeBaseUrl,
  toProviderAccount,
} from '../../core/integration/utils/integration.utils';
import { ForgejoApi } from './forgejo-api';
import {
  commitCard,
  fileCard,
  ForgejoCommit,
  ForgejoIssue,
  ForgejoPull,
  ForgejoRepo,
  ForgejoUser,
  issueCard,
  listCard,
  pullCard,
  repoCard,
} from './forgejo-cards';
import {
  buildForgejoPatterns,
  describeForgejoLink,
  FORGEJO_LINK,
  repoApiPath,
} from './forgejo-links';

// Read only: cards never need more, and a leaked token cannot write.
export const FORGEJO_SCOPES = ['read:repository', 'read:issue', 'read:user'];

const LISTS: Record<string, string> = {
  [FORGEJO_LINK.pullsList]: 'Pull requests',
  [FORGEJO_LINK.issuesList]: 'Issues',
  [FORGEJO_LINK.releasesList]: 'Releases',
};

function oauthConfig(baseUrl: string): OAuthConfig {
  return {
    authUrl: `${baseUrl}/login/oauth/authorize`,
    tokenUrl: `${baseUrl}/login/oauth/access_token`,
    scopes: FORGEJO_SCOPES,
  };
}

function lineNumber(value: string | undefined): number | undefined {
  return value ? parseInt(value, 10) : undefined;
}

// Link cards for one Forgejo server, INTEGRATION_FORGEJO_URL. Every member
// connects their own Forgejo account, so a card shows only what that member
// may see. Without the address the integration is not offered.
@Injectable()
export class ForgejoProvider extends IntegrationProvider {
  private readonly logger = new Logger(ForgejoProvider.name);
  private readonly baseUrl: string | null;
  definition: IntegrationDefinition;

  constructor(private readonly api: ForgejoApi) {
    super();
    const configured = process.env.INTEGRATION_FORGEJO_URL;
    this.baseUrl = configured ? normalizeBaseUrl(configured) : null;
    if (configured && !this.baseUrl) {
      this.logger.warn(
        'INTEGRATION_FORGEJO_URL is not a valid http(s) URL; Forgejo cards are off',
      );
    }
    this.definition = {
      type: 'forgejo',
      name: 'Forgejo',
      description:
        'Link previews for repositories, issues, pull requests, commits, and files',
      icon: 'forgejo',
      capabilities: ['oauth', 'unfurl'],
      ...(this.baseUrl ? { oauth: oauthConfig(this.baseUrl) } : {}),
      hidden: !this.baseUrl,
    };
  }

  getOAuthConfig(): OAuthConfig {
    return oauthConfig(this.requireBaseUrl());
  }

  // The configured host only, so a member's token never leaves for another server.
  getUnfurlPatterns(): UnfurlPattern[] {
    return this.baseUrl ? buildForgejoPatterns(this.baseUrl) : [];
  }

  getUnfurlHosts(): string[] {
    return this.baseUrl ? [new URL(this.baseUrl).hostname] : [];
  }

  async resolveAccount(opts: ResolveAccountOpts): Promise<ProviderAccount> {
    const user = await this.read<ForgejoUser>(opts.accessToken, '/user');
    return toProviderAccount({
      id: user.id,
      displayName: user.full_name,
      username: user.login,
    });
  }

  async unfurl(opts: UnfurlOpts): Promise<UnfurlResult> {
    const { match, patternType, url, accessToken } = opts;
    const repo = `${match[1]}/${match[2]}`;
    const repoPath = repoApiPath(match[1], match[2]);
    const read = <T>(path: string) => this.read<T>(accessToken, path);

    switch (patternType) {
      case FORGEJO_LINK.pull:
        return pullCard(
          await read<ForgejoPull>(`${repoPath}/pulls/${match[3]}`),
          repo,
          url,
        );
      case FORGEJO_LINK.issue:
        return issueCard(
          await read<ForgejoIssue>(`${repoPath}/issues/${match[3]}`),
          repo,
          url,
        );
      case FORGEJO_LINK.commit:
      case FORGEJO_LINK.pullCommit: {
        const sha = patternType === FORGEJO_LINK.commit ? match[3] : match[4];
        return commitCard(
          await read<ForgejoCommit>(`${repoPath}/git/commits/${sha}`),
          repo,
          url,
        );
      }
      case FORGEJO_LINK.file:
        return fileCard(
          {
            repo,
            refKind: match[3],
            ref: match[4],
            path: match[5],
            startLine: lineNumber(match[6]),
            endLine: lineNumber(match[7]),
          },
          url,
        );
      case FORGEJO_LINK.repo:
        return repoCard(await read<ForgejoRepo>(repoPath), url);
      case FORGEJO_LINK.pullsList:
      case FORGEJO_LINK.issuesList:
      case FORGEJO_LINK.releasesList:
        return listCard(
          await read<ForgejoRepo>(repoPath),
          LISTS[patternType],
          patternType.replace('forgejo-', ''),
          url,
        );
      default:
        throw new Error(`Unknown Forgejo link type: ${patternType}`);
    }
  }

  describeLink(
    patternType: string,
    match: RegExpMatchArray,
  ): LinkDescription | null {
    return describeForgejoLink(patternType, match);
  }

  private read<T>(accessToken: string, path: string): Promise<T> {
    return this.api.get<T>(this.requireBaseUrl(), accessToken, path);
  }

  private requireBaseUrl(): string {
    if (!this.baseUrl) {
      throw new Error('INTEGRATION_FORGEJO_URL is not set');
    }
    return this.baseUrl;
  }
}
