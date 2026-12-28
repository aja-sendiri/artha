import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';

const CLOSE_DISTANCE_PX = 96;
const CLOSE_VELOCITY_PX_PER_MS = 0.55;
const MIN_FLICK_DISTANCE_PX = 32;
const CLOSE_HEIGHT_RATIO = 0.25;
const SNAP_DURATION_MS = 200;
const DISMISS_DURATION_MS = 160;
const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const INTERACTIVE_SELECTOR = 'button, a, input, textarea, select, [role="button"]';

export function clampSheetDragOffset(deltaY: number): number {
  return deltaY > 0 ? deltaY : 0;
}

export function shouldDismissSheetDrag(
  deltaY: number,
  elapsedMs: number,
  sheetHeight: number,
): boolean {
  const offset = clampSheetDragOffset(deltaY);
  if (offset === 0) {
    return false;
  }

  const distanceThreshold =
    sheetHeight > 0
      ? Math.min(CLOSE_DISTANCE_PX, sheetHeight * CLOSE_HEIGHT_RATIO)
      : CLOSE_DISTANCE_PX;

  if (offset >= distanceThreshold) {
    return true;
  }

  if (offset < MIN_FLICK_DISTANCE_PX || elapsedMs <= 0) {
    return false;
  }

  return offset / elapsedMs >= CLOSE_VELOCITY_PX_PER_MS;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

interface DragState {
  pointerId: number;
  startY: number;
  startTime: number;
  lastDeltaY: number;
}

export interface UseSheetDragDismissOptions {
  readonly open: boolean;
  readonly disabled?: boolean;
  readonly onDismiss: () => void;
}

export function useSheetDragDismiss<T extends HTMLElement>({
  open,
  disabled = false,
  onDismiss,
}: UseSheetDragDismissOptions) {
  const sheetRef = useRef<T | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const closeTimerRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
      resetTimerRef.current = null;
    }
  };

  const clearInlineStyles = () => {
    const sheetEl = sheetRef.current;
    if (sheetEl === null) {
      return;
    }
    sheetEl.style.transition = '';
    sheetEl.style.transform = '';
    sheetEl.style.animation = '';
    sheetEl.style.opacity = '';
    sheetEl.style.pointerEvents = '';
  };

  const hideAndDismiss = (sheetEl: T) => {
    sheetEl.style.animation = 'none';
    sheetEl.style.opacity = '0';
    sheetEl.style.pointerEvents = 'none';
    onDismiss();
  };

  useEffect(() => {
    if (open) {
      clearInlineStyles();
      return;
    }
    dragRef.current = null;
    clearTimers();
  }, [open]);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, []);

  const snapBack = () => {
    const sheetEl = sheetRef.current;
    if (sheetEl === null) {
      return;
    }

    if (prefersReducedMotion()) {
      clearInlineStyles();
      return;
    }

    sheetEl.style.transition = `transform ${SNAP_DURATION_MS}ms ${EASE_OUT}`;
    sheetEl.style.transform = 'translate3d(0, 0, 0)';
    resetTimerRef.current = window.setTimeout(() => {
      resetTimerRef.current = null;
      clearInlineStyles();
    }, SNAP_DURATION_MS);
  };

  const finishDrag = (event: ReactPointerEvent<HTMLElement>, canceled: boolean) => {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) {
      return;
    }

    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }

    const sheetEl = sheetRef.current;
    if (sheetEl === null) {
      return;
    }

    if (canceled || disabled) {
      snapBack();
      return;
    }

    const elapsedMs = performance.now() - drag.startTime;
    const shouldClose = shouldDismissSheetDrag(
      drag.lastDeltaY,
      elapsedMs,
      sheetEl.getBoundingClientRect().height,
    );

    if (!shouldClose) {
      snapBack();
      return;
    }

    if (prefersReducedMotion()) {
      hideAndDismiss(sheetEl);
      return;
    }

    sheetEl.style.transition = `transform ${DISMISS_DURATION_MS}ms ${EASE_OUT}`;
    sheetEl.style.transform = 'translate3d(0, 100%, 0)';
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      hideAndDismiss(sheetEl);
    }, DISMISS_DURATION_MS);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (disabled || !event.isPrimary) {
      return;
    }
    if (event.pointerType === 'mouse' && event.button !== 0) {
      return;
    }
    if (event.target instanceof Element && event.target.closest(INTERACTIVE_SELECTOR) !== null) {
      return;
    }

    clearTimers();
    const sheetEl = sheetRef.current;
    if (sheetEl !== null) {
      sheetEl.style.transition = 'none';
    }

    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startTime: performance.now(),
      lastDeltaY: 0,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    const sheetEl = sheetRef.current;
    if (drag === null || sheetEl === null || drag.pointerId !== event.pointerId) {
      return;
    }

    const offset = clampSheetDragOffset(event.clientY - drag.startY);
    drag.lastDeltaY = offset;
    sheetEl.style.transform = `translate3d(0, ${offset}px, 0)`;
  };

  return {
    sheetRef,
    dragHandlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: (event: ReactPointerEvent<HTMLElement>) => finishDrag(event, false),
      onPointerCancel: (event: ReactPointerEvent<HTMLElement>) => finishDrag(event, true),
    },
  };
}
