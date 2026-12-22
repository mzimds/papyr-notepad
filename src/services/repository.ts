import { FirebaseNoteRepository } from '../storage/firebaseNoteRepository';
import { LocalNoteRepository } from '../storage/localNoteRepository';
import { readFirebaseConfig } from './firebaseConfig';
import type { NoteRepository } from './noteRepository';

let instance: NoteRepository | null = null;

/** Cloud mode when Firebase is configured (see `.env.example`), otherwise local-only mode. */
export function getRepository(): NoteRepository {
  if (!instance) {
    const config = readFirebaseConfig();
    instance = config ? new FirebaseNoteRepository(config) : new LocalNoteRepository();
  }
  return instance;
}
