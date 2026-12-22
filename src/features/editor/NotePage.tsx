import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useServices } from '../../app/context';
import { useToast } from '../../components/toast/toastContext';
import { useNow } from '../../hooks/useNow';
import { isExpired } from '../../services/access';
import type { Note, OpenResult } from '../../types/note';
import { isValidNoteId } from '../../utils/id';
import { NoteUnavailable } from '../access/NoteUnavailable';
import { PasswordPrompt } from '../access/PasswordPrompt';
import { DeleteNoteDialog } from '../settings/DeleteNoteDialog';
import { Editor } from './Editor';

export function NotePage() {
  const { noteId } = useParams();
  if (!isValidNoteId(noteId)) return <NoteUnavailable reason="not-found" />;
  // Re-mount per note so editor state and pending saves never leak between notes.
  return <NoteLoader key={noteId} noteId={noteId} />;
}

function NoteLoader({ noteId }: { noteId: string }) {
  const { repository, participant } = useServices();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const key = params.get('k');
  const asGuest = params.get('as') === 'guest';
  const [access, setAccess] = useState<OpenResult | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [password, setPassword] = useState<string | undefined>(undefined);
  const [attempt, setAttempt] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const reopen = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    let active = true;
    repository
      .openNote(noteId, { key, ...(asGuest ? { asGuest } : {}), ...(password !== undefined ? { password } : {}) })
      .then((result) => {
        if (!active) return;
        setAccess(result);
        setNote(result.status === 'open' ? result.note : null);
      });
    return () => {
      active = false;
    };
  }, [noteId, key, asGuest, password, attempt, repository]);

  const isOpen = access?.status === 'open';
  useEffect(() => {
    if (!isOpen) return;
    return repository.subscribeToNoteChanges(noteId, (event) => {
      if (event.type === 'content') setNote(event.note);
      else if (event.type === 'deleted') setAccess({ status: 'deleted', deletedAt: event.deletedAt });
      else reopen();
    });
  }, [noteId, isOpen, access, repository, reopen]);

  const now = useNow(note?.expiresAt ?? null);
  const goHome = useCallback(() => navigate('/', { replace: true }), [navigate]);

  const removeExpiration = () => {
    repository.setExpiration(noteId, null, participant.id).then(
      () => {
        toast.show('Expiration removed', 'success');
        reopen();
      },
      () => toast.show('Couldn’t update this note', 'error'),
    );
  };

  // Storage/network reads are quick; rendering nothing avoids a pointless spinner flash.
  if (!access) return null;
  if (access.status === 'not-found') return <NoteUnavailable reason="not-found" />;
  if (access.status === 'deleted') return <NoteUnavailable reason="deleted" at={access.deletedAt} />;
  if (access.status === 'error') return <NoteUnavailable reason="error" onRetry={reopen} />;

  const expiredWhileOpen = access.status === 'open' && note !== null && isExpired(note, now);
  if (access.status === 'blocked' || expiredWhileOpen) {
    const reason = access.status === 'blocked' ? access.reason : 'expired';
    if (reason === 'password') {
      return (
        <PasswordPrompt
          rejected={access.status === 'blocked' && access.passwordRejected === true}
          onSubmit={(value) => {
            setPassword(value);
            reopen();
          }}
        />
      );
    }
    const isOwner = access.status === 'blocked' ? access.isOwner : access.role === 'owner' && !asGuest;
    const ownerCanRecover = reason === 'expired' && isOwner;
    return (
      <>
        <NoteUnavailable
          reason={reason}
          at={access.status === 'blocked' ? access.expiresAt : (note?.expiresAt ?? null)}
          ownerActions={ownerCanRecover ? { onRemoveExpiration: removeExpiration, onDelete: () => setConfirmDelete(true) } : null}
        />
        {ownerCanRecover && (
          <DeleteNoteDialog
            open={confirmDelete}
            onClose={() => setConfirmDelete(false)}
            noteId={noteId}
            noteTitle={note?.title ?? ''}
            beforeDelete={() => undefined}
            onDeleted={goHome}
          />
        )}
      </>
    );
  }

  if (!note) return null;
  return <Editor note={note} role={access.role} guestPreview={asGuest} onNoteChange={setNote} onDeleted={goHome} />;
}
