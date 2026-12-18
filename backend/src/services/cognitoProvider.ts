import crypto from 'node:crypto';
import {
  AdminCreateUserCommand,
  AdminSetUserPasswordCommand,
  AdminUpdateUserAttributesCommand,
  ConfirmForgotPasswordCommand,
  ConfirmSignUpCommand,
  ForgotPasswordCommand,
  GlobalSignOutCommand,
  InitiateAuthCommand,
  SignUpCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { getCognitoClient, isCognitoConfigured, readAwsConfig } from './awsClients.ts';
import { UnauthorizedError } from '../utils/errors.ts';

interface JwkKey {
  kid: string;
  kty: string;
  alg?: string;
  use?: string;
  n: string;
  e: string;
}

interface JwksCacheEntry {
  keysByKid: Map<string, JwkKey>;
  fetchedAtMs: number;
}

let jwksCache: JwksCacheEntry | null = null;
const JWKS_TTL_MS = 60 * 60 * 1000;

export interface VerifiedCognitoClaims {
  sub: string;
  email?: string;
  token_use: 'id' | 'access';
  exp: number;
  iss: string;
  aud?: string;
  client_id?: string;
  'cognito:username'?: string;
}

async function getJwksForPool(region: string, userPoolId: string): Promise<Map<string, JwkKey>> {
  if (jwksCache && Date.now() - jwksCache.fetchedAtMs < JWKS_TTL_MS) {
    return jwksCache.keysByKid;
  }
  const jwksUrl = `https://cognito-idp.${region}.amazonaws.com/${userPoolId}/.well-known/jwks.json`;
  const res = await fetch(jwksUrl);
  if (!res.ok) {
    throw new UnauthorizedError('Unable to retrieve Cognito public signing keys.');
  }
  const data = (await res.json()) as { keys: JwkKey[] };
  const map = new Map<string, JwkKey>();
  for (const key of data.keys || []) {
    if (key.kid) map.set(key.kid, key);
  }
  jwksCache = { keysByKid: map, fetchedAtMs: Date.now() };
  return map;
}

export async function verifyCognitoJwt(token: string): Promise<VerifiedCognitoClaims> {
  const cfg = readAwsConfig();
  if (!cfg.region || !cfg.userPoolId || !cfg.clientId) {
    throw new UnauthorizedError('Amazon Cognito is not configured.');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new UnauthorizedError('Malformed Cognito JWT.');
  }
  const [encodedHeader, encodedPayload, encodedSig] = parts;

  const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf-8')) as {
    kid?: string;
    alg?: string;
  };
  if (header.alg !== 'RS256' || !header.kid) {
    throw new UnauthorizedError('Unsupported JWT header or missing key ID.');
  }

  const keys = await getJwksForPool(cfg.region, cfg.userPoolId);
  const jwk = keys.get(header.kid);
  if (!jwk) {
    throw new UnauthorizedError('Cognito signing key not found for token.');
  }

  const publicKey = crypto.createPublicKey({
    key: { kty: jwk.kty, n: jwk.n, e: jwk.e },
    format: 'jwk',
  });
  const signingInput = Buffer.from(`${encodedHeader}.${encodedPayload}`, 'utf-8');
  const signature = Buffer.from(encodedSig, 'base64url');

  const isValid = crypto.verify('RSA-SHA256', signingInput, publicKey, signature);
  if (!isValid) {
    throw new UnauthorizedError('Invalid Cognito JWT signature.');
  }

  const claims = JSON.parse(
    Buffer.from(encodedPayload, 'base64url').toString('utf-8')
  ) as VerifiedCognitoClaims;

  const expectedIssuer = `https://cognito-idp.${cfg.region}.amazonaws.com/${cfg.userPoolId}`;
  if (claims.iss !== expectedIssuer) {
    throw new UnauthorizedError('Token issuer mismatch.');
  }
  if (claims.token_use !== 'id' && claims.token_use !== 'access') {
    throw new UnauthorizedError('Invalid Cognito token_use.');
  }
  const tokenClient = claims.token_use === 'id' ? claims.aud : claims.client_id;
  if (tokenClient !== cfg.clientId) {
    throw new UnauthorizedError('Token client audience mismatch.');
  }
  if (!claims.exp || claims.exp < Math.floor(Date.now() / 1000)) {
    throw new UnauthorizedError('Cognito session token has expired.');
  }

  return claims;
}

export class CognitoAuthProvider {
  public isEnabled(): boolean {
    return isCognitoConfigured();
  }

  public async signUp(params: {
    email: string;
    password: string;
    fullName: string;
    role: string;
    organisationId?: string;
  }): Promise<{ userSub?: string }> {
    const client = getCognitoClient();
    const cfg = readAwsConfig();
    if (!client) return {};

    const attrs = [
      { Name: 'email', Value: params.email },
      { Name: 'name', Value: params.fullName },
      { Name: 'custom:role', Value: params.role },
    ];
    if (params.organisationId) {
      attrs.push({ Name: 'custom:organisationId', Value: params.organisationId });
    }

    const res = await client.send(
      new SignUpCommand({
        ClientId: cfg.clientId,
        Username: params.email,
        Password: params.password,
        UserAttributes: attrs,
      })
    );
    return { userSub: res.UserSub };
  }

  public async confirmSignUp(email: string, code: string): Promise<void> {
    const client = getCognitoClient();
    const cfg = readAwsConfig();
    if (!client) return;
    await client.send(
      new ConfirmSignUpCommand({
        ClientId: cfg.clientId,
        Username: email,
        ConfirmationCode: code,
      })
    );
  }

  public async authenticateWithPassword(email: string, password: string): Promise<{
    idToken: string;
    accessToken: string;
    refreshToken?: string;
    expiresIn?: number;
  }> {
    const client = getCognitoClient();
    const cfg = readAwsConfig();
    if (!client) {
      throw new UnauthorizedError('Amazon Cognito is not configured.');
    }
    const res = await client.send(
      new InitiateAuthCommand({
        ClientId: cfg.clientId,
        AuthFlow: 'USER_PASSWORD_AUTH',
        AuthParameters: {
          USERNAME: email,
          PASSWORD: password,
        },
      })
    );
    const auth = res.AuthenticationResult;
    if (!auth?.IdToken || !auth.AccessToken) {
      throw new UnauthorizedError('Cognito authentication did not return session tokens.');
    }
    return {
      idToken: auth.IdToken,
      accessToken: auth.AccessToken,
      refreshToken: auth.RefreshToken,
      expiresIn: auth.ExpiresIn,
    };
  }

  public async refreshTokens(refreshToken: string): Promise<{
    idToken: string;
    accessToken: string;
    expiresIn?: number;
  }> {
    const client = getCognitoClient();
    const cfg = readAwsConfig();
    if (!client) {
      throw new UnauthorizedError('Amazon Cognito is not configured.');
    }
    const res = await client.send(
      new InitiateAuthCommand({
        ClientId: cfg.clientId,
        AuthFlow: 'REFRESH_TOKEN_AUTH',
        AuthParameters: {
          REFRESH_TOKEN: refreshToken,
        },
      })
    );
    const auth = res.AuthenticationResult;
    if (!auth?.IdToken || !auth.AccessToken) {
      throw new UnauthorizedError('Unable to refresh Cognito session.');
    }
    return {
      idToken: auth.IdToken,
      accessToken: auth.AccessToken,
      expiresIn: auth.ExpiresIn,
    };
  }

  public async initiateForgotPassword(email: string): Promise<void> {
    const client = getCognitoClient();
    const cfg = readAwsConfig();
    if (!client) return;
    await client.send(
      new ForgotPasswordCommand({
        ClientId: cfg.clientId,
        Username: email,
      })
    );
  }

  public async confirmForgotPassword(email: string, code: string, newPassword: string): Promise<void> {
    const client = getCognitoClient();
    const cfg = readAwsConfig();
    if (!client) return;
    await client.send(
      new ConfirmForgotPasswordCommand({
        ClientId: cfg.clientId,
        Username: email,
        ConfirmationCode: code,
        Password: newPassword,
      })
    );
  }

  public async signOut(accessToken: string): Promise<void> {
    const client = getCognitoClient();
    if (!client) return;
    await client.send(new GlobalSignOutCommand({ AccessToken: accessToken })).catch(() => undefined);
  }

  /**
   * Idempotent Cognito admin provisioning for Platform Admins or repeatable DEMO accounts.
   */
  public async ensureProvisionedUser(params: {
    email: string;
    password: string;
    fullName: string;
    role: string;
    organisationId?: string;
  }): Promise<void> {
    const client = getCognitoClient();
    const cfg = readAwsConfig();
    if (!client) return;

    const attrs = [
      { Name: 'email', Value: params.email },
      { Name: 'email_verified', Value: 'true' },
      { Name: 'name', Value: params.fullName },
      { Name: 'custom:role', Value: params.role },
    ];
    if (params.organisationId) {
      attrs.push({ Name: 'custom:organisationId', Value: params.organisationId });
    }

    try {
      await client.send(
        new AdminCreateUserCommand({
          UserPoolId: cfg.userPoolId,
          Username: params.email,
          UserAttributes: attrs,
          MessageAction: 'SUPPRESS',
        })
      );
    } catch (err: unknown) {
      const name = (err as { name?: string })?.name;
      if (name !== 'UsernameExistsException') {
        throw err;
      }
      await client.send(
        new AdminUpdateUserAttributesCommand({
          UserPoolId: cfg.userPoolId,
          Username: params.email,
          UserAttributes: attrs,
        })
      );
    }

    await client.send(
      new AdminSetUserPasswordCommand({
        UserPoolId: cfg.userPoolId,
        Username: params.email,
        Password: params.password,
        Permanent: true,
      })
    );
  }
}

export const cognitoProvider = new CognitoAuthProvider();
