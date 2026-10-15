import { emptyDetails, type Details } from "../ProfileDetails";
export type Level = "bachelor" | "specialist" | "master";
export type Profile = {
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
export const levels: Record<Level, { label: string; courses: number }> = {
  bachelor: { label: "Бакалавриат", courses: 4 },
  specialist: { label: "Специалитет", courses: 5 },
  master: { label: "Магистратура", courses: 2 },
};
export const labels = {
  dating: "Отношения",
  friends: "Дружба",
  open: "Пока не знаю",
};
export const empty: Profile = {
  details: emptyDetails,
  display_name: "",
  age: "",
  university_name: "",
  study_level: "bachelor",
  course: 1,
  bio: "",
  intent: "open",
};
export function editable(p: Profile): Profile {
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
export function changeStudyLevel(profile: Profile, level: Level): Profile {
  return { ...profile, study_level: level, course: 1 };
}
