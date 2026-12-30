import { useEffect, useRef } from 'react';

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])';

/** سلوك النافذة: التركيز يدخلها ويفضل جواها، Escape يقفلها، ويرجع لمكانه بعد القفل */
export function useDialog<T extends HTMLElement>(open: boolean, close: () => void) {
  const ref = useRef<T>(null);
  const onClose = useRef(close);
  useEffect(() => {
    onClose.current = close;
  });
  useEffect(() => {
    const node = ref.current;
    if (!open || !node) return;
    const before = document.activeElement as HTMLElement | null;
    const items = () => [...node.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    items()[0]?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return onClose.current();
      if (e.key !== 'Tab') return;
      const list = items();
      const first = list[0];
      const last = list.at(-1);
      const inside = node.contains(document.activeElement);
      if (first && last && (!inside || document.activeElement === (e.shiftKey ? first : last))) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('keydown', key);
      before?.focus();
    };
  }, [open]);
  return ref;
}
