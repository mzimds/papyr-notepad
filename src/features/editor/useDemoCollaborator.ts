import { useEffect, useRef, useState } from 'react';
import { useServices } from '../../app/context';
import type { Note, Participant } from '../../types/note';

const DEMO_LINES = [
  'Hi! I’m a simulated collaborator, typing from inside this tab.',
  'Changes like mine are merged in place, so your cursor stays where it is.',
  'Turn me off any time from the people menu.',
];

const DEMO_ID = 'demo-guest';
const KEYSTROKE_MS = 55;
const LINE_PAUSE_MS = 1_400;

export function createDemoParticipant(): Participant {
  return { id: DEMO_ID, name: 'Demo guest', color: '#0F766E', typingAt: 0, lastSeen: Date.now(), isDemo: true };
}

interface Options {
  enabled: boolean;
  noteId: string;
  getContent: () => string;
  hasPendingChanges: () => boolean;
  onRemoteChange: (note: Note) => void;
  onDone: () => void;
}

/**
 * Clearly labelled demonstration of remote editing. It appends text through the same
 * repository and "incoming change" path that real collaborators use. It never starts on its own.
 */
export function useDemoCollaborator({ enabled, noteId, getContent, hasPendingChanges, onRemoteChange, onDone }: Options) {
  const { repository } = useServices();
  const [demo, setDemo] = useState<Participant | null>(null);
  const callbacksRef = useRef({ getContent, hasPendingChanges, onRemoteChange, onDone });

  useEffect(() => {
    callbacksRef.current = { getContent, hasPendingChanges, onRemoteChange, onDone };
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    let busy = false;
    let timer: ReturnType<typeof setTimeout>;
    let line = 0;
    let char = 0;
    const participant = createDemoParticipant();
    const finish = () => callbacksRef.current.onDone();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the demo participant appears when the demo starts
    setDemo(participant);

    const step = () => {
      if (cancelled) return;
      const text = DEMO_LINES[line];
      if (text === undefined) {
        finish();
        return;
      }
      // Never fight the local user: wait while they have unsaved edits or a write is in flight.
      if (busy || callbacksRef.current.hasPendingChanges()) {
        timer = setTimeout(step, 150);
        return;
      }
      const current = callbacksRef.current.getContent();
      const piece = char === 0 ? `${current.length > 0 && !current.endsWith('\n') ? '\n' : ''}${text[0]}` : text[char];
      char += 1;
      busy = true;
      repository.updateNote(noteId, { content: current + piece }, DEMO_ID, { content: current }).then(
        (note) => {
          busy = false;
          if (cancelled) return;
          callbacksRef.current.onRemoteChange(note);
          setDemo({ ...participant, typingAt: Date.now() });
        },
        () => {
          busy = false;
          finish();
        },
      );
      if (char >= text.length) {
        line += 1;
        char = 0;
        timer = setTimeout(step, LINE_PAUSE_MS);
      } else {
        timer = setTimeout(step, KEYSTROKE_MS);
      }
    };
    timer = setTimeout(step, 900);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      setDemo(null);
    };
  }, [enabled, noteId, repository]);

  return demo;
}
