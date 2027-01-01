import { createTransport, type SendMailOptions } from 'nodemailer';
import { z } from 'zod';
import { env } from '../config/env.js';
import { decryptSecret } from './crypto.js';
import { sendGmailApiMessage } from './google-oauth.js';

const SMTP_TIMEOUT_MS = 30_000;
const RESEND_API_URL = 'https://api.resend.com/emails';
const RESEND_TIMEOUT_MS = 30_000;

const resendSuccessSchema = z.object({
  id: z.string().min(1),
});

export interface ConnectedGmail {
  readonly email: string;
  readonly refreshTokenEncrypted: string;
}

export interface OutgoingEmailAttachment {
  readonly filename: string;
  readonly content: string;
  readonly contentType: string;
}

export interface OutgoingEmail {
  readonly to: string;
  readonly fromName: string;
  readonly replyTo?: string | undefined;
  readonly subject: string;
  readonly text: string;
  readonly html: string;
  readonly messageKey: string;
  readonly gmail?: ConnectedGmail | undefined;
  readonly attachments?: readonly OutgoingEmailAttachment[] | undefined;
}

export type SendEmail = (email: OutgoingEmail) => Promise<string>;

function sanitizeDisplayName(raw: string): string {
  return raw.replace(/[\r\n"<>]/g, ' ').replace(/\s+/g, ' ').trim() || 'Artha';
}

function toMessage(email: OutgoingEmail, address: string): SendMailOptions {
  return {
    from: { name: email.fromName, address },
    to: { name: '', address: email.to },
    ...(email.replyTo === undefined ? {} : { replyTo: email.replyTo }),
    subject: email.subject,
    text: email.text,
    html: email.html,
    messageId: `<${email.messageKey}@${address.split('@').at(-1)}>`,
    disableFileAccess: true,
    disableUrlAccess: true,
    ...(email.attachments === undefined
      ? {}
      : {
          attachments: email.attachments.map((attachment) => ({
            filename: attachment.filename,
            content: attachment.content,
            encoding: 'base64',
            contentType: attachment.contentType,
          })),
        }),
  };
}

async function sendFromConnectedGmail(email: OutgoingEmail, gmail: ConnectedGmail): Promise<string> {
  const composer = createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
  const { message } = await composer.sendMail(toMessage(email, gmail.email));
  if (!Buffer.isBuffer(message)) throw new Error('Email message could not be composed.');
  return sendGmailApiMessage(decryptSecret(gmail.refreshTokenEncrypted), message);
}

export async function sendFromResend(
  email: OutgoingEmail,
  config: {
    readonly apiKey: string;
    readonly fromEmail: string;
    readonly fetchImpl?: typeof fetch;
  },
): Promise<string> {
  const fetchImpl = config.fetchImpl ?? fetch;
  const senderName = sanitizeDisplayName(email.fromName);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);

  try {
    const response = await fetchImpl(RESEND_API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': email.messageKey,
      },
      body: JSON.stringify({
        from: `${senderName} <${config.fromEmail}>`,
        to: [email.to],
        ...(email.replyTo === undefined ? {} : { reply_to: email.replyTo }),
        subject: email.subject,
        text: email.text,
        html: email.html,
        ...(email.attachments === undefined
          ? {}
          : {
              attachments: email.attachments.map((attachment) => ({
                filename: attachment.filename,
                content: attachment.content,
              })),
            }),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Resend API failed with status ${response.status}.`);
    }

    const parsed = resendSuccessSchema.safeParse(await response.json());
    if (!parsed.success) {
      throw new Error('Resend API returned an invalid response.');
    }
    return parsed.data.id;
  } finally {
    clearTimeout(timer);
  }
}

async function sendFromGmailSmtp(email: OutgoingEmail): Promise<string> {
  if (env.gmailUser === '' || env.gmailAppPassword === '') {
    throw new Error('Layanan email belum dikonfigurasi di server.');
  }

  const transport = createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user: env.gmailUser, pass: env.gmailAppPassword },
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
  });
  const info = await transport.sendMail(toMessage(email, env.gmailUser));
  return info.messageId;
}

async function sendFromArtha(email: OutgoingEmail): Promise<string> {
  if (env.resendApiKey !== '') {
    return sendFromResend(email, {
      apiKey: env.resendApiKey,
      fromEmail: env.resendFromEmail,
    });
  }
  return sendFromGmailSmtp(email);
}

export const sendDeveloperEmail: SendEmail = (email) => sendFromGmailSmtp(email);

export const sendEmail: SendEmail = (email) =>
  email.gmail === undefined ? sendFromArtha(email) : sendFromConnectedGmail(email, email.gmail);
