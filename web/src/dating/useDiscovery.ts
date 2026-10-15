import { useState } from "react";
import type { DatingGateway } from "./gateway";
import type { Person } from "./types";
export function useDiscovery(gateway: DatingGateway) {
  const [feed, setFeed] = useState<Person[]>([]);
  const [feedReady, setFeedReady] = useState(false);
  const [cursor, setCursor] = useState<string | null>(null);
  const [undoAvailable, setUndoAvailable] = useState(false);
  async function loadFeed(reset = false) {
    const result = await gateway.feed(reset ? null : cursor);
    setFeed(result.profiles);
    setCursor(result.next_cursor);
    setUndoAvailable(result.can_undo);
    setFeedReady(true);
  }
  return {
    feed,
    setFeed,
    feedReady,
    cursor,
    undoAvailable,
    setUndoAvailable,
    loadFeed,
  };
}
