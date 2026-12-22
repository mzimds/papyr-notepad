import { AlertCircle, Check, RefreshCw } from 'lucide-react';
import type { SaveState } from './useNoteEditor';

const LABELS: Record<SaveState, string> = {
  idle: 'Saved',
  pending: 'Saving…',
  saved: 'Saved',
  synced: 'Updated',
  error: 'Not saved',
};

export function SaveStatus({ state, cloud }: { state: SaveState; cloud: boolean }) {
  return (
    <div
      className={`inline-flex items-center gap-1.5 px-1 text-[13px] tabular-nums transition-colors ${
        state === 'error' ? 'text-danger' : 'text-muted'
      }`}
      title={
        state === 'error'
          ? cloud
            ? 'Couldn’t reach the server. Keep this tab open; your text is retried on the next change.'
            : 'Browser storage refused the change. Keep this tab open and try again.'
          : cloud
            ? 'Saved to the cloud'
            : 'Saved in this browser'
      }
      data-testid="save-status"
      data-state={state}
    >
      {state === 'pending' && <span className="animate-pulse-dot size-1.5 rounded-full bg-current" aria-hidden="true" />}
      {(state === 'saved' || state === 'idle') && <Check className="size-3.5" aria-hidden="true" />}
      {state === 'synced' && <RefreshCw className="size-3.5" aria-hidden="true" />}
      {state === 'error' && <AlertCircle className="size-3.5" aria-hidden="true" />}
      <span className={state === 'error' ? '' : 'max-sm:sr-only'}>{LABELS[state]}</span>
      {state === 'error' && (
        <span role="alert" className="sr-only">
          Your latest changes could not be saved.
        </span>
      )}
    </div>
  );
}
