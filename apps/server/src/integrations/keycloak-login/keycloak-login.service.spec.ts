import { User, Workspace } from '@docmost/db/types/entity.types';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { GroupUserRepo } from '@docmost/db/repos/group/group-user.repo';
import { SignupService } from '../../core/auth/services/signup.service';
import { SessionService } from '../../core/session/session.service';
import { GroupUserService } from '../../core/group/services/group-user.service';
import { KeycloakAccountRepo } from './keycloak-account.repo';
import {
  KeycloakLoginSettings,
  NamedGroup,
  SettingsState,
} from './keycloak-login.policy';
import { KeycloakLoginService } from './keycloak-login.service';

const WORKSPACE_ID = 'ws-1';
const workspace = { id: WORKSPACE_ID } as Workspace;

const settings: KeycloakLoginSettings = {
  issuer: 'https://auth.example.test/realms/lab',
  clientId: 'docmost',
  clientSecret: 'secret',
  only: true,
  allowedGroups: ['wiki-admins', 'wiki-editors', 'wiki-viewers'],
  adminGroups: ['wiki-admins'],
  syncGroupPrefix: 'wiki-',
  buttonLabel: 'Войти через Keycloak',
  logoutWrapper: '',
};

interface StoredUser {
  id: string;
  email: string;
  name: string;
  role: string;
  workspaceId: string;
  deactivatedAt: Date | null;
  deletedAt: Date | null;
}

// Docmost as the service sees it, kept in memory.
class World {
  users: StoredUser[] = [];
  links = new Map<string, string>();
  groups: NamedGroup[] = [];
  members = new Map<string, Set<string>>();
  sessions: string[] = [];
  enforceSso = false;
  schemaFailures = 0;

  addUser(patch: Partial<StoredUser> & { email: string }): StoredUser {
    const user: StoredUser = {
      id: `user-${this.users.length + 1}`,
      name: patch.email.split('@')[0],
      role: 'member',
      workspaceId: WORKSPACE_ID,
      deactivatedAt: null,
      deletedAt: null,
      ...patch,
    };
    this.users.push(user);
    return user;
  }

  groupsOf(userId: string): string[] {
    return [...(this.members.get(userId) ?? [])].sort();
  }

  service(state: SettingsState = { enabled: true, settings }) {
    const find = (id: string) => this.users.find((u) => u.id === id);
    const asUser = (u: StoredUser | undefined) => u as unknown as User;

    const accounts = {
      ensureSchema: async () => {
        if (this.schemaFailures > 0) {
          this.schemaFailures -= 1;
          throw new Error('relation "users" does not exist');
        }
      },
      setEnforceSso: async (value: boolean) => {
        this.enforceSso = value;
      },
      findUserId: async (sub: string) => this.links.get(sub) ?? null,
      link: async (sub: string, userId: string) => {
        const other = [...this.links].find(
          ([s, u]) => u === userId && s !== sub,
        );
        if (other) return 'taken';
        this.links.set(sub, userId);
        return 'linked';
      },
      listGroups: async () => this.groups,
    };
    const userRepo = {
      findById: async (id: string) => asUser(find(id)),
      findByEmail: async (email: string) =>
        asUser(this.users.find((u) => u.email === email.toLowerCase())),
      updateUser: async (patch: Partial<StoredUser>, id: string) => {
        Object.assign(find(id), patch);
      },
      updateLastLogin: async () => undefined,
    };
    const groupUserRepo = {
      getUserGroupIds: async (userId: string) => this.groupsOf(userId),
    };
    const signupService = {
      signup: async (dto: { email: string; name: string }) =>
        asUser(this.addUser({ email: dto.email, name: dto.name })),
    };
    const sessionService = {
      createSessionAndToken: async (user: User) => {
        this.sessions.push(user.id);
        return `token-for-${user.id}`;
      },
    };
    const groupUserService = {
      addUsersToGroupBatch: async (userIds: string[], groupId: string) => {
        const set = this.members.get(userIds[0]) ?? new Set<string>();
        set.add(groupId);
        this.members.set(userIds[0], set);
      },
      removeUserFromGroup: async (userId: string, groupId: string) => {
        this.members.get(userId)?.delete(groupId);
      },
    };

    return new KeycloakLoginService(
      state,
      accounts as unknown as KeycloakAccountRepo,
      userRepo as unknown as UserRepo,
      groupUserRepo as unknown as GroupUserRepo,
      signupService as unknown as SignupService,
      sessionService as unknown as SessionService,
      groupUserService as unknown as GroupUserService,
    );
  }
}

function claims(patch: Record<string, unknown> = {}) {
  return {
    sub: 'sub-ivan',
    email: 'Ivan@Example.Test',
    email_verified: true,
    name: 'Иван',
    groups: ['wiki-editors'],
    ...patch,
  };
}

describe('KeycloakLoginService.login', () => {
  let world: World;
  beforeEach(() => {
    world = new World();
  });

  it('creates an unknown person as a member, links the account and opens a session', async () => {
    const result = await world.service().login(claims(), workspace);

    expect(result).toEqual({
      ok: true,
      token: `token-for-${world.users[0].id}`,
    });
    expect(world.users).toEqual([
      expect.objectContaining({
        id: 'user-1',
        email: 'ivan@example.test',
        name: 'Иван',
        role: 'member',
      }),
    ]);
    expect([...world.links]).toEqual([['sub-ivan', 'user-1']]);
    expect(world.sessions).toEqual(['user-1']);
  });

  it('keeps out a person without an allowed group and creates nothing', async () => {
    const result = await world
      .service()
      .login(claims({ groups: ['mail-users'] }), workspace);

    expect(result).toEqual({ ok: false, failure: 'no-group' });
    expect(world.users).toEqual([]);
    expect(world.sessions).toEqual([]);
  });

  it('keeps out an account without a verified email', async () => {
    const result = await world
      .service()
      .login(claims({ email_verified: false }), workspace);

    expect(result).toEqual({ ok: false, failure: 'no-email' });
    expect(world.sessions).toEqual([]);
  });

  it('makes the setup owner the same person by email and keeps the owner role', async () => {
    const owner = world.addUser({
      email: 'ivan@example.test',
      role: 'owner',
    });

    const result = await world
      .service()
      .login(claims({ groups: ['wiki-viewers'] }), workspace);

    expect(result).toEqual({ ok: true, token: `token-for-${owner.id}` });
    expect(world.users).toHaveLength(1);
    expect(owner.role).toBe('owner');
    expect(world.links.get('sub-ivan')).toBe(owner.id);
  });

  it('gives the admin role by group and takes it back when the group is gone', async () => {
    const service = world.service();

    await service.login(claims({ groups: ['wiki-admins'] }), workspace);
    expect(world.users[0].role).toBe('admin');

    await service.login(claims({ groups: ['wiki-editors'] }), workspace);
    expect(world.users[0].role).toBe('member');
  });

  it('finds a linked person by sub after the email changed in AD', async () => {
    const person = world.addUser({ email: 'old@example.test' });
    world.links.set('sub-ivan', person.id);

    const result = await world
      .service()
      .login(claims({ email: 'new@example.test' }), workspace);

    expect(result).toEqual({ ok: true, token: `token-for-${person.id}` });
    expect(world.users).toHaveLength(1);
  });

  it('keeps out a person disabled in Docmost', async () => {
    world.addUser({ email: 'ivan@example.test', deactivatedAt: new Date() });

    const result = await world.service().login(claims(), workspace);

    expect(result).toEqual({ ok: false, failure: 'disabled' });
    expect(world.sessions).toEqual([]);
    expect(world.links.size).toBe(0);
  });

  it('refuses a Docmost user already linked to another Keycloak account', async () => {
    const person = world.addUser({ email: 'ivan@example.test' });
    world.links.set('sub-earlier', person.id);

    const result = await world.service().login(claims(), workspace);

    expect(result).toEqual({ ok: false, failure: 'account-taken' });
    expect(world.sessions).toEqual([]);
  });

  it('brings synced groups in line with Keycloak and leaves other groups alone', async () => {
    const person = world.addUser({ email: 'ivan@example.test' });
    world.groups = [
      { id: 'g-editors', name: 'wiki-editors' },
      { id: 'g-admins', name: 'wiki-admins' },
      { id: 'g-team', name: 'Команда' },
    ];
    world.members.set(person.id, new Set(['g-admins', 'g-team']));

    await world.service().login(claims(), workspace);

    expect(world.groupsOf(person.id)).toEqual(['g-editors', 'g-team']);
  });

  it('leaves group membership alone when sync is off', async () => {
    const person = world.addUser({ email: 'ivan@example.test' });
    world.groups = [{ id: 'g-admins', name: 'wiki-admins' }];
    world.members.set(person.id, new Set(['g-admins']));

    await world
      .service({
        enabled: true,
        settings: { ...settings, syncGroupPrefix: '' },
      })
      .login(claims(), workspace);

    expect(world.groupsOf(person.id)).toEqual(['g-admins']);
  });
});

describe('KeycloakLoginService.prepare', () => {
  it('hides the password form when KEYCLOAK_ONLY is true and shows it when false', async () => {
    const world = new World();

    await world.service().prepare();
    expect(world.enforceSso).toBe(true);

    await world
      .service({ enabled: true, settings: { ...settings, only: false } })
      .prepare();
    expect(world.enforceSso).toBe(false);
  });

  it('touches nothing when the module is off', async () => {
    const world = new World();
    world.enforceSso = true;

    await world.service({ enabled: false }).prepare();

    expect(world.enforceSso).toBe(true);
  });

  it('tries the table again on the next call after a failure', async () => {
    const world = new World();
    world.schemaFailures = 1;
    const service = world.service();

    await expect(service.prepare()).rejects.toThrow('does not exist');
    expect(world.enforceSso).toBe(false);

    await service.prepare();
    expect(world.enforceSso).toBe(true);
  });
});

describe('KeycloakLoginService.serviceSession', () => {
  it('opens a session for a known active user only', async () => {
    const world = new World();
    const person = world.addUser({ email: 'claude@example.test' });
    world.addUser({ email: 'gone@example.test', deletedAt: new Date() });
    const service = world.service();

    expect(
      await service.serviceSession('Claude@Example.Test', WORKSPACE_ID),
    ).toBe(`token-for-${person.id}`);
    expect(
      await service.serviceSession('gone@example.test', WORKSPACE_ID),
    ).toBeNull();
    expect(
      await service.serviceSession('nobody@example.test', WORKSPACE_ID),
    ).toBeNull();
    expect(world.sessions).toEqual([person.id]);
  });
});
