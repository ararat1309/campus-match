import { useClubEntitlements } from "./dating/useClubEntitlements";
import { ClubPanel } from "./dating/Club";
import { ProfileSurface } from "./dating/ProfileSurface";
import React from "react";
import { useRegistration } from "./profile/useRegistration";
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
import { DatingHub, BottomNav } from "./dating/DatingHub";
import { CampusMark } from "./CampusMark";
import { UniversityPicker } from "./UniversityPicker";
import { PhotoPicker } from "./PhotoPicker";
import { ThemeToggle } from "./ThemeToggle";
import { VerificationPanel } from "./VerificationPanel";
import { DetailsStep, DetailsSummary } from "./ProfileDetails";
import {
  levels,
  labels,
  changeStudyLevel,
  type Level,
  type Profile,
} from "./profile/model";

export function App({ preview }: { preview: boolean }) {
  const {
    screen,
    setScreen,
    hubBusy,
    setHubBusy,
    appStarted,
    step,
    setStep,
    profile,
    setProfile,
    saved,
    verification,
    setVerification,
    photos,
    uploadPhoto,
    updatePhotos,
    photoBusy,
    setPhotoBusy,
    busy,
    error,
    setError,
    confirmDelete,
    setConfirmDelete,
    change,
    enter,
    next,
    refresh,
    submit,
    withdraw,
    remove,
    logout,
    discover,
  } = useRegistration(preview);
  const clubAccess = useClubEntitlements(preview, screen, appStarted);
  const [styleOpen, setStyleOpen] = React.useState(false);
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
                              setProfile((p) =>
                                changeStudyLevel(p, key as Level),
                              )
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
          <ProfileSurface
            className="profile-card"
            appearance={clubAccess.club.active ? clubAccess.club.style : null}
          >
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
          </ProfileSurface>
          <button className="secondary" onClick={() => setStyleOpen(true)}>
            Оформление MSMA Club
          </button>
          {styleOpen && (
            <ClubPanel
              value={clubAccess.club}
              preview={preview}
              onChange={clubAccess.setClub}
              onClose={() => setStyleOpen(false)}
            />
          )}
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
          clubAccess={clubAccess}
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
