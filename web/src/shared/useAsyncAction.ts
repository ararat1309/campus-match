import { useCallback, useEffect, useRef, useState } from "react";

export function useAsyncAction(onStart?: () => void) {
  const working = useRef(false);
  const mounted = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = useRef(onStart);
  start.current = onStart;
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const run = useCallback(async (action: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError("");
    start.current?.();
    try {
      await action();
    } catch (e) {
      if (mounted.current)
        setError(
          e instanceof Error ? e.message : "Не удалось выполнить действие.",
        );
    } finally {
      working.current = false;
      if (mounted.current) setBusy(false);
    }
  }, []);
  return { busy, error, setError, working, run };
}
