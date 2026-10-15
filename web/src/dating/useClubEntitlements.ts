import { useCallback, useEffect, useRef, useState } from "react";
import { request } from "../api";
import { emptyClub, type ClubState } from "./clubModel";
export function useClubEntitlements(
  preview: boolean,
  active: string,
  enabled = true,
) {
  const [club, setClub] = useState<ClubState>(emptyClub);
  const [clubError, setClubError] = useState("");
  const [clubReady, setReady] = useState(preview);
  const generation = useRef(0);
  const refreshClub = useCallback(
    async (signal?: AbortSignal) => {
      if (preview || !enabled) return;
      const id = ++generation.current;
      try {
        const result = await request<ClubState>(
          "/club",
          "GET",
          undefined,
          undefined,
          { signal },
        );
        if (id !== generation.current || signal?.aborted) return;
        setClub(result);
        setReady(true);
        setClubError("");
      } catch (e) {
        if (id !== generation.current || signal?.aborted) return;
        setReady(false);
        setClubError(
          e instanceof Error ? e.message : "Не удалось проверить Club.",
        );
      }
    },
    [preview, enabled],
  );
  useEffect(() => {
    if (!enabled) {
      setClub(emptyClub);
      setReady(preview);
      setClubError("");
    }
    const controller = new AbortController();
    void refreshClub(controller.signal);
    return () => {
      controller.abort();
      generation.current++;
    };
  }, [active, refreshClub, enabled, preview]);
  async function spent(kind: keyof ClubState["credits"]) {
    if (preview)
      setClub((c) => ({
        ...c,
        credits: { ...c.credits, [kind]: Math.max(0, c.credits[kind] - 1) },
      }));
    else await refreshClub();
  }
  return { club, setClub, clubReady, clubError, refreshClub, spent };
}
