import { useCallback, useEffect, useRef, useState } from "react";
import { photoBlob, request } from "../api";
import type { Photo } from "../PhotoPicker";

export function useProfilePhotos(
  preview: boolean,
  visible: boolean,
  onEmpty: () => void,
) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const current = useRef(photos);
  const urls = useRef(new Set<string>());
  const empty = useRef(onEmpty);
  empty.current = onEmpty;
  const track = (photo: Photo) => {
    if (photo.url) urls.current.add(photo.url);
    return photo;
  };
  const replace = useCallback((next: Photo[]) => {
    const retained = new Set(next.map((p) => p.url));
    for (const url of urls.current)
      if (!retained.has(url)) {
        URL.revokeObjectURL(url);
        urls.current.delete(url);
      }
    current.current = next;
    setPhotos(next);
    if (!next.length) empty.current();
  }, []);
  const load = useCallback(async () => {
    if (preview) return;
    const rows = await request<{ id: string }[]>("/profile/photos");
    replace(
      rows.map(
        (row) =>
          current.current.find((p) => p.id === row.id) || {
            id: row.id,
            url: "",
          },
      ),
    );
  }, [preview, replace]);
  const ids = photos.map((p) => p.id).join(",");
  useEffect(() => {
    if (!visible || preview) return;
    const controller = new AbortController();
    const pending = current.current.filter((p) => !p.url);
    async function worker() {
      while (pending.length && !controller.signal.aborted) {
        const photo = pending.shift()!;
        try {
          const url = await photoBlob(photo.id, { signal: controller.signal });
          if (
            controller.signal.aborted ||
            !current.current.some((p) => p.id === photo.id)
          ) {
            URL.revokeObjectURL(url);
            continue;
          }
          track({ ...photo, url });
          current.current = current.current.map((p) =>
            p.id === photo.id ? { ...p, url } : p,
          );
          setPhotos(current.current);
        } catch {
          /* Keep metadata: an image download failure must not delete a photo. */
        }
      }
    }
    void Promise.all([worker(), worker()]);
    return () => controller.abort();
  }, [visible, preview, ids]);
  useEffect(
    () => () => {
      for (const url of urls.current) URL.revokeObjectURL(url);
      urls.current.clear();
    },
    [],
  );
  async function uploadPhoto(file: File): Promise<Photo> {
    const row = preview
      ? { id: crypto.randomUUID() }
      : await request<{ id: string }>(
          "/profile/photos",
          "POST",
          undefined,
          file,
        );
    return track({ id: row.id, url: URL.createObjectURL(file) });
  }
  async function updatePhotos(next: Photo[]) {
    try {
      if (!preview) {
        await request("/profile/photos", "PUT", {
          ids: next.map((p) => p.id),
          expected_ids: [
            ...new Set([...current.current, ...next].map((p) => p.id)),
          ],
        });
      }
      replace(next);
    } catch (error) {
      // A lost response may hide a committed change. Reconcile from the server.
      if (!preview) await load();
      throw error;
    }
  }
  return {
    photos,
    loadPhotos: load,
    clearPhotos: () => replace([]),
    uploadPhoto,
    updatePhotos,
  };
}
