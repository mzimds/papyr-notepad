import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useServices } from '../../app/context';
import { useToast } from '../../components/toast/toastContext';
import { useNow } from '../../hooks/useNow';
import { resolveAccess } from '../../services/access';
import { isUnlocked } from '../../services/password';
import type { Note, NoteLookup } from '../../types/note';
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
  const { repository } = useServices();
  const [lookup, setLookup] = useState<NoteLookup | null>(null);

  useEffect(() => {
    let active = true;
    repository.getNote(noteId).then(
      (result) => active && setLookup(result),
      () => active && setLookup({ status: 'not-found' }),
    );
    const unsubscribe = repository.subscribeToNoteChanges(noteId, (event) => {
      setLookup(event.type === 'updated' ? { status: 'found', note: event.note } : { status: 'deleted', deletedAt: event.deletedAt });
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [noteId, repository]);

  const onNoteChange = useCallback((note: Note) => setLookup({ status: 'found', note }), []);

  // Local storage reads resolve immediately; rendering nothing avoids a pointless spinner flash.
  if (!lookup) return null;
  if (lookup.status === 'not-found') return <NoteUnavailable reason="not-found" />;
  if (lookup.status === 'deleted') return <NoteUnavailable reason="deleted" at={lookup.deletedAt} />;
  return <NoteGate note={lookup.note} onNoteChange={onNoteChange} />;
}

function NoteGate({ note, onNoteChange }: { note: Note; onNoteChange: (note: Note) => void }) {
  const { repository, participant } = useServices();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const now = useNow(note.expiresAt);
  const [, setUnlockTick] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const guestPreview = params.get('as') === 'guest';
  const isOwner = repository.isOwner(note.id) && !guestPreview;

  const decision = resolveAccess(note, {
    isOwner,
    key: params.get('k'),
    unlocked: isUnlocked(note.id, note.access.password),
    now,
  });

  const goHomeAfterDelete = useCallback(() => navigate('/', { replace: true }), [navigate]);

  if (decision.kind === 'blocked') {
    if (decision.reason === 'password' && note.access.password) {
      return <PasswordPrompt noteId={note.id} gate={note.access.password} onUnlocked={() => setUnlockTick((t) => t + 1)} />;
    }
    const ownerCanRecover = decision.reason === 'expired' && repository.isOwner(note.id) && !guestPreview;
    return (
      <>
        <NoteUnavailable
          reason={decision.reason === 'password' ? 'disabled' : decision.reason}
          at={note.expiresAt}
          ownerActions={
            ownerCanRecover
              ? {
                  onRemoveExpiration: () => {
                    repository.setExpiration(note.id, null, participant.id).then(
                      (updated) => {
                        onNoteChange(updated);
                        toast.show('Expiration removed', 'success');
                      },
                      () => toast.show('Couldn’t update this note', 'error'),
                    );
                  },
                  onDelete: () => setConfirmDelete(true),
                }
              : null
          }
        />
        {ownerCanRecover && (
          <DeleteNoteDialog
            open={confirmDelete}
            onClose={() => setConfirmDelete(false)}
            noteId={note.id}
            noteTitle={note.title}
            beforeDelete={() => undefined}
            onDeleted={goHomeAfterDelete}
          />
        )}
      </>
    );
  }

  return (
    <Editor note={note} decision={decision} guestPreview={guestPreview} onNoteChange={onNoteChange} onDeleted={goHomeAfterDelete} />
  );
}
