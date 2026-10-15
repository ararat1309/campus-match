import { useState, type SetStateAction } from "react";
export function usePhotoCarousel(key: string | undefined, count: number) {
  const [state, setState] = useState({ key, index: 0 });
  const index =
    state.key === key ? Math.min(state.index, Math.max(0, count - 1)) : 0;
  function setIndex(value: SetStateAction<number>) {
    setState((previous) => {
      const current = previous.key === key ? previous.index : 0;
      const next = typeof value === "function" ? value(current) : value;
      return { key, index: count > 0 ? ((next % count) + count) % count : 0 };
    });
  }
  return { photoIndex: index, setPhotoIndex: setIndex };
}
