import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useServices } from '../app/context';
import { useToast } from '../components/toast/toastContext';
import { notePath } from '../utils/url';

export function useCreateNote() {
  const { repository } = useServices();
  const navigate = useNavigate();
  const toast = useToast();
  const [creating, setCreating] = useState(false);

  const create = useCallback(async () => {
    setCreating(true);
    try {
      const note = await repository.createNote();
      navigate(notePath(note.id));
    } catch {
      toast.show('Couldn’t create a note — browser storage may be full or disabled', 'error');
      setCreating(false);
    }
  }, [navigate, repository, toast]);

  return { create, creating };
}
