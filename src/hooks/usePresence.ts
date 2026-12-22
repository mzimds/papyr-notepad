import { useCallback, useEffect, useRef, useState } from 'react';
import { PresenceChannel, type Participant } from '../services/presence';

const TYPING_THROTTLE_MS = 1_000;

/** Tracks other tabs of this browser that have the same note open. */
export function usePresence(noteId: string, self: Participant) {
  const [peers, setPeers] = useState<Participant[]>([]);
  const channelRef = useRef<PresenceChannel | null>(null);
  const lastTypingRef = useRef(0);
  const supported = typeof BroadcastChannel === 'function';

  useEffect(() => {
    const channel = new PresenceChannel(noteId, self, setPeers);
    channelRef.current = channel;
    channel.start();
    const leave = () => channel.stop();
    window.addEventListener('pagehide', leave);
    return () => {
      window.removeEventListener('pagehide', leave);
      channel.stop();
      channelRef.current = null;
    };
  }, [noteId, self]);

  const notifyTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastTypingRef.current < TYPING_THROTTLE_MS) return;
    lastTypingRef.current = now;
    channelRef.current?.update({ ...self, typingAt: now });
  }, [self]);

  return { peers, notifyTyping, supported };
}
