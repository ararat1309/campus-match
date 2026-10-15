import { useState, type Dispatch, type SetStateAction } from "react";
import { usePolling } from "../shared/usePolling";
import type { DatingGateway } from "./gateway";
import type { Chat, Message } from "./types";
export function mergeMessages(old: Message[], incoming: Message[]) {
  const byId = new Map(old.map((m) => [m.id, m]));
  for (const message of incoming) byId.set(message.id, message);
  return [...byId.values()].sort((a, b) => a.id - b.id);
}
export function useChatMessages(
  gateway: DatingGateway,
  selected: Chat | null,
  setSelected: Dispatch<SetStateAction<Chat | null>>,
  enabled: boolean,
  paused: () => boolean,
  onError: (message: string) => void,
) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [older, setOlder] = useState(false);
  usePolling(
    enabled && selected ? selected.id : null,
    async (signal) => {
      if (!selected) return;
      const result = await gateway.messages(
        selected.id,
        { after: messages.at(-1)?.id || 0 },
        { signal },
      );
      if (signal.aborted) return;
      setMessages((old) => mergeMessages(old, result.items));
      setSelected((c) =>
        c?.id === selected.id
          ? { ...c, accepted: result.accepted, incoming: result.incoming }
          : c,
      );
    },
    (e) => onError((e as Error).message),
    paused,
  );
  async function loadChat(chat: Chat) {
    const result = await gateway.messages(chat.id);
    setMessages(result.items);
    setOlder(result.has_more);
    setSelected({
      ...chat,
      accepted: result.accepted,
      incoming: result.incoming,
    });
  }
  async function refreshMessages() {
    if (!selected) return;
    const result = await gateway.messages(selected.id, {
      after: messages.at(-1)?.id || 0,
    });
    setMessages((old) => mergeMessages(old, result.items));
  }
  async function loadPrevious() {
    if (!selected || !messages.length) return;
    const result = await gateway.messages(selected.id, {
      before: messages[0].id,
    });
    setMessages((old) => mergeMessages(old, result.items));
    setOlder(result.has_more);
  }
  return { messages, older, loadChat, refreshMessages, loadPrevious };
}
