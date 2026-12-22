import { History, Trash2 } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { useServices } from '../../app/context';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { useToast } from '../../components/toast/toastContext';
import type { Note, Revision } from '../../types/note';
import { displayTitle, previewOf } from '../../utils/text';
import { formatDateTime, formatRelative } from '../../utils/time';
import { EXPIRATION_PRESETS } from './expiration';

interface SettingsDialogProps {
  open: boolean;
  onClose: () => void;
  note: Note;
  onNoteChange: (note: Note) => void;
  /** Saves pending edits so a restore isn't overwritten by them. */
  beforeRestore: () => void;
  onRequestDelete: () => void;
}

export function SettingsDialog({ open, onClose, note, onNoteChange, beforeRestore, onRequestDelete }: SettingsDialogProps) {
  const { repository, participant } = useServices();
  const toast = useToast();
  const expirationId = useId();
  const historyId = useId();
  const [revisions, setRevisions] = useState<Revision[] | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    repository.listRevisions(note.id).then(
      (list) => active && setRevisions(list),
      () => active && setRevisions([]),
    );
    return () => {
      active = false;
      setRevisions(null);
    };
  }, [open, note.id, repository]);

  async function setExpiration(presetId: string) {
    const preset = EXPIRATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    const expiresAt = preset.ms === null ? null : Date.now() + preset.ms;
    try {
      onNoteChange(await repository.setExpiration(note.id, expiresAt, participant.id));
      toast.show(expiresAt ? `Expires ${formatRelative(expiresAt)}` : 'Expiration removed', 'success');
    } catch {
      toast.show('Couldn’t update expiration', 'error');
    }
  }

  async function restore(revisionId: string) {
    beforeRestore();
    try {
      onNoteChange(await repository.restoreRevision(note.id, revisionId, participant.id));
      toast.show('Version restored', 'success');
      onClose();
    } catch {
      toast.show('Couldn’t restore this version', 'error');
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title="Note settings">
      <div className="space-y-7">
        <section>
          <label htmlFor={expirationId} className="text-sm font-medium">
            Expiration
          </label>
          <p className="mt-0.5 text-[13px] text-muted">After this time, the note can no longer be opened.</p>
          <select
            id={expirationId}
            value=""
            onChange={(e) => void setExpiration(e.target.value)}
            className="mt-2.5 h-9 w-full rounded-lg border border-line-strong bg-surface px-2.5 text-sm"
          >
            <option value="" disabled>
              {note.expiresAt ? `Expires ${formatRelative(note.expiresAt)}` : 'Never expires'}
            </option>
            {EXPIRATION_PRESETS.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.id === 'never' ? 'Never expire' : `Expire ${preset.label.toLowerCase()}`}
              </option>
            ))}
          </select>
          {note.expiresAt && <p className="mt-2 text-[13px] text-muted">Expires on {formatDateTime(note.expiresAt)}.</p>}
        </section>

        <section aria-labelledby={historyId}>
          <h3 id={historyId} className="flex items-center gap-1.5 text-sm font-medium">
            <History className="size-4 text-muted" aria-hidden="true" />
            Version history
          </h3>
          <p className="mt-0.5 text-[13px] text-muted">Snapshots saved about once per minute of editing.</p>
          {revisions === null ? (
            <p className="mt-3 px-1 text-[13px] text-muted">Loading…</p>
          ) : revisions.length === 0 ? (
            <p className="mt-3 rounded-lg bg-raised px-3 py-3 text-[13px] text-muted">No versions yet. Start writing and they’ll appear here.</p>
          ) : (
            <ol className="mt-3 max-h-60 divide-y divide-line overflow-y-auto rounded-lg border border-line">
              {revisions.map((revision, index) => {
                const current = index === 0 && revision.content === note.content && revision.title === note.title;
                return (
                  <li key={revision.id} className="flex items-center gap-3 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{displayTitle(revision.title)}</div>
                      <div className="truncate text-[12px] text-muted">
                        <time dateTime={new Date(revision.savedAt).toISOString()} title={formatDateTime(revision.savedAt)}>
                          {formatRelative(revision.savedAt)}
                        </time>
                        {previewOf(revision.content) && ` · ${previewOf(revision.content, 48)}`}
                      </div>
                    </div>
                    {current ? (
                      <span className="text-[12px] font-medium text-muted">Current</span>
                    ) : (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => void restore(revision.id)}
                        aria-label={`Restore version from ${formatRelative(revision.savedAt)}`}
                      >
                        Restore
                      </Button>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section className="border-t border-line pt-5">
          <Button variant="ghost" onClick={onRequestDelete} className="-ml-3 text-danger hover:bg-danger-soft hover:text-danger">
            <Trash2 className="size-4" aria-hidden="true" />
            Delete note
          </Button>
        </section>
      </div>
    </Dialog>
  );
}
