import type {
  AccessPatch,
  Note,
  NoteChangeEvent,
  NoteContentPatch,
  NoteLookup,
  NoteSummary,
} from '../types/note';

/**
 * Persistence boundary for notes. The UI depends only on this interface, so the local adapter
 * can later be replaced by an HTTP/WebSocket implementation without rewriting the editor.
 */
export interface NoteRepository {
  createNote(): Promise<Note>;
  getNote(id: string): Promise<NoteLookup>;
  updateNote(id: string, patch: NoteContentPatch, clientId: string): Promise<Note>;
  updatePermissions(id: string, patch: AccessPatch, clientId: string): Promise<Note>;
  /** Issues a new share key; links carrying the previous key stop working. */
  rotateShareKey(id: string, clientId: string): Promise<Note>;
  setExpiration(id: string, expiresAt: number | null, clientId: string): Promise<Note>;
  restoreRevision(id: string, revisionId: string, clientId: string): Promise<Note>;
  deleteNote(id: string): Promise<void>;
  /** Notes created in this browser, most recently edited first. */
  listOwnedNotes(): Promise<NoteSummary[]>;
  isOwner(id: string): boolean;
  /** Notifies about changes made by *other* clients (tabs). Returns an unsubscribe function. */
  subscribeToNoteChanges(id: string, listener: (event: NoteChangeEvent) => void): () => void;
}

export class NoteNotFoundError extends Error {
  constructor(id: string) {
    super(`Note "${id}" does not exist`);
    this.name = 'NoteNotFoundError';
  }
}
