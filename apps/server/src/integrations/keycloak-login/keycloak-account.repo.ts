import { Injectable } from '@nestjs/common';
import { InjectKysely } from 'nestjs-kysely';
import { sql } from 'kysely';
import { KyselyDB } from '@docmost/db/types/kysely.types';
import { NamedGroup } from './keycloak-login.policy';

const UNIQUE_VIOLATION = '23505';

// Everything the module reads or writes in the database itself. The table
// is created here and not by a Docmost migration, so a new Docmost release
// never finds an unknown migration in its history.
@Injectable()
export class KeycloakAccountRepo {
  constructor(@InjectKysely() private readonly db: KyselyDB) {}

  async ensureSchema(): Promise<void> {
    await sql`
      create table if not exists keycloak_accounts (
        sub text primary key,
        user_id uuid not null unique references users (id) on delete cascade,
        workspace_id uuid not null references workspaces (id) on delete cascade,
        created_at timestamptz not null default now(),
        last_login_at timestamptz
      )`.execute(this.db);
  }

  async findUserId(sub: string, workspaceId: string): Promise<string | null> {
    const result = await sql<{ uid: string }>`
      select user_id as uid from keycloak_accounts
      where sub = ${sub} and workspace_id = ${workspaceId}`.execute(this.db);
    return result.rows[0]?.uid ?? null;
  }

  // 'taken' means the Docmost user already belongs to another Keycloak account.
  async link(
    sub: string,
    userId: string,
    workspaceId: string,
  ): Promise<'linked' | 'taken'> {
    try {
      await sql`
        insert into keycloak_accounts (sub, user_id, workspace_id, last_login_at)
        values (${sub}, ${userId}, ${workspaceId}, now())
        on conflict (sub) do update
          set user_id = excluded.user_id,
              workspace_id = excluded.workspace_id,
              last_login_at = now()`.execute(this.db);
      return 'linked';
    } catch (err: unknown) {
      if ((err as { code?: string })?.code === UNIQUE_VIOLATION) return 'taken';
      throw err;
    }
  }

  async listGroups(workspaceId: string): Promise<NamedGroup[]> {
    return this.db
      .selectFrom('groups')
      .select(['id', 'name'])
      .where('workspaceId', '=', workspaceId)
      .where('deletedAt', 'is', null)
      .execute();
  }

  async setEnforceSso(value: boolean): Promise<void> {
    await this.db
      .updateTable('workspaces')
      .set({ enforceSso: value })
      .where('enforceSso', '!=', value)
      .execute();
  }
}
