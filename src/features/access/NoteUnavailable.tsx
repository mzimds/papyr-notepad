import { Clock, FileQuestion, Link2Off, Lock, Trash2 } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '../../components/Button';
import { StatusScreen } from '../../components/StatusScreen';
import type { BlockReason } from '../../services/access';
import { formatDateTime, formatRelative } from '../../utils/time';
import { NoteActions } from './NoteActions';

type Reason = Exclude<BlockReason, 'password'> | 'not-found' | 'deleted';

interface NoteUnavailableProps {
  reason: Reason;
  /** Deletion or expiration timestamp, when known. */
  at?: number | null;
  /** Owner-only recovery actions (e.g. remove expiration). */
  ownerActions?: { onRemoveExpiration: () => void; onDelete: () => void } | null;
}

export function NoteUnavailable({ reason, at = null, ownerActions = null }: NoteUnavailableProps) {
  useEffect(() => {
    document.title = 'Note unavailable · Papyr';
  }, []);

  switch (reason) {
    case 'not-found':
      return (
        <StatusScreen icon={FileQuestion} title="Note not found" actions={<NoteActions />}>
          This link doesn’t match a note in this browser. In this prototype, notes live in the browser where they were
          created, so links don’t open on other devices.
        </StatusScreen>
      );
    case 'deleted':
      return (
        <StatusScreen icon={Trash2} title="This note was deleted" actions={<NoteActions />}>
          {at ? `It was deleted ${formatRelative(at)}.` : 'It no longer exists.'} Its link no longer works.
        </StatusScreen>
      );
    case 'expired':
      return (
        <StatusScreen
          icon={Clock}
          title="This note has expired"
          actions={
            ownerActions ? (
              <>
                <Button variant="primary" onClick={ownerActions.onRemoveExpiration}>
                  Remove expiration
                </Button>
                <Button variant="ghost" onClick={ownerActions.onDelete} className="text-danger hover:bg-danger-soft hover:text-danger">
                  Delete note
                </Button>
              </>
            ) : (
              <NoteActions />
            )
          }
        >
          {at ? `It expired on ${formatDateTime(at)}. ` : ''}
          {ownerActions ? 'Guests can no longer open it. You created it here, so you can still restore access.' : 'Ask the owner for a new link.'}
        </StatusScreen>
      );
    case 'revoked':
      return (
        <StatusScreen icon={Link2Off} title="This link was revoked" actions={<NoteActions />}>
          The owner reset the link to this note. Ask them for the new one.
        </StatusScreen>
      );
    case 'disabled':
      return (
        <StatusScreen icon={Lock} title="Link access is turned off" actions={<NoteActions />}>
          The owner has turned off access for people with the link.
        </StatusScreen>
      );
    case 'invalid-link':
      return (
        <StatusScreen icon={Link2Off} title="This link isn’t valid" actions={<NoteActions />}>
          The link may be incomplete. Ask the owner to copy it again from the Share menu.
        </StatusScreen>
      );
  }
}
