import { useCallback, useEffect, useRef, useState } from 'react';
import { useServices } from '../../app/context';
import type { Note, NoteContent, NoteContentPatch } from '../../types/note';
import { mergeText, transformOffset } from '../../utils/text';

export type SaveState = 'idle' | 'pending' | 'saved' | 'error' | 'synced';

const DEBOUNCE_MS = 450;
const MAX_WAIT_MS = 2_000;

interface Options {
  note: Note;
  onSaved: (note: Note) => void;
  onActivity?: () => void;
}

/**
 * Owns the title and content fields of the editor.
 *
 * - Fields are uncontrolled: typing never re-renders React; the DOM is the source of truth.
 * - Changes are debounced (with a max wait) and flushed on blur, tab hide, pagehide and unmount.
 * - Every save carries the text the edit started from (`base`), so the repository can merge it
 *   with changes other people made meanwhile. When the merged result comes back, anything typed
 *   during the round trip is re-applied on top of it.
 * - Incoming changes are applied in place while there are no local edits, and the caret is
 *   mapped so it does not jump.
 */
export function useNoteEditor({ note, onSaved, onActivity }: Options) {
  const { repository, participant } = useServices();
  const titleRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const pendingRef = useRef<NoteContentPatch | null>(null);
  const inFlightRef = useRef(false);
  const baseRef = useRef<NoteContent>({ title: note.title, content: note.content });
  /** Last known field values; the DOM nodes are already gone when flushing on unmount. */
  const valuesRef = useRef<NoteContent>({ title: note.title, content: note.content });
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const firstPendingAtRef = useRef(0);
  const callbacksRef = useRef({ onSaved, onActivity });
  // Lets a save re-schedule itself (rebased typing) without a self-referencing callback.
  const flushRef = useRef<() => void>(() => undefined);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const noteId = note.id;

  useEffect(() => {
    callbacksRef.current = { onSaved, onActivity };
  });

  const autosize = useCallback(() => {
    const el = contentRef.current;
    if (!el) return;
    // Preserve the page scroll position: collapsing the height briefly can make the page jump.
    const scrollY = window.scrollY;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
    if (window.scrollY !== scrollY) window.scrollTo({ top: scrollY });
  }, []);

  const flush = useCallback(() => {
    clearTimeout(timerRef.current);
    const patch = pendingRef.current;
    if (!patch || inFlightRef.current) return;
    pendingRef.current = null;
    firstPendingAtRef.current = 0;
    inFlightRef.current = true;
    const sent: NoteContent = { ...valuesRef.current };
    const base = baseRef.current;
    repository.updateNote(noteId, patch, participant.id, base).then(
      (saved) => {
        inFlightRef.current = false;
        baseRef.current = { title: saved.title, content: saved.content };
        // Rebase whatever was typed during the round trip onto the merged result.
        const titleNow = rebase(titleRef.current, sent.title, saved.title);
        const contentNow = rebase(contentRef.current, sent.content, saved.content);
        valuesRef.current = { title: titleNow, content: contentNow };
        if (contentNow !== saved.content || titleNow !== saved.title) {
          pendingRef.current = {
            ...(titleNow !== saved.title ? { title: titleNow } : {}),
            ...(contentNow !== saved.content ? { content: contentNow } : {}),
          };
          timerRef.current = setTimeout(() => flushRef.current(), DEBOUNCE_MS);
        } else {
          setSaveState('saved');
        }
        if (contentNow !== sent.content) autosize();
        callbacksRef.current.onSaved(saved);
      },
      (error: unknown) => {
        console.error('Papyr: save failed', error);
        inFlightRef.current = false;
        pendingRef.current = { ...patch, ...pendingRef.current };
        setSaveState('error');
      },
    );
  }, [autosize, noteId, participant.id, repository]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const schedule = useCallback(
    (patch: NoteContentPatch) => {
      pendingRef.current = { ...pendingRef.current, ...patch };
      const now = Date.now();
      if (!firstPendingAtRef.current) firstPendingAtRef.current = now;
      setSaveState('pending');
      clearTimeout(timerRef.current);
      if (now - firstPendingAtRef.current >= MAX_WAIT_MS) flush();
      else timerRef.current = setTimeout(flush, DEBOUNCE_MS);
      callbacksRef.current.onActivity?.();
    },
    [flush],
  );

  const onTitleInput = useCallback(
    (value: string) => {
      valuesRef.current.title = value;
      schedule({ title: value });
    },
    [schedule],
  );
  const onContentInput = useCallback(
    (value: string) => {
      valuesRef.current.content = value;
      autosize();
      schedule({ content: value });
    },
    [autosize, schedule],
  );

  const isBusy = useCallback(() => pendingRef.current !== null || inFlightRef.current, []);

  // Flush whenever the page may go away; warn if a save is still on its way to the server.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      flush();
      if (repository.mode === 'cloud' && isBusy()) event.preventDefault();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [flush, isBusy, repository.mode]);

  // Keep the textarea sized to its content.
  useEffect(() => {
    autosize();
    window.addEventListener('resize', autosize);
    return () => window.removeEventListener('resize', autosize);
  }, [autosize]);

  // Apply changes that did not originate from typing here (other people, demo, restore).
  useEffect(() => {
    if (pendingRef.current || inFlightRef.current) return;
    const title = titleRef.current;
    const content = contentRef.current;
    if (!title || !content) return;
    baseRef.current = { title: note.title, content: note.content };
    valuesRef.current = { title: note.title, content: note.content };
    let changed = false;
    if (title.value !== note.title) {
      replaceValue(title, note.title);
      changed = true;
    }
    if (content.value !== note.content) {
      replaceValue(content, note.content);
      autosize();
      changed = true;
    }
    if (changed && note.updatedBy !== participant.id) setSaveState('synced');
  }, [note, autosize, participant.id]);

  return { titleRef, contentRef, saveState, onTitleInput, onContentInput, flush, hasPendingChanges: isBusy };
}

/** Re-applies local typing made since `sent` on top of the server's `saved` text. */
function rebase(el: HTMLInputElement | HTMLTextAreaElement | null, sent: string, saved: string): string {
  if (!el) return saved;
  const current = el.value;
  const next = current === sent ? saved : mergeText(sent, current, saved);
  if (next !== current) replaceValue(el, next);
  return next;
}

function replaceValue(el: HTMLInputElement | HTMLTextAreaElement, next: string) {
  const previous = el.value;
  const focused = document.activeElement === el;
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? 0;
  el.value = next;
  if (focused) {
    el.setSelectionRange(transformOffset(previous, next, start), transformOffset(previous, next, end));
  }
}
