import { useEffect } from 'react';

const SITE = 'AI Architecture Explorer';

/** Name the browser tab after what is on screen, so tabs, bookmarks and history entries can be told apart. */
export function useTitle(...parts: string[]) {
  const title = [...parts, SITE].filter(Boolean).join(' · ');
  useEffect(() => {
    document.title = title;
  }, [title]);
}
