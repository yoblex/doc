import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { ApiKeyScope, StoredKey } from './api-keys.policy';

export interface ApiKeyRow extends StoredKey {
  id: string;
  name: string | null;
  createdAt: Date;
  lastUsedAt: Date | null;
}

export interface ApiKeyListItem {
  id: string;
  name: string | null;
  scopes: unknown;
  createdAt: Date;
  expiresAt: Date | null;
  lastUsedAt: Date | null;
  creator: { id: string; name: string | null; email: string };
}

// The api_keys table comes with Docmost's own migrations.
@Injectable()
export class ApiKeyRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  async insert(key: {
    name: string;
    scopes: ApiKeyScope[];
    creatorId: string;
    workspaceId: string;
    expiresAt: Date;
  }): Promise<ApiKeyRow> {
    // The driver writes the array as JSON; a string would be stored as a
    // JSON string, not as a list of scopes.
    return this.db
      .insertInto('apiKeys')
      .values({ ...key, scopes: key.scopes })
      .returning([
        'id',
        'name',
        'scopes',
        'creatorId',
        'workspaceId',
        'createdAt',
        'expiresAt',
        'lastUsedAt',
        'deletedAt',
      ])
      .executeTakeFirstOrThrow() as Promise<ApiKeyRow>;
  }

  async findById(id: string): Promise<ApiKeyRow | undefined> {
    return this.db
      .selectFrom('apiKeys')
      .select([
        'id',
        'name',
        'scopes',
        'creatorId',
        'workspaceId',
        'createdAt',
        'expiresAt',
        'lastUsedAt',
        'deletedAt',
      ])
      .where('id', '=', id)
      .executeTakeFirst() as Promise<ApiKeyRow | undefined>;
  }

  // Revoked keys are not listed; expired ones are, until revoked.
  async listActive(workspaceId: string): Promise<ApiKeyListItem[]> {
    const rows = await this.db
      .selectFrom('apiKeys')
      .innerJoin('users', 'users.id', 'apiKeys.creatorId')
      .select([
        'apiKeys.id',
        'apiKeys.name',
        'apiKeys.scopes',
        'apiKeys.createdAt',
        'apiKeys.expiresAt',
        'apiKeys.lastUsedAt',
        'users.id as creatorId',
        'users.name as creatorName',
        'users.email as creatorEmail',
      ])
      .where('apiKeys.workspaceId', '=', workspaceId)
      .where('apiKeys.deletedAt', 'is', null)
      .orderBy('apiKeys.createdAt', 'desc')
      .execute();
    return rows.map(({ creatorId, creatorName, creatorEmail, ...key }) => ({
      ...(key as Omit<ApiKeyListItem, 'creator'>),
      creator: { id: creatorId, name: creatorName, email: creatorEmail },
    }));
  }

  // True when a key of this workspace was revoked now; false when there is
  // no such live key.
  async revoke(id: string, workspaceId: string): Promise<boolean> {
    const result = await this.db
      .updateTable('apiKeys')
      .set({ deletedAt: new Date(), updatedAt: new Date() })
      .where('id', '=', id)
      .where('workspaceId', '=', workspaceId)
      .where('deletedAt', 'is', null)
      .executeTakeFirst();
    return Number(result.numUpdatedRows) > 0;
  }

  async touchLastUsed(id: string, at: Date): Promise<void> {
    await this.db
      .updateTable('apiKeys')
      .set({ lastUsedAt: at })
      .where('id', '=', id)
      .execute();
  }
}
