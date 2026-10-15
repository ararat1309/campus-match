import { request, type RequestOptions } from "../api";
import type {
  Person,
  FeedPage,
  LikesPage,
  ChatsPage,
  MessagesPage,
} from "./types";
export type Reaction = "pass" | "like" | "superlike";
export type MessageInput = { text: string; client_id: string };
export interface DatingGateway {
  feed(after?: string | null): Promise<FeedPage>;
  likes(
    direction: "incoming" | "outgoing",
    after?: string | null,
    clubActive?: boolean,
  ): Promise<LikesPage>;
  chats(after?: string | null): Promise<ChatsPage>;
  swipe(
    target: Person,
    kind: Reaction,
  ): Promise<{ matched: boolean; conversation_id: string | null }>;
  undo(requestId: string): Promise<Person>;
  messages(
    id: string,
    query?: { before?: number; after?: number },
    options?: RequestOptions,
  ): Promise<MessagesPage>;
  intro(
    target: Person,
    value: MessageInput,
  ): Promise<{ conversation_id: string }>;
  send(id: string, value: MessageInput): Promise<{ id: number }>;
  accept(id: string): Promise<void>;
  block(target: Person): Promise<void>;
}
const queryString = (
  query: Record<string, string | number | null | undefined>,
) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value != null) params.set(key, String(value));
  return params.size ? `?${params}` : "";
};
export const apiDatingGateway: DatingGateway = {
  feed: (after) => request<FeedPage>(`/discovery${queryString({ after })}`),
  likes: (direction, after) =>
    request<LikesPage>(`/likes${queryString({ direction, after })}`),
  chats: (after) => request<ChatsPage>(`/chats${queryString({ after })}`),
  swipe: (target, kind) =>
    request(`/people/${target.id}/swipe`, "POST", { kind }),
  undo: (requestId) =>
    request<Person>("/swipes/undo", "POST", { request_id: requestId }),
  messages: (id, query = {}, options) =>
    request<MessagesPage>(
      `/chats/${id}/messages${queryString(query)}`,
      "GET",
      undefined,
      undefined,
      options,
    ),
  intro: (target, value) => request(`/people/${target.id}/chat`, "POST", value),
  send: (id, value) => request(`/chats/${id}/messages`, "POST", value),
  accept: (id) => request(`/chats/${id}/accept`, "POST"),
  block: (target) => request(`/people/${target.id}/block`, "POST"),
};
