import { useEffect, useRef, useState, type PointerEvent } from "react";
export function useSwipeGesture(
  key: string | undefined,
  busy: boolean,
  onSwipe: (kind: "pass" | "like") => void,
) {
  const [drag, setDrag] = useState(0);
  const gesture = useRef<{ x: number; y: number; id: number } | null>(null);
  const reset = () => {
    gesture.current = null;
    setDrag(0);
  };
  useEffect(reset, [key, busy]);
  return {
    drag,
    handlers: {
      onPointerDown(e: PointerEvent<HTMLElement>) {
        if (
          busy ||
          (e.target as HTMLElement).closest("button,a,input,select,textarea")
        )
          return;
        gesture.current = { x: e.clientX, y: e.clientY, id: e.pointerId };
        e.currentTarget.setPointerCapture(e.pointerId);
      },
      onPointerMove(e: PointerEvent<HTMLElement>) {
        const g = gesture.current;
        if (!g || g.id !== e.pointerId) return;
        const dx = e.clientX - g.x,
          dy = e.clientY - g.y;
        if (Math.abs(dy) > Math.abs(dx) && Math.abs(dx) < 20) {
          reset();
          return;
        }
        setDrag(Math.max(-160, Math.min(160, dx)));
      },
      onPointerUp(e: PointerEvent<HTMLElement>) {
        const g = gesture.current;
        if (!g || g.id !== e.pointerId) return;
        reset();
        const dx = e.clientX - g.x,
          dy = e.clientY - g.y;
        if (!busy && Math.abs(dx) > 85 && Math.abs(dx) > Math.abs(dy) * 1.2)
          onSwipe(dx > 0 ? "like" : "pass");
      },
      onPointerCancel: reset,
      onLostPointerCapture: reset,
    },
  };
}
