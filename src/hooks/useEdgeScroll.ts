import { HeaderHeightContext } from 'expo-router/react-navigation';
import { use, useRef, type ComponentRef } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';

import { edgeScrollSpeed } from '@/lib/reorder';

/** Drives a page's scroll view while a dragged item is held near its top or bottom edge. */
export type EdgeScroll = {
  /**
   * Starts tracking a drag. `onScroll` is called each time the page moves under it. `limits`, if
   * given, says how far (as `scrolled()` measures it) the page may scroll each way right now, for
   * an item that can't travel the whole page.
   */
  begin: (onScroll: () => void, limits?: () => { min: number; max: number }) => void;
  /** Where the finger is, in window coordinates. */
  move: (absoluteY: number) => void;
  end: () => void;
  /** How far the page has scrolled since `begin`, to add to the drag's own distance. */
  scrolled: () => number;
};

/**
 * Spread `scrollProps` onto the page's scroll view and hand `edgeScroll` to whatever drags. While
 * a drag's finger is near the top or bottom of the visible page it scrolls slowly that way, faster
 * the closer it gets to the edge, so a row can be moved further than one screen in one go.
 */
export function useEdgeScroll() {
  // The page scrolls under the header on iOS, so the part that can be seen starts below it.
  const headerHeight = use(HeaderHeightContext) ?? 0;
  // react-native's and gesture-handler's scroll views both take this ref.
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const contentHeight = useRef(0);
  const frame = useRef({ top: 0, height: 0 });
  const drag = useRef<{
    onScroll: () => void;
    limits?: () => { min: number; max: number };
    startOffset: number;
    minOffset: number;
    fingerY: number | null;
  } | null>(null);
  const frameRequest = useRef<{ id: number; at: number } | null>(null);

  const measure = () =>
    ref.current?.measureInWindow?.((_x, y, _w, height) => {
      if (height > 0) frame.current = { top: y, height };
    });

  const stop = () => {
    if (frameRequest.current) cancelAnimationFrame(frameRequest.current.id);
    frameRequest.current = null;
  };

  const step = (now: number) => {
    const last = frameRequest.current?.at ?? now;
    frameRequest.current = null;
    const d = drag.current;
    if (!d || d.fingerY === null) return;
    const { top: frameTop, height } = frame.current;
    const top = Math.max(frameTop, headerHeight);
    const speed = edgeScrollSpeed(d.fingerY, top, frameTop + height);
    if (speed === 0) return;
    // Frames don't always arrive on time; scroll for the time that actually passed.
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)) || 1 / 60;
    const limits = d.limits?.();
    const minOffset = Math.max(d.minOffset, d.startOffset + (limits?.min ?? -Infinity));
    const maxOffset = Math.min(contentHeight.current - height, d.startOffset + (limits?.max ?? Infinity));
    // Never scroll against the finger to get back inside a limit.
    const next = speed < 0
      ? Math.min(offset.current, Math.max(minOffset, offset.current + speed * dt))
      : Math.max(offset.current, Math.min(maxOffset, offset.current + speed * dt));
    if (next === offset.current) return; // At the end of the page; a new move starts it again.
    offset.current = next;
    ref.current?.scrollTo({ y: next, animated: false });
    d.onScroll();
    schedule(now);
  };

  const schedule = (at: number) => {
    if (frameRequest.current) return;
    frameRequest.current = { id: requestAnimationFrame(step), at };
  };

  const edgeScroll: EdgeScroll = {
    begin: (onScroll, limits) => {
      measure();
      const insetTop = Math.max(0, headerHeight - frame.current.top);
      // Never scroll above where the page already is, so a large title that's showing stays put.
      drag.current = { onScroll, limits, startOffset: offset.current, minOffset: Math.min(offset.current, 0 - insetTop), fingerY: null };
    },
    move: (absoluteY) => {
      if (!drag.current) return;
      drag.current.fingerY = absoluteY;
      schedule(performance.now());
    },
    end: () => {
      stop();
      drag.current = null;
    },
    scrolled: () => (drag.current ? offset.current - drag.current.startOffset : 0),
  };

  const scrollProps = {
    ref,
    scrollEventThrottle: 16,
    onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      offset.current = e.nativeEvent.contentOffset.y;
    },
    onContentSizeChange: (_w: number, h: number) => {
      contentHeight.current = h;
    },
    onLayout: (e: LayoutChangeEvent) => {
      const { y, height } = e.nativeEvent.layout;
      frame.current = { top: y, height };
      measure();
    },
  };

  return { scrollProps, edgeScroll };
}
