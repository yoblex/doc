import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Logger,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { SkipThrottle, ThrottlerGuard } from '@nestjs/throttler';
import { FastifyReply, FastifyRequest } from 'fastify';
import { Workspace } from '@docmost/db/types/entity.types';
import { AuthWorkspace } from '../../common/decorators/auth-workspace.decorator';
import { EnvironmentService } from '../environment/environment.service';
import {
  ALL_NAMED_THROTTLERS_SKIPPED,
  AUTH_THROTTLER,
} from '../throttle/throttler-names';
import { ServiceSessionDto } from './dto/service-session.dto';
import {
  isServiceKey,
  openLoginState,
  sealLoginState,
} from './keycloak-login.crypto';
import {
  KeycloakLoginSettings,
  LoginFailure,
  loginErrorPath,
  safeRedirectPath,
} from './keycloak-login.policy';
import { KeycloakLoginService } from './keycloak-login.service';
import { KEYCLOAK_OIDC, KeycloakOidcPort } from './keycloak-oidc';

// Under /api/sso/ Docmost's request log drops the query string, so the
// authorization code and state never reach the log.
export const KEYCLOAK_ROUTE = 'sso/keycloak';
const COOKIE_PATH = `/api/${KEYCLOAK_ROUTE}`;
const STATE_COOKIE = 'keycloak_login';
const STATE_TTL_SECONDS = 600;
const AUTH_COOKIE = 'authToken';

export function callbackUri(appUrl: string): string {
  return `${appUrl.replace(/\/+$/, '')}${COOKIE_PATH}/callback`;
}

function reason(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

@SkipThrottle({ ...ALL_NAMED_THROTTLERS_SKIPPED, [AUTH_THROTTLER]: false })
@UseGuards(ThrottlerGuard)
@Controller(KEYCLOAK_ROUTE)
export class KeycloakLoginController {
  private readonly logger = new Logger(KeycloakLoginController.name);

  constructor(
    private readonly service: KeycloakLoginService,
    @Inject(KEYCLOAK_OIDC) private readonly oidc: KeycloakOidcPort | null,
    private readonly environment: EnvironmentService,
  ) {}

  // What the login page needs to draw the button.
  @SkipThrottle({ [AUTH_THROTTLER]: true })
  @Get('config')
  async config() {
    const settings = this.service.settings;
    if (!settings) return { enabled: false };
    await this.service.prepare();
    return { enabled: true, label: settings.buttonLabel, only: settings.only };
  }

  @Get('login')
  async login(@Query('redirect') redirect: unknown, @Res() res: FastifyReply) {
    const { oidc } = this.enabled();
    try {
      const request = await oidc.authorizationRequest();
      const sealed = sealLoginState(
        {
          state: request.state,
          nonce: request.nonce,
          verifier: request.verifier,
          redirect: safeRedirectPath(redirect),
          expiresAt: Date.now() + STATE_TTL_SECONDS * 1000,
        },
        this.environment.getAppSecret(),
      );
      res.setCookie(STATE_COOKIE, sealed, {
        httpOnly: true,
        sameSite: 'lax',
        path: COOKIE_PATH,
        maxAge: STATE_TTL_SECONDS,
        secure: this.environment.isHttps(),
      });
      return res.redirect(request.url, 302);
    } catch (err: unknown) {
      this.logger.error(`Keycloak is unreachable: ${reason(err)}`);
      return this.fail(res, 'keycloak');
    }
  }

  @Get('callback')
  async callback(
    @AuthWorkspace() workspace: Workspace,
    @Req() req: FastifyRequest,
    @Res() res: FastifyReply,
  ) {
    const { oidc } = this.enabled();
    res.clearCookie(STATE_COOKIE, { path: COOKIE_PATH });

    const saved = openLoginState(
      req.cookies?.[STATE_COOKIE],
      this.environment.getAppSecret(),
      Date.now(),
    );
    if (!saved) return this.fail(res, 'state');

    let claims: Record<string, unknown>;
    try {
      ({ claims } = await oidc.exchange(this.callbackUrl(req.url), saved));
    } catch (err: unknown) {
      this.logger.warn(`Keycloak answer refused: ${reason(err)}`);
      return this.fail(res, 'keycloak');
    }

    try {
      await this.service.prepare();
      const result = await this.service.login(claims, workspace);
      if (result.ok === false) return this.fail(res, result.failure);
      this.setAuthCookie(res, result.token);
      return res.redirect(saved.redirect, 302);
    } catch (err: unknown) {
      this.logger.error(`Keycloak login failed: ${reason(err)}`);
      return this.fail(res, 'internal');
    }
  }

  // Ends the Keycloak session as well: a link on the page shown after
  // leaving Docmost. KEYCLOAK_LOGOUT_WRAPPER sends the browser through the
  // gate's own sign-out first.
  @SkipThrottle({ [AUTH_THROTTLER]: true })
  @Get('logout')
  async logout(@Res() res: FastifyReply) {
    const { settings, oidc } = this.enabled();
    res.clearCookie(AUTH_COOKIE, { path: '/' });
    try {
      const back = `${this.environment.getAppUrl()}/login?logout=1`;
      const end = await oidc.endSessionUrl(back);
      const target = settings.logoutWrapper
        ? settings.logoutWrapper + encodeURIComponent(end)
        : end;
      return res.redirect(target, 302);
    } catch (err: unknown) {
      this.logger.error(`Keycloak is unreachable: ${reason(err)}`);
      return this.fail(res, 'keycloak');
    }
  }

  // For scripts inside the container only: anything that came through a
  // proxy carries X-Forwarded-For and is refused even with the right key.
  @HttpCode(HttpStatus.OK)
  @Post('service-session')
  async serviceSession(
    @AuthWorkspace() workspace: Workspace,
    @Req() req: FastifyRequest,
    @Body() body: ServiceSessionDto,
  ) {
    this.enabled();
    const proxied = req.headers['x-forwarded-for'] !== undefined;
    if (proxied || !isServiceKey(body.key, this.environment.getAppSecret())) {
      throw new ForbiddenException();
    }
    await this.service.prepare();
    const token = await this.service.serviceSession(body.email, workspace.id);
    if (!token) throw new ForbiddenException();
    return { token };
  }

  private enabled(): {
    settings: KeycloakLoginSettings;
    oidc: KeycloakOidcPort;
  } {
    const settings = this.service.settings;
    if (!settings || !this.oidc) throw new NotFoundException();
    return { settings, oidc: this.oidc };
  }

  private callbackUrl(requestUrl: string): URL {
    const url = new URL(callbackUri(this.environment.getAppUrl()));
    url.search = new URL(requestUrl, 'http://request.invalid').search;
    return url;
  }

  private fail(res: FastifyReply, failure: LoginFailure | 'internal') {
    return res.redirect(loginErrorPath(failure), 302);
  }

  private setAuthCookie(res: FastifyReply, token: string) {
    res.setCookie(AUTH_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      expires: this.environment.getCookieExpiresIn(),
      secure: this.environment.isHttps(),
    });
  }
}
