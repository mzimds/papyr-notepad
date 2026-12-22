import { useEffect, useRef, useState } from 'react';
import { useServices } from '../../app/context';
import type { Participant } from '../../services/presence';
import type { Note } from '../../types/note';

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
 * Clearly-labelled demonstration of remote editing. It appends text through the same repository
 * and "incoming change" path that real collaborators would use. It never runs automatically.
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
    let timer: ReturnType<typeof setTimeout>;
    let line = 0;
    let char = 0;
    const participant = createDemoParticipant();
    const readContent = () => callbacksRef.current.getContent();
    const isBusy = () => callbacksRef.current.hasPendingChanges();
    const apply = (note: Note) => callbacksRef.current.onRemoteChange(note);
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
      // Never fight the local user: wait while they have unsaved edits.
      if (isBusy()) {
        timer = setTimeout(step, 400);
        return;
      }
      const current = readContent();
      const piece = char === 0 ? `${current.length > 0 && !current.endsWith('\n') ? '\n' : ''}${text[0]}` : text[char];
      char += 1;
      repository.updateNote(noteId, { content: current + piece }, DEMO_ID).then((note) => {
        if (cancelled) return;
        apply(note);
        setDemo({ ...participant, typingAt: Date.now() });
      }, finish);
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
