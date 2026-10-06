import { useState } from "react";
import {
  Crown,
  LockKeyhole,
  Star,
  RotateCcw,
  MessageCircle,
} from "lucide-react";
import { Dialog } from "./Dialog";
import { request } from "../api";
export type ClubState = {
  active: boolean;
  expires_at: string | null;
  credits: { superlike: number; rewind: number; instant: number };
  style: { plate: string; palette: string } | null;
};
export const emptyClub: ClubState = {
  active: false,
  expires_at: null,
  credits: { superlike: 0, rewind: 0, instant: 0 },
  style: null,
};
export function ClubPanel({
  value,
  preview,
  onChange,
  onClose,
}: {
  value: ClubState;
  preview: boolean;
  onChange: (v: ClubState) => void;
  onClose: () => void;
}) {
  const [plate, setPlate] = useState(value.style?.plate || "");
  const [palette, setPalette] = useState(value.style?.palette || "champagne");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    setError("");
    try {
      const normalized = plate
        .toUpperCase()
        .replace(/\s/g, "")
        .replace(
          /[ABEKMHOPCTYX]/g,
          (c) => "АВЕКМНОРСТУХ"["ABEKMHOPCTYX".indexOf(c)],
        );
      if (
        !/^[АВЕКМНОРСТУХ]\d{3}[АВЕКМНОРСТУХ]{2}(77|97|99|177|197|199|777|797|799)$/.test(
          normalized,
        )
      )
        throw new Error(
          "Например, А777АА777 — буквы, три цифры, две буквы и регион Москвы.",
        );
      if (preview && ["А777АА777", "М001ММ177"].includes(normalized))
        throw new Error("Этот номер уже занят. Выбери другой.");
      onChange(
        preview
          ? { ...value, style: { plate: normalized, palette } }
          : await request("/club/style", "PUT", { plate: normalized, palette }),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog
      className="club-dialog"
      title="MSMA Club"
      onClose={() => {
        if (!busy) onClose();
      }}
    >
      <button className="text-button" disabled={busy} onClick={onClose}>
        Закрыть
      </button>
      <div className={`club-membership ${palette}`}>
        <Crown size={26} />
        <span>MSMA CLUB</span>
        <h2>
          Свой круг.
          <br />
          Твой почерк.
        </h2>
        <div className="club-number-preview">
          {value.style?.plate || plate.toUpperCase() || "А777АА777"}
        </div>
      </div>
      <p>
        {value.active
          ? "Club активен"
          : "Больше возможностей для твоих знакомств"}
      </p>
      <div className="club-benefits">
        <span>
          <Star />3 суперлайка
        </span>
        <span>
          <RotateCcw />
          10 возвратов
        </span>
        <span>
          <MessageCircle />1 первое сообщение
        </span>
      </div>
      <p className="hint">
        На каждые 30 дней подписки. Лайки без размытия и своё оформление.
        Неиспользованные месячные действия не переносятся.
      </p>
      {value.active && (
        <>
          <p>
            Остаток: суперлайки — {value.credits.superlike} · возвраты —{" "}
            {value.credits.rewind} · сообщения — {value.credits.instant}
          </p>
          <label>
            Твой уникальный номер
            <input
              aria-label="Номер Club"
              value={plate}
              disabled={busy || !!value.style}
              placeholder="А777АА777"
              onChange={(e) => setPlate(e.target.value)}
            />
          </label>
          <p className="hint">
            Виртуальный номер MSMA. После выбора закрепляется навсегда; цвета
            можно менять.
          </p>
          <div className="club-palettes">
            {[
              ["champagne", "Шампань"],
              ["graphite", "Графит"],
              ["burgundy", "Бордо"],
            ].map(([id, label]) => (
              <button
                key={id}
                aria-pressed={palette === id}
                onClick={() => setPalette(id)}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            className="primary"
            disabled={busy}
            onClick={() => void save()}
          >
            Сохранить оформление
          </button>
        </>
      )}
      {!value.active && (
        <button className="primary" disabled>
          <LockKeyhole size={17} />
          Подписка скоро появится
        </button>
      )}
      <h3>По отдельности</h3>
      <div className="club-shop">
        {["Суперлайк", "Возврат свайпа", "Первое сообщение"].map((s) => (
          <div key={s}>
            <span>{s}</span>
            <button disabled>Скоро</button>
          </div>
        ))}
      </div>
      <p className="hint">Цены добавим позже. Сейчас деньги не списываются.</p>
      {preview && (
        <button
          className="secondary"
          onClick={() =>
            onChange(
              value.active
                ? emptyClub
                : {
                    ...emptyClub,
                    active: true,
                    credits: { superlike: 3, rewind: 10, instant: 1 },
                  },
            )
          }
        >
          {value.active
            ? "Демо: выключить Club"
            : "Демо: примерить Club бесплатно"}
        </button>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Dialog>
  );
}
export function LikesLocked({ onOpen }: { onOpen: () => void }) {
  return (
    <section className="likes-locked">
      <div className="blurred-likes" aria-hidden="true">
        {[1, 2, 3, 4].map((n) => (
          <div key={n}>
            <i />
            <span>••••••</span>
          </div>
        ))}
      </div>
      <div className="likes-lock-copy">
        <LockKeyhole size={29} />
        <h2>Симпатии без секретов</h2>
        <p>Смотри, кому ты нравишься, с MSMA Club</p>
        <button className="primary" onClick={onOpen}>
          Открыть Club
        </button>
      </div>
    </section>
  );
}
