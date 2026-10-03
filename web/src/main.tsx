import React, { useEffect, useState } from "react";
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

type Profile = {
  display_name: string;
  birth_date: string;
  university_name: string;
  course: number;
  bio: string;
  intent: "dating" | "friends" | "open";
};
const empty: Profile = {
  display_name: "",
  birth_date: "",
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
    birth_date: p.birth_date,
    university_name: p.university_name,
    course: p.course,
    bio: p.bio,
    intent: p.intent,
  };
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
      const today = new Date();
      const birth = new Date(`${profile.birth_date}T00:00:00Z`);
      let age = today.getUTCFullYear() - birth.getUTCFullYear();
      if (
        today.getUTCMonth() < birth.getUTCMonth() ||
        (today.getUTCMonth() === birth.getUTCMonth() &&
          today.getUTCDate() < birth.getUTCDate())
      )
        age--;
      if (!Number.isFinite(age) || age < 18 || age > 100) {
        setError("Знакомства в MSMA доступны с 18 лет. Проверь дату рождения.");
        return;
      }
    }
    if (step < 2) {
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
          <span className="brand-icon">m</span>
          <span>
            msma<span className="brand-dot">.</span>
          </span>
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
          <div className="campus-art" aria-hidden="true">
            <div className="orbit orbit-one" />
            <div className="orbit orbit-two" />
            <span className="art-caption">
              SAME CAMPUS.
              <br />
              NEW CONNECTIONS.
            </span>
            <div className="ticket ticket-back">
              <span className="ticket-top">
                ПОСЛЕ ПАР <Sparkles size={16} />
              </span>
              <div className="ticket-letter">М</div>
              <span className="ticket-bottom">МОСКВА · ТВОЙ РИТМ</span>
            </div>
            <div className="ticket ticket-front">
              <span className="ticket-top">
                ЕСТЬ КОНТАКТ <ArrowUpRight size={18} />
              </span>
              <div className="heart-mark">
                <Heart size={65} strokeWidth={1.6} />
              </div>
              <span className="ticket-bottom">КОФЕ? ПРОГУЛКА? ЗНАКОМСТВО.</span>
            </div>
            <span className="spark spark-one">✳</span>
            <span className="spark spark-two">✧</span>
            <span className="art-sticker">начни с «привет»</span>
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
                ? "Посмотреть анкету"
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
            <span>0{step + 1} / 03</span>
          </div>
          <div className="progress">
            {[0, 1, 2].map((i) => (
              <span key={i} className={i <= step ? "active" : ""} />
            ))}
          </div>
          <h1>
            {
              [
                "Начнём\nс тебя.",
                "Где проходят\nтвои будни?",
                "Есть о чём\nпоговорить.",
              ][step]
            }
          </h1>
          <p className="intro">
            {
              [
                "Несколько деталей, с которых начинается знакомство.",
                "Укажи свой вуз. Подтверждение обучения добавим отдельно.",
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
                  Дата рождения
                  <input
                    required
                    type="date"
                    value={profile.birth_date}
                    onChange={(e) => change("birth_date", e.target.value)}
                  />
                </label>
                <p className="field-hint">
                  Дата рождения видна только тебе. Сервис доступен с 18 лет.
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
                <label>
                  Университет
                  <input
                    required
                    minLength={2}
                    maxLength={150}
                    placeholder="Полное название или сокращение"
                    value={profile.university_name}
                    onChange={(e) => change("university_name", e.target.value)}
                  />
                </label>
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
                : step === 2
                  ? "Сохранить черновик"
                  : "Продолжить"}
              <ArrowRight size={21} />
            </button>
            {step === 2 && (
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
            <div className="avatar">
              {saved?.display_name.slice(0, 1).toUpperCase()}
            </div>
            <span className="draft-label">
              <ShieldCheck size={14} /> Личный черновик
            </span>
            <h2>{saved?.display_name}</h2>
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
              Фото и публикация появятся на следующем этапе.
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
