import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { User, Workspace } from '@docmost/db/types/entity.types';
import { UserRepo } from '@docmost/db/repos/user/user.repo';
import { GroupUserRepo } from '@docmost/db/repos/group/group-user.repo';
import { SignupService } from '../../core/auth/services/signup.service';
import { SessionService } from '../../core/session/session.service';
import { GroupUserService } from '../../core/group/services/group-user.service';
import { isUserDisabled } from '../../common/helpers/utils';
import { KeycloakAccountRepo } from './keycloak-account.repo';
import {
  decideAccess,
  Identity,
  KeycloakLoginSettings,
  LoginFailure,
  nextRole,
  parseIdentity,
  planGroupSync,
  SettingsState,
  WorkspaceRole,
} from './keycloak-login.policy';

export const KEYCLOAK_SETTINGS = Symbol('KEYCLOAK_SETTINGS');

export type LoginResult =
  | { ok: true; token: string }
  | { ok: false; failure: LoginFailure };

// A Docmost user needs a password; a Keycloak user never types it.
const UNUSED_PASSWORD_BYTES = 32;

@Injectable()
export class KeycloakLoginService {
  private readonly logger = new Logger(KeycloakLoginService.name);
  private schema: Promise<void> | null = null;

  constructor(
    @Inject(KEYCLOAK_SETTINGS) private readonly state: SettingsState,
    private readonly accounts: KeycloakAccountRepo,
    private readonly userRepo: UserRepo,
    private readonly groupUserRepo: GroupUserRepo,
    private readonly signupService: SignupService,
    private readonly sessionService: SessionService,
    private readonly groupUserService: GroupUserService,
  ) {}

  get settings(): KeycloakLoginSettings | null {
    return this.state.enabled ? this.state.settings : null;
  }

  // Creates the link table once and keeps the password form switch in step
  // with KEYCLOAK_ONLY. Runs at start and before every module request: on a
  // fresh database the Docmost tables appear only after its migrations, and
  // the workspace row only after the first setup.
  async prepare(): Promise<void> {
    const settings = this.settings;
    if (!settings) return;

    if (!this.schema) {
      this.schema = this.accounts.ensureSchema().catch((err: unknown) => {
        this.schema = null;
        throw err;
      });
    }
    await this.schema;
    await this.accounts.setEnforceSso(settings.only);
  }

  async login(
    claims: Record<string, unknown>,
    workspace: Workspace,
  ): Promise<LoginResult> {
    const settings = this.requireSettings();

    const parsed = parseIdentity(claims);
    if (parsed.ok === false) return this.refuse(parsed.failure, claims.sub);
    const identity = parsed.identity;

    const access = decideAccess(identity, settings);
    if (access.allowed === false) {
      return this.refuse(access.failure, identity.sub);
    }

    const user = await this.findOrCreateUser(identity, workspace.id);
    if (isUserDisabled(user)) return this.refuse('disabled', identity.sub);

    const link = await this.accounts.link(identity.sub, user.id, workspace.id);
    if (link === 'taken') return this.refuse('account-taken', identity.sub);

    await this.applyRole(user, access.role);
    await this.syncGroups(user.id, identity.groups, workspace.id, settings);
    await this.userRepo.updateLastLogin(user.id, workspace.id);

    return {
      ok: true,
      token: await this.sessionService.createSessionAndToken(user),
    };
  }

  // A session for a script inside the container; the caller has already
  // shown the service key. Null when the user is unknown or disabled.
  async serviceSession(
    email: string,
    workspaceId: string,
  ): Promise<string | null> {
    const user = await this.userRepo.findByEmail(email, workspaceId);
    if (!user || isUserDisabled(user)) return null;
    return this.sessionService.createSessionAndToken(user);
  }

  private requireSettings(): KeycloakLoginSettings {
    const settings = this.settings;
    if (!settings) throw new Error('Keycloak login is not configured');
    return settings;
  }

  private refuse(failure: LoginFailure, sub: unknown): LoginResult {
    this.logger.warn(
      `Keycloak login refused (${failure}) for sub ${String(sub)}`,
    );
    return { ok: false, failure };
  }

  // The link by Keycloak sub wins: it survives an email change in AD. An
  // unlinked user is matched by email once, so the owner created at setup
  // becomes the same person as the owner's Keycloak account.
  private async findOrCreateUser(
    identity: Identity,
    workspaceId: string,
  ): Promise<User> {
    const linkedId = await this.accounts.findUserId(identity.sub, workspaceId);
    if (linkedId) {
      const linked = await this.userRepo.findById(linkedId, workspaceId);
      if (linked) return linked;
    }

    const existing = await this.userRepo.findByEmail(
      identity.email,
      workspaceId,
    );
    if (existing) return existing;

    return this.signupService.signup(
      {
        name: identity.name,
        email: identity.email,
        password: randomBytes(UNUSED_PASSWORD_BYTES).toString('base64url'),
      },
      workspaceId,
    );
  }

  private async applyRole(user: User, wanted: WorkspaceRole): Promise<void> {
    const role = nextRole(user.role, wanted);
    if (!role) return;
    await this.userRepo.updateUser({ role }, user.id, user.workspaceId);
    user.role = role;
  }

  private async syncGroups(
    userId: string,
    identityGroups: string[],
    workspaceId: string,
    settings: KeycloakLoginSettings,
  ): Promise<void> {
    if (settings.syncGroupPrefix === '') return;

    const [groups, memberOf] = await Promise.all([
      this.accounts.listGroups(workspaceId),
      this.groupUserRepo.getUserGroupIds(userId),
    ]);
    const plan = planGroupSync(
      identityGroups,
      groups,
      memberOf,
      settings.syncGroupPrefix,
    );

    for (const groupId of plan.add) {
      await this.groupUserService.addUsersToGroupBatch(
        [userId],
        groupId,
        workspaceId,
      );
    }
    for (const groupId of plan.remove) {
      await this.groupUserService.removeUserFromGroup(
        userId,
        groupId,
        workspaceId,
      );
    }
  }
}
