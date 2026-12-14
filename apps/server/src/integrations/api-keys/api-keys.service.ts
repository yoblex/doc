import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { WorkspaceRepo } from '@docmost/db/repos/workspace/workspace.repo';
import { TokenService } from '../../core/auth/services/token.service';
import { JwtApiKeyPayload } from '../../core/auth/dto/jwt-payload';
import { isUserDisabled } from '../../common/helpers/utils';
import { ApiKeyListItem, ApiKeyRepo } from './api-key.repo';
import {
  ApiKeyLifetimeDays,
  ApiKeyScope,
  canHoldApiKeys,
  checkKey,
  expiryFrom,
  scopesFor,
  shouldTouchLastUsed,
} from './api-keys.policy';

export interface NewApiKey {
  name: string;
  scope: ApiKeyScope;
  days: ApiKeyLifetimeDays;
}

// What JwtStrategy returns for a request made with a key; JwtAuthGuard
// reads apiKey.scopes.
export interface ApiKeyAuth {
  user: User;
  workspace: Workspace;
  apiKey: { id: string; scopes: ApiKeyScope[] };
}

@Injectable()
export class ApiKeysService {
  private readonly logger = new Logger(ApiKeysService.name);

  constructor(
    private readonly keys: ApiKeyRepo,
    private readonly userRepo: UserRepo,
    private readonly workspaceRepo: WorkspaceRepo,
    private readonly tokenService: TokenService,
  ) {}

  async list(actor: User): Promise<ApiKeyListItem[]> {
    this.requireKeyHolder(actor);
    return this.keys.listActive(actor.workspaceId);
  }

  // The token is shown once: only the key record is stored.
  async create(
    actor: User,
    input: NewApiKey,
  ): Promise<{ apiKey: ApiKeyListItem; token: string }> {
    this.requireKeyHolder(actor);
    const row = await this.keys.insert({
      name: input.name.trim(),
      scopes: scopesFor(input.scope),
      creatorId: actor.id,
      workspaceId: actor.workspaceId,
      expiresAt: expiryFrom(new Date(), input.days),
    });
    const token = await this.tokenService.generateApiToken({
      apiKeyId: row.id,
      user: actor,
      workspaceId: actor.workspaceId,
      expiresIn: `${input.days}d`,
    });
    return {
      apiKey: {
        id: row.id,
        name: row.name,
        scopes: row.scopes,
        createdAt: row.createdAt,
        expiresAt: row.expiresAt,
        lastUsedAt: row.lastUsedAt,
        creator: { id: actor.id, name: actor.name, email: actor.email },
      },
      token,
    };
  }

  async revoke(actor: User, id: string): Promise<void> {
    this.requireKeyHolder(actor);
    if (!(await this.keys.revoke(id, actor.workspaceId))) {
      throw new NotFoundException('API key not found');
    }
  }

  // Called by JwtStrategy for tokens of type api_key.
  async validate(payload: JwtApiKeyPayload): Promise<ApiKeyAuth> {
    const now = new Date();
    const key = await this.keys.findById(payload.apiKeyId);
    const user = key
      ? await this.userRepo.findById(payload.sub, payload.workspaceId, {
          includeTimezone: true,
        })
      : undefined;
    const decision = checkKey(
      key,
      payload,
      user
        ? { id: user.id, role: user.role, disabled: isUserDisabled(user) }
        : undefined,
      now,
    );
    if (decision.ok === false || !key || !user) {
      const refusal = decision.ok === false ? decision.refusal : 'unknown';
      this.logger.debug(`API key ${payload.apiKeyId} refused: ${refusal}`);
      throw new UnauthorizedException();
    }

    const workspace = await this.workspaceRepo.findById(payload.workspaceId);
    if (!workspace) throw new UnauthorizedException();

    if (shouldTouchLastUsed(key.lastUsedAt, now)) {
      await this.keys.touchLastUsed(key.id, now);
    }
    return {
      user,
      workspace,
      apiKey: { id: key.id, scopes: scopesFor(decision.scope) },
    };
  }

  private requireKeyHolder(actor: User): void {
    if (!canHoldApiKeys(actor.role)) {
      throw new ForbiddenException('Only admins and the owner manage API keys');
    }
  }
}
