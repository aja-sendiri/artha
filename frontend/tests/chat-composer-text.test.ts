import { afterEach, describe, expect, test } from 'bun:test';
import type { ComposerValue } from '@mirayavandiepen/bricka';
import {
  buildComposerTextStorageKey,
  readComposerText,
  writeComposerText,
} from '@/features/chat/utils/chat-preferences-storage';

const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');

function installStorage(): Map<string, string> {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => store.set(key, value),
        removeItem: (key: string) => store.delete(key),
      },
    },
  });
  return store;
}

afterEach(() => {
  if (originalWindow === undefined) Reflect.deleteProperty(globalThis, 'window');
  else Object.defineProperty(globalThis, 'window', originalWindow);
});

describe('chat composer text storage', () => {
  test('keeps text and skill tokens per user and workspace until cleared', () => {
    const store = installStorage();
    const key = buildComposerTextStorageKey('user-1', 'ws-1');
    const item = { id: 'skill-1', label: 'ringkas', type: 'skill', text: '/ringkas', data: { id: 'skill-1' } };
    const value: ComposerValue = [
      { type: 'token', trigger: '/', item: { ...item, icon: 'not stored' } },
      { type: 'text', text: ' tolong ringkas' },
    ];

    writeComposerText(key, value);
    expect(readComposerText(key)).toEqual([
      { type: 'token', trigger: '/', item },
      { type: 'text', text: ' tolong ringkas' },
    ]);
    expect(readComposerText(buildComposerTextStorageKey('user-2', 'ws-1'))).toEqual([]);
    expect(readComposerText(buildComposerTextStorageKey('user-1', 'ws-2'))).toEqual([]);

    writeComposerText(key, []);
    expect(store.size).toBe(0);
  });

  test('ignores damaged storage and a missing user or workspace', () => {
    const store = installStorage();
    const key = buildComposerTextStorageKey('user-1', 'ws-1');
    for (const raw of ['{', '{"type":"text"}', '[{"type":"token"}]']) {
      store.set(String(key), raw);
      expect(readComposerText(key)).toEqual([]);
    }
    expect(buildComposerTextStorageKey(null, 'ws-1')).toBeNull();
    expect(readComposerText(null)).toEqual([]);
  });
});
