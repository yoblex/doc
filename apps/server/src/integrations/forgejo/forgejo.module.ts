import { Module, OnModuleInit } from '@nestjs/common';
import { IntegrationModule } from '../../core/integration/integration.module';
import { IntegrationRegistry } from '../../core/integration/registry/integration-registry';
import { ForgejoApi } from './forgejo-api';
import { ForgejoProvider } from './forgejo.provider';

// Forgejo link cards through the core integrations: settings «Integrations»
// installs it, every member connects their account in «Connections».
@Module({
  imports: [IntegrationModule],
  providers: [ForgejoApi, ForgejoProvider],
})
export class ForgejoModule implements OnModuleInit {
  constructor(
    private readonly registry: IntegrationRegistry,
    private readonly provider: ForgejoProvider,
  ) {}

  onModuleInit() {
    this.registry.register(this.provider);
  }
}
