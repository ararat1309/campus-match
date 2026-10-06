import { emptyDetails, type Details } from "../ProfileDetails";
export type Person = {
  id: string;
  display_name: string;
  age: number;
  university_name: string;
  study_level: string;
  course: number;
  bio: string;
  intent: string;
  details: Details;
  photos: string[];
  demoColor?: string;
  club?: { plate: string; palette: string } | null;
};
export type Chat = {
  id: string;
  person: Person;
  accepted: boolean;
  incoming: boolean;
  last_message: string | null;
};
export type Message = {
  id: number;
  text: string;
  mine: boolean;
  created_at: string;
};
export const demoPeople: Person[] = [
  {
    id: "demo-anna",
    club: { plate: "А777АА777", palette: "champagne" },
    display_name: "Анна",
    age: 21,
    university_name: "НИУ ВШЭ",
    study_level: "bachelor",
    course: 3,
    bio: "Изучаю дизайн, коллекционирую кофейни. Давай выберем маршрут без навигатора?",
    intent: "dating",
    details: {
      ...emptyDetails,
      languages: ["ru", "en"],
      pets: ["cat"],
      venues: ["venue-039"],
      smoking: "never",
      alcohol: "sometimes",
    },
    photos: [],
    demoColor: "#a4b4a0",
  },
  {
    id: "demo-mark",
    club: { plate: "М001ММ177", palette: "graphite" },
    display_name: "Марк",
    age: 23,
    university_name: "МГИМО · Одинцово",
    study_level: "master",
    course: 1,
    bio: "Баскетбол после пар, музыка по дороге домой. Ищу компанию на концерт.",
    intent: "open",
    details: {
      ...emptyDetails,
      languages: ["ru", "en", "fr"],
      pets: ["dog"],
      venues: ["venue-003"],
      height_cm: 184,
    },
    photos: [],
    demoColor: "#b4a0cb",
  },
  {
    id: "demo-sonya",
    display_name: "Соня",
    age: 20,
    university_name: "МГУ имени М. В. Ломоносова",
    study_level: "bachelor",
    course: 2,
    bio: "Могу часами говорить о кино. Люблю маленькие выставки и большие прогулки.",
    intent: "friends",
    details: {
      ...emptyDetails,
      languages: ["ru", "es"],
      venues: ["venue-002"],
      zodiac: "leo",
    },
    photos: [],
    demoColor: "#d2a887",
  },
];
