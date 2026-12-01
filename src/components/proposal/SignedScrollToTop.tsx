'use client';

import { useEffect } from 'react';
import { jumpToTop } from '@/lib/pageScroll';

// Brings the signed moment into view after the sign form's in-place
// re-render (PR 6 N2): the form no longer jumps to the top while the next
// steps load, so the page scrolls once they have arrived. An instant jump
// (jumpToTop: behavior 'auto', and Lenis-safe), not a glide past the
// document. Named apart from landing/ScrollToTopOnMount (verifier note).
export function SignedScrollToTop() {
  useEffect(() => {
    jumpToTop();
  }, []);
  return null;
}
