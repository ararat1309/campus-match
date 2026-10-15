import { useEffect, useState } from "react";
import { personPhoto } from "../api";
import { useObjectUrl } from "../shared/useObjectUrl";
import type { Person } from "./types";
export function Portrait({
  person,
  index = 0,
  small = false,
}: {
  person: Person;
  index?: number;
  small?: boolean;
}) {
  const [loaded, setLoaded] = useState<{ key: string; blob: Blob } | null>(
    null,
  );
  const pid = person.photos[index];
  const key = `${person.id}/${pid}`;
  const url = useObjectUrl(loaded?.key === key ? loaded.blob : null);
  useEffect(() => {
    const controller = new AbortController();
    if (pid)
      void personPhoto(person.id, pid, { signal: controller.signal })
        .then((blob) => {
          if (!controller.signal.aborted) setLoaded({ key, blob });
        })
        .catch(() => {});
    return () => controller.abort();
  }, [person.id, pid, key]);
  return url ? (
    <img
      className={small ? "person-avatar" : "person-photo"}
      src={url}
      alt={`Фото ${person.display_name}`}
    />
  ) : (
    <div
      className={small ? "person-avatar demo-portrait" : "demo-portrait"}
      style={{
        background: person.demoColor || "var(--accent-soft)",
        filter: person.demoColor ? `hue-rotate(${index * 35}deg)` : undefined,
      }}
      aria-label={
        person.demoColor
          ? "Иллюстрация демонстрационной анкеты"
          : "Фото недоступно"
      }
    >
      <div className="portrait-sun" />
      <div className="portrait-head" />
      <div className="portrait-body" />
      {!small && (
        <span>
          {person.demoColor
            ? "Демонстрационная анкета"
            : "Не удалось загрузить фото"}
        </span>
      )}
    </div>
  );
}
