/** How people holding the share link may interact with a note. */
export type AccessMode = 'edit' | 'view' | 'disabled';

/** Salted SHA-256 digest of a note password. `hash` is empty when the viewer may not see it. */
export interface PasswordGate {
  salt: string;
  hash: string;
}

export interface AccessSettings {
  mode: AccessMode;
  /** Token embedded in the share link. Rotating it revokes previously shared links. Empty for guests. */
  shareKey: string;
  /** Keys of explicitly revoked links (local mode only), to explain why a link stopped working. */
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
  /** Incremented on every persisted change. */
  version: number;
  /** Client (browser tab) that produced the latest change. */
  updatedBy: string;
  access: AccessSettings;
  /** Epoch milliseconds after which the note can no longer be opened, or null. */
  expiresAt: number | null;
}

export interface NoteSummary {
  id: string;
  title: string;
  updatedAt: number;
  preview: string;
}

export type Role = 'owner' | 'edit' | 'view';

export type BlockReason = 'expired' | 'disabled' | 'revoked' | 'invalid-link' | 'password';

export interface OpenRequest {
  /** Share key from the URL (`?k=`). */
  key: string | null;
  /** Password typed by a guest, if the note asks for one. */
  password?: string;
  /** Owner previewing the guest experience. */
  asGuest?: boolean;
}

export type OpenResult =
  | { status: 'open'; note: Note; role: Role }
  | { status: 'blocked'; reason: BlockReason; expiresAt: number | null; isOwner: boolean; passwordRejected?: boolean }
  | { status: 'not-found' }
  | { status: 'deleted'; deletedAt: number }
  | { status: 'error' };

export interface NoteContent {
  title: string;
  content: string;
}

export type NoteContentPatch = Partial<NoteContent>;

export interface AccessPatch {
  mode?: AccessMode;
  /** A new password, or null to remove it. */
  password?: string | null;
}

export type NoteChangeEvent =
  | { type: 'content'; note: Note }
  /** Permissions, expiration or membership changed: the note should be re-opened. */
  | { type: 'access' }
  | { type: 'deleted'; deletedAt: number };

export interface Participant {
  id: string;
  name: string;
  color: string;
  /** Epoch ms of the last keystroke, used for the "editing" indicator. */
  typingAt: number;
  lastSeen: number;
  isDemo?: boolean;
}

export interface PresenceHandle {
  update(self: Participant): void;
  leave(): void;
}
