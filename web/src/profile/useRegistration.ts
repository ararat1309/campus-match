import { useEffect, useState, type FormEvent } from "react";
import type { Section } from "../dating/DatingHub";
import { unverified, type Verification } from "../VerificationPanel";
import { request, setSession } from "../api";
import { useAsyncAction } from "../shared/useAsyncAction";
import { useTelegramSession } from "../shared/useTelegramSession";
import { useProfileEditor } from "./useProfileEditor";
import { useProfilePhotos } from "./useProfilePhotos";
import { levels, empty, editable, type Profile } from "./model";
export function useRegistration(preview: boolean) {
  const [screen, setScreen] = useState<"welcome" | "form" | Section>("welcome");
  const [hubBusy, setHubBusy] = useState(false);
  const [appStarted, setAppStarted] = useState(false);
  const [step, setStep] = useState(0);
  const { profile, setProfile, saved, setSaved, change, profileInput } =
    useProfileEditor(() => setError(""));
  const [verification, setVerification] = useState<Verification>(unverified);
  const { photos, loadPhotos, clearPhotos, uploadPhoto, updatePhotos } =
    useProfilePhotos(
      preview,
      screen === "profile" || (screen === "form" && step === 3),
      () => setSaved((s) => (s ? { ...s, registration_complete: false } : s)),
    );
  const [photoBusy, setPhotoBusy] = useState(false);
  const { busy, error, setError, run: action } = useAsyncAction();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const authenticate = useTelegramSession(preview);
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
    setError("");
  }, [screen, step]);
  function clear() {
    clearPhotos();
    setAppStarted(false);
    setProfile({ ...empty });
    setSaved(null);
    setVerification(unverified);
    setConfirmDelete(false);
    setScreen("welcome");
  }
  async function enter() {
    await action(async () => {
      const firstName = await authenticate();
      if (firstName) setProfile((p) => ({ ...p, display_name: firstName }));
      const [existing, status] = preview
        ? [saved, verification]
        : await Promise.all([
            request<Profile | null>("/profile"),
            request<Verification>("/verification"),
          ]);
      setVerification(status);
      if (!preview && existing) await loadPhotos();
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
  async function next(e: FormEvent) {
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
          await request<Profile>("/profile", "PUT", profileInput());
          status = await request<Verification>("/verification");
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
        const status = preview
          ? verification
          : await request<Verification>("/verification");
        setVerification(status);
        if (!status.access_granted) {
          setStep(2);
          return;
        }
        const result = preview
          ? { ...profile }
          : await request<Profile>("/profile", "PUT", profileInput());
        if (!preview) await request("/profile/complete", "POST");
        setSaved({ ...editable(result), registration_complete: true });
        setAppStarted(true);
        setScreen("discovery");
      });
  }
  async function refresh() {
    await action(async () => {
      if (!preview)
        setVerification(await request<Verification>("/verification"));
    });
  }
  async function submit(kind: string, file: File) {
    await action(async () => {
      setVerification(
        preview
          ? { status: "pending", reason: "", access_granted: false }
          : await request<Verification>(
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
        await request<Verification>("/verification", "DELETE");
        setVerification(await request<Verification>("/verification"));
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
      const status = preview
        ? verification
        : await request<Verification>("/verification");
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
      setScreen("discovery");
    });
  }
  return {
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
  };
}
