import { credentialEnvKey } from '../../core/integration/oauth/credential-env';
import { IntegrationDefinition } from '../../core/integration/registry/integration-provider.interface';

const FIELDS = ['CLIENT_ID', 'CLIENT_SECRET'] as const;

// True for an OAuth integration without its client ID or secret, looked up
// under the same names Docmost reads when it installs one.
export function lacksOAuthKeys(
  definition: IntegrationDefinition,
  env: NodeJS.ProcessEnv,
): boolean {
  if (!definition.capabilities.includes('oauth')) return false;
  return FIELDS.some(
    (field) => !env[credentialEnvKey(field, definition.type, definition.oauth)],
  );
}
