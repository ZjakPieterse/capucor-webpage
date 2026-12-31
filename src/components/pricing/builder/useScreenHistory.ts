'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export type Screen = 'plan' | 'business' | 'package' | 'check';

/** One place in the calculator, as the browser's history remembers it. */
export interface Place {
  screen: Screen;
  /** Screens of ours behind this one, so Back never leaves the calculator early. */
  depth: number;
}

const KEY = 'capucorCalculator';

function placeIn(state: unknown): Place | null {
  return (state as Record<string, Place> | null)?.[KEY] ?? null;
}

// The browser's Back and Forward move between the screens (Zjak, 2026-12-28):
// a Back that left the page would lose every answer. Only the screen's name is
// kept, never an answer, so a refresh still starts again.
export function useScreenHistory(first: Screen) {
  const [place, setPlace] = useState<Place>({ screen: first, depth: 0 });
  const start = useRef(place);

  useEffect(() => {
    // A refresh keeps the browser's old note of the screen, but not the answers.
    window.history.replaceState({ ...window.history.state, [KEY]: start.current }, '');
    const onPop = (e: PopStateEvent) => {
      const to = placeIn(e.state);
      if (to) setPlace(to);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  function open(screen: Screen) {
    const to = { screen, depth: place.depth + 1 };
    window.history.pushState({ ...window.history.state, [KEY]: to }, '');
    setPlace(to);
  }

  /** Swaps the screen without a new step, for a first screen that has nothing behind it. */
  const swap = useCallback((screen: Screen) => {
    const to = { screen, depth: placeIn(window.history.state)?.depth ?? 0 };
    window.history.replaceState({ ...window.history.state, [KEY]: to }, '');
    setPlace(to);
  }, []);

  return { place, open, swap };
}
