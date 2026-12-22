import { useCallback, useEffect, useRef, useState } from 'react';
import { useServices } from '../app/context';
import type { Participant, PresenceHandle } from '../types/note';

const TYPING_THROTTLE_MS = 1_000;

/** Tracks other people (or tabs) that have the same note open. */
export function usePresence(noteId: string, self: Participant) {
  const { repository } = useServices();
  const [peers, setPeers] = useState<Participant[]>([]);
  const handleRef = useRef<PresenceHandle | null>(null);
  const lastTypingRef = useRef(0);

  useEffect(() => {
    const handle = repository.joinPresence(noteId, self, setPeers);
    handleRef.current = handle;
    const leave = () => handle.leave();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      handle.leave();
      handleRef.current = null;
    };
  }, [noteId, self, repository]);

  const notifyTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingRef.current < TYPING_THROTTLE_MS) return;
    lastTypingRef.current = now;
    handleRef.current?.update({ ...self, typingAt: now });
  }, [self]);

  return { peers, notifyTyping };
}
