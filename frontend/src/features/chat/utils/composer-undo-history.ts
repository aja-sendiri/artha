import { isEqual, type ComposerValue } from '@mirayavandiepen/bricka';

const MAX_UNDO_HISTORY = 50;
const TEXT_COALESCE_MS = 500;

export interface ComposerUndoState {
  readonly past: readonly ComposerValue[];
  readonly present: ComposerValue;
  readonly future: readonly ComposerValue[];
  readonly lastPushAt: number;
  readonly lastChangeWasToken: boolean;
}

function getTokenSignature(value: ComposerValue): string {
  return value
    .filter((segment) => segment.type === 'token')
    .map((segment) => `${segment.trigger ?? ''}:${segment.item.id}`)
    .join('|');
}

export function createComposerUndoState(initialValue: ComposerValue): ComposerUndoState {
  return {
    past: [],
    present: initialValue,
    future: [],
    lastPushAt: 0,
    lastChangeWasToken: false,
  };
}

export function recordComposerUndoSnapshot(
  state: ComposerUndoState,
  nextValue: ComposerValue,
  nowMs: number,
): ComposerUndoState {
  if (isEqual(nextValue, state.present)) {
    return state;
  }

  const tokenChanged =
    getTokenSignature(nextValue) !== getTokenSignature(state.present);
  const canCoalesce =
    !tokenChanged &&
    !state.lastChangeWasToken &&
    state.past.length > 0 &&
    nowMs - state.lastPushAt < TEXT_COALESCE_MS;

  if (canCoalesce) {
    return {
      past: state.past,
      present: nextValue,
      future: [],
      lastPushAt: nowMs,
      lastChangeWasToken: false,
    };
  }

  const nextPast =
    state.past.length >= MAX_UNDO_HISTORY
      ? [...state.past.slice(state.past.length - MAX_UNDO_HISTORY + 1), state.present]
      : [...state.past, state.present];

  return {
    past: nextPast,
    present: nextValue,
    future: [],
    lastPushAt: nowMs,
    lastChangeWasToken: tokenChanged,
  };
}

export function stepComposerUndo(state: ComposerUndoState): {
  readonly state: ComposerUndoState;
  readonly value: ComposerValue | null;
} {
  if (state.past.length === 0) {
    return { state, value: null };
  }
  const previous = state.past[state.past.length - 1]!;
  return {
    state: {
      past: state.past.slice(0, -1),
      present: previous,
      future: [state.present, ...state.future].slice(0, MAX_UNDO_HISTORY),
      lastPushAt: 0,
      lastChangeWasToken: false,
    },
    value: previous.slice(),
  };
}

export function stepComposerRedo(state: ComposerUndoState): {
  readonly state: ComposerUndoState;
  readonly value: ComposerValue | null;
} {
  if (state.future.length === 0) {
    return { state, value: null };
  }
  const next = state.future[0]!;
  return {
    state: {
      past: [...state.past, state.present].slice(-MAX_UNDO_HISTORY),
      present: next,
      future: state.future.slice(1),
      lastPushAt: 0,
      lastChangeWasToken: false,
    },
    value: next.slice(),
  };
}
