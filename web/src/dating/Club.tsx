import { ProfileSurface, styleCatalog } from "./ProfileSurface";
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
import { emptyClub, type ClubState } from "./clubModel";
export { emptyClub, type ClubState } from "./clubModel";
import { useAsyncAction } from "../shared/useAsyncAction";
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
  const [pattern, setPattern] = useState(value.style?.pattern || "solid");
  const [emoji, setEmoji] = useState(value.style?.emoji || "✨");
  const [saved, setSaved] = useState(false);
  const { error, busy, run } = useAsyncAction();
  async function save() {
    setSaved(false);
    await run(async () => {
      const normalized = plate
        .toUpperCase()
        .replace(/\s/g, "")
        .replace(
          /[ABEKMHOPCTYX]/g,
          (c) => "АВЕКМНОРСТУХ"["ABEKMHOPCTYX".indexOf(c)],
        );
      if (
        normalized &&
        !/^[АВЕКМНОРСТУХ]\d{3}[АВЕКМНОРСТУХ]{2}(77|97|99|177|197|199|777|797|799)$/.test(
          normalized,
        )
      )
        throw new Error(
          "Например, А777АА777 — буквы, три цифры, две буквы и регион Москвы.",
        );
      if (preview && ["А777АА777", "М001ММ177"].includes(normalized))
        throw new Error("Этот номер уже занят. Выбери другой.");
      if (
        pattern === "emoji" &&
        (!emoji.trim() ||
          !/\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u.test(
            emoji,
          ))
      )
        throw new Error("Выбери эмодзи для узора.");
      onChange(
        preview
          ? {
              ...value,
              style: {
                plate: normalized || null,
                palette,
                pattern,
                emoji: pattern === "emoji" ? emoji : null,
              },
            }
          : await request<ClubState>("/club/style", "PUT", {
              plate: normalized || null,
              palette,
              pattern,
              emoji: pattern === "emoji" ? emoji : null,
            }),
      );
      setSaved(true);
    });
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
      <ProfileSurface
        className="style-preview"
        appearance={{ plate: plate || null, palette, pattern, emoji }}
      >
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
      </ProfileSurface>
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
            Твой уникальный номер (по желанию)
            <input
              aria-label="Номер Club"
              value={plate}
              disabled={busy || !!value.style?.plate}
              placeholder="А777АА777"
              onChange={(e) => setPlate(e.target.value)}
            />
          </label>
          <p className="hint">
            Виртуальный номер MSMA. После выбора закрепляется навсегда. Фон и
            узор можно менять в любое время.
          </p>
          <h3>Цвет анкеты</h3>
          <div className="style-swatches">
            {styleCatalog.palettes.map((p) => (
              <button
                key={p.id}
                disabled={busy}
                aria-pressed={palette === p.id}
                onClick={() => {
                  setPalette(p.id);
                  setSaved(false);
                }}
              >
                <i style={{ background: p.background }} />
                {p.name}
              </button>
            ))}
          </div>
          <h3>Узор</h3>
          <div className="style-patterns">
            {styleCatalog.patterns.map((p) => (
              <button
                key={p.id}
                disabled={busy}
                aria-pressed={pattern === p.id}
                onClick={() => {
                  setPattern(p.id);
                  setSaved(false);
                }}
              >
                {p.name}
              </button>
            ))}
          </div>
          {pattern === "emoji" && (
            <div>
              <label>
                Твой эмодзи
                <input
                  aria-label="Эмодзи для узора"
                  value={emoji}
                  maxLength={64}
                  disabled={busy}
                  onChange={(e) => {
                    setEmoji(e.target.value);
                    setSaved(false);
                  }}
                  placeholder="Например, 🍒"
                />
              </label>
              <div className="emoji-options">
                {[
                  "✨",
                  "🍒",
                  "🦋",
                  "💎",
                  "🌸",
                  "🪩",
                  "🧿",
                  "🐆",
                  "🤍",
                  "🥂",
                ].map((e) => (
                  <button
                    key={e}
                    disabled={busy}
                    aria-label={`Узор ${e}`}
                    onClick={() => {
                      setEmoji(e);
                      setSaved(false);
                    }}
                  >
                    {e}
                  </button>
                ))}
              </div>
              <p className="hint">
                Выбери любой эмодзи на клавиатуре — в том числе флаг или
                составной эмодзи.
              </p>
            </div>
          )}
          <p className="hint">
            Такой фон увидят и в твоём профиле, и в знакомствах. Фото останется
            без узора.
          </p>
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
          disabled={busy}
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
      {saved && (
        <p role="status" className="style-success">
          Оформление сохранено
        </p>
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
