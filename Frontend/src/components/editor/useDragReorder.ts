import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { flushSync } from 'react-dom';

const EDGE = 90; // px from the top or bottom of the window where the page starts to scroll
const MAX_SPEED = 14; // px per frame

/**
 * Drag a list row by its handle. Rows are only moved with transforms while
 * dragging (touch events are lost if the row leaves the DOM); the new order is
 * applied once, on release.
 */
export function useDragReorder({ onStart, onDrop }: {
  /** Runs before measuring, e.g. to collapse the open row */
  onStart: () => void;
  onDrop: (from: number, to: number) => void;
}) {
  const list = useRef<HTMLOListElement>(null);
  const cancel = useRef<(() => void) | null>(null);
  useEffect(() => () => cancel.current?.(), []);

  const begin = (index: number) => (down: ReactPointerEvent<HTMLElement>) => {
    if (down.button !== 0 || cancel.current || !list.current) return;
    down.preventDefault();
    flushSync(onStart);

    const ol = list.current;
    const rows = [...ol.children] as HTMLElement[];
    const row = rows[index]!;
    const tops = rows.map((r) => r.offsetTop);
    const heights = rows.map((r) => r.offsetHeight);
    const gap = rows.length > 1 ? tops[1]! - tops[0]! - heights[0]! : 0;
    const shift = heights[index]! + gap;
    let pointerY = down.clientY;
    let target = index;
    let frame = 0;

    row.style.zIndex = '10';
    row.style.position = 'relative';
    row.dataset.dragging = 'true';
    rows.forEach((r) => r !== row && (r.style.transition = 'transform 150ms ease'));
    document.body.style.userSelect = 'none';

    const step = () => {
      const fromTop = pointerY;
      const fromBottom = window.innerHeight - pointerY;
      if (fromTop < EDGE) window.scrollBy(0, -MAX_SPEED * (1 - Math.max(0, fromTop) / EDGE));
      else if (fromBottom < EDGE) window.scrollBy(0, MAX_SPEED * (1 - Math.max(0, fromBottom) / EDGE));

      // Keep the row centred under the pointer, inside the list.
      // Row offsets are measured from the list, which is positioned.
      const wanted = pointerY - ol.getBoundingClientRect().top - heights[index]! / 2;
      const top = Math.min(tops[tops.length - 1]! + heights[heights.length - 1]! - heights[index]!, Math.max(tops[0]!, wanted));
      row.style.transform = `translateY(${top - tops[index]!}px)`;

      const centre = top + heights[index]! / 2;
      target = index;
      for (let i = index + 1; i < rows.length; i++) if (centre > tops[i]! + heights[i]! / 2 - shift / 2) target = i;
      for (let i = index - 1; i >= 0; i--) if (centre < tops[i]! + heights[i]! / 2 + shift / 2) target = i;
      rows.forEach((r, i) => {
        if (r === row) return;
        const by = i > index && i <= target ? -shift : i < index && i >= target ? shift : 0;
        r.style.transform = by ? `translateY(${by}px)` : '';
      });
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);

    const move = (e: PointerEvent) => {
      pointerY = e.clientY;
    };
    const end = (drop: boolean) => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('keydown', key);
      cancel.current = null;
      document.body.style.userSelect = '';
      rows.forEach((r) => {
        r.style.transition = r.style.transform = '';
      });
      row.style.zIndex = row.style.position = '';
      delete row.dataset.dragging;
      if (drop && target !== index) onDrop(index, target);
    };
    const up = () => end(true);
    const stop = () => end(false);
    const key = (e: KeyboardEvent) => e.key === 'Escape' && stop();
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('keydown', key);
    cancel.current = stop;
  };

  return { list, begin };
}
