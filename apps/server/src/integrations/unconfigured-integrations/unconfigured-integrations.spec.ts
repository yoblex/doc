import { IntegrationRegistry } from '../../core/integration/registry/integration-registry';
import {
  IntegrationDefinition,
  IntegrationProvider,
} from '../../core/integration/registry/integration-provider.interface';
import { GitHubProvider } from '../../core/integration/providers/github/github.provider';
import { GitHubService } from '../../core/integration/providers/github/github.service';
import { FigmaProvider } from '../../core/integration/providers/figma/figma.provider';
import { FigmaService } from '../../core/integration/providers/figma/figma.service';
import { LinearProvider } from '../../core/integration/providers/linear/linear.provider';
import { LinearService } from '../../core/integration/providers/linear/linear.service';
import { ForgejoProvider } from '../forgejo/forgejo.provider';
import { ForgejoApi } from '../forgejo/forgejo-api';
import { UnconfiguredIntegrationsModule } from './unconfigured-integrations.module';

const KEYS = {
  INTEGRATION_GITHUB_CLIENT_ID: 'github-id',
  INTEGRATION_GITHUB_CLIENT_SECRET: 'github-secret',
  INTEGRATION_FIGMA_CLIENT_ID: 'figma-id',
  INTEGRATION_FIGMA_CLIENT_SECRET: 'figma-secret',
  INTEGRATION_LINEAR_CLIENT_ID: 'linear-id',
  INTEGRATION_LINEAR_CLIENT_SECRET: 'linear-secret',
};

class FakeProvider extends IntegrationProvider {
  constructor(public definition: IntegrationDefinition) {
    super();
  }
}

function fake(type: string, extra: Partial<IntegrationDefinition>) {
  return new FakeProvider({
    type,
    name: type,
    description: type,
    icon: type,
    capabilities: ['unfurl'],
    ...extra,
  });
}

// Docmost's own providers, registered as their modules do on start.
function coreProviders(): IntegrationProvider[] {
  return [
    new GitHubProvider({} as GitHubService),
    new FigmaProvider({} as FigmaService),
    new LinearProvider({} as LinearService),
  ];
}

// The list «Integrations» shows after Docmost has started with this
// environment. Providers read it when they are made, as on a real start.
function offered(
  env: Record<string, string>,
  providers: () => IntegrationProvider[] = coreProviders,
  cloud = false,
): string[] {
  Object.assign(process.env, env);
  const registry = new IntegrationRegistry(cloud);
  providers().forEach((provider) => registry.register(provider));
  new UnconfiguredIntegrationsModule(registry).onApplicationBootstrap();
  return registry.getAvailableIntegrations().map((d) => d.type);
}

describe('integrations without OAuth keys', () => {
  const saved = { ...process.env };

  beforeEach(() => {
    for (const name of Object.keys(process.env)) {
      if (name.startsWith('INTEGRATION_')) delete process.env[name];
    }
  });

  afterAll(() => {
    process.env = saved;
  });

  it('are not offered: GitHub, Figma and Linear without keys', () => {
    expect(offered({})).toEqual([]);
  });

  it('are offered once both the client ID and the secret are set', () => {
    expect(offered(KEYS)).toEqual(['github', 'figma', 'linear']);
  });

  it('need both keys: an ID or a secret alone is not enough', () => {
    expect(
      offered({
        INTEGRATION_GITHUB_CLIENT_ID: 'github-id',
        INTEGRATION_GITHUB_CLIENT_SECRET: 'github-secret',
        INTEGRATION_FIGMA_CLIENT_SECRET: 'figma-secret',
        INTEGRATION_LINEAR_CLIENT_ID: 'linear-id',
      }),
    ).toEqual(['github']);
  });

  it('stay hidden when Docmost hid them already, keys or not', () => {
    // Docmost Cloud offers GitHub, GitLab and Linear only.
    expect(offered(KEYS, coreProviders, true)).toEqual(['github', 'linear']);
  });

  it('are looked up by the shared credentials key, as Docmost reads them', () => {
    const auth = 'https://auth.example.org';
    const jira = () =>
      fake('jira', {
        capabilities: ['oauth', 'unfurl'],
        oauth: {
          authUrl: `${auth}/authorize`,
          tokenUrl: `${auth}/token`,
          scopes: [],
          credentialsKey: 'atlassian',
        },
      });
    expect(
      offered(
        {
          INTEGRATION_JIRA_CLIENT_ID: 'jira-id',
          INTEGRATION_JIRA_CLIENT_SECRET: 'jira-secret',
        },
        () => [jira()],
      ),
    ).toEqual([]);
    expect(
      offered(
        {
          INTEGRATION_ATLASSIAN_CLIENT_ID: 'atl-id',
          INTEGRATION_ATLASSIAN_CLIENT_SECRET: 'atl-secret',
        },
        () => [jira()],
      ),
    ).toEqual(['jira']);
  });

  it('do not touch integrations that need no OAuth app', () => {
    expect(offered({}, () => [fake('notes', {})])).toEqual(['notes']);
  });

  it('cover our Forgejo too: its address alone is not enough', () => {
    const forgejo = () => new ForgejoProvider({} as ForgejoApi);
    expect(
      offered({ INTEGRATION_FORGEJO_URL: 'https://git.example.org' }, () => [
        forgejo(),
      ]),
    ).toEqual([]);
    expect(
      offered(
        {
          INTEGRATION_FORGEJO_URL: 'https://git.example.org',
          INTEGRATION_FORGEJO_CLIENT_ID: 'forgejo-id',
          INTEGRATION_FORGEJO_CLIENT_SECRET: 'forgejo-secret',
        },
        () => [forgejo()],
      ),
    ).toEqual(['forgejo']);
  });
});
