import { useEffect, useRef } from 'react';

interface Layer {
  close: () => void;
  escape: boolean;
}

/** Everything that is open on top of the first screen, the newest last. */
const layers: Layer[] = [];
// While anything is open, one extra entry in the browser history gives "Back" something to undo.
let hasEntry = false;
let ownBack = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Runs after React has settled, since one layer often closes as another opens. */
function sync() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (layers.length && !hasEntry) {
      window.history.pushState({ layer: true }, '');
      hasEntry = true;
    } else if (!layers.length && hasEntry) {
      hasEntry = false;
      ownBack = true;
      window.history.back();
    }
  });
}

window.addEventListener('popstate', () => {
  if (ownBack) {
    ownBack = false;
    sync();
    return;
  }
  hasEntry = false;
  layers.at(-1)?.close();
  sync();
});

window.addEventListener('keydown', (e) => {
  const top = layers.at(-1);
  if (e.key === 'Escape' && !e.defaultPrevented && top?.escape) top.close();
});

/** Lets the browser's Back button, and Escape, close something that is open. */
export function useDismiss(close: () => void, open = true, { escape = true } = {}) {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    if (!open) return;
    const layer: Layer = { close: () => latest.current(), escape };
    layers.push(layer);
    sync();
    return () => {
      layers.splice(layers.indexOf(layer), 1);
      sync();
    };
  }, [open, escape]);
}
