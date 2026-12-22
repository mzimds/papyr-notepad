import type {
  AccessPatch,
  Note,
  NoteChangeEvent,
  NoteContentPatch,
  NoteSummary,
  OpenRequest,
  OpenResult,
  Participant,
  PresenceHandle,
  Revision,
} from '../types/note';

/**
 * Persistence boundary for notes. The UI depends only on this interface. Two adapters exist:
 * `LocalNoteRepository` (browser storage, single device) and `FirebaseNoteRepository`
 * (Firebase Realtime Database, shared across devices).
 */
export interface NoteRepository {
  /** `cloud` when notes are shared through a server, `local` when they stay in this browser. */
  readonly mode: 'local' | 'cloud';
  createNote(): Promise<Note>;
  /** Resolves a note for the current visitor, applying access rules. */
  openNote(id: string, request: OpenRequest): Promise<OpenResult>;
  /**
   * Saves title/content. When `base` (the text the edit started from) is given, concurrent
   * changes made by others since then are merged instead of overwritten.
   */
  updateNote(id: string, patch: NoteContentPatch, clientId: string, base?: NoteContentPatch): Promise<Note>;
  updatePermissions(id: string, patch: AccessPatch, clientId: string): Promise<Note>;
  /** Issues a new share key; links carrying the previous key stop working. */
  rotateShareKey(id: string, clientId: string): Promise<Note>;
  setExpiration(id: string, expiresAt: number | null, clientId: string): Promise<Note>;
  /** Saved versions, newest first (owner only). */
  listRevisions(id: string): Promise<Revision[]>;
  restoreRevision(id: string, revisionId: string, clientId: string): Promise<Note>;
  deleteNote(id: string): Promise<void>;
  /** Notes created in this browser, most recently edited first. */
  listOwnedNotes(): Promise<NoteSummary[]>;
  /** Notifies about changes made by others. Returns an unsubscribe function. */
  subscribeToNoteChanges(id: string, listener: (event: NoteChangeEvent) => void): () => void;
  /** Announces `self` as present on the note and reports the other participants. */
  joinPresence(id: string, self: Participant, onPeers: (peers: Participant[]) => void): PresenceHandle;
}

export class NoteNotFoundError extends Error {
  constructor(id: string) {
    super(`Note "${id}" does not exist`);
    this.name = 'NoteNotFoundError';
  }
}
