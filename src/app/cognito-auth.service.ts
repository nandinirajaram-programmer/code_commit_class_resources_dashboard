import { Injectable } from '@angular/core';

const COGNITO_DOMAIN = 'https://ap-south-1zrvtv3ais.auth.ap-south-1.amazoncognito.com';
const COGNITO_IDENTITY_PROVIDER_URL = 'https://cognito-idp.ap-south-1.amazonaws.com/';
const CLIENT_ID = '3lcjmob4d0f9fd831c2g5b3n7h';
const ACCESS_TOKEN_KEY = 'class-resources.access-token';
const TOKEN_EXPIRY_KEY = 'class-resources.access-token-expiry';
const AUTH_ROLE_KEY = 'class-resources.auth-role';
const PENDING_ROLE_KEY = 'class-resources.pending-auth-role';
const STATE_KEY = 'class-resources.oauth-state';
const VERIFIER_KEY = 'class-resources.pkce-verifier';
const GROUP_BY_ROLE = {
  student: 'Students',
  teacher: 'Teachers',
} as const;

export type UserRole = keyof typeof GROUP_BY_ROLE;

interface CognitoTokenResponse {
  access_token?: string;
  expires_in?: number;
  id_token?: string;
}

interface CognitoApiError {
  __type?: string;
  message?: string;
}

@Injectable({ providedIn: 'root' })
export class CognitoAuthService {
  getAccessToken(): string | null {
    const token = sessionStorage.getItem(ACCESS_TOKEN_KEY);
    const expiresAt = Number(sessionStorage.getItem(TOKEN_EXPIRY_KEY));
    if (!token || !Number.isFinite(expiresAt) || expiresAt <= Date.now() + 30_000) {
      this.clearTokens();
      return null;
    }
    return token;
  }

  async beginSignIn(role: UserRole): Promise<void> {
    const state = this.randomBase64Url(32);
    const verifier = this.randomBase64Url(64);
    sessionStorage.setItem(STATE_KEY, state);
    sessionStorage.setItem(VERIFIER_KEY, verifier);
    sessionStorage.setItem(PENDING_ROLE_KEY, role);

    const challenge = await this.sha256Base64Url(verifier);
    const authorizeUrl = new URL(`${COGNITO_DOMAIN}/oauth2/authorize`);
    authorizeUrl.search = new URLSearchParams({
      response_type: 'code',
      client_id: CLIENT_ID,
      redirect_uri: this.callbackUrl(role),
      scope: 'openid',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      prompt: 'login',
    }).toString();
    window.location.assign(authorizeUrl.toString());
  }

  async requestPasswordReset(username: string): Promise<void> {
    await this.cognitoApiRequest('ForgotPassword', {
      ClientId: CLIENT_ID,
      Username: username,
    });
  }

  async confirmPasswordReset(
    username: string,
    confirmationCode: string,
    newPassword: string,
  ): Promise<void> {
    await this.cognitoApiRequest('ConfirmForgotPassword', {
      ClientId: CLIENT_ID,
      Username: username,
      ConfirmationCode: confirmationCode,
      Password: newPassword,
    });
  }

  async completeSignIn(expectedRole: UserRole): Promise<boolean> {
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get('error');
    const code = params.get('code');
    if (!oauthError && !code) {
      return (
        this.getAccessToken() !== null &&
        sessionStorage.getItem(AUTH_ROLE_KEY) === expectedRole
      );
    }

    const responseState = params.get('state');
    const savedState = sessionStorage.getItem(STATE_KEY);
    const verifier = sessionStorage.getItem(VERIFIER_KEY);
    const pendingRole = sessionStorage.getItem(PENDING_ROLE_KEY);
    window.history.replaceState({}, document.title, window.location.pathname);
    sessionStorage.removeItem(STATE_KEY);
    sessionStorage.removeItem(VERIFIER_KEY);
    sessionStorage.removeItem(PENDING_ROLE_KEY);

    if (oauthError) {
      throw new Error('Cognito sign-in was not completed. Please try again.');
    }
    if (
      !code ||
      !responseState ||
      responseState !== savedState ||
      !verifier ||
      pendingRole !== expectedRole
    ) {
      throw new Error('The Cognito sign-in response could not be verified. Please sign in again.');
    }

    const response = await fetch(`${COGNITO_DOMAIN}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: CLIENT_ID,
        code,
        redirect_uri: this.callbackUrl(expectedRole),
        code_verifier: verifier,
      }),
    });
    if (!response.ok) {
      throw new Error('Cognito could not complete sign-in. Please try again.');
    }

    const tokens = (await response.json()) as CognitoTokenResponse;
    if (
      !tokens.access_token ||
      !tokens.id_token ||
      !tokens.expires_in ||
      tokens.expires_in <= 0
    ) {
      throw new Error('Cognito returned an incomplete sign-in response. Please try again.');
    }
    if (!this.tokenHasGroup(tokens.id_token, GROUP_BY_ROLE[expectedRole])) {
      this.clearTokens();
      throw new Error(`Your account must belong to the ${GROUP_BY_ROLE[expectedRole]} group.`);
    }
    sessionStorage.setItem(ACCESS_TOKEN_KEY, tokens.access_token);
    sessionStorage.setItem(AUTH_ROLE_KEY, expectedRole);
    sessionStorage.setItem(
      TOKEN_EXPIRY_KEY,
      String(Date.now() + tokens.expires_in * 1000),
    );
    return true;
  }

  signOut(): void {
    this.clearTokens();
    const logoutUrl = new URL(`${COGNITO_DOMAIN}/logout`);
    logoutUrl.search = new URLSearchParams({
      client_id: CLIENT_ID,
      logout_uri: `${window.location.origin}/`,
    }).toString();
    window.location.assign(logoutUrl.toString());
  }

  private callbackUrl(role: UserRole): string {
    return `${window.location.origin}/${role}`;
  }

  private async cognitoApiRequest(
    action: 'ForgotPassword' | 'ConfirmForgotPassword',
    body: Record<string, string>,
  ): Promise<void> {
    const response = await fetch(COGNITO_IDENTITY_PROVIDER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-amz-json-1.1',
        'X-Amz-Target': `AWSCognitoIdentityProviderService.${action}`,
      },
      body: JSON.stringify(body),
    });
    if (response.ok) {
      return;
    }

    const error = (await response.json()) as CognitoApiError;
    const errorType = error.__type?.split('#').pop();
    const message = error.message?.trim();
    throw new Error(message || `Cognito ${action} failed (${errorType || response.status}).`);
  }

  private tokenHasGroup(token: string, requiredGroup: string): boolean {
    const payload = token.split('.')[1];
    if (!payload) {
      return false;
    }
    const base64 = payload.replace(/-/g, '+').replace(/_/g, '/');
    const decoded = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
    const bytes = Uint8Array.from(decoded, (character) => character.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as {
      'cognito:groups'?: unknown;
    };
    const groups = claims['cognito:groups'];
    return Array.isArray(groups) && groups.includes(requiredGroup);
  }

  private randomBase64Url(byteLength: number): string {
    const bytes = crypto.getRandomValues(new Uint8Array(byteLength));
    return this.toBase64Url(bytes);
  }

  private async sha256Base64Url(value: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
    return this.toBase64Url(new Uint8Array(digest));
  }

  private toBase64Url(bytes: Uint8Array): string {
    let binary = '';
    for (const byte of bytes) {
      binary += String.fromCharCode(byte);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  private clearTokens(): void {
    sessionStorage.removeItem(ACCESS_TOKEN_KEY);
    sessionStorage.removeItem(TOKEN_EXPIRY_KEY);
    sessionStorage.removeItem(AUTH_ROLE_KEY);
  }
}
