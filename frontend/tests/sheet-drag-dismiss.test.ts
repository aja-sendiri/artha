import { describe, expect, test } from 'bun:test';
import {
  clampSheetDragOffset,
  shouldDismissSheetDrag,
} from '@/hooks/useSheetDragDismiss';

describe('useSheetDragDismiss helpers', () => {
  test('clamps upward drags to zero', () => {
    expect(clampSheetDragOffset(-80)).toBe(0);
    expect(clampSheetDragOffset(0)).toBe(0);
    expect(clampSheetDragOffset(42)).toBe(42);
  });

  test('never dismisses when drag offset is zero or upward', () => {
    expect(shouldDismissSheetDrag(0, 100, 480)).toBe(false);
    expect(shouldDismissSheetDrag(-120, 50, 480)).toBe(false);
  });

  test('dismisses when drag exceeds distance threshold', () => {
    expect(shouldDismissSheetDrag(96, 800, 480)).toBe(true);
    expect(shouldDismissSheetDrag(95, 800, 480)).toBe(false);
  });

  test('scales distance threshold down for short sheets', () => {
    expect(shouldDismissSheetDrag(50, 800, 200)).toBe(true);
    expect(shouldDismissSheetDrag(49, 800, 200)).toBe(false);
  });

  test('dismisses on fast downward flick past minimum distance', () => {
    expect(shouldDismissSheetDrag(40, 50, 480)).toBe(true);
    expect(shouldDismissSheetDrag(20, 20, 480)).toBe(false);
    expect(shouldDismissSheetDrag(40, 0, 480)).toBe(false);
  });
});
