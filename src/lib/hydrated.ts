import { useSyncExternalStore } from 'react';

const never = () => () => {};

/**
 * False while the server renders the page and while the browser hydrates it, true after.
 * Browser-only things (the address bar, saved comparisons) are read once this turns true,
 * so the first browser render matches the server's and React doesn't throw the page away.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}
