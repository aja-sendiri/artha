import { describe, expect, test } from 'bun:test';
import { getPasswordSignInError } from '../src/lib/auth-actions';

describe('getPasswordSignInError', () => {
  test('maps auth errors to messages in Bahasa Indonesia', () => {
    expect(getPasswordSignInError(null)).toBeNull();
    expect(getPasswordSignInError({ code: 'invalid_credentials' })).toBe(
      'Email atau kata sandi salah.',
    );
    expect(getPasswordSignInError({})).toBe('Gagal masuk dengan kata sandi. Coba lagi.');
  });
});
