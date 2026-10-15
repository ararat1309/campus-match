import { useEffect, useRef } from "react";

/** Schedule only after completion: a slow connection never overlaps polls. */
export function usePolling(
  key: string | null,
  poll: (signal: AbortSignal) => Promise<void>,
  onError: (error: unknown) => void,
  paused: () => boolean = () => false,
  delay = 5000,
) {
  const callbacks = useRef({ poll, onError, paused });
  callbacks.current = { poll, onError, paused };
  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    let failures = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function tick() {
      if (controller.signal.aborted) return;
      try {
        if (!document.hidden && !callbacks.current.paused()) {
          await callbacks.current.poll(controller.signal);
          failures = 0;
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          failures = Math.min(failures + 1, 3);
          callbacks.current.onError(e);
        }
      } finally {
        if (!controller.signal.aborted)
          timer = setTimeout(tick, delay * 2 ** failures);
      }
    }
    timer = setTimeout(tick, delay);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [key, delay]);
}
