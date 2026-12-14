import { KeycloakLoginSettings } from './keycloak-login.policy';

export const KEYCLOAK_OIDC = Symbol('KEYCLOAK_OIDC');

export interface AuthorizationRequest {
  url: string;
  state: string;
  nonce: string;
  verifier: string;
}

export interface KeycloakAnswer {
  claims: Record<string, unknown>;
  idToken: string;
}

export interface ExpectedChecks {
  state: string;
  nonce: string;
  verifier: string;
}

// What the login service needs from an OpenID Connect provider.
export interface KeycloakOidcPort {
  authorizationRequest(): Promise<AuthorizationRequest>;
  exchange(callbackUrl: URL, expected: ExpectedChecks): Promise<KeycloakAnswer>;
  endSessionUrl(postLogoutRedirect: string, idToken?: string): Promise<string>;
}

// The part of openid-client 6 used here, typed by hand: the package is
// ESM-only and Docmost compiles to CommonJS, so it is loaded with import()
// when first needed and TypeScript never resolves its own types.
interface OidcConfiguration {
  timeout?: number;
}

interface OidcTokens {
  id_token?: string;
  claims(): Record<string, unknown> | undefined;
}

interface OpenIdClient {
  discovery(
    server: URL,
    clientId: string,
    clientSecret: string,
    clientAuthentication?: unknown,
    options?: { timeout?: number },
  ): Promise<OidcConfiguration>;
  buildAuthorizationUrl(
    config: OidcConfiguration,
    parameters: Record<string, string>,
  ): URL;
  authorizationCodeGrant(
    config: OidcConfiguration,
    currentUrl: URL,
    checks: {
      pkceCodeVerifier: string;
      expectedState: string;
      expectedNonce: string;
      idTokenExpected: boolean;
    },
  ): Promise<OidcTokens>;
  buildEndSessionUrl(
    config: OidcConfiguration,
    parameters: Record<string, string>,
  ): URL;
  randomPKCECodeVerifier(): string;
  calculatePKCECodeChallenge(verifier: string): Promise<string>;
  randomState(): string;
  randomNonce(): string;
}

const NETWORK_TIMEOUT_SECONDS = 10;
const MODULE_NAME = 'openid-client';

export class KeycloakOidc implements KeycloakOidcPort {
  private discovered: Promise<{
    lib: OpenIdClient;
    config: OidcConfiguration;
  }> | null = null;

  constructor(
    private readonly settings: KeycloakLoginSettings,
    private readonly redirectUri: string,
  ) {}

  // Discovery is retried on the next login if Keycloak was down at the first.
  private client() {
    if (!this.discovered) {
      this.discovered = this.discover().catch((err: unknown) => {
        this.discovered = null;
        throw err;
      });
    }
    return this.discovered;
  }

  private async discover() {
    const lib = (await import(MODULE_NAME)) as OpenIdClient;
    const config = await lib.discovery(
      new URL(this.settings.issuer),
      this.settings.clientId,
      this.settings.clientSecret,
      undefined,
      { timeout: NETWORK_TIMEOUT_SECONDS },
    );
    config.timeout = NETWORK_TIMEOUT_SECONDS;
    return { lib, config };
  }

  async authorizationRequest(): Promise<AuthorizationRequest> {
    const { lib, config } = await this.client();
    const verifier = lib.randomPKCECodeVerifier();
    const state = lib.randomState();
    const nonce = lib.randomNonce();
    const url = lib.buildAuthorizationUrl(config, {
      redirect_uri: this.redirectUri,
      scope: 'openid email profile',
      code_challenge: await lib.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
      state,
      nonce,
    });
    return { url: url.href, state, nonce, verifier };
  }

  async exchange(
    callbackUrl: URL,
    expected: ExpectedChecks,
  ): Promise<KeycloakAnswer> {
    const { lib, config } = await this.client();
    const tokens = await lib.authorizationCodeGrant(config, callbackUrl, {
      pkceCodeVerifier: expected.verifier,
      expectedState: expected.state,
      expectedNonce: expected.nonce,
      idTokenExpected: true,
    });
    const claims = tokens.claims();
    if (!claims || !tokens.id_token) {
      throw new Error('Keycloak answered without an ID token');
    }
    return { claims, idToken: tokens.id_token };
  }

  async endSessionUrl(
    postLogoutRedirect: string,
    idToken?: string,
  ): Promise<string> {
    const { lib, config } = await this.client();
    const parameters: Record<string, string> = {
      client_id: this.settings.clientId,
      post_logout_redirect_uri: postLogoutRedirect,
    };
    if (idToken) parameters.id_token_hint = idToken;
    return lib.buildEndSessionUrl(config, parameters).href;
  }
}
