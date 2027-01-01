import { describe, expect, test } from 'bun:test';
import { env } from '../../src/config/env.js';
import { sendDeveloperEmail, sendFromResend } from '../../src/lib/mailer.js';

describe('sendFromResend', () => {
  test('posts expected headers and payload with Idempotency-Key and returns message id', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Record<string, unknown> = {};

    const messageId = await sendFromResend(
      {
        to: 'owner@example.com',
        fromName: 'Artha "AI"\r\n',
        replyTo: 'reply@example.com',
        subject: 'Email terkirim',
        text: 'Halo',
        html: '<p>Halo</p>',
        messageKey: 'job-123',
      },
      {
        apiKey: 're_test_key',
        fromEmail: 'notifications@tryartha.biz.id',
        fetchImpl: (async (url, init) => {
          capturedUrl = String(url);
          capturedHeaders = (init?.headers ?? {}) as Record<string, string>;
          capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
          return new Response(JSON.stringify({ id: 'resend-msg-1' }), { status: 200 });
        }) as typeof fetch,
      },
    );

    expect(messageId).toBe('resend-msg-1');
    expect(capturedUrl).toBe('https://api.resend.com/emails');
    expect(capturedHeaders.Authorization).toBe('Bearer re_test_key');
    expect(capturedHeaders['Idempotency-Key']).toBe('job-123');
    expect(capturedBody).toEqual({
      from: 'Artha AI <notifications@tryartha.biz.id>',
      to: ['owner@example.com'],
      reply_to: 'reply@example.com',
      subject: 'Email terkirim',
      text: 'Halo',
      html: '<p>Halo</p>',
    });
  });

  test('throws sanitized error without leaking API key on HTTP failure', async () => {
    await expect(
      sendFromResend(
        {
          to: 'owner@example.com',
          fromName: 'Artha',
          subject: 'Test',
          text: 'Halo',
          html: '<p>Halo</p>',
          messageKey: 'job-456',
        },
        {
          apiKey: 're_secret_never_leak',
          fromEmail: 'notifications@tryartha.biz.id',
          fetchImpl: (async () =>
            new Response('forbidden re_secret_never_leak', { status: 403 })) as typeof fetch,
        },
      ),
    ).rejects.toThrow('Resend API failed with status 403.');
  });
});

describe('sendDeveloperEmail', () => {
  test('uses the shared Gmail SMTP account instead of Resend for developer notifications', async () => {
    const original = {
      resendApiKey: env.resendApiKey,
      gmailUser: env.gmailUser,
      gmailAppPassword: env.gmailAppPassword,
    };
    Object.assign(env, { resendApiKey: 're_test_key', gmailUser: '', gmailAppPassword: '' });
    try {
      await expect(
        sendDeveloperEmail({
          to: 'dev@example.com',
          fromName: 'Artha',
          subject: 'Laporan bug',
          text: 'Halo',
          html: '<p>Halo</p>',
          messageKey: 'dev-1',
        }),
      ).rejects.toThrow('Layanan email belum dikonfigurasi di server.');
    } finally {
      Object.assign(env, original);
    }
  });
});
