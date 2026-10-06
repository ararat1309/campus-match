import { useEffect, useRef, useState } from "react";
import { Camera, Star, X } from "lucide-react";
export type Photo = { id: string; url: string };
export function PhotoPicker({
  photos,
  setPhotos,
  onError,
  uploadPhoto,
  onBusy,
  preview,
}: {
  photos: Photo[];
  setPhotos: (photos: Photo[]) => Promise<void>;
  uploadPhoto: (file: File) => Promise<Photo>;
  onBusy: (busy: boolean) => void;
  preview: boolean;
  onError: (message: string) => void;
}) {
  const adding = useRef(false);
  const mounted = useRef(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  async function update(next: Photo[]) {
    if (adding.current) return;
    adding.current = true;
    setBusy(true);
    onBusy(true);
    try {
      await setPhotos(next);
      onError("");
    } catch (e) {
      onError((e as Error).message);
    } finally {
      adding.current = false;
      setBusy(false);
      onBusy(false);
    }
  }
  async function add(files: FileList | null) {
    if (!files || adding.current) return;
    if (files.length + photos.length > 6) {
      onError("Можно выбрать до 6 фотографий.");
      return;
    }
    adding.current = true;
    setBusy(true);
    onBusy(true);
    const added: Photo[] = [];
    try {
      for (const file of Array.from(files)) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(file.type))
          throw new Error("Выбери фото в JPEG, PNG или WebP.");
        if (file.size > 5 * 1024 * 1024)
          throw new Error("Каждое фото должно быть не больше 5 МБ.");
        const bitmap = await createImageBitmap(file).catch(() => {
          throw new Error("Не удалось открыть фото. Попробуй другой файл.");
        });
        const tooLarge = bitmap.width * bitmap.height > 24000000;
        bitmap.close();
        if (tooLarge)
          throw new Error(
            "Фото слишком большое. Выбери изображение до 24 мегапикселей.",
          );
        added.push(await uploadPhoto(file));
      }
      if (!mounted.current) {
        added.forEach((p) => URL.revokeObjectURL(p.url));
        return;
      }
      await setPhotos([...photos, ...added]);
      onError("");
    } catch (error) {
      if (mounted.current && added.length) {
        try {
          await setPhotos([...photos, ...added]);
        } catch {
          /* Retry via reopening the profile. */
        }
      }
      if (mounted.current) onError((error as Error).message);
    } finally {
      adding.current = false;
      onBusy(false);
      if (mounted.current) setBusy(false);
    }
  }
  return (
    <>
      <div className="photo-grid">
        {photos.map((photo, i) => (
          <div className="photo-slot" key={photo.id}>
            <img src={photo.url} alt={`Фото ${i + 1}`} />
            <button
              type="button"
              className="photo-remove"
              disabled={busy}
              aria-label={`Удалить фото ${i + 1}`}
              onClick={() => {
                void update(photos.filter((p) => p.id !== photo.id));
              }}
            >
              <X size={16} />
            </button>
            {i === 0 ? (
              <span className="photo-primary">Главное</span>
            ) : (
              <button
                type="button"
                className="photo-main"
                disabled={busy}
                aria-label={`Сделать фото ${i + 1} главным`}
                onClick={() =>
                  void update([
                    photo,
                    ...photos.filter((p) => p.id !== photo.id),
                  ])
                }
              >
                <Star size={13} /> Главным
              </button>
            )}
          </div>
        ))}
        {photos.length < 6 && (
          <label className="photo-add">
            <Camera size={27} />
            <span>{photos.length ? "Ещё фото" : "Добавить фото"}</span>
            <input
              aria-label="Добавить фотографии"
              disabled={busy}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={(e) => {
                void add(e.target.files);
                e.target.value = "";
              }}
            />
          </label>
        )}
        {Array.from({ length: Math.max(0, 5 - photos.length) }, (_, i) => (
          <div className="photo-empty" key={i}>
            {photos.length + i + 2}
          </div>
        ))}
      </div>
      <p className="field-hint photo-help">
        До 6 фото · JPEG, PNG, WebP · до 5 МБ каждое.
        <br />
        Главное фото — то, на котором хорошо видно тебя.
      </p>
      <div className="note">
        <Camera size={21} />
        <p>
          {preview
            ? "В демо фото остаются на этой странице и исчезнут после обновления."
            : "Фото сохранены в твоей личной анкете. Главное фото можно поменять."}
        </p>
      </div>
    </>
  );
}
