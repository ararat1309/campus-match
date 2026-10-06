import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  GraduationCap,
  Heart,
  LogOut,
  Pencil,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import "@fontsource/golos-text/400.css";
import "@fontsource/golos-text/500.css";
import "@fontsource/golos-text/600.css";
import "@fontsource/golos-text/700.css";
import "./style.css";
import { DatingHub, BottomNav, type Section } from "./dating/DatingHub";
import { CampusMark } from "./CampusMark";
import { UniversityPicker } from "./UniversityPicker";
import { PhotoPicker, type Photo } from "./PhotoPicker";
import { ThemeToggle } from "./ThemeToggle";
import {
  VerificationPanel,
  unverified,
  type Verification,
} from "./VerificationPanel";
import {
  DetailsStep,
  DetailsSummary,
  emptyDetails,
  type Details,
} from "./ProfileDetails";
import { hasSession, request, setSession, photoBlob } from "./api";

type Level = "bachelor" | "specialist" | "master";
type Profile = {
  details: Details;
  registration_complete?: boolean;
  display_name: string;
  age: number | "";
  birth_date?: string | null;
  university_name: string;
  study_level: Level;
  course: number;
  bio: string;
  intent: "dating" | "friends" | "open";
};
const levels: Record<Level, { label: string; courses: number }> = {
  bachelor: { label: "Бакалавриат", courses: 4 },
  specialist: { label: "Специалитет", courses: 5 },
  master: { label: "Магистратура", courses: 2 },
};
const labels = { dating: "Отношения", friends: "Дружба", open: "Пока не знаю" };
const empty: Profile = {
  details: emptyDetails,
  display_name: "",
  age: "",
  university_name: "",
  study_level: "bachelor",
  course: 1,
  bio: "",
  intent: "open",
};
const preview =
  import.meta.env.DEV &&
  new URLSearchParams(location.search).get("preview") === "1";
function editable(p: Profile): Profile {
  let age = p.age;
  if (!age && p.birth_date) {
    const born = new Date(p.birth_date);
    const today = new Date();
    age =
      today.getUTCFullYear() -
      born.getUTCFullYear() -
      Number(
        today.getUTCMonth() < born.getUTCMonth() ||
          (today.getUTCMonth() === born.getUTCMonth() &&
            today.getUTCDate() < born.getUTCDate()),
      );
  }
  const level = p.study_level || "bachelor";
  return {
    details: { ...emptyDetails, ...p.details },
    registration_complete: p.registration_complete,
    display_name: p.display_name,
    age,
    university_name: p.university_name,
    study_level: level,
    course: Math.min(p.course, levels[level].courses),
    bio: p.bio,
    intent: p.intent,
  };
}
function App() {
  const [screen, setScreen] = useState<"welcome" | "form" | Section>("welcome");
  const [hubBusy, setHubBusy] = useState(false);
  const [appStarted, setAppStarted] = useState(false);
  const [step, setStep] = useState(0);
  const [profile, setProfile] = useState<Profile>({ ...empty });
  const [saved, setSaved] = useState<Profile | null>(null);
  const [verification, setVerification] = useState<Verification>(unverified);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const photosRef = useRef(photos);
  photosRef.current = photos;
  const [photoBusy, setPhotoBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const tg = window.Telegram?.WebApp;
  useEffect(() => {
    tg?.ready();
    tg?.expand();
  }, []);
  useEffect(
    () => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)),
    [],
  );
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    setError("");
  }, [screen, step]);
  function change<K extends keyof Profile>(key: K, value: Profile[K]) {
    setProfile((p) => ({ ...p, [key]: value }));
    setError("");
  }
  async function action(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function clear() {
    photosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]);
    setAppStarted(false);
    setProfile({ ...empty });
    setSaved(null);
    setVerification(unverified);
    setConfirmDelete(false);
    setScreen("welcome");
  }
  async function enter() {
    await action(async () => {
      if (!preview && !hasSession()) {
        if (!tg?.initData)
          throw new Error("Открой MSMA через бота в Telegram.");
        const auth = await request("/auth/telegram/session", "POST", {
          init_data: tg.initData,
        });
        setSession(auth.access_token);
        setProfile((p) => ({ ...p, display_name: auth.first_name }));
      }
      const existing = preview ? saved : await request("/profile");
      const status = preview ? verification : await request("/verification");
      setVerification(status);
      if (!preview && existing) {
        const rows: { id: string }[] = await request("/profile/photos");
        const loaded: Photo[] = [];
        try {
          for (const row of rows)
            loaded.push({ id: row.id, url: await photoBlob(row.id) });
        } catch (e) {
          loaded.forEach((p) => URL.revokeObjectURL(p.url));
          throw e;
        }
        photosRef.current.forEach((p) => URL.revokeObjectURL(p.url));
        setPhotos(loaded);
      }
      if (existing) {
        setSaved(editable(existing));
        setProfile(editable(existing));
        if (status.access_granted && existing.registration_complete) {
          setAppStarted(true);
          setScreen("discovery");
        } else if (status.access_granted) {
          setStep(3);
          setScreen("form");
        } else {
          setStep(existing.study_level ? 2 : 1);
          setScreen("form");
        }
      } else {
        setStep(0);
        setScreen("form");
      }
    });
  }
  async function next(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (photoBusy) return;
    if (step === 0) {
      if (
        !profile.display_name.trim() ||
        !Number.isInteger(profile.age) ||
        Number(profile.age) < 18 ||
        Number(profile.age) > 100
      ) {
        setError("Укажи имя и возраст от 18 до 100 лет.");
        return;
      }
      setStep(1);
      return;
    }
    if (step === 1) {
      await action(async () => {
        if (profile.university_name.trim().length < 2)
          throw new Error("Выбери свой вуз или укажи полное название.");
        if (
          !Number.isInteger(profile.course) ||
          profile.course < 1 ||
          profile.course > levels[profile.study_level].courses
        )
          throw new Error("Выбери курс для своего уровня обучения.");
        let status = verification;
        if (preview) {
          if (
            !saved ||
            saved.display_name !== profile.display_name ||
            saved.university_name !== profile.university_name
          )
            status = unverified;
        } else {
          await request("/profile", "PUT", profileInput());
          status = await request("/verification");
        }
        setSaved({ ...profile });
        setVerification(status);
        setStep(2);
      });
      return;
    }
    if (step === 3 && photos.length === 0) {
      setError("Добавь хотя бы одну фотографию.");
      return;
    }
    if (step >= 3 && step < 7) {
      setStep(step + 1);
      return;
    }
    if (step === 7)
      await action(async () => {
        if (!photos.length) {
          setStep(3);
          return;
        }
        const status = preview ? verification : await request("/verification");
        setVerification(status);
        if (!status.access_granted) {
          setStep(2);
          return;
        }
        const result = preview
          ? { ...profile }
          : await request("/profile", "PUT", profileInput());
        if (!preview) await request("/profile/complete", "POST");
        setSaved({ ...editable(result), registration_complete: true });
        setAppStarted(true);
        setScreen("discovery");
      });
  }
  function profileInput() {
    const { registration_complete: _complete, ...input } = profile;
    return input;
  }
  async function uploadPhoto(file: File): Promise<Photo> {
    if (preview)
      return { id: crypto.randomUUID(), url: URL.createObjectURL(file) };
    const row = await request("/profile/photos", "POST", undefined, file);
    return { id: row.id, url: URL.createObjectURL(file) };
  }
  async function updatePhotos(next: Photo[]) {
    if (!preview) {
      for (const old of photosRef.current)
        if (!next.some((p) => p.id === old.id))
          await request(`/profile/photos/${old.id}`, "DELETE");
      if (next.length)
        await request("/profile/photos/order", "PUT", {
          ids: next.map((p) => p.id),
        });
    }
    for (const old of photosRef.current)
      if (!next.some((p) => p.id === old.id)) URL.revokeObjectURL(old.url);
    setPhotos(next);
    if (!next.length)
      setSaved((s) => (s ? { ...s, registration_complete: false } : s));
  }
  async function refresh() {
    await action(async () => {
      if (!preview) setVerification(await request("/verification"));
    });
  }
  async function submit(kind: string, file: File) {
    await action(async () => {
      setVerification(
        preview
          ? { status: "pending", reason: "", access_granted: false }
          : await request(
              `/verification?kind=${encodeURIComponent(kind)}`,
              "POST",
              undefined,
              file,
            ),
      );
    });
  }
  async function withdraw() {
    await action(async () => {
      if (!preview) {
        await request("/verification", "DELETE");
        setVerification(await request("/verification"));
      } else setVerification(unverified);
    });
  }
  async function remove() {
    await action(async () => {
      if (!preview) await request("/profile", "DELETE");
      clear();
    });
  }
  async function logout() {
    await action(async () => {
      if (!preview) await request("/auth/session", "DELETE");
      setSession("");
      clear();
    });
  }
  async function discover() {
    await action(async () => {
      const status = preview ? verification : await request("/verification");
      setVerification(status);
      if (!status.access_granted) {
        setScreen("form");
        setStep(2);
        return;
      }
      if (!photos.length || !saved?.registration_complete) {
        setStep(3);
        setScreen("form");
        return;
      }
      if (!preview) await request("/discovery");
      setScreen("discovery");
    });
  }
  const titles = [
    "Давай знакомиться",
    "Твой университет",
    "Подтверди обучение",
    "Добавь фотографии",
    "Пара слов о тебе",
    "Чуть ближе",
    "Твой образ жизни",
    "Где тебя встретить?",
  ];
  const intros = [
    "Начнём с самого простого.",
    "Найдём людей из твоего круга.",
    "Чтобы здесь были только студенты.",
    "Пусть знакомство начнётся с улыбки.",
    "Подскажи, с чего начать разговор.",
    "Больше поводов найти общее.",
    "Детали, которые дополняют тебя.",
    "Возможно, мы уже сидели за соседними столиками.",
  ];
  return (
    <div
      className={`app-shell ${appStarted && screen !== "welcome" && screen !== "form" ? "has-navigation" : ""}`}
    >
      <header>
        <a
          className="brand"
          href="#"
          aria-label="MSMA — на главную"
          onClick={(e) => {
            e.preventDefault();
            if (!busy && !photoBusy) setScreen("welcome");
          }}
        >
          <span className="brand-icon">
            <CampusMark />
          </span>
          <span>MSMA</span>
        </a>
        <div className="header-actions">
          {preview && <span className="demo-label">Демо</span>}
          <ThemeToggle />
        </div>
      </header>
      {screen === "welcome" ? (
        <main className="welcome">
          <div className="eyebrow">ЗНАКОМСТВА ДЛЯ СТУДЕНТОВ</div>
          <h1>
            Свои люди.
            <br />
            <span className="accent">Совсем рядом.</span>
          </h1>
          <p className="intro">
            Кофе после пар, общие планы
            <br />и что-то большее.
          </p>
          <div className="hero-art" aria-hidden="true">
            <div className="hero-orbit" />
            <div className="hero-emblem">
              <CampusMark />
            </div>
            <span className="hero-heart">
              <Heart fill="currentColor" size={28} />
            </span>
            <span className="hero-caption">Увидимся после пар</span>
          </div>
          <div className="welcome-features">
            <span>
              <GraduationCap size={18} />
              Вузы Москвы
            </span>
            <span>
              <ShieldCheck size={18} />
              Проверка студентов
            </span>
          </div>
          <button className="primary" disabled={busy} onClick={enter}>
            {busy ? "Открываем…" : saved ? "Продолжить" : "Начать знакомство"}
            <ArrowRight size={20} />
          </button>
          <p className="footnote">
            Для студентов от 18 лет.
            {preview && (
              <>
                <br />
                Предпросмотр: данные остаются на этой странице.
              </>
            )}
          </p>
        </main>
      ) : screen === "form" ? (
        <main className="form-screen">
          <div className="step-nav">
            <button
              type="button"
              className="icon-button"
              aria-label="Назад"
              disabled={busy || photoBusy}
              onClick={() => (step ? setStep(step - 1) : setScreen("welcome"))}
            >
              <ArrowLeft size={22} />
            </button>
            <span>Твоя анкета</span>
            <span>{step + 1} из 8</span>
          </div>
          <div className="progress" aria-label={`Шаг ${step + 1} из 8`}>
            {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
              <span key={i} className={i <= step ? "active" : ""} />
            ))}
          </div>
          <h1>{titles[step]}</h1>
          <p className="intro">{intros[step]}</p>
          {step === 2 ? (
            <VerificationPanel
              value={verification}
              busy={busy}
              preview={preview}
              onSubmit={submit}
              onRefresh={refresh}
              onWithdraw={withdraw}
              onContinue={() => {
                if (verification.access_granted) setStep(3);
              }}
              onError={setError}
              onDemo={(status) => {
                if (preview)
                  setVerification({
                    status,
                    access_granted: status === "approved",
                    reason:
                      status === "rejected"
                        ? "На фото не видно название вуза. Пришли более чёткое изображение."
                        : "",
                  });
              }}
            />
          ) : (
            <form onSubmit={next}>
              {step === 0 && (
                <>
                  <label>
                    Имя
                    <input
                      required
                      maxLength={60}
                      autoComplete="given-name"
                      placeholder="Как тебя зовут?"
                      value={profile.display_name}
                      onChange={(e) => change("display_name", e.target.value)}
                    />
                  </label>
                  <label>
                    Возраст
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
                  <p className="field-hint">MSMA доступна с 18 лет.</p>
                </>
              )}
              {step === 1 && (
                <>
                  <UniversityPicker
                    value={profile.university_name}
                    onChange={(value) => change("university_name", value)}
                  />
                  <fieldset>
                    <legend>Уровень обучения</legend>
                    <div className="level-options">
                      {Object.entries(levels).map(([key, value]) => (
                        <label
                          key={key}
                          className={
                            profile.study_level === key ? "selected" : ""
                          }
                        >
                          <input
                            type="radio"
                            name="study-level"
                            checked={profile.study_level === key}
                            onChange={() =>
                              setProfile((p) => ({
                                ...p,
                                study_level: key as Level,
                                course: 1,
                              }))
                            }
                          />
                          {value.label}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label>
                    Курс
                    <select
                      key={profile.study_level}
                      value={profile.course}
                      onChange={(e) => change("course", Number(e.target.value))}
                    >
                      {Array.from(
                        { length: levels[profile.study_level].courses },
                        (_, i) => (
                          <option key={i + 1} value={i + 1}>
                            {i + 1} курс
                          </option>
                        ),
                      )}
                    </select>
                  </label>
                  <p className="field-hint">
                    На следующем шаге подтвердим обучение.
                  </p>
                </>
              )}
              {step === 3 && (
                <PhotoPicker
                  photos={photos}
                  setPhotos={updatePhotos}
                  uploadPhoto={uploadPhoto}
                  onBusy={setPhotoBusy}
                  preview={preview}
                  onError={setError}
                />
              )}
              {step === 4 && (
                <>
                  <fieldset>
                    <legend>Что ищешь?</legend>
                    {Object.entries(labels).map(([key, label]) => (
                      <label
                        className={`choice ${profile.intent === key ? "selected" : ""}`}
                        key={key}
                      >
                        <input
                          type="radio"
                          name="intent"
                          checked={profile.intent === key}
                          onChange={() =>
                            change("intent", key as Profile["intent"])
                          }
                        />
                        {label}
                        <span>
                          {profile.intent === key ? (
                            <Check size={17} />
                          ) : (
                            <span className="radio-circle" />
                          )}
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  <label>
                    О себе
                    <textarea
                      maxLength={500}
                      rows={4}
                      placeholder="Любимые места, увлечения или идея для встречи…"
                      value={profile.bio}
                      onChange={(e) => change("bio", e.target.value)}
                    />
                  </label>
                  <span className="counter">{profile.bio.length} / 500</span>
                </>
              )}
              {step >= 5 && (
                <DetailsStep
                  step={step}
                  value={profile.details}
                  onChange={(v) => change("details", v)}
                />
              )}
              {step === 7 && (
                <p className="field-hint">
                  После завершения анкету смогут увидеть другие подтверждённые
                  студенты.
                </p>
              )}
              <button
                type="submit"
                className="primary"
                disabled={busy || photoBusy}
              >
                {busy ? "Сохраняем…" : step === 7 ? "Готово" : "Продолжить"}
                <ArrowRight size={20} />
              </button>
            </form>
          )}
        </main>
      ) : screen === "profile" ? (
        <main className="profile-screen">
          <div className="eyebrow">МОЯ АНКЕТА</div>
          <h1>Привет, {saved?.display_name}</h1>
          <div className="profile-card">
            {photos.length ? (
              <div className="profile-photos">
                {photos.map((p, i) => (
                  <img key={p.id} src={p.url} alt={`Фото анкеты ${i + 1}`} />
                ))}
              </div>
            ) : (
              <div className="avatar">
                {saved?.display_name.slice(0, 1).toUpperCase()}
              </div>
            )}
            <h2>
              {saved?.display_name}, {saved?.age}
            </h2>
            <p className="school">{saved?.university_name}</p>
            <p className="study-summary">
              {saved && levels[saved.study_level].label} · {saved?.course} курс
            </p>
            <span className="verified-label">
              <ShieldCheck size={15} />
              {verification.access_granted
                ? preview
                  ? "Подтверждено · демо"
                  : "Студент подтверждён"
                : "Нужна проверка"}
            </span>
            <span className="intent-chip">{saved && labels[saved.intent]}</span>
            <p className="bio">
              {saved?.bio || "Твоя история начинается здесь."}
            </p>
            {saved && <DetailsSummary value={saved.details} />}
          </div>
          <button className="primary" onClick={discover} disabled={busy}>
            К знакомствам
            <ArrowRight size={20} />
          </button>
          <button
            className="secondary"
            disabled={busy}
            onClick={() => {
              setStep(0);
              setScreen("form");
            }}
          >
            <Pencil size={17} />
            Редактировать анкету
          </button>
          <p className="footnote">
            {preview
              ? "Демо: анкета не отправлена на сервер."
              : "Анкету видят другие подтверждённые студенты."}
            {preview &&
              photos.length > 0 &&
              " Фото исчезнут при обновлении страницы."}
          </p>
          <div className="secondary-actions">
            <button disabled={busy} onClick={logout}>
              <LogOut size={16} />
              Выйти
            </button>
            <button disabled={busy} onClick={() => setConfirmDelete(true)}>
              <Trash2 size={16} />
              Удалить анкету
            </button>
          </div>
          {confirmDelete && (
            <div className="delete-confirm" role="alert">
              <p>Удалить анкету и отозвать подтверждение вуза?</p>
              <button disabled={busy} onClick={remove}>
                Да, удалить
              </button>
              <button disabled={busy} onClick={() => setConfirmDelete(false)}>
                Оставить
              </button>
            </div>
          )}
        </main>
      ) : null}
      {appStarted && (
        <DatingHub
          onBusy={setHubBusy}
          preview={preview}
          active={screen === "welcome" || screen === "form" ? "hidden" : screen}
        />
      )}
      {appStarted && screen !== "welcome" && screen !== "form" && (
        <BottomNav disabled={hubBusy} active={screen} onChange={setScreen} />
      )}
      {error && (
        <div className="error" role="alert">
          {error}
        </div>
      )}
      <footer>MSMA · Москва</footer>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
