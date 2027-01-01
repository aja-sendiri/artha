import { describe, expect, test } from 'bun:test';
import type { ComposerValue } from '@mirayavandiepen/bricka';
import {
  createComposerUndoState,
  recordComposerUndoSnapshot,
  stepComposerRedo,
  stepComposerUndo,
} from '@/features/chat/utils/composer-undo-history';

const CONTACT_TOKEN = {
  type: 'token' as const,
  trigger: '@',
  item: { id: 'contact:1', label: 'Marpell', type: 'contact' },
};

describe('composer undo history', () => {
  test('undoes and redoes token insertions cleanly without coalescing across tokens', () => {
    const initial: ComposerValue = [{ type: 'text', text: 'kirim ke ' }];
    let state = createComposerUndoState(initial);

    const typedQuery: ComposerValue = [{ type: 'text', text: 'kirim ke @mar' }];
    state = recordComposerUndoSnapshot(state, typedQuery, 1_000);

    const withToken: ComposerValue = [
      { type: 'text', text: 'kirim ke ' },
      CONTACT_TOKEN,
      { type: 'text', text: ' ' },
    ];
    state = recordComposerUndoSnapshot(state, withToken, 1_100);

    const undone = stepComposerUndo(state);
    expect(undone.value).toEqual(typedQuery);

    const undoneAgain = stepComposerUndo(undone.state);
    expect(undoneAgain.value).toEqual(initial);

    const redone = stepComposerRedo(undoneAgain.state);
    expect(redone.value).toEqual(typedQuery);

    const redoneWithToken = stepComposerRedo(redone.state);
    expect(redoneWithToken.value).toEqual(withToken);
  });

  test('coalesces rapid text typing while keeping separate steps after pause', () => {
    let state = createComposerUndoState([]);
    state = recordComposerUndoSnapshot(state, [{ type: 'text', text: 'h' }], 100);
    state = recordComposerUndoSnapshot(state, [{ type: 'text', text: 'ha' }], 200);
    state = recordComposerUndoSnapshot(state, [{ type: 'text', text: 'halo' }], 300);

    expect(state.past).toHaveLength(1);
    expect(state.present).toEqual([{ type: 'text', text: 'halo' }]);

    state = recordComposerUndoSnapshot(state, [{ type: 'text', text: 'halo dunia' }], 1_000);
    expect(state.past).toHaveLength(2);
    expect(stepComposerUndo(state).value).toEqual([{ type: 'text', text: 'halo' }]);
  });
});
