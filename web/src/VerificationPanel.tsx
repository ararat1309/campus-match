import { useEffect, useRef, useState } from "react";
import { Check, Clock3, FileCheck2, Upload, X } from "lucide-react";
export type Verification = {
  status:
    | "not_submitted"
    | "pending"
    | "approved"
    | "rejected"
    | "revoked"
    | "expired";
  reason: string;
  access_granted: boolean;
};
export const unverified: Verification = {
  status: "not_submitted",
  reason: "",
  access_granted: false,
};
const kinds = {
  student_card: "Студенческий билет",
  campus_pass: "Пропуск в вуз",
  registry: "Скрин из реестра студентов",
};
export function VerificationPanel({
  value,
  busy,
  preview,
  onSubmit,
  onRefresh,
  onContinue,
  onDemo,
  onError,
  onWithdraw,
}: {
  value: Verification;
  busy: boolean;
  preview: boolean;
  onSubmit: (kind: string, file: File) => void;
  onRefresh: () => void;
  onContinue: () => void;
  onDemo: (status: "approved" | "rejected") => void;
  onError: (message: string) => void;
  onWithdraw: () => void;
}) {
  const [kind, setKind] = useState("student_card");
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const selection = useRef(0);
  useEffect(
    () => () => {
      selection.current++;
    },
    [],
  );
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );
  useEffect(() => {
    if (value.status === "pending" || value.status === "approved") {
      setFile(null);
      setUrl("");
    }
  }, [value.status]);
  async function choose(next: File | undefined) {
    const id = ++selection.current;
    setFile(null);
    setUrl("");
    onError("");
    if (!next) return;
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(next.type) ||
      next.size > 5 * 1024 * 1024
    ) {
      onError("Выбери JPEG, PNG или WebP до 5 МБ.");
      return;
    }
    try {
      const bitmap = await createImageBitmap(next);
      const valid = bitmap.width * bitmap.height <= 24000000;
      bitmap.close();
      if (!valid) throw new Error();
      if (id !== selection.current) return;
      setFile(next);
      setUrl(URL.createObjectURL(next));
    } catch {
      if (id === selection.current)
        onError(
          "Не удалось прочитать изображение. Выбери другое фото до 24 мегапикселей.",
        );
    }
  }
  if (value.access_granted)
    return (
      <section className="status-card">
        <span className="status-icon success">
          <Check />
        </span>
        <h2>Ты в своём кругу</h2>
        <p>
          Обучение подтверждено. Осталось добавить фотографии и пару слов о
          себе.
        </p>
        <button className="primary" disabled={busy} onClick={onContinue}>
          Продолжить
        </button>
      </section>
    );
  if (value.status === "pending")
    return (
      <section className="status-card">
        <span className="status-icon">
          <Clock3 />
        </span>
        <h2>Проверяем документ</h2>
        <p>
          {preview
            ? "Это пример экрана ожидания. Документ никуда не отправлен."
            : "Заявка отправлена. После одобрения можно будет продолжить."}
        </p>
        <div className="status-steps">
          <span>
            <Check size={16} /> Документ получен
          </span>
          <span>
            <Clock3 size={16} /> Проверка студенческого статуса
          </span>
        </div>
        <button className="primary" disabled={busy} onClick={onRefresh}>
          {busy ? "Обновляем…" : "Обновить статус"}
        </button>
        <button className="text-button" disabled={busy} onClick={onWithdraw}>
          Отозвать заявку
        </button>
        {preview && (
          <details className="demo-controls">
            <summary>Посмотреть варианты в демо</summary>
            <button type="button" onClick={() => onDemo("approved")}>
              Проверка пройдена
            </button>
            <button type="button" onClick={() => onDemo("rejected")}>
              Нужно новое фото
            </button>
          </details>
        )}
      </section>
    );
  return (
    <section className="verification-upload">
      {["rejected", "revoked", "expired"].includes(value.status) && (
        <div className="notice" role="status">
          <FileCheck2 size={20} />
          <p>
            {value.reason ||
              "Нужен новый документ. Отправь его на повторную проверку."}
          </p>
        </div>
      )}
      <fieldset>
        <legend>Чем подтвердишь обучение?</legend>
        {Object.entries(kinds).map(([key, label]) => (
          <label
            className={`choice ${kind === key ? "selected" : ""}`}
            key={key}
          >
            <input
              type="radio"
              name="document-kind"
              value={key}
              checked={kind === key}
              disabled={busy}
              onChange={() => setKind(key)}
            />
            {label}
            <span>
              {kind === key ? (
                <Check size={17} />
              ) : (
                <span className="radio-circle" />
              )}
            </span>
          </label>
        ))}
      </fieldset>
      <p className="field-hint">
        Нужны имя, название вуза и сведения о действующем обучении. Номер
        документа, штрихкод и другие лишние данные можно закрыть.
      </p>
      {url ? (
        <div className="document-preview">
          <img src={url} alt="Документ для проверки" />
          <button
            type="button"
            className="photo-remove"
            disabled={busy}
            aria-label="Удалить документ"
            onClick={() => {
              selection.current++;
              setFile(null);
              setUrl("");
            }}
          >
            <X size={18} />
          </button>
          <span>Документ выбран</span>
        </div>
      ) : (
        <label className="document-upload">
          <Upload size={27} />
          <strong>Добавить документ</strong>
          <span>Фото или скрин · до 5 МБ</span>
          <input
            aria-label="Добавить документ"
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(e) => {
              void choose(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>
      )}
      <div className="privacy-note">
        <FileCheck2 size={18} />
        <p>
          {preview
            ? "Демо: используй тестовую картинку. Она останется только на этой странице."
            : "Документ увидит только проверяющий. Он не появится в анкете и будет удалён после решения."}
        </p>
      </div>
      <button
        type="button"
        className="primary"
        disabled={busy || !file}
        onClick={() => file && onSubmit(kind, file)}
      >
        {busy ? "Отправляем…" : "Отправить на проверку"}
      </button>
    </section>
  );
}
