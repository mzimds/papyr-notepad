import { Eye, Link2, Settings2, Share2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useServices } from '../../app/context';
import { Button, IconButton } from '../../components/Button';
import { Logo } from '../../components/Logo';
import { useToast } from '../../components/toast/toastContext';
import { usePresence } from '../../hooks/usePresence';
import type { AccessDecision } from '../../services/access';
import type { Note } from '../../types/note';
import { copyText } from '../../utils/clipboard';
import { displayTitle } from '../../utils/text';
import { notePath } from '../../utils/url';
import { DeleteNoteDialog } from '../settings/DeleteNoteDialog';
import { SettingsDialog } from '../settings/SettingsDialog';
import { ShareDialog } from '../share/ShareDialog';
import { Participants } from './Participants';
import { SaveStatus } from './SaveStatus';
import { useDemoCollaborator } from './useDemoCollaborator';
import { useNoteEditor } from './useNoteEditor';

interface EditorProps {
  note: Note;
  decision: AccessDecision;
  guestPreview: boolean;
  onNoteChange: (note: Note) => void;
  onDeleted: () => void;
}

type OpenDialog = 'share' | 'settings' | 'delete' | null;

export function Editor({ note, decision, guestPreview, onNoteChange, onDeleted }: EditorProps) {
  const { participant } = useServices();
  const toast = useToast();
  const isOwner = decision.kind === 'owner';
  const readOnly = decision.kind === 'view';
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [demoEnabled, setDemoEnabled] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const { peers, notifyTyping, supported } = usePresence(note.id, participant);

  const editor = useNoteEditor({ note, onSaved: onNoteChange, onActivity: notifyTyping });
  const { contentRef, titleRef, flush } = editor;

  const demo = useDemoCollaborator({
    enabled: demoEnabled && !readOnly,
    noteId: note.id,
    getContent: () => contentRef.current?.value ?? '',
    hasPendingChanges: editor.hasPendingChanges,
    onRemoteChange: onNoteChange,
    onDone: () => setDemoEnabled(false),
  });

  useEffect(() => {
    document.title = `${displayTitle(note.title)} · Papyr`;
  }, [note.title]);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Start writing immediately in an empty note.
  useEffect(() => {
    if (readOnly) return;
    const content = contentRef.current;
    if (content && !content.value && !titleRef.current?.value) content.focus({ preventScroll: true });
  }, [contentRef, titleRef, readOnly]);

  // Cmd/Ctrl+S saves immediately instead of opening the browser's "Save page" dialog.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        flush();
        if (!readOnly) toast.show('Saved', 'success');
      }
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [flush, readOnly, toast]);

  const copyCurrentLink = useCallback(async () => {
    const ok = await copyText(window.location.href.replace(/[?&]as=guest/, ''));
    toast.show(ok ? 'Link copied' : 'Couldn’t copy — copy the address from your browser', ok ? 'success' : 'error');
  }, [toast]);

  const focusContentEnd = (event: React.MouseEvent<HTMLElement>) => {
    const content = contentRef.current;
    if (event.target !== event.currentTarget || !content || readOnly) return;
    event.preventDefault();
    content.focus();
    content.setSelectionRange(content.value.length, content.value.length);
  };

  const participants = demo ? [...peers, demo] : peers;

  return (
    <div className="flex min-h-dvh flex-col">
      {guestPreview && (
        <div className="flex items-center justify-center gap-2 bg-ink px-4 py-1.5 text-center text-[12px] text-canvas">
          <Eye className="size-3.5 shrink-0" aria-hidden="true" />
          <span>Previewing as a guest (simulated)</span>
          <Link to={notePath(note.id)} className="font-medium underline underline-offset-2">
            Exit preview
          </Link>
        </div>
      )}
      <header
        className={`sticky top-0 z-20 border-b bg-canvas/85 backdrop-blur-md transition-colors supports-[backdrop-filter]:bg-canvas/75 ${
          scrolled ? 'border-line' : 'border-transparent'
        }`}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-1 px-3 sm:gap-2 sm:px-6">
          <Logo compact />
          <div className="min-w-0 flex-1" />
          {readOnly ? (
            <span className="rounded-full border border-line px-2.5 py-1 text-[12px] font-medium text-muted">View only</span>
          ) : (
            <SaveStatus state={editor.saveState} />
          )}
          <Participants
            self={participant}
            peers={participants}
            supported={supported}
            demoEnabled={demoEnabled}
            onDemoChange={readOnly ? null : setDemoEnabled}
          />
          {isOwner ? (
            <>
              <Button variant="primary" size="sm" onClick={() => setDialog('share')} className="ml-1">
                <Share2 className="size-4" aria-hidden="true" />
                Share
              </Button>
              <IconButton label="Note settings" onClick={() => setDialog('settings')}>
                <Settings2 className="size-[18px]" />
              </IconButton>
            </>
          ) : (
            <Button size="sm" onClick={copyCurrentLink} className="ml-1">
              <Link2 className="size-4" aria-hidden="true" />
              Copy link
            </Button>
          )}
        </div>
      </header>

      <main
        className="mx-auto w-full max-w-[44rem] flex-1 cursor-text px-5 pt-8 pb-[40dvh] sm:px-8 sm:pt-16"
        onMouseDown={focusContentEnd}
      >
        <label htmlFor="note-title" className="sr-only">
          Title
        </label>
        <input
          id="note-title"
          ref={titleRef}
          defaultValue={note.title}
          readOnly={readOnly}
          placeholder="Untitled"
          autoComplete="off"
          enterKeyHint="next"
          maxLength={200}
          onChange={(e) => editor.onTitleInput(e.target.value)}
          onBlur={flush}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || (e.key === 'ArrowDown' && !e.shiftKey)) {
              e.preventDefault();
              const content = contentRef.current;
              content?.focus();
              content?.setSelectionRange(0, 0);
            }
          }}
          className="writing-surface w-full bg-transparent text-[28px] leading-tight font-semibold tracking-[-0.02em] text-ink placeholder:text-faint focus:outline-none sm:text-[34px]"
        />
        <label htmlFor="note-content" className="sr-only">
          Note
        </label>
        <textarea
          id="note-content"
          ref={contentRef}
          defaultValue={note.content}
          readOnly={readOnly}
          placeholder={readOnly ? 'This note is empty.' : 'Start writing…'}
          spellCheck
          rows={8}
          onChange={(e) => editor.onContentInput(e.target.value)}
          onBlur={flush}
          className="writing-surface mt-5 block min-h-[50dvh] w-full resize-none overflow-hidden bg-transparent text-[17px] leading-[1.75] text-ink placeholder:text-faint focus:outline-none sm:mt-6"
        />
      </main>

      {isOwner && (
        <>
          <ShareDialog open={dialog === 'share'} onClose={() => setDialog(null)} note={note} onNoteChange={onNoteChange} />
          <SettingsDialog
            open={dialog === 'settings'}
            onClose={() => setDialog(null)}
            note={note}
            onNoteChange={onNoteChange}
            beforeRestore={flush}
            onRequestDelete={() => setDialog('delete')}
          />
          <DeleteNoteDialog
            open={dialog === 'delete'}
            onClose={() => setDialog(null)}
            noteId={note.id}
            noteTitle={note.title}
            beforeDelete={flush}
            onDeleted={onDeleted}
          />
        </>
      )}
    </div>
  );
}
