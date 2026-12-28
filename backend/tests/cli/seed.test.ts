import { describe, expect, test } from 'bun:test';
import { resolveSeedCredentials } from '../../src/cli/commands/seed.js';

describe('resolveSeedCredentials', () => {
  test('refuses to run without its own email and password', () => {
    const email = 'demo@example.com';
    expect(() => resolveSeedCredentials({})).toThrow('SEED_TEST_EMAIL');
    expect(() => resolveSeedCredentials({ SEED_TEST_EMAIL: email })).toThrow('SEED_TEST_PASSWORD');
    expect(() =>
      resolveSeedCredentials({ SEED_TEST_EMAIL: ' ', SEED_TEST_PASSWORD: 'contoh-sandi' }),
    ).toThrow('SEED_TEST_EMAIL');
    expect(() =>
      resolveSeedCredentials({ SEED_TEST_EMAIL: email, SEED_TEST_PASSWORD: '12345' }),
    ).toThrow('at least 6');
    expect(
      resolveSeedCredentials({ SEED_TEST_EMAIL: ' Demo@Example.com ', SEED_TEST_PASSWORD: 'contoh-sandi' }),
    ).toEqual({ email, password: 'contoh-sandi' });
  });
});
