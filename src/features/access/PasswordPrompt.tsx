import { KeyRound } from 'lucide-react';
import { useEffect, useId, useState, type FormEvent } from 'react';
import { useServices } from '../../app/context';
import { Button } from '../../components/Button';
import { StatusScreen } from '../../components/StatusScreen';

interface PasswordPromptProps {
  /** The last attempt was wrong. */
  rejected: boolean;
  onSubmit: (password: string) => void;
}

export function PasswordPrompt({ rejected, onSubmit }: PasswordPromptProps) {
  const { repository } = useServices();
  const [value, setValue] = useState('');
  const [dirty, setDirty] = useState(false);
  const inputId = useId();
  const errorId = useId();
  const showError = rejected && !dirty;

  useEffect(() => {
    document.title = 'Password required · Papyr';
  }, []);

  function submit(event: FormEvent) {
    event.preventDefault();
    setDirty(false);
    onSubmit(value);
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
            aria-invalid={showError}
            aria-describedby={showError ? errorId : undefined}
            onChange={(e) => {
              setValue(e.target.value);
              setDirty(true);
            }}
            className={`h-10 min-w-0 flex-1 rounded-lg border bg-surface px-3 text-[15px] text-ink ${showError ? 'border-danger' : 'border-line-strong'}`}
          />
          <Button type="submit" variant="primary" className="h-10" disabled={!value}>
            Open
          </Button>
        </div>
        <p id={errorId} role={showError ? 'alert' : undefined} className="mt-2 min-h-5 text-[13px] text-danger">
          {showError && 'That password isn’t right.'}
        </p>
        <p className="text-[12px] leading-snug text-muted">
          {repository.mode === 'cloud'
            ? 'The password is checked by the server before the note is sent to you.'
            : 'Password protection in local mode is simulated and does not encrypt the note.'}
        </p>
      </form>
    </StatusScreen>
  );
}
