/** How people holding the share link may interact with a note (simulated). */
export type AccessMode = 'edit' | 'view' | 'disabled';

/**
 * Simulated password protection. Only a salted SHA-256 digest is kept, but it is stored in
 * the browser next to the note itself, so it provides no real protection.
 */
export interface PasswordGate {
  salt: string;
  hash: string;
}

export interface AccessSettings {
  mode: AccessMode;
  /** Token embedded in the share link. Rotating it revokes previously shared links. */
  shareKey: string;
  /** Keys of links that were explicitly revoked, so we can explain why a link stopped working. */
  revokedKeys: string[];
  password: PasswordGate | null;
}

export interface Revision {
  id: string;
  title: string;
  content: string;
  savedAt: number;
}

export interface Note {
  id: string;
  title: string;
  content: string;
  createdAt: number;
  updatedAt: number;
  /** Monotonic counter, incremented on every persisted change. */
  version: number;
  /** Client (browser tab) that produced the latest change. */
  updatedBy: string;
  access: AccessSettings;
  /** Epoch milliseconds after which the note can no longer be opened, or null. */
  expiresAt: number | null;
  /** Locally saved revisions, newest first. */
  revisions: Revision[];
}

export interface NoteSummary {
  id: string;
  title: string;
  updatedAt: number;
  preview: string;
}

export type NoteLookup =
  | { status: 'found'; note: Note }
  | { status: 'not-found' }
  | { status: 'deleted'; deletedAt: number };

export interface NoteContentPatch {
  title?: string;
  content?: string;
}

export interface AccessPatch {
  mode?: AccessMode;
  password?: PasswordGate | null;
}

export type NoteChangeEvent =
  | { type: 'updated'; note: Note }
  | { type: 'deleted'; id: string; deletedAt: number };
