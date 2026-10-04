import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowUpRight,
  ArrowRight,
  ArrowLeft,
  Heart,
  GraduationCap,
  ShieldCheck,
  Sparkles,
  Check,
  LogOut,
  Pencil,
  Trash2,
} from "lucide-react";
import "@fontsource/golos-text/400.css";
import "@fontsource/golos-text/500.css";
import "@fontsource/golos-text/600.css";
import "@fontsource/golos-text/700.css";
import "@fontsource/golos-text/800.css";
import "./style.css";
import { CampusMark } from "./CampusMark";
import { UniversityPicker } from "./UniversityPicker";
import { PhotoPicker, type Photo } from "./PhotoPicker";

type Profile = {
  display_name: string;
  age: number | "";
  birth_date?: string | null;
  university_name: string;
  course: number;
  bio: string;
  intent: "dating" | "friends" | "open";
};
const empty: Profile = {
  display_name: "",
  age: "",
  university_name: "",
  course: 1,
  bio: "",
  intent: "open",
};
const preview =
  import.meta.env.DEV &&
  new URLSearchParams(location.search).get("preview") === "1";
function editable(p: Profile): Profile {
  return {
    display_name: p.display_name,
    age: p.age || (p.birth_date ? ageFromBirth(p.birth_date) : ""),
    university_name: p.university_name,
    course: p.course,
    bio: p.bio,
    intent: p.intent,
  };
}
function ageFromBirth(value: string) {
  const today = new Date();
  const birth = new Date(`${value}T00:00:00Z`);
  return (
    today.getUTCFullYear() -
    birth.getUTCFullYear() -
    Number(
      today.getUTCMonth() < birth.getUTCMonth() ||
        (today.getUTCMonth() === birth.getUTCMonth() &&
          today.getUTCDate() < birth.getUTCDate()),
    )
  );
}
const labels = {
  dating: "Отношения",
  friends: "Дружба",
  open: "Открыт(а) к знакомству",
};
let session = "";
async function request(path: string, method = "GET", body?: unknown) {
  const response = await fetch(`/api/v1${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(session ? { Authorization: `Bearer ${session}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (!response.ok) {
    const messages: Record<number, string> = {
      401: "Сессия завершилась. Закрой и снова открой приложение в Telegram.",
      409: "Этот вход уже использован. Закрой и снова открой приложение в Telegram.",
      422: "Проверь поля анкеты. MSMA доступна с 18 лет.",
      503: "Сервис пока не подключён. Попробуй немного позже.",
    };
    throw new Error(
      messages[response.status] ||
        "Не удалось сохранить изменения. Попробуй ещё раз.",
    );
  }
  return response.status === 204 ? null : response.json();
}
function App() {
  const [screen, setScreen] = useState<"welcome" | "form" | "profile">(
    "welcome",
  );
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState<Profile>({ ...empty });
  const [saved, setSaved] = useState<Profile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [adult, setAdult] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  useEffect(
    () => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)),
    [],
  );
  function clearPhotos() {
    photosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]);
  }
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [step, screen]);
  const tg = window.Telegram?.WebApp;
  useEffect(() => {
    tg?.ready();
    tg?.expand();
    tg?.setHeaderColor?.("#f7f5ef");
    tg?.setBackgroundColor?.("#f7f5ef");
  }, []);
  function change<K extends keyof Profile>(key: K, value: Profile[K]) {
    setProfile((p) => ({ ...p, [key]: value }));
    setError("");
  }
  async function enter() {
    setBusy(true);
    setError("");
    try {
      if (!preview && !session) {
        if (!tg?.initData)
          throw new Error(
            "Открой MSMA из бота в Telegram. Здесь можно посмотреть стартовый экран.",
          );
        const result = await request("/auth/telegram/session", "POST", {
          init_data: tg.initData,
        });
        session = result.access_token;
        setProfile((p) => ({ ...p, display_name: result.first_name }));
      }
      const existing = preview ? saved : await request("/profile");
      if (existing) {
        setSaved(existing);
        setProfile(editable(existing));
        setScreen("profile");
      } else {
        setStep(0);
        setScreen("form");
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function next(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (step === 0) {
      if (
        !Number.isInteger(profile.age) ||
        Number(profile.age) < 18 ||
        Number(profile.age) > 100
      ) {
        setError("Знакомства в MSMA доступны с 18 лет. Проверь возраст.");
        return;
      }
      if (!profile.display_name.trim()) {
        setError("Укажи своё имя.");
        return;
      }
    }
    if (step === 1 && profile.university_name.trim().length < 2) {
      setError("Выбери или укажи свой вуз.");
      return;
    }
    if (step < 3) {
      setStep(step + 1);
      return;
    }
    setBusy(true);
    try {
      const result = preview
        ? { ...profile }
        : await request("/profile", "PUT", profile);
      setSaved(result);
      setScreen("profile");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    setBusy(true);
    setError("");
    try {
      if (!preview) await request("/profile", "DELETE");
      clearPhotos();
      setSaved(null);
      setProfile({ ...empty });
      setAdult(false);
      setConfirmDelete(false);
      setScreen("welcome");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    setBusy(true);
    setError("");
    try {
      if (!preview) await request("/auth/session", "DELETE");
      session = "";
      clearPhotos();
      setSaved(null);
      setProfile({ ...empty });
      setAdult(false);
      setScreen("welcome");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="app-shell">
      <header>
        <a
          href="#"
          className="brand"
          onClick={(e) => e.preventDefault()}
          aria-label="MSMA"
        >
          <CampusMark className="brand-building" />
          <span>MSMA</span>
        </a>
        <span className="beta">
          <span /> {preview ? "ДЕМО" : "РАННИЙ ДОСТУП"}
        </span>
      </header>
      {screen === "welcome" ? (
        <main className="welcome">
          <div className="eyebrow">
            <span className="line" /> MOSCOW STATE MEET APP
          </div>
          <h1>
            Ближе, чем
            <br />
            кажется<span className="orange">.</span>
          </h1>
          <p className="intro">
            Новые люди. Знакомые места.
            <br />
            Твоя история начинается в универе.
          </p>
          <div className="university-art" aria-hidden="true">
            <span className="art-kicker">ЗНАКОМСТВА МЕЖДУ ПАРАМИ</span>
            <div className="seal">
              <span className="seal-top">MOSCOW STATE</span>
              <CampusMark className="hero-building" />
              <span className="seal-bottom">MEET APP · МОСКВА</span>
            </div>
            <span className="campus-coordinate">55°45′ N &nbsp; 37°37′ E</span>
            <span className="campus-postscript">Встретимся после пар?</span>
          </div>
          <div className="promise">
            <div>
              <GraduationCap size={19} />
              <span>В твоём кругу</span>
            </div>
            <div>
              <Heart size={18} />
              <span>Без неловкости</span>
            </div>
            <div>
              <ShieldCheck size={18} />
              <span>В своём темпе</span>
            </div>
          </div>
          <button className="primary" onClick={enter} disabled={busy}>
            {busy
              ? "Подключаемся…"
              : preview
                ? "Создать анкету"
                : "Начать знакомство"}
            <ArrowRight size={21} />
          </button>
          <p className="footnote">
            18+ · Сейчас можно создать личный черновик анкеты.
            <br />
            {preview
              ? "Демо: данные не отправляются и исчезнут при обновлении."
              : "Публикация и знакомства откроются позже."}
          </p>
        </main>
      ) : screen === "form" ? (
        <main className="form-screen">
          <div className="step-nav">
            <button
              aria-label="Назад"
              className="icon-button"
              onClick={() => (step ? setStep(step - 1) : setScreen("welcome"))}
              disabled={busy}
            >
              <ArrowLeft size={22} />
            </button>
            <span>ТВОЯ АНКЕТА</span>
            <span>0{step + 1} / 04</span>
          </div>
          <div className="progress">
            {[0, 1, 2, 3].map((i) => (
              <span key={i} className={i <= step ? "active" : ""} />
            ))}
          </div>
          <h1>
            {
              [
                "Начнём\nс тебя.",
                "Где проходят\nтвои будни?",
                "Покажи\nсебя.",
                "Есть о чём\nпоговорить.",
              ][step]
            }
          </h1>
          <p className="intro">
            {
              [
                "Несколько деталей, с которых начинается знакомство.",
                "Укажи свой вуз. Подтверждение обучения добавим отдельно.",
                "Твои фотографии — первое «привет».",
                "Пара слов поможет найти повод написать тебе.",
              ][step]
            }
          </p>
          <form onSubmit={next}>
            {step === 0 && (
              <>
                <label>
                  Как тебя зовут
                  <input
                    required
                    maxLength={60}
                    autoComplete="given-name"
                    placeholder="Твоё имя"
                    value={profile.display_name}
                    onChange={(e) => change("display_name", e.target.value)}
                  />
                </label>
                <label>
                  Сколько тебе лет
                  <input
                    required
                    type="number"
                    min={18}
                    max={100}
                    step={1}
                    inputMode="numeric"
                    placeholder="Например, 21"
                    value={profile.age}
                    onChange={(e) =>
                      change(
                        "age",
                        e.target.value === "" ? "" : Number(e.target.value),
                      )
                    }
                  />
                </label>
                <p className="field-hint">
                  Сервис для совершеннолетних студентов — от 18 лет.
                </p>
                <label className="check-label">
                  <input
                    required
                    type="checkbox"
                    checked={adult}
                    onChange={(e) => setAdult(e.target.checked)}
                  />
                  <span>Мне исполнилось 18 лет</span>
                </label>
              </>
            )}
            {step === 1 && (
              <>
                <UniversityPicker
                  value={profile.university_name}
                  onChange={(value) => change("university_name", value)}
                />
                <label>
                  Курс
                  <select
                    value={profile.course}
                    onChange={(e) => change("course", Number(e.target.value))}
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={n}>
                        {n} курс
                      </option>
                    ))}
                  </select>
                </label>
                <div className="note">
                  <ShieldCheck size={21} />
                  <p>
                    Указанный вуз пока не подтверждён. Мы не ставим отметку
                    проверки автоматически.
                  </p>
                </div>
              </>
            )}
            {step === 2 && (
              <PhotoPicker
                photos={photos}
                setPhotos={setPhotos}
                onError={setError}
              />
            )}
            {step === 3 && (
              <>
                <fieldset>
                  <legend>Что тебе интересно?</legend>
                  {Object.entries(labels).map(([value, label]) => (
                    <label
                      className={
                        "choice " + (profile.intent === value ? "selected" : "")
                      }
                      key={value}
                    >
                      <input
                        type="radio"
                        name="intent"
                        value={value}
                        checked={profile.intent === value}
                        onChange={() =>
                          change("intent", value as Profile["intent"])
                        }
                      />
                      {label}
                      <span>
                        {profile.intent === value ? (
                          <Check size={17} />
                        ) : (
                          <span className="radio-circle" />
                        )}
                      </span>
                    </label>
                  ))}
                </fieldset>
                <label>
                  Немного о себе
                  <textarea
                    maxLength={500}
                    rows={4}
                    placeholder="Например: ищу компанию на выставки и спорю о лучшем кофе в Москве."
                    value={profile.bio}
                    onChange={(e) => change("bio", e.target.value)}
                  />
                </label>
                <span className="counter">{profile.bio.length} / 500</span>
              </>
            )}
            <button className="primary" type="submit" disabled={busy}>
              {busy
                ? "Сохраняем…"
                : step === 3
                  ? "Сохранить черновик"
                  : "Продолжить"}
              <ArrowRight size={21} />
            </button>
            {step === 3 && (
              <p className="footnote">
                Черновик виден только тебе. Его можно изменить или удалить.
              </p>
            )}
          </form>
        </main>
      ) : (
        <main className="profile-screen">
          <div className="eyebrow">
            <span className="line" /> МОЁ ПРОСТРАНСТВО
          </div>
          <h1>
            Привет,
            <br />
            {saved?.display_name}
            <span className="orange">.</span>
          </h1>
          <div className="profile-card">
            {photos.length > 0 && (
              <div className="profile-photos">
                {photos.map((p, i) => (
                  <img key={p.id} src={p.url} alt={`Фото анкеты ${i + 1}`} />
                ))}
              </div>
            )}
            <div className="avatar">
              {saved?.display_name.slice(0, 1).toUpperCase()}
            </div>
            <span className="draft-label">
              <ShieldCheck size={14} /> Личный черновик
            </span>
            <h2>
              {saved?.display_name}, {saved && editable(saved).age}
            </h2>
            <p className="school">
              <GraduationCap size={18} />
              {saved?.university_name} · {saved?.course} курс
            </p>
            <span className="intent-chip">{saved && labels[saved.intent]}</span>
            <p className="bio">{saved?.bio || "Здесь будет твоя история."}</p>
            <p className="field-hint">
              Вуз указан самостоятельно · пока без подтверждения
            </p>
          </div>
          <div className="note">
            <Sparkles size={23} />
            <p>
              {preview
                ? "Это демонстрация. Анкета не отправлена на сервер."
                : "Черновик сохранён."}{" "}
              {photos.length
                ? "Фото доступны только до обновления страницы. "
                : ""}
              Публикация откроется позже.
            </p>
          </div>
          <button
            className="primary"
            onClick={() => {
              setStep(0);
              setAdult(true);
              setScreen("form");
              setError("");
            }}
          >
            <Pencil size={18} />
            Редактировать
          </button>
          <div className="secondary-actions">
            <button onClick={logout} disabled={busy}>
              <LogOut size={16} />
              Выйти
            </button>
            <button onClick={() => setConfirmDelete(true)} disabled={busy}>
              <Trash2 size={16} />
              Удалить черновик
            </button>
          </div>
          {confirmDelete && (
            <div className="delete-confirm" role="alert">
              <p>
                Удалить черновик анкеты? Эти данные придётся заполнить заново.
              </p>
              <button onClick={remove} disabled={busy}>
                Да, удалить
              </button>
              <button onClick={() => setConfirmDelete(false)} disabled={busy}>
                Оставить
              </button>
            </div>
          )}
        </main>
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <footer>
        <span>MSMA © {new Date().getFullYear()}</span>
        <span>
          ВСТРЕЧИ НАЧИНАЮТСЯ ЗДЕСЬ <ArrowUpRight size={12} />
        </span>
      </footer>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
