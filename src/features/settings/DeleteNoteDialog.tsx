import { useState } from 'react';
import { useServices } from '../../app/context';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/toast/toastContext';
import { displayTitle } from '../../utils/text';

interface DeleteNoteDialogProps {
  open: boolean;
  onClose: () => void;
  noteId: string;
  noteTitle: string;
  beforeDelete: () => void;
  onDeleted: () => void;
}

export function DeleteNoteDialog({ open, onClose, noteId, noteTitle, beforeDelete, onDeleted }: DeleteNoteDialogProps) {
  const { repository } = useServices();
  const toast = useToast();
  const [busy, setBusy] = useState(false);

  async function confirm() {
    setBusy(true);
    try {
      beforeDelete();
      await repository.deleteNote(noteId);
      toast.show('Note deleted', 'success');
      onDeleted();
    } catch {
      toast.show('Couldn’t delete this note', 'error');
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      role="alertdialog"
      size="sm"
      title={`Delete “${displayTitle(noteTitle)}”?`}
      description="The note will be removed from this browser and its link will stop working. This can’t be undone."
    >
      <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
        <Button onClick={onClose} data-autofocus>
          Cancel
        </Button>
        <Button variant="danger" onClick={() => void confirm()} disabled={busy}>
          Delete note
        </Button>
      </div>
    </Dialog>
  );
}
