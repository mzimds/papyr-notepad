import { NoteNotFoundError, type NoteRepository } from '../services/noteRepository';
import type {
  AccessPatch,
  Note,
  NoteChangeEvent,
  NoteContentPatch,
  NoteLookup,
  NoteSummary,
  Revision,
} from '../types/note';
import { randomId } from '../utils/id';
import { previewOf } from '../utils/text';

const PREFIX = 'papyr:';
const noteKey = (id: string) => `${PREFIX}note:${id}`;
const tombstoneKey = (id: string) => `${PREFIX}deleted:${id}`;
const OWNED_KEY = `${PREFIX}owned`;
const CHANNEL_NAME = 'papyr:notes';

export interface LocalRepositoryOptions {
  storage?: Storage;
  /** Edits within this window are merged into the newest revision. */
  revisionWindowMs?: number;
  maxRevisions?: number;
  now?: () => number;
}

/**
 * localStorage-backed repository. Writes are synchronous under the hood (wrapped in promises to
 * match the async interface), which lets the editor flush reliably on `pagehide`.
 * Cross-tab change notifications use BroadcastChannel, falling back to the `storage` event.
 */
export class LocalNoteRepository implements NoteRepository {
  private readonly storage: Storage;
  private readonly revisionWindowMs: number;
  private readonly maxRevisions: number;
  private readonly now: () => number;
  private readonly channel: BroadcastChannel | null;
  private readonly listeners = new Map<string, Set<(event: NoteChangeEvent) => void>>();

  constructor(options: LocalRepositoryOptions = {}) {
    this.storage = options.storage ?? window.localStorage;
    this.revisionWindowMs = options.revisionWindowMs ?? 60_000;
    this.maxRevisions = options.maxRevisions ?? 25;
    this.now = options.now ?? Date.now;
    this.channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(CHANNEL_NAME) : null;
    if (this.channel) {
      this.channel.onmessage = (message: MessageEvent<NoteChangeEvent>) => this.emit(message.data);
    } else if (typeof window !== 'undefined') {
      window.addEventListener('storage', this.handleStorageEvent);
    }
  }

  async createNote(): Promise<Note> {
    let id = randomId();
    while (this.storage.getItem(noteKey(id)) || this.storage.getItem(tombstoneKey(id))) id = randomId();
    const time = this.now();
    const note: Note = {
      id,
      title: '',
      content: '',
      createdAt: time,
      updatedAt: time,
      version: 1,
      updatedBy: 'owner',
      access: { mode: 'edit', shareKey: randomId(12), revokedKeys: [], password: null },
      expiresAt: null,
      revisions: [],
    };
    this.write(note);
    this.setOwned([id, ...this.getOwned()]);
    return note;
  }

  async getNote(id: string): Promise<NoteLookup> {
    const note = this.read(id);
    if (note) return { status: 'found', note };
    const deletedAt = Number(this.storage.getItem(tombstoneKey(id)));
    if (deletedAt) return { status: 'deleted', deletedAt };
    return { status: 'not-found' };
  }

  async updateNote(id: string, patch: NoteContentPatch, clientId: string): Promise<Note> {
    return this.mutate(id, clientId, (note) => {
      const next = { ...note, ...definedOnly(patch) };
      if (next.title === note.title && next.content === note.content) return note;
      return { ...next, revisions: this.recordRevision(note.revisions, next) };
    });
  }

  async updatePermissions(id: string, patch: AccessPatch, clientId: string): Promise<Note> {
    return this.mutate(id, clientId, (note) => ({
      ...note,
      access: { ...note.access, ...definedOnly(patch) },
    }));
  }

  async rotateShareKey(id: string, clientId: string): Promise<Note> {
    return this.mutate(id, clientId, (note) => ({
      ...note,
      access: {
        ...note.access,
        shareKey: randomId(12),
        revokedKeys: [note.access.shareKey, ...note.access.revokedKeys].slice(0, 20),
      },
    }));
  }

  async setExpiration(id: string, expiresAt: number | null, clientId: string): Promise<Note> {
    return this.mutate(id, clientId, (note) => ({ ...note, expiresAt }));
  }

  async restoreRevision(id: string, revisionId: string, clientId: string): Promise<Note> {
    return this.mutate(id, clientId, (note) => {
      const revision = note.revisions.find((r) => r.id === revisionId);
      if (!revision) return note;
      const next = { ...note, title: revision.title, content: revision.content };
      // Restoring always starts a fresh revision so the pre-restore state stays in history.
      return { ...next, revisions: this.recordRevision(note.revisions, next, true) };
    });
  }

  async deleteNote(id: string): Promise<void> {
    const deletedAt = this.now();
    this.storage.removeItem(noteKey(id));
    this.storage.setItem(tombstoneKey(id), String(deletedAt));
    this.setOwned(this.getOwned().filter((owned) => owned !== id));
    this.broadcast({ type: 'deleted', id, deletedAt });
  }

  async listOwnedNotes(): Promise<NoteSummary[]> {
    return this.getOwned()
      .map((id) => this.read(id))
      .filter((note): note is Note => note !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((note) => ({
        id: note.id,
        title: note.title,
        updatedAt: note.updatedAt,
        preview: previewOf(note.content),
      }));
  }

  isOwner(id: string): boolean {
    return this.getOwned().includes(id);
  }

  subscribeToNoteChanges(id: string, listener: (event: NoteChangeEvent) => void): () => void {
    const set = this.listeners.get(id) ?? new Set();
    set.add(listener);
    this.listeners.set(id, set);
    return () => {
      set.delete(listener);
      if (set.size === 0) this.listeners.delete(id);
    };
  }

  /** Releases the BroadcastChannel. Mainly useful in tests. */
  dispose(): void {
    this.channel?.close();
    if (typeof window !== 'undefined') window.removeEventListener('storage', this.handleStorageEvent);
    this.listeners.clear();
  }

  private mutate(id: string, clientId: string, change: (note: Note) => Note): Note {
    const current = this.read(id);
    if (!current) throw new NoteNotFoundError(id);
    const changed = change(current);
    if (changed === current) return current;
    const next: Note = {
      ...changed,
      version: current.version + 1,
      updatedAt: Math.max(this.now(), current.updatedAt),
      updatedBy: clientId,
    };
    this.write(next);
    this.broadcast({ type: 'updated', note: next });
    return next;
  }

  private recordRevision(revisions: Revision[], note: Note, forceNew = false): Revision[] {
    const time = this.now();
    const snapshot: Revision = { id: randomId(8), title: note.title, content: note.content, savedAt: time };
    const [latest, ...rest] = revisions;
    if (!forceNew && latest && time - latest.savedAt < this.revisionWindowMs) {
      return [{ ...snapshot, id: latest.id, savedAt: latest.savedAt }, ...rest];
    }
    return [snapshot, ...revisions].slice(0, this.maxRevisions);
  }

  private read(id: string): Note | null {
    const raw = this.storage.getItem(noteKey(id));
    if (!raw) return null;
    try {
      return JSON.parse(raw) as Note;
    } catch {
      return null;
    }
  }

  /** Throws (e.g. QuotaExceededError) so the caller can surface a save error. */
  private write(note: Note): void {
    this.storage.setItem(noteKey(note.id), JSON.stringify(note));
    this.storage.removeItem(tombstoneKey(note.id));
  }

  private getOwned(): string[] {
    try {
      const parsed: unknown = JSON.parse(this.storage.getItem(OWNED_KEY) ?? '[]');
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  }

  private setOwned(ids: string[]): void {
    this.storage.setItem(OWNED_KEY, JSON.stringify([...new Set(ids)]));
  }

  private broadcast(event: NoteChangeEvent): void {
    this.channel?.postMessage(event);
  }

  private emit(event: NoteChangeEvent): void {
    const id = event.type === 'updated' ? event.note.id : event.id;
    this.listeners.get(id)?.forEach((listener) => listener(event));
  }

  private readonly handleStorageEvent = (event: StorageEvent) => {
    if (!event.key?.startsWith(PREFIX)) return;
    if (event.key.startsWith(`${PREFIX}note:`)) {
      const id = event.key.slice(`${PREFIX}note:`.length);
      if (event.newValue) this.emit({ type: 'updated', note: JSON.parse(event.newValue) as Note });
      else this.emit({ type: 'deleted', id, deletedAt: this.now() });
    }
  };
}

function definedOnly<T extends object>(patch: T): Partial<T> {
  return Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined)) as Partial<T>;
}
