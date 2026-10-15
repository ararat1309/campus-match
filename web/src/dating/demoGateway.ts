import { demoPeople } from "./demo";
import type { DatingGateway, MessageInput, Reaction } from "./gateway";
import type { Chat, Message, Person } from "./types";

/** Isolated per preview mount. Never sends requests or grants real entitlements. */
export function createDemoGateway(): DatingGateway {
  let swipes: { person: Person; kind: Reaction }[] = [];
  let chats: Chat[] = [];
  const messages: Record<string, Message[]> = {};
  const blocked = new Set<string>();
  const retries = new Map<string, { id: number; text: string }>();
  const undos = new Map<string, Person>();
  let sequence = 0;
  function conversation(person: Person, accepted: boolean) {
    let chat = chats.find((c) => c.person.id === person.id);
    if (!chat) {
      chat = {
        id: `chat-${person.id}`,
        person,
        accepted,
        incoming: false,
        last_message: null,
      };
      chats.unshift(chat);
    } else if (accepted) chat.accepted = true;
    return chat;
  }
  function add(id: string, input: MessageInput) {
    const key = `${id}/${input.client_id}`;
    const existing = retries.get(key);
    if (existing) {
      if (existing.text !== input.text)
        throw new Error("Повторная отправка должна содержать тот же текст.");
      return { id: existing.id };
    }
    const item: Message = {
      id: ++sequence,
      text: input.text,
      mine: true,
      created_at: new Date().toISOString(),
    };
    (messages[id] ||= []).push(item);
    retries.set(key, item);
    const chat = chats.find((c) => c.id === id);
    if (chat) chat.last_message = input.text;
    return { id: item.id };
  }
  return {
    async feed() {
      return {
        profiles: demoPeople.filter(
          (p) =>
            !swipes.some((s) => s.person.id === p.id) &&
            !chats.some((c) => c.person.id === p.id) &&
            !blocked.has(p.id),
        ),
        next_cursor: null,
        can_undo: swipes.at(-1)?.kind === "pass",
      };
    },
    async likes(direction, _after, clubActive) {
      if (!clubActive) return { locked: true, items: [], next_cursor: null };
      return {
        items:
          direction === "incoming"
            ? [{ person: demoPeople[0], kind: "like" }].filter(
                (l) =>
                  !blocked.has(l.person.id) &&
                  !chats.some((c) => c.person.id === l.person.id && c.accepted),
              )
            : swipes.filter(
                (s) => s.kind !== "pass" && !blocked.has(s.person.id),
              ),
        next_cursor: null,
      };
    },
    async chats() {
      return { items: chats.map((c) => ({ ...c })), next_cursor: null };
    },
    async swipe(target, kind) {
      const existing = swipes.find((s) => s.person.id === target.id);
      if (existing?.kind === "pass" && kind !== "pass")
        swipes = swipes.filter((s) => s.person.id !== target.id);
      else if (existing && existing.kind !== kind)
        throw new Error(
          "Эта анкета уже оценена. Верни последний пропуск, чтобы изменить выбор.",
        );
      if (!existing || (existing.kind === "pass" && kind !== "pass"))
        swipes.push({ person: target, kind });
      const matched = target.id === "demo-anna" && kind !== "pass";
      return {
        matched,
        conversation_id: matched ? conversation(target, true).id : null,
      };
    },
    async undo(requestId) {
      const existing = undos.get(requestId);
      if (existing) return existing;
      const last = swipes.at(-1);
      if (!last || last.kind !== "pass")
        throw new Error("Можно вернуть только последний пропуск.");
      swipes.pop();
      undos.set(requestId, last.person);
      return last.person;
    },
    async messages(id, query = {}) {
      const chat = chats.find((c) => c.id === id);
      if (!chat) throw new Error("Диалог больше недоступен.");
      return {
        items: (messages[id] || []).filter(
          (m) =>
            (query.after === undefined || m.id > query.after) &&
            (query.before === undefined || m.id < query.before),
        ),
        has_more: false,
        accepted: chat.accepted,
        incoming: chat.incoming,
      };
    },
    async intro(target, value) {
      const chat = conversation(target, false);
      if (
        !chat.accepted &&
        messages[chat.id]?.length &&
        !retries.has(`${chat.id}/${value.client_id}`)
      )
        throw new Error("Дождись, пока собеседник примет запрос.");
      add(chat.id, value);
      return { conversation_id: chat.id };
    },
    async send(id, value) {
      if (!chats.find((c) => c.id === id)?.accepted)
        throw new Error("Сначала нужно принять запрос на общение.");
      return add(id, value);
    },
    async accept(id) {
      const chat = chats.find((c) => c.id === id);
      if (!chat || (!chat.accepted && !chat.incoming))
        throw new Error("Запрос должен принять собеседник.");
      chat.accepted = true;
    },
    async block(target) {
      blocked.add(target.id);
      chats = chats.filter((c) => c.person.id !== target.id);
    },
  };
}
