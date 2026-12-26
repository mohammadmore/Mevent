import { useEffect, useRef } from 'react';

// Escape closes the layer on top only: a picture opened over an event closes before the event does.
const layers: { close: () => void }[] = [];

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented || !layers.length) return;
    e.preventDefault();
    layers[layers.length - 1].close();
  });
}

export function useEscape(open: boolean, onClose: () => void) {
  const latest = useRef(onClose);
  latest.current = onClose;
  useEffect(() => {
    if (!open) return;
    const layer = { close: () => latest.current() };
    layers.push(layer);
    return () => { layers.splice(layers.indexOf(layer), 1); };
  }, [open]);
}
