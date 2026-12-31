import { randomUUID } from 'node:crypto';
import { sha256Hex } from './crypto.js';
import { isUniqueViolation } from './db-helpers.js';
import { getSupabaseAdmin } from './supabase.js';

export type OAuthStatePurpose = 'gmail' | 'google_workspace' | 'google_calendar';

export type OAuthStateNonceConsumer = (
  nonce: string,
  expiresAt: number,
  purpose: OAuthStatePurpose,
  userId: string,
) => Promise<boolean>;

const MAX_CONSUMED_NONCES = 5_000;
const consumedNonces = new Map<string, number>();

function pruneExpired(nowMs: number): void {
  for (const [nonce, expiresAt] of consumedNonces.entries()) {
    if (expiresAt <= nowMs) {
      consumedNonces.delete(nonce);
    }
  }
}

export function generateOAuthStateNonce(): string {
  return randomUUID();
}

export function consumeOAuthStateNonce(
  nonce: string,
  expiresAt: number,
  nowMs: number = Date.now(),
): boolean {
  if (nonce.trim() === '' || expiresAt <= nowMs) {
    return false;
  }
  pruneExpired(nowMs);
  if (consumedNonces.has(nonce)) {
    return false;
  }
  if (consumedNonces.size >= MAX_CONSUMED_NONCES) {
    return false;
  }
  consumedNonces.set(nonce, expiresAt);
  return true;
}

export async function consumeOAuthStateNonceDurable(
  nonce: string,
  expiresAt: number,
  purpose: OAuthStatePurpose,
  userId: string,
): Promise<boolean> {
  const nowMs = Date.now();
  if (nonce.trim() === '' || expiresAt <= nowMs) {
    return false;
  }

  const supabase = getSupabaseAdmin();
  const nonceHash = sha256Hex(`${purpose}:${userId}:${nonce}`);
  await supabase
    .from('oauth_state_nonces')
    .delete()
    .lte('expires_at', new Date(nowMs).toISOString());

  const { error } = await supabase.from('oauth_state_nonces').insert({
    nonce_hash: nonceHash,
    purpose,
    user_id: userId,
    expires_at: new Date(expiresAt).toISOString(),
  });
  if (error === null) {
    return true;
  }
  if (isUniqueViolation(error)) {
    return false;
  }
  console.error('Failed to consume oauth_state_nonces:', error.message);
  return false;
}

export function resetOAuthStateNoncesForTest(): void {
  consumedNonces.clear();
}
