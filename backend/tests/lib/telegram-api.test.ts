import { describe, expect, test } from 'bun:test';
import {
  TelegramBlockedError,
  TelegramRateLimitError,
  buildTelegramDeepLink,
  escapeTelegramHtml,
  isPublicTelegramButtonUrl,
  sendTelegramMessage,
} from '../../src/lib/telegram-api.js';

describe('telegram-api client', () => {
  test('escapes HTML entities and validates deep link payloads strictly', () => {
    expect(escapeTelegramHtml('<script>&"ok"</script>')).toBe('&lt;script&gt;&amp;"ok"&lt;/script&gt;');
    expect(buildTelegramDeepLink('@artha_bot', 'abc_123-XYZ')).toBe(
      'https://t.me/artha_bot?start=abc_123-XYZ',
    );
    expect(() => buildTelegramDeepLink('artha_bot', 'bad payload!')).toThrow();
    expect(() => buildTelegramDeepLink('artha_bot', 'a'.repeat(65))).toThrow();
  });

  test('sends HTML message with disabled previews and inline URL button, maps 403/429', async () => {
    let seenBody = '';
    await sendTelegramMessage(
      {
        chatId: -100123456,
        textHtml: '<b>Halo</b>',
        buttons: [{ text: 'Tinjau', url: 'https://tryartha.biz.id/approvals?draft=abc' }],
        botToken: '123:TESTTOKEN',
      },
      async (_input, init) => {
        seenBody = typeof init?.body === 'string' ? init.body : '';
        return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
      },
    );
    const parsed = JSON.parse(seenBody) as Record<string, unknown>;
    expect(parsed.parse_mode).toBe('HTML');
    expect(parsed.link_preview_options).toEqual({ is_disabled: true });
    expect(parsed.chat_id).toBe(-100123456);

    await expect(
      sendTelegramMessage(
        { chatId: 123, textHtml: 'hi', botToken: '123:TESTTOKEN' },
        async () => new Response(JSON.stringify({ ok: false, error_code: 403 }), { status: 403 }),
      ),
    ).rejects.toBeInstanceOf(TelegramBlockedError);

    await expect(
      sendTelegramMessage(
        { chatId: 123, textHtml: 'hi', botToken: '123:TESTTOKEN' },
        async () =>
          new Response(
            JSON.stringify({ ok: false, error_code: 429, parameters: { retry_after: 12 } }),
            { status: 429 },
          ),
      ),
    ).rejects.toBeInstanceOf(TelegramRateLimitError);
  });

  test('omits reply_markup when button URLs are unsafe or localhost', async () => {
    expect(isPublicTelegramButtonUrl('https://tryartha.biz.id/approvals?draft=1')).toBe(true);
    expect(isPublicTelegramButtonUrl('http://localhost:5173/approvals?draft=1')).toBe(false);
    expect(isPublicTelegramButtonUrl('https://127.0.0.1/approvals')).toBe(false);
    expect(isPublicTelegramButtonUrl('https://127.0.0.2/approvals')).toBe(false);
    expect(isPublicTelegramButtonUrl('https://10.0.0.5/approvals')).toBe(false);
    expect(isPublicTelegramButtonUrl('https://192.168.1.1/approvals')).toBe(false);
    expect(isPublicTelegramButtonUrl('https://172.16.0.1/approvals')).toBe(false);
    expect(isPublicTelegramButtonUrl('https://[fc00::1]/approvals')).toBe(false);
    expect(isPublicTelegramButtonUrl('javascript:alert(1)')).toBe(false);

    let truncatedBody = '';
    await sendTelegramMessage(
      {
        chatId: 123,
        textHtml: `${'a'.repeat(4094)}<b>cut</b>`,
        botToken: '123:TESTTOKEN',
      },
      async (_input, init) => {
        truncatedBody = typeof init?.body === 'string' ? init.body : '';
        return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
      },
    );
    const truncatedText = (JSON.parse(truncatedBody) as { text: string }).text;
    expect(truncatedText.endsWith('<b')).toBe(false);
    expect(truncatedText.length).toBeLessThanOrEqual(4096);

    let seenBody = '';
    await sendTelegramMessage(
      {
        chatId: 123,
        textHtml: 'Halo',
        buttons: [
          { text: 'Local', url: 'http://localhost:5173/approvals' },
          { text: 'Bad', url: 'javascript:alert(1)' },
        ],
        botToken: '123:TESTTOKEN',
      },
      async (_input, init) => {
        seenBody = typeof init?.body === 'string' ? init.body : '';
        return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
      },
    );
    const parsed = JSON.parse(seenBody) as Record<string, unknown>;
    expect(parsed.reply_markup).toBeUndefined();
  });
});
