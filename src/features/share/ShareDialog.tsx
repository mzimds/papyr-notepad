import { Check, Copy, ExternalLink, RotateCcw } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useServices } from '../../app/context';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Notice } from '../../components/Notice';
import { Switch } from '../../components/Switch';
import { useToast } from '../../components/toast/toastContext';
import type { AccessMode, Note } from '../../types/note';
import { copyText } from '../../utils/clipboard';
import { guestPreviewUrl, shareUrl } from '../../utils/url';

interface ShareDialogProps {
  open: boolean;
  onClose: () => void;
  note: Note;
  onNoteChange: (note: Note) => void;
}

const MODES: { value: AccessMode; label: string; hint: string }[] = [
  { value: 'edit', label: 'Can edit', hint: 'Anyone with the link can edit' },
  { value: 'view', label: 'Can view', hint: 'Anyone with the link can read' },
  { value: 'disabled', label: 'No access', hint: 'The link is turned off' },
];

type CopyState = 'idle' | 'copied' | 'failed';

export function ShareDialog({ open, onClose, note, onNoteChange }: ShareDialogProps) {
  const { repository, participant } = useServices();
  const cloud = repository.mode === 'cloud';
  const toast = useToast();
  const linkRef = useRef<HTMLInputElement>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const [editingPassword, setEditingPassword] = useState(false);
  const [password, setPassword] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const linkId = useId();
  const passwordId = useId();
  const url = shareUrl(note);
  const hasPassword = note.access.password !== null;

  useEffect(() => {
    if (copyState === 'idle') return;
    const timer = setTimeout(() => setCopyState('idle'), 2400);
    return () => clearTimeout(timer);
  }, [copyState]);

  function close() {
    setEditingPassword(false);
    setPassword('');
    setConfirmReset(false);
    setCopyState('idle');
    onClose();
  }

  async function run(action: () => Promise<Note>, success: string): Promise<boolean> {
    setBusy(true);
    try {
      onNoteChange(await action());
      toast.show(success, 'success');
      return true;
    } catch (error) {
      console.error('Papyr: share update failed', error);
      toast.show('Couldn’t update this note', 'error');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    const ok = await copyText(url);
    setCopyState(ok ? 'copied' : 'failed');
    if (!ok) linkRef.current?.select();
  }

  async function savePassword(event: FormEvent) {
    event.preventDefault();
    if (!password.trim()) return;
    const ok = await run(() => repository.updatePermissions(note.id, { password }, participant.id), 'Password set');
    if (ok) {
      setPassword('');
      setEditingPassword(false);
    }
  }

  function togglePassword(enabled: boolean) {
    if (enabled) {
      setEditingPassword(true);
      return;
    }
    setEditingPassword(false);
    if (hasPassword) void run(() => repository.updatePermissions(note.id, { password: null }, participant.id), 'Password removed');
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Share"
      description={cloud ? 'Anyone with this link can open the note, on any device.' : 'Anyone with this link can open the note in this browser.'}
    >
      <div className="space-y-6">
        <div>
          <label htmlFor={linkId} className="sr-only">
            Share link
          </label>
          <div className="flex gap-2">
            <input
              id={linkId}
              ref={linkRef}
              readOnly
              value={url}
              onFocus={(e) => e.currentTarget.select()}
              className="h-10 min-w-0 flex-1 rounded-lg border border-line bg-raised px-3 font-mono text-[13px] text-ink focus:border-line-strong"
            />
            <Button variant="primary" onClick={copy} className="h-10 min-w-[7.5rem]" data-autofocus>
              {copyState === 'copied' ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
              {copyState === 'copied' ? 'Copied' : 'Copy link'}
            </Button>
          </div>
          <p aria-live="polite" className={`mt-2 min-h-[1.25rem] text-[13px] ${copyState === 'failed' ? 'text-danger' : 'text-success'}`}>
            {copyState === 'copied' && 'Link copied to clipboard.'}
            {copyState === 'failed' && 'Couldn’t access the clipboard. The link is selected — copy it manually.'}
          </p>
        </div>

        <fieldset disabled={busy}>
          <legend className="mb-2 text-sm font-medium">Link access</legend>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-raised p-1">
            {MODES.map((mode) => (
              <label
                key={mode.value}
                className={`flex cursor-pointer items-center justify-center rounded-md px-2 py-1.5 text-[13px] font-medium transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-[var(--ring)] ${
                  note.access.mode === mode.value ? 'bg-surface text-ink shadow-sm' : 'text-muted hover:text-ink'
                }`}
              >
                <input
                  type="radio"
                  name="access-mode"
                  value={mode.value}
                  checked={note.access.mode === mode.value}
                  onChange={() =>
                    void run(
                      () => repository.updatePermissions(note.id, { mode: mode.value }, participant.id),
                      `Access: ${mode.hint.toLowerCase()}`,
                    )
                  }
                  className="sr-only"
                />
                {mode.label}
              </label>
            ))}
          </div>
          <p className="mt-2 text-[13px] text-muted">{MODES.find((m) => m.value === note.access.mode)?.hint}.</p>
        </fieldset>

        <div className="space-y-3">
          <Switch
            checked={hasPassword || editingPassword}
            onChange={togglePassword}
            disabled={busy}
            label="Password"
            description={hasPassword ? 'Guests must enter a password to open the note.' : 'Ask guests for a password before opening.'}
          />
          {editingPassword && (
            <form onSubmit={savePassword} className="flex gap-2">
              <label htmlFor={passwordId} className="sr-only">
                New password
              </label>
              <input
                id={passwordId}
                type="password"
                autoComplete="off"
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={hasPassword ? 'New password' : 'Choose a password'}
                className="h-9 min-w-0 flex-1 rounded-lg border border-line-strong bg-surface px-3 text-[15px] focus:border-accent"
              />
              <Button type="submit" variant="secondary" disabled={!password.trim() || busy}>
                Save
              </Button>
            </form>
          )}
          {hasPassword && !editingPassword && (
            <button type="button" onClick={() => setEditingPassword(true)} className="rounded text-[13px] font-medium text-accent hover:underline">
              Change password
            </button>
          )}
          {(hasPassword || editingPassword) && (
            <p className="text-[12px] text-muted">
              {cloud ? 'Use a password you don’t use anywhere else.' : 'Simulated protection — don’t reuse a real password.'}
            </p>
          )}
        </div>

        <div className="border-t border-line pt-5">
          {confirmReset ? (
            <div className="rounded-lg border border-line p-3" role="group" aria-label="Confirm link reset">
              <p className="text-sm">Reset the link? Anyone using the current link will lose access.</p>
              <div className="mt-3 flex justify-end gap-2">
                <Button size="sm" variant="ghost" onClick={() => setConfirmReset(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  disabled={busy}
                  onClick={() => {
                    setConfirmReset(false);
                    void run(() => repository.rotateShareKey(note.id, participant.id), 'Link reset — the old link is revoked');
                  }}
                >
                  Reset link
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button size="sm" variant="ghost" onClick={() => setConfirmReset(true)} className="-ml-2.5">
                <RotateCcw className="size-4" aria-hidden="true" />
                Reset link
              </Button>
              <a
                href={guestPreviewUrl(note)}
                target="_blank"
                rel="noopener"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium text-muted hover:bg-raised hover:text-ink"
              >
                Preview as guest
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            </div>
          )}
        </div>

        <Notice>
          {cloud
            ? 'Free beta: notes are stored online and protected by the link, plus a password if you set one. Avoid putting sensitive information in notes.'
            : 'Prototype: notes are saved only in this browser, so the link works here (in any tab) but not on other devices. Access settings are simulated.'}
        </Notice>
      </div>
    </Dialog>
  );
}
