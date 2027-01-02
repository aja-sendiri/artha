import { describe, expect, test } from 'bun:test';
import { buildContactEmail, resolveContactSenderName } from '../../src/jobs/handlers/send-email.content.js';
import type {
  ContactEmailContext,
  ContactEmailResult,
  OwnerEmailContext,
  SendEmailRepository,
} from '../../src/jobs/handlers/send-email.dto.js';
import { createSendEmailJobHandler } from '../../src/jobs/handlers/send-email.js';
import type { JobRecord } from '../../src/jobs/job-queue.dto.js';
import { GmailReconnectError } from '../../src/lib/google-oauth.js';
import type { OutgoingEmail } from '../../src/lib/mailer.js';

const PAYLOAD = {
  draft_id: '50000000-0000-4000-8000-000000000001',
  user_id: '00000000-0000-4000-8000-00000000000a',
  workspace_id: '30000000-0000-4000-8000-000000000001',
};
const OWNER_PAYLOAD = { ...PAYLOAD, notification_id: '10000000-0000-4000-8000-000000000001' };

function makeContact(overrides: Partial<ContactEmailContext> = {}): ContactEmailContext {
  return {
    action_type: 'purchase_order_draft',
    title: 'PO Kopi',
    payload: { reference_no: 'PO-12', items: [{ name: 'Kopi', qty: 10, unit: 'kg', unit_price: 85000 }] },
    total_amount: 850000,
    workspace_name: 'Toko Contoh',
    contact_name: 'Supplier Contoh',
    contact_email: 'supplier@example.com',
    owner_email: 'owner@example.com',
    gmail_email: null,
    gmail_refresh_token: null,
    already_handled: false,
    ...overrides,
  };
}

function makeOwner(overrides: Partial<OwnerEmailContext> = {}): OwnerEmailContext {
  return {
    title: 'Email terkirim',
    body: 'Email untuk draf "PO Kopi" sudah terkirim.',
    owner_email: 'owner@example.com',
    notify_email: true,
    already_sent: false,
    ...overrides,
  };
}

function setup(
  options: {
    contact?: ContactEmailContext | null;
    owner?: OwnerEmailContext | null;
    sendError?: Error;
    recordError?: Error;
  } = {},
) {
  const sent: OutgoingEmail[] = [];
  const results: ContactEmailResult[] = [];
  const ownerSent: string[] = [];
  const progress: number[] = [];
  const repo: SendEmailRepository = {
    findContactEmail: async () => (options.contact === undefined ? makeContact() : options.contact),
    findOwnerEmail: async () => (options.owner === undefined ? makeOwner() : options.owner),
    async recordContactResult(_job, result) {
      if (options.recordError !== undefined) throw options.recordError;
      results.push(result);
    },
    async recordOwnerEmailSent(_job, messageId) {
      ownerSent.push(messageId);
    },
    async updateProgress(_jobId, _workerId, value) {
      progress.push(value);
    },
  };
  const handler = createSendEmailJobHandler(repo, async (email) => {
    if (options.sendError !== undefined) throw options.sendError;
    sent.push(email);
    return '<message-1>';
  });
  const run = (payload: Record<string, unknown> = PAYLOAD, attempts = 1) =>
    handler({
      workerId: 'worker-a',
      signal: new AbortController().signal,
      job: { id: 'job-1', job_type: 'send_email', payload, attempts, max_attempts: 3 } as JobRecord,
    });
  return { run, sent, results, ownerSent, progress };
}

describe('contact email', () => {
  test('sends the order to the contact and records the result', async () => {
    const env = setup();
    await env.run();
    expect(env.sent).toHaveLength(1);
    expect(env.sent[0]).toMatchObject({
      to: 'supplier@example.com',
      replyTo: 'owner@example.com',
      fromName: 'Toko Contoh',
      subject: 'Pesanan barang PO-12 dari Toko Contoh',
      messageKey: 'job-1',
    });
    expect(env.sent[0]?.text).toContain('- Kopi: 10 kg x Rp85.000');
    expect(env.progress).toEqual([30, 70]);
    expect(env.results.map((result) => result.event)).toEqual(['email_sent']);
  });

  test('sends from the connected Gmail of the owner using owner_name when available', async () => {
    const env = setup({
      contact: makeContact({
        owner_name: 'Budi Santoso',
        gmail_email: 'toko@example.com',
        gmail_refresh_token: 'encrypted',
      }),
    });
    await env.run();
    expect(env.sent[0]?.fromName).toBe('Budi Santoso');
    expect(env.sent[0]?.subject).toBe('Pesanan barang PO-12 dari Budi Santoso');
    expect(env.sent[0]?.text).toContain('Terima kasih,\nBudi Santoso');
    expect(env.sent[0]?.gmail).toEqual({
      email: 'toko@example.com',
      refreshTokenEncrypted: 'encrypted',
    });
    expect(env.sent[0]?.replyTo).toBeUndefined();
    expect(resolveContactSenderName({ owner_name: '  ', workspace_name: 'Toko Contoh' })).toBe('Toko Contoh');
    expect(resolveContactSenderName({ owner_name: null, workspace_name: '' })).toBe('Pengguna Artha');
  });

  test('asks the owner to reconnect when Gmail access was revoked', async () => {
    const env = setup({ sendError: new GmailReconnectError() });
    await expect(env.run(PAYLOAD, 3)).rejects.toThrow('Koneksi Gmail terputus');
    expect(env.results[0]?.body).toContain('Hubungkan ulang Gmail di halaman Pengaturan');
  });

  test('skips contacts without a valid email and tells the owner', async () => {
    for (const contact_email of [null, 'bukan-email', 'a@example.com, b@example.com']) {
      const env = setup({ contact: makeContact({ contact_email }) });
      await env.run();
      expect(env.sent).toEqual([]);
      expect(env.results[0]?.event).toBe('email_skipped');
      expect(env.results[0]?.body).toContain('tidak punya alamat email');
    }
  });

  test('does not send twice or for a missing draft', async () => {
    for (const contact of [null, makeContact({ already_handled: true })]) {
      const env = setup({ contact });
      await env.run();
      expect(env.sent).toEqual([]);
      expect(env.results).toEqual([]);
    }
  });

  test('retries failures and notifies the owner only on the last attempt', async () => {
    const env = setup({ sendError: new Error('SMTP down') });
    await expect(env.run(PAYLOAD, 1)).rejects.toThrow('SMTP down');
    expect(env.results).toEqual([]);
    await expect(env.run(PAYLOAD, 3)).rejects.toThrow('SMTP down');
    expect(env.results.map((result) => result.event)).toEqual(['email_failed']);
  });

  test('does not retry a sent email when recording fails', async () => {
    const env = setup({ recordError: new Error('db down') });
    await env.run();
    expect(env.sent).toHaveLength(1);
  });

  test('rejects an invalid payload', async () => {
    await expect(setup().run({ draft_id: 'x' })).rejects.toThrow('Invalid send_email job payload.');
  });
});

describe('owner email', () => {
  test('sends the notification with the structured Artha card and records the message id', async () => {
    const env = setup();
    await env.run(OWNER_PAYLOAD);
    expect(env.sent[0]?.to).toBe('owner@example.com');
    expect(env.sent[0]?.html).toContain('Notifikasi otomatis dari Artha.');
    expect(env.sent[0]?.html).toContain('Notifikasi');
    expect(env.sent[0]?.html).toContain('artha-card');
    expect(env.sent[0]?.html).toContain('artha-logo.png');
    expect(env.sent[0]?.html).not.toContain('&#9670;');
    expect(env.ownerSent).toEqual(['<message-1>']);
  });

  test('respects notify_email and never sends twice', async () => {
    for (const owner of [makeOwner({ notify_email: false }), makeOwner({ already_sent: true }), null]) {
      const env = setup({ owner });
      await env.run(OWNER_PAYLOAD);
      expect(env.sent).toEqual([]);
    }
  });
});

describe('buildContactEmail', () => {
  test('prefers the reviewed subject and body and strips subject line breaks', () => {
    const email = buildContactEmail(
      makeContact({ payload: { email_subject: 'Pesanan\r\nBcc: x@example.com', email_body: 'Isi pilihan pemilik' } }),
    );
    expect(email).toMatchObject({ subject: 'Pesanan Bcc: x@example.com', text: 'Isi pilihan pemilik' });
  });

  test('uses payload.subject for followup_message instead of generic sender fallback', () => {
    const fromSubject = buildContactEmail(
      makeContact({
        action_type: 'followup_message',
        owner_name: 'Budi Santoso',
        payload: { subject: 'Testing Email Cuyh', message: 'Halo Marpell' },
      }),
    );
    expect(fromSubject?.subject).toBe('Testing Email Cuyh');

    const prefersEmailSubject = buildContactEmail(
      makeContact({
        action_type: 'followup_message',
        owner_name: 'Budi Santoso',
        payload: {
          email_subject: 'Subjek Diedit',
          subject: 'Subjek Lama',
          message: 'Halo Marpell',
        },
      }),
    );
    expect(prefersEmailSubject?.subject).toBe('Subjek Diedit');
  });

  test('builds invoice and followup content', () => {
    const invoice = buildContactEmail(
      makeContact({ action_type: 'invoice_draft', payload: { due_date: '2026-12-31' } }),
    );
    expect(invoice?.subject).toBe('Tagihan dari Toko Contoh');
    expect(invoice?.text).toContain('Total: Rp850.000\nJatuh tempo: 2026-12-31');

    const followupWithTitle = buildContactEmail(
      makeContact({
        action_type: 'followup_message',
        title: 'Konfirmasi Pengiriman Kopi',
        payload: { message: 'Halo' },
      }),
    );
    expect(followupWithTitle?.subject).toBe('Konfirmasi Pengiriman Kopi');
    expect(followupWithTitle?.text).toBe('Halo');

    const followupWithoutTitle = buildContactEmail(
      makeContact({
        action_type: 'followup_message',
        title: '   ',
        owner_name: 'Budi Santoso',
        payload: { message: 'Halo' },
      }),
    );
    expect(followupWithoutTitle?.subject).toBe('Pesan dari Budi Santoso');
  });

  test('renders contact email as plain personal email with escaped content and no Artha template', () => {
    const order = buildContactEmail(makeContact({ owner_name: 'Budi <b>&' }));
    expect(order?.html).toContain('Budi &lt;b&gt;&amp;');
    expect(order?.html).not.toContain('Budi <b>');
    expect(order?.html).toContain('10 kg x Rp85.000');
    expect(order?.html).toContain('Rp850.000');
    expect(order?.html).not.toContain('linear-gradient');
    expect(order?.html).not.toContain('artha-logo.png');
    expect(order?.html).not.toContain('artha-card');
    expect(order?.html).not.toContain('melalui Artha.');
    expect(order?.html).not.toContain('&#9670;');
    const message = buildContactEmail(
      makeContact({
        action_type: 'followup_message',
        title: 'Tindak lanjut pesanan',
        owner_name: 'Budi Santoso',
        payload: { message: 'Halo <img src=x onerror=alert(1)>\n\nTerima kasih' },
      }),
    );
    expect(message?.subject).toBe('Tindak lanjut pesanan');
    expect(message?.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(message?.html).not.toContain('<img src=x');
    expect(message?.html).not.toContain('Workspace Utama');
    expect(message?.html).not.toContain('artha-logo.png');
    expect(message?.html).not.toContain('melalui Artha.');
  });

  test('derives plain text when email_body_html is provided without email_body', () => {
    const htmlOnly = buildContactEmail(
      makeContact({
        action_type: 'followup_message',
        owner_name: 'Budi Santoso',
        payload: { email_body_html: '<p>Halo <strong>Budi</strong></p>' },
      }),
    );
    expect(htmlOnly?.text).toContain('Halo Budi');
    expect(htmlOnly?.html).toContain('<strong>Budi</strong>');
  });

  test('refuses to build an incomplete order or an empty message', () => {
    expect(buildContactEmail(makeContact({ payload: {} }))).toBeNull();
    expect(buildContactEmail(makeContact({ payload: { items: [{ name: 'Kopi', qty: 1 }, { name: 'Susu' }] } }))).toBeNull();
    expect(buildContactEmail(makeContact({ action_type: 'followup_message', payload: {} }))).toBeNull();
  });
});
