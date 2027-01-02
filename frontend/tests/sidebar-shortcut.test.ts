import { describe, expect, test } from 'bun:test';
import { shouldToggleSidebarFromKeyEvent } from '@/components/ui/sidebar';

function makeEvent(
  overrides: Partial<Pick<KeyboardEvent, 'key' | 'shiftKey' | 'metaKey' | 'ctrlKey' | 'target'>>,
): Pick<KeyboardEvent, 'key' | 'shiftKey' | 'metaKey' | 'ctrlKey' | 'target'> {
  return {
    key: 'b',
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    target: null,
    ...overrides,
  };
}

function makeTarget(props: {
  readonly tagName: string;
  readonly isContentEditable?: boolean;
  readonly contenteditableAttr?: string | null;
  readonly matchesEditableAncestor?: boolean;
}): EventTarget {
  return {
    tagName: props.tagName,
    isContentEditable: props.isContentEditable ?? false,
    getAttribute: (name: string) =>
      name === 'contenteditable' ? (props.contenteditableAttr ?? null) : null,
    closest: (selector: string) =>
      (selector.includes('.ProseMirror') ||
        selector.includes('[contenteditable]:not([contenteditable="false"])')) &&
      props.matchesEditableAncestor === true
        ? {}
        : null,
  } as unknown as EventTarget;
}

describe('sidebar keyboard shortcut', () => {
  test('does not hijack Ctrl+B or Cmd+B without Shift', () => {
    expect(shouldToggleSidebarFromKeyEvent(makeEvent({ ctrlKey: true }))).toBe(false);
    expect(shouldToggleSidebarFromKeyEvent(makeEvent({ metaKey: true }))).toBe(false);
    expect(shouldToggleSidebarFromKeyEvent(makeEvent({ shiftKey: true }))).toBe(false);
    expect(
      shouldToggleSidebarFromKeyEvent(makeEvent({ ctrlKey: true, shiftKey: true, key: 'k' })),
    ).toBe(false);
  });

  test('toggles on Ctrl+Shift+B and Cmd+Shift+B outside editable elements', () => {
    expect(
      shouldToggleSidebarFromKeyEvent(makeEvent({ ctrlKey: true, shiftKey: true, key: 'b' })),
    ).toBe(true);
    expect(
      shouldToggleSidebarFromKeyEvent(makeEvent({ ctrlKey: true, shiftKey: true, key: 'B' })),
    ).toBe(true);
    expect(
      shouldToggleSidebarFromKeyEvent(
        makeEvent({
          metaKey: true,
          shiftKey: true,
          key: 'B',
          target: makeTarget({ tagName: 'DIV' }),
        }),
      ),
    ).toBe(true);
  });

  test('ignores shortcut inside editable controls and ProseMirror editors', () => {
    const editableTargets: EventTarget[] = [
      makeTarget({ tagName: 'INPUT' }),
      makeTarget({ tagName: 'textarea' }),
      makeTarget({ tagName: 'SELECT' }),
      makeTarget({ tagName: 'DIV', isContentEditable: true }),
      makeTarget({ tagName: 'DIV', contenteditableAttr: 'true' }),
      makeTarget({ tagName: 'DIV', contenteditableAttr: '' }),
      makeTarget({ tagName: 'DIV', contenteditableAttr: 'plaintext-only' }),
      makeTarget({ tagName: 'DIV', contenteditableAttr: 'PLAINTEXT-ONLY' }),
      makeTarget({ tagName: 'SPAN', matchesEditableAncestor: true }),
      { parentElement: makeTarget({ tagName: 'SPAN', matchesEditableAncestor: true }) } as unknown as EventTarget,
    ];
    for (const target of editableTargets) {
      expect(
        shouldToggleSidebarFromKeyEvent(
          makeEvent({ ctrlKey: true, shiftKey: true, key: 'B', target }),
        ),
      ).toBe(false);
    }

    expect(
      shouldToggleSidebarFromKeyEvent(
        makeEvent({
          ctrlKey: true,
          shiftKey: true,
          key: 'B',
          target: makeTarget({ tagName: 'DIV', contenteditableAttr: 'false' }),
        }),
      ),
    ).toBe(true);
  });
});
