import { useState } from "react";
import { Check, Search } from "lucide-react";
import { searchUniversities, universities } from "./universities";
export function UniversityPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const options = searchUniversities(value).slice(0, 8);
  const selected = universities.find((u) => u.name === value);
  function choose(name: string) {
    onChange(name);
    setOpen(false);
    setActive(-1);
  }
  return (
    <div
      className="university-picker"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <label htmlFor="university">Университет</label>
      <div className="search-field">
        <Search size={19} />
        <input
          id="university"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls="university-options"
          aria-activedescendant={
            active >= 0 && open ? `uni-${active}` : undefined
          }
          autoComplete="off"
          required
          minLength={2}
          maxLength={150}
          placeholder="Например, МГУ или Вышка"
          value={value}
          onFocus={() => {
            setOpen(true);
            setActive(-1);
          }}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setActive(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setOpen(false);
              setActive(-1);
            }
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setOpen(true);
              setActive((i) =>
                Math.max(
                  0,
                  Math.min(
                    options.length - 1,
                    i + (e.key === "ArrowDown" ? 1 : -1),
                  ),
                ),
              );
            }
            if (e.key === "Enter" && open && active >= 0 && options[active]) {
              e.preventDefault();
              choose(options[active].name);
            }
          }}
        />
      </div>
      {open && (
        <div className="university-results">
          <div className="result-caption">
            {value ? "РЕЗУЛЬТАТЫ ПОИСКА" : "МОСКВА И ОБЛАСТЬ"}
          </div>
          <div id="university-options" role="listbox" aria-label="Вузы Москвы">
            {options.map((u, i) => (
              <button
                type="button"
                role="option"
                id={`uni-${i}`}
                aria-selected={i === active}
                className={i === active ? "highlighted" : ""}
                key={u.name}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(u.name)}
              >
                <strong>{u.short}</strong>
                <span>
                  {u.name} · {u.city}
                </span>
              </button>
            ))}
          </div>
          {options.length === 0 && (
            <p className="field-hint">
              Пока нет в списке. Можно оставить полное название своего вуза.
            </p>
          )}
        </div>
      )}
      {selected && !open && (
        <p className="selected-university">
          <Check size={15} /> {selected.short} · {selected.city}
        </p>
      )}
      <p className="field-hint">
        По названию или сокращению. Если вуза нет в списке, укажи его полностью.
      </p>
    </div>
  );
}
