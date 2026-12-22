import { FileQuestion } from 'lucide-react';
import { StatusScreen } from '../../components/StatusScreen';
import { NoteActions } from './NoteActions';

export function NotFoundPage() {
  return (
    <StatusScreen icon={FileQuestion} title="Page not found" actions={<NoteActions />}>
      There’s nothing at this address.
    </StatusScreen>
  );
}
