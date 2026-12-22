import { LocalNoteRepository } from '../storage/localNoteRepository';
import type { NoteRepository } from './noteRepository';

let instance: NoteRepository | null = null;

/** The app-wide repository. Swap this factory to plug in a backend adapter. */
export function getRepository(): NoteRepository {
  instance ??= new LocalNoteRepository();
  return instance;
}
