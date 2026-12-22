import { KeyRound } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { Button } from '../../components/Button';
import { StatusScreen } from '../../components/StatusScreen';
import { rememberUnlock, verifyPassword } from '../../services/password';
import type { PasswordGate } from '../../types/note';

interface PasswordPromptProps {
  noteId: string;
  gate: PasswordGate;
  onUnlocked: () => void;
}

export function PasswordPrompt({ noteId, gate, onUnlocked }: PasswordPromptProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState(false);
  const [checking, setChecking] = useState(false);
  const inputId = useId();
  const errorId = useId();

  useEffect(() => {
    document.title = 'Password required · Papyr';
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setChecking(true);
    const ok = await verifyPassword(gate, value);
    setChecking(false);
    if (ok) {
      rememberUnlock(noteId, gate);
      onUnlocked();
    } else {
      setError(true);
    }
  }

  return (
    <StatusScreen icon={KeyRound} title="This note needs a password">
      <form onSubmit={submit} className="mt-5 text-left">
        <label htmlFor={inputId} className="text-sm font-medium text-ink">
          Password
        </label>
        <div className="mt-1.5 flex gap-2">
          <input
            id={inputId}
            type="password"
            autoFocus
            autoComplete="off"
            value={value}
            aria-invalid={error}
            aria-describedby={error ? errorId : undefined}
            onChange={(e) => {
              setValue(e.target.value);
              setError(false);
            }}
            className={`h-10 min-w-0 flex-1 rounded-lg border bg-surface px-3 text-[15px] text-ink ${error ? 'border-danger' : 'border-line-strong'}`}
          />
          <Button type="submit" variant="primary" className="h-10" disabled={!value || checking}>
            Open
          </Button>
        </div>
        <p id={errorId} role={error ? 'alert' : undefined} className="mt-2 min-h-5 text-[13px] text-danger">
          {error && 'That password isn’t right.'}
        </p>
        <p className="text-[12px] leading-snug text-muted">Password protection in this prototype is simulated and does not encrypt the note.</p>
      </form>
    </StatusScreen>
  );
}
