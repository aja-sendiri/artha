import { expect, test } from 'bun:test';
import { restoreRewoundText } from '@/features/chat/hooks/useChatRewind';

test('rewound text returns to the composer without losing unsent text', () => {
  expect(restoreRewoundText('pesan lama', [])).toEqual([{ type: 'text', text: 'pesan lama' }]);
  expect(restoreRewoundText('pesan lama', [{ type: 'text', text: 'belum dikirim' }])).toEqual([
    { type: 'text', text: 'pesan lama\n' },
    { type: 'text', text: 'belum dikirim' },
  ]);
});
