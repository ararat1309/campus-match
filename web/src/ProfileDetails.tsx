import { useState } from "react";
import { Check, Search, X } from "lucide-react";
import languages from "../../src/campus/data/languages.json";
import venues from "../../src/campus/data/venues.json";
import { matchesSearch } from "./shared/search";
export type Details = {
  languages: string[];
  zodiac: string | null;
  pets: string[];
  height_cm: number | null;
  weight_kg: number | null;
  body_type: string | null;
  smoking: string | null;
  alcohol: string | null;
  venues: string[];
};
export const emptyDetails: Details = {
  languages: [],
  zodiac: null,
  pets: [],
  height_cm: null,
  weight_kg: null,
  body_type: null,
  smoking: null,
  alcohol: null,
  venues: [],
};
const zodiac = {
  aries: "♈ Овен",
  taurus: "♉ Телец",
  gemini: "♊ Близнецы",
  cancer: "♋ Рак",
  leo: "♌ Лев",
  virgo: "♍ Дева",
  libra: "♎ Весы",
  scorpio: "♏ Скорпион",
  sagittarius: "♐ Стрелец",
  capricorn: "♑ Козерог",
  aquarius: "♒ Водолей",
  pisces: "♓ Рыбы",
};
const pets = {
  none: "Нет питомцев",
  cat: "🐈 Кошка",
  dog: "🐕 Собака",
  bird: "🐦 Птица",
  fish: "🐠 Рыбки",
  rodent: "🐹 Грызун",
  reptile: "🦎 Рептилия",
  other: "Другой питомец",
};
const body = {
  slim: "Стройное",
  average: "Среднее",
  athletic: "Спортивное",
  curvy: "Плотное",
};
const smoke = {
  never: "Не курю",
  sometimes: "Иногда",
  yes: "Курю",
  quitting: "Бросаю",
};
const alcohol = {
  never: "Не пью",
  sometimes: "Иногда",
  company: "За компанию",
};
const categories: Record<string, string> = {
  all: "Все",
  club: "Клубы",
  restaurant: "Рестораны",
  coffee: "Кофейни",
};
type Option = {
  id: string;
  name: string;
  aliases: string;
  flag?: string;
  area?: string;
  category?: string;
  active?: boolean;
};
function MultiSearch({
  label,
  placeholder,
  options,
  value,
  onChange,
  category = false,
}: {
  label: string;
  placeholder: string;
  options: Option[];
  value: string[];
  onChange: (v: string[]) => void;
  category?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const matches = options.filter(
    (o) =>
      o.active !== false &&
      (filter === "all" || o.category === filter) &&
      matchesSearch(`${o.name} ${o.aliases} ${o.area || ""}`, query),
  );
  const toggle = (id: string) =>
    onChange(
      value.includes(id)
        ? value.filter((v) => v !== id)
        : value.length < 15
          ? [...value, id]
          : value,
    );
  return (
    <fieldset className="detail-search">
      <legend>
        {label} <span className="selection-count">{value.length} / 15</span>
      </legend>
      {value.length > 0 && (
        <div className="selected-chips">
          {value.map((id) => {
            const o = options.find((o) => o.id === id);
            return (
              <button
                type="button"
                key={id}
                onClick={() => toggle(id)}
                aria-label={`Убрать ${o?.name}`}
              >
                <span aria-hidden="true">{o?.flag}</span> {o?.name}
                <X size={13} />
              </button>
            );
          })}
        </div>
      )}
      <label className="search-field">
        <Search size={18} />
        <input
          type="search"
          aria-label={placeholder}
          placeholder={placeholder}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      {category && (
        <div className="category-tabs" aria-label="Тип заведения">
          {Object.entries(categories).map(([id, name]) => (
            <button
              type="button"
              key={id}
              aria-pressed={filter === id}
              onClick={() => setFilter(id)}
            >
              {name}
            </button>
          ))}
        </div>
      )}
      <p className="hint">
        Найдено: {matches.length} · выбрано {value.length} из 15
      </p>
      <div className="detail-results" aria-label={label}>
        {matches.map((o) => (
          <button
            type="button"
            key={o.id}
            className={value.includes(o.id) ? "chosen" : ""}
            aria-pressed={value.includes(o.id)}
            disabled={!value.includes(o.id) && value.length >= 15}
            onClick={() => toggle(o.id)}
          >
            <span className="result-name">
              {o.flag && (
                <span className="language-flag" aria-hidden="true">
                  {o.flag}
                </span>
              )}
              <span>
                {o.name}
                {o.area && (
                  <small>
                    {categories[o.category || ""]} · {o.area}
                  </small>
                )}
              </span>
            </span>
            <span className="check-box">
              {value.includes(o.id) && <Check size={15} />}
            </span>
          </button>
        ))}
      </div>
      {!matches.length && (
        <p className="field-hint">
          Пока нет в списке. Попробуй другое название.
        </p>
      )}
      {value.length === 15 && (
        <p className="field-hint" role="status">
          Выбрано 15. Убери один вариант, чтобы добавить другой.
        </p>
      )}
    </fieldset>
  );
}
function Select({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | null;
  options: Record<string, string>;
  onChange: (v: string | null) => void;
}) {
  return (
    <label>
      {label}
      <select
        value={value || ""}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">Не указывать</option>
        {Object.entries(options).map(([key, name]) => (
          <option key={key} value={key}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
export function DetailsStep({
  step,
  value,
  onChange,
}: {
  step: number;
  value: Details;
  onChange: (v: Details) => void;
}) {
  const change = <K extends keyof Details>(key: K, v: Details[K]) =>
    onChange({ ...value, [key]: v });
  if (step === 5)
    return (
      <>
        <MultiSearch
          label="На каких языках говоришь?"
          placeholder="Найти язык"
          options={languages}
          value={value.languages}
          onChange={(v) => change("languages", v)}
        />
        <Select
          label="Знак зодиака"
          value={value.zodiac}
          options={zodiac}
          onChange={(v) => change("zodiac", v)}
        />
        <fieldset>
          <legend>Домашние животные</legend>
          <div className="pet-options">
            {Object.entries(pets).map(([key, name]) => (
              <button
                type="button"
                key={key}
                aria-pressed={value.pets.includes(key)}
                onClick={() =>
                  change(
                    "pets",
                    value.pets.includes(key)
                      ? value.pets.filter((p) => p !== key)
                      : key === "none"
                        ? [key]
                        : [...value.pets.filter((p) => p !== "none"), key],
                  )
                }
              >
                {name}
              </button>
            ))}
          </div>
        </fieldset>
      </>
    );
  if (step === 6)
    return (
      <>
        <div className="measurements">
          {(
            [
              ["height_cm", "Рост, см", 40, 260],
              ["weight_kg", "Вес, кг", 20, 400],
            ] as const
          ).map(([key, label, min, max]) => (
            <label key={key}>
              {label}
              <input
                type="number"
                inputMode="numeric"
                step={1}
                min={min}
                max={max}
                placeholder="Не указывать"
                value={value[key] ?? ""}
                onChange={(e) =>
                  change(
                    key,
                    e.target.value === "" ? null : Number(e.target.value),
                  )
                }
              />
            </label>
          ))}
        </div>
        <Select
          label="Телосложение"
          value={value.body_type}
          options={body}
          onChange={(v) => change("body_type", v)}
        />
        <Select
          label="Курение"
          value={value.smoking}
          options={smoke}
          onChange={(v) => change("smoking", v)}
        />
        <Select
          label="Алкоголь"
          value={value.alcohol}
          options={alcohol}
          onChange={(v) => change("alcohol", v)}
        />
        <p className="field-hint">Расскажи только то, чем хочешь поделиться.</p>
      </>
    );
  return (
    <>
      <MultiSearch
        label="Любимые места"
        placeholder="Название заведения"
        options={venues}
        value={value.venues}
        onChange={(v) => change("venues", v)}
        category
      />
      <p className="field-hint">
        Выбери места, где любишь бывать. Можно оставить пустым и добавить позже.
      </p>
    </>
  );
}
export function DetailsSummary({ value }: { value: Details }) {
  const named = (options: Record<string, string>, key: string | null) =>
    key ? options[key] : null;
  const parts = [
    ...value.languages.map((id) => {
      const l = languages.find((l) => l.id === id);
      return l ? `${l.flag} ${l.name}` : null;
    }),
    named(zodiac, value.zodiac),
    ...value.pets.map((id) => pets[id as keyof typeof pets]),
    value.height_cm ? `${value.height_cm} см` : null,
    value.weight_kg ? `${value.weight_kg} кг` : null,
    named(body, value.body_type),
    value.smoking
      ? `Курение: ${named(smoke, value.smoking)?.toLowerCase()}`
      : null,
    value.alcohol
      ? `Алкоголь: ${named(alcohol, value.alcohol)?.toLowerCase()}`
      : null,
  ].filter(Boolean);
  return (
    <>
      {parts.length > 0 && (
        <div className="profile-detail-chips">
          {parts.map((p, i) => (
            <span key={i}>{p}</span>
          ))}
        </div>
      )}
      {value.venues.length > 0 && (
        <div className="favorite-summary">
          <h3>Можно встретить меня здесь</h3>
          <p>
            {value.venues
              .map((id) => venues.find((v) => v.id === id)?.name)
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
      )}
    </>
  );
}
