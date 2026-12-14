import { Module } from '@nestjs/common';
import { TokenModule } from '../../core/auth/token.module';
import { ApiKeyRepo } from './api-key.repo';
import { ApiKeysController } from './api-keys.controller';
import { ApiKeysService } from './api-keys.service';

// API keys for programs: made and revoked in the settings by admins and the
// owner, checked on every request through JwtStrategy.
@Module({
  imports: [TokenModule],
  controllers: [ApiKeysController],
  providers: [ApiKeyRepo, ApiKeysService],
  exports: [ApiKeysService],
})
export class ApiKeysModule {}
