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
    } catch (error) {
      console.error('Papyr: failed to create note', error);
      toast.show(
        repository.mode === 'cloud' ? 'Couldn’t create a note — check your connection' : 'Couldn’t create a note — browser storage may be full',
        'error',
      );
      setCreating(false);
    }
  }, [navigate, repository, toast]);

  return { create, creating };
}
