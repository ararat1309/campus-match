import type { Details } from "../ProfileDetails";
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
export type FeedPage = {
  profiles: Person[];
  next_cursor: string | null;
  can_undo: boolean;
};
export type LikesPage = {
  items: { person: Person; kind: string }[];
  next_cursor: string | null;
  locked?: boolean;
};
export type ChatsPage = { items: Chat[]; next_cursor: string | null };
export type MessagesPage = {
  items: Message[];
  has_more: boolean;
  accepted: boolean;
  incoming: boolean;
};
