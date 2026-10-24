import { createSign } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { PushSender, type PushMessage } from './push-sender.js';

export interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri: string;
}

const SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';

/**
 * Firebase Cloud Messaging HTTP v1 (Android directly, iOS through APNs).
 * Authenticates with a service-account JWT (RS256) exchanged for an access token.
 */
export class FcmPushSender extends PushSender {
  private readonly logger = new Logger(FcmPushSender.name);
  private accessToken?: { value: string; expiresAt: number };

  constructor(
    private readonly account: ServiceAccount,
    private readonly http: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {
    super();
  }

  async send(messages: PushMessage[]): Promise<{ invalidTokens: string[] }> {
    const invalidTokens: string[] = [];
    for (const message of messages) {
      const response = await this.http(
        `https://fcm.googleapis.com/v1/projects/${this.account.project_id}/messages:send`,
        {
          method: 'POST',
          headers: {
            authorization: `Bearer ${await this.token()}`,
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            message: {
              token: message.token,
              notification: { title: message.title, body: message.body },
              data: { notificationId: message.notificationId },
              android: { priority: 'HIGH' },
              apns: { payload: { aps: { sound: 'default' } } },
            },
          }),
        },
      );
      if (response.ok) continue;
      const error = (await response.json().catch(() => ({}))) as FcmError;
      const code = error.error?.details?.find((d) => d.errorCode)?.errorCode;
      if (
        code === 'UNREGISTERED' ||
        (code === 'INVALID_ARGUMENT' && response.status === 400)
      ) {
        invalidTokens.push(message.token);
      } else {
        this.logger.warn(
          `FCM rejected a message: ${response.status} ${error.error?.message ?? ''}`,
        );
      }
    }
    return { invalidTokens };
  }

  /** OAuth access token, reused until a minute before it expires. */
  private async token(): Promise<string> {
    if (this.accessToken && this.accessToken.expiresAt - 60_000 > this.now())
      return this.accessToken.value;
    const issuedAt = Math.floor(this.now() / 1000);
    const response = await this.http(this.account.token_uri, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: signJwt(this.account, issuedAt),
      }).toString(),
    });
    if (!response.ok)
      throw new Error(`FCM authentication failed: ${response.status}`);
    const body = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };
    this.accessToken = {
      value: body.access_token,
      expiresAt: this.now() + body.expires_in * 1000,
    };
    return body.access_token;
  }
}

export function signJwt(account: ServiceAccount, issuedAt: number): string {
  const encode = (value: object) =>
    Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: account.client_email,
    scope: SCOPE,
    aud: account.token_uri,
    iat: issuedAt,
    exp: issuedAt + 3600,
  })}`;
  const signature = createSign('RSA-SHA256')
    .update(unsigned)
    .sign(account.private_key)
    .toString('base64url');
  return `${unsigned}.${signature}`;
}

interface FcmError {
  error?: { message?: string; details?: { errorCode?: string }[] };
}
