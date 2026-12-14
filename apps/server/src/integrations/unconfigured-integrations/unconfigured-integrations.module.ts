import { Logger, Module, OnApplicationBootstrap } from '@nestjs/common';
import { IntegrationModule } from '../../core/integration/integration.module';
import { IntegrationRegistry } from '../../core/integration/registry/integration-registry';
import { lacksOAuthKeys } from './unconfigured-integrations';

// Integrations whose OAuth app has no keys in the environment are not
// offered: installing one would fail. Installed ones keep their cards.
@Module({
  imports: [IntegrationModule],
})
export class UnconfiguredIntegrationsModule implements OnApplicationBootstrap {
  private readonly logger = new Logger(UnconfiguredIntegrationsModule.name);

  constructor(private readonly registry: IntegrationRegistry) {}

  // Every provider module registers in onModuleInit, which is over by now.
  onApplicationBootstrap() {
    const hidden = this.registry
      .getAllProviders()
      .map((provider) => provider.definition)
      .filter((definition) => !definition.hidden)
      .filter((definition) => lacksOAuthKeys(definition, process.env));
    hidden.forEach((definition) => (definition.hidden = true));
    if (hidden.length > 0) {
      this.logger.log(
        `Not offered without OAuth keys: ${hidden.map((d) => d.type).join(', ')}`,
      );
    }
  }
}
