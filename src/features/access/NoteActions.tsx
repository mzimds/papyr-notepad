import { Plus } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button';
import { useCreateNote } from '../../hooks/useCreateNote';

/** Default way out of every dead-end screen. */
export function NoteActions() {
  const { create, creating } = useCreateNote();
  return (
    <>
      <Button variant="primary" onClick={() => void create()} disabled={creating}>
        <Plus className="size-4" aria-hidden="true" />
        New note
      </Button>
      <Link to="/" className="inline-flex h-9 items-center rounded-lg px-3.5 text-sm font-medium text-muted hover:bg-raised hover:text-ink">
        Go home
      </Link>
    </>
  );
}
