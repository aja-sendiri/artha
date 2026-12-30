import { randomUUID } from 'node:crypto';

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
  while (consumedNonces.size >= MAX_CONSUMED_NONCES) {
    const oldestKey = consumedNonces.keys().next().value;
    if (oldestKey === undefined) {
      break;
    }
    consumedNonces.delete(oldestKey);
  }
  consumedNonces.set(nonce, expiresAt);
  return true;
}

export function resetOAuthStateNoncesForTest(): void {
  consumedNonces.clear();
}
