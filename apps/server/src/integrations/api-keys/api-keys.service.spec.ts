import {
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { WorkspaceRepo } from '@docmost/db/repos/workspace/workspace.repo';
import { TokenService } from '../../core/auth/services/token.service';
import { JwtApiKeyPayload, JwtType } from '../../core/auth/dto/jwt-payload';
import { ApiKeyListItem, ApiKeyRepo, ApiKeyRow } from './api-key.repo';
import { ApiKeysService } from './api-keys.service';

const NOW = new Date('2026-06-01T12:00:00Z');
const DAY = 24 * 60 * 60 * 1000;

function person(id: string, role: string): User {
  return {
    id,
    role,
    name: `Name of ${id}`,
    email: `${id}@example.test`,
    workspaceId: 'ws-1',
    deactivatedAt: null,
    deletedAt: null,
  } as unknown as User;
}

// The database and Docmost services as the module sees them.
class World {
  users = new Map<string, User>([
    ['owner', person('owner', 'owner')],
    ['admin', person('admin', 'admin')],
    ['member', person('member', 'member')],
  ]);
  keys = new Map<string, ApiKeyRow>();
  touched: string[] = [];
  tokens: Array<{ apiKeyId: string; expiresIn: unknown }> = [];

  service(): ApiKeysService {
    const repo = {
      insert: async (key: Parameters<ApiKeyRepo['insert']>[0]) => {
        const row: ApiKeyRow = {
          ...key,
          id: `key-${this.keys.size + 1}`,
          createdAt: new Date(),
          lastUsedAt: null,
          deletedAt: null,
        };
        this.keys.set(row.id, row);
        return row;
      },
      findById: async (id: string) => this.keys.get(id),
      listActive: async (workspaceId: string) =>
        [...this.keys.values()]
          .filter((k) => k.workspaceId === workspaceId && !k.deletedAt)
          .map((k) => ({ id: k.id }) as ApiKeyListItem),
      revoke: async (id: string, workspaceId: string) => {
        const row = this.keys.get(id);
        if (!row || row.workspaceId !== workspaceId || row.deletedAt) {
          return false;
        }
        row.deletedAt = new Date();
        return true;
      },
      touchLastUsed: async (id: string, at: Date) => {
        this.touched.push(id);
        this.keys.get(id).lastUsedAt = at;
      },
    } as Partial<ApiKeyRepo> as ApiKeyRepo;
    const userRepo = {
      findById: async (id: string) => this.users.get(id),
    } as Partial<UserRepo> as UserRepo;
    const workspaceRepo = {
      findById: async (id: string) => ({ id }) as Workspace,
    } as Partial<WorkspaceRepo> as WorkspaceRepo;
    const tokenService = {
      generateApiToken: async (opts: {
        apiKeyId: string;
        expiresIn: unknown;
      }) => {
        this.tokens.push({
          apiKeyId: opts.apiKeyId,
          expiresIn: opts.expiresIn,
        });
        return `signed-${opts.apiKeyId}`;
      },
    } as Partial<TokenService> as TokenService;
    return new ApiKeysService(repo, userRepo, workspaceRepo, tokenService);
  }

  payload(apiKeyId: string, sub = 'admin'): JwtApiKeyPayload {
    return { sub, workspaceId: 'ws-1', apiKeyId, type: JwtType.API_KEY };
  }
}

describe('ApiKeysService', () => {
  let world: World;
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
    world = new World();
  });
  afterEach(() => jest.useRealTimers());

  it('creates a key for an admin and signs a token for exactly its lifetime', async () => {
    const result = await world.service().create(world.users.get('admin'), {
      name: '  Claude  ',
      scope: 'write',
      days: 90,
    });

    expect(result.token).toBe(`signed-key-1`);
    expect(world.tokens).toEqual([{ apiKeyId: 'key-1', expiresIn: '90d' }]);
    expect(world.keys.get('key-1')).toEqual(
      expect.objectContaining({
        name: 'Claude',
        scopes: ['read', 'write'],
        creatorId: 'admin',
        workspaceId: 'ws-1',
        expiresAt: new Date(NOW.getTime() + 90 * DAY),
      }),
    );
    expect(result.apiKey.creator).toEqual({
      id: 'admin',
      name: 'Name of admin',
      email: 'admin@example.test',
    });
  });

  it('refuses a member: no key, no list, no revoke', async () => {
    const service = world.service();
    const member = world.users.get('member');

    await expect(
      service.create(member, { name: 'x', scope: 'read', days: 30 }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.list(member)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await expect(service.revoke(member, 'key-1')).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(world.keys.size).toBe(0);
  });

  it('lets a live key through with its scopes and notes the use once a minute', async () => {
    const service = world.service();
    await service.create(world.users.get('admin'), {
      name: 'reader',
      scope: 'read',
      days: 30,
    });

    const auth = await service.validate(world.payload('key-1'));
    await service.validate(world.payload('key-1'));

    expect(auth.user.id).toBe('admin');
    expect(auth.workspace.id).toBe('ws-1');
    expect(auth.apiKey).toEqual({ id: 'key-1', scopes: ['read'] });
    expect(world.touched).toEqual(['key-1']);
  });

  it('refuses a revoked key and a key whose author is no longer an admin', async () => {
    const service = world.service();
    const admin = world.users.get('admin');
    await service.create(admin, { name: 'a', scope: 'write', days: 30 });
    await service.create(admin, { name: 'b', scope: 'write', days: 30 });

    await service.revoke(admin, 'key-1');
    await expect(
      service.validate(world.payload('key-1')),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    admin.role = 'member';
    await expect(
      service.validate(world.payload('key-2')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('refuses a key after its lifetime', async () => {
    const service = world.service();
    await service.create(world.users.get('owner'), {
      name: 'short',
      scope: 'read',
      days: 30,
    });

    jest.setSystemTime(new Date(NOW.getTime() + 30 * DAY));
    await expect(
      service.validate(world.payload('key-1', 'owner')),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('answers 404 when revoking a key that is not there', async () => {
    await expect(
      world.service().revoke(world.users.get('admin'), 'key-9'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
