'use client';

import { useEffect } from 'react';

// Brings the signed moment into view after the sign form's in-place
// re-render (PR 6 N2): the form no longer jumps to the top while the next
// steps load, so the page scrolls once they have arrived.
export function ScrollToTopOnMount() {
  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, []);
  return null;
}
