import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

interface Source {
  on(event: string, listener: () => void): unknown;
  off(event: string, listener: () => void): unknown;
}

/** Re-renders whenever one of these events fires. `events` must be a constant list. */
export function useEvents(source: unknown, events: readonly string[]): number {
  const version = useRef(0);
  const subscribe = useCallback(
    (notify: () => void) => {
      const emitter = source as Source;
      const onEvent = () => {
        version.current += 1;
        notify();
      };
      events.forEach((event) => emitter.on(event, onEvent));
      return () => events.forEach((event) => emitter.off(event, onEvent));
    },
    [source, events],
  );
  return useSyncExternalStore(subscribe, () => version.current);
}

/** Measures an element and keeps up as it changes size. */
export function useSize() {
  const [size, setSize] = useState({ width: 0, height: 0 });
  const ref = useCallback((element: HTMLElement | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width, height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}

const NOTICE_TIME = 6000;

/** One short message at a time, which clears itself. */
export function useNotice() {
  const [notice, setNotice] = useState<{ text: string } | null>(null);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_TIME);
    return () => clearTimeout(timer);
  }, [notice]);
  const notify = useCallback((text: string) => setNotice({ text }), []);
  return [notice?.text ?? null, notify] as const;
}
