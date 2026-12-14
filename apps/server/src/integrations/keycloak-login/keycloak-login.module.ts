import {
  Logger,
  MiddlewareConsumer,
  Module,
  NestModule,
  OnApplicationBootstrap,
  RequestMethod,
} from '@nestjs/common';
import { AuthModule } from '../../core/auth/auth.module';
import { GroupModule } from '../../core/group/group.module';
import { SessionModule } from '../../core/session/session.module';
import { EnvironmentService } from '../environment/environment.service';
import { KeycloakAccountRepo } from './keycloak-account.repo';
import { KeycloakClosedRouteMiddleware } from './keycloak-closed-route.middleware';
import {
  callbackUri,
  KeycloakLoginController,
} from './keycloak-login.controller';
import {
  CLOSED_ROUTES,
  readSettings,
  SettingsState,
} from './keycloak-login.policy';
import {
  KEYCLOAK_SETTINGS,
  KeycloakLoginService,
} from './keycloak-login.service';
import { KEYCLOAK_OIDC, KeycloakOidc } from './keycloak-oidc';

// Login through Keycloak (OpenID Connect). Settings come from
// KEYCLOAK_* variables; without KEYCLOAK_ISSUER the module does nothing.
@Module({
  imports: [AuthModule, SessionModule, GroupModule],
  controllers: [KeycloakLoginController],
  providers: [
    KeycloakAccountRepo,
    KeycloakLoginService,
    {
      provide: KEYCLOAK_SETTINGS,
      useFactory: (): SettingsState => readSettings(process.env),
    },
    {
      provide: KEYCLOAK_OIDC,
      inject: [KEYCLOAK_SETTINGS, EnvironmentService],
      useFactory: (state: SettingsState, environment: EnvironmentService) =>
        state.enabled
          ? new KeycloakOidc(
              state.settings,
              callbackUri(environment.getAppUrl()),
            )
          : null,
    },
  ],
})
export class KeycloakLoginModule implements OnApplicationBootstrap, NestModule {
  private readonly logger = new Logger(KeycloakLoginModule.name);

  constructor(private readonly service: KeycloakLoginService) {}

  configure(consumer: MiddlewareConsumer) {
    if (!this.service.settings) return;
    consumer
      .apply(KeycloakClosedRouteMiddleware)
      .forRoutes(
        ...CLOSED_ROUTES.map((path) => ({ path, method: RequestMethod.POST })),
      );
  }

  // Not awaited: on a fresh database Docmost's own migrations may still be
  // running; the next module request repeats the step.
  onApplicationBootstrap() {
    this.service.prepare().catch((err: unknown) => {
      this.logger.warn(`Keycloak login not ready yet: ${String(err)}`);
    });
  }
}
