import { createVerify, generateKeyPairSync } from 'node:crypto';
import {
  FcmPushSender,
  signJwt,
  type ServiceAccount,
} from './fcm-push-sender.js';

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const account: ServiceAccount = {
  project_id: 'pruvision-test',
  client_email: 'push@pruvision-test.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).toString(),
  token_uri: 'https://oauth2.googleapis.com/token',
};

describe('FcmPushSender', () => {
  it('signs a service-account JWT for the messaging scope', () => {
    const [header, claims, signature] = signJwt(account, 1_800_000_000).split(
      '.',
    );
    expect(
      JSON.parse(Buffer.from(claims, 'base64url').toString()),
    ).toMatchObject({
      iss: account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: account.token_uri,
      exp: 1_800_003_600,
    });
    const valid = createVerify('RSA-SHA256')
      .update(`${header}.${claims}`)
      .verify(publicKey, Buffer.from(signature, 'base64url'));
    expect(valid).toBe(true);
  });

  it('sends content-free messages, reuses the access token and reports dead tokens', async () => {
    const calls: { url: string; body: string }[] = [];
    const http = (async (url: string, init: RequestInit) => {
      calls.push({ url, body: String(init.body) });
      if (url === account.token_uri)
        return Response.json({ access_token: 'at-1', expires_in: 3600 });
      if (String(init.body).includes('dead-token')) {
        return Response.json(
          { error: { details: [{ errorCode: 'UNREGISTERED' }] } },
          { status: 404 },
        );
      }
      return Response.json({ name: 'projects/x/messages/1' });
    }) as typeof fetch;
    const sender = new FcmPushSender(account, http, () => 1_800_000_000_000);

    const result = await sender.send([
      {
        token: 'live-token',
        platform: 'ANDROID',
        notificationId: 'n1',
        title: 'PRUVISION',
        body: 'You have a new notification.',
      },
      {
        token: 'dead-token',
        platform: 'IOS',
        notificationId: 'n2',
        title: 'PRUVISION',
        body: 'You have a new notification.',
      },
    ]);

    expect(result.invalidTokens).toEqual(['dead-token']);
    expect(calls.filter((c) => c.url === account.token_uri)).toHaveLength(1);
    const sent = JSON.parse(calls[1].body).message;
    expect(calls[1].url).toBe(
      'https://fcm.googleapis.com/v1/projects/pruvision-test/messages:send',
    );
    expect(sent).toMatchObject({
      token: 'live-token',
      data: { notificationId: 'n1' },
    });
  });
});
