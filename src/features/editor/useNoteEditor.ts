import { useCallback, useEffect, useRef, useState } from 'react';
import { useServices } from '../../app/context';
import type { Note, NoteContentPatch } from '../../types/note';
import { transformOffset } from '../../utils/text';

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
 * - Fields are uncontrolled: typing never re-renders React, the DOM is the source of truth.
 * - Changes are debounced (with a max wait) and flushed on blur, tab hide, pagehide and unmount.
 * - Conflict policy (prototype): last write wins. While this tab has unsaved edits, incoming
 *   changes are not applied; our next save overwrites them. Otherwise incoming changes are
 *   applied in place and the caret is mapped so it does not jump.
 */
export function useNoteEditor({ note, onSaved, onActivity }: Options) {
  const { repository, participant } = useServices();
  const titleRef = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLTextAreaElement>(null);
  const pendingRef = useRef<NoteContentPatch | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const firstPendingAtRef = useRef(0);
  const callbacksRef = useRef({ onSaved, onActivity });
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const noteId = note.id;

  useEffect(() => {
    callbacksRef.current = { onSaved, onActivity };
  });

  const flush = useCallback(() => {
    clearTimeout(timerRef.current);
    const patch = pendingRef.current;
    if (!patch) return;
    pendingRef.current = null;
    firstPendingAtRef.current = 0;
    repository.updateNote(noteId, patch, participant.id).then(
      (saved) => {
        if (!pendingRef.current) setSaveState('saved');
        callbacksRef.current.onSaved(saved);
      },
      () => {
        pendingRef.current = { ...patch, ...pendingRef.current };
        setSaveState('error');
      },
    );
  }, [noteId, participant.id, repository]);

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

  const autosize = useCallback(() => {
    const el = contentRef.current;
    if (!el) return;
    // Preserve the page scroll position: collapsing the height briefly can make the page jump.
    const scrollY = window.scrollY;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
    if (window.scrollY !== scrollY) window.scrollTo({ top: scrollY });
  }, []);

  const onTitleInput = useCallback((value: string) => schedule({ title: value }), [schedule]);
  const onContentInput = useCallback(
    (value: string) => {
      autosize();
      schedule({ content: value });
    },
    [autosize, schedule],
  );

  // Flush whenever the page may go away.
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
      document.removeEventListener('visibilitychange', onHide);
      flush();
    };
  }, [flush]);

  // Keep the textarea sized to its content.
  useEffect(() => {
    autosize();
    window.addEventListener('resize', autosize);
    return () => window.removeEventListener('resize', autosize);
  }, [autosize]);

  // Apply changes that did not originate from typing in this tab (other tabs, demo, restore).
  useEffect(() => {
    if (pendingRef.current) return;
    const title = titleRef.current;
    const content = contentRef.current;
    if (!title || !content) return;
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
    if (changed && note.updatedBy !== participant.id) {
      setSaveState('synced');
    }
  }, [note, autosize, participant.id]);

  const hasPendingChanges = useCallback(() => pendingRef.current !== null, []);

  return {
    titleRef,
    contentRef,
    saveState,
    onTitleInput,
    onContentInput,
    flush,
    hasPendingChanges,
  };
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
