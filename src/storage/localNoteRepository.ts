import { resolveAccess } from '../services/access';
import { NoteNotFoundError, type NoteRepository } from '../services/noteRepository';
import { createPasswordGate, rememberUnlock, rememberedUnlock, verifyPassword } from '../services/password';
import { PresenceChannel } from '../services/presence';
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
import { randomId } from '../utils/id';
import { previewOf } from '../utils/text';
import { applyPatch } from './merge';

const PREFIX = 'papyr:';
const noteKey = (id: string) => `${PREFIX}note:${id}`;
const revisionsKey = (id: string) => `${PREFIX}revisions:${id}`;
const tombstoneKey = (id: string) => `${PREFIX}deleted:${id}`;
const OWNED_KEY = `${PREFIX}owned`;
const CHANNEL_NAME = 'papyr:notes';

type LocalEvent = { id: string; event: NoteChangeEvent };

export interface LocalRepositoryOptions {
  storage?: Storage;
  /** Edits within this window are merged into the newest revision. */
  revisionWindowMs?: number;
  maxRevisions?: number;
  now?: () => number;
}

/**
 * localStorage-backed repository (single browser). Access rules are applied in the browser, so
 * they are a simulation here. Writes are synchronous under the hood, which lets the editor
 * flush reliably on `pagehide`. Other tabs are notified through BroadcastChannel.
 */
export class LocalNoteRepository implements NoteRepository {
  readonly mode = 'local' as const;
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
      this.channel.onmessage = (message: MessageEvent<LocalEvent>) => this.emit(message.data);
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
    };
    this.write(note);
    this.setOwned([id, ...this.getOwned()]);
    return note;
  }

  async openNote(id: string, request: OpenRequest): Promise<OpenResult> {
    const note = this.read(id);
    if (!note) {
      const deletedAt = Number(this.storage.getItem(tombstoneKey(id)));
      return deletedAt ? { status: 'deleted', deletedAt } : { status: 'not-found' };
    }
    const owns = this.getOwned().includes(id);
    const gate = note.access.password;
    let passwordRejected = false;
    if (gate && request.password !== undefined) {
      if (await verifyPassword(gate, request.password)) rememberUnlock(id, gate.hash);
      else passwordRejected = true;
    }
    const decision = resolveAccess(note, {
      isOwner: owns && !request.asGuest,
      key: request.key,
      unlocked: gate !== null && rememberedUnlock(id) === gate.hash,
      now: this.now(),
    });
    if (decision.kind === 'blocked') {
      return { status: 'blocked', reason: decision.reason, expiresAt: note.expiresAt, isOwner: owns && !request.asGuest, passwordRejected };
    }
    return { status: 'open', note, role: decision.kind };
  }

  async updateNote(id: string, patch: NoteContentPatch, clientId: string, base?: NoteContentPatch): Promise<Note> {
    const note = this.mutate(id, clientId, 'content', (current) => ({ ...current, ...applyPatch(current, patch, base) }));
    this.recordRevision(note);
    return note;
  }

  async updatePermissions(id: string, patch: AccessPatch, clientId: string): Promise<Note> {
    const gate =
      patch.password === undefined ? undefined : patch.password === null ? null : await createPasswordGate(patch.password);
    return this.mutate(id, clientId, 'access', (note) => ({
      ...note,
      access: {
        ...note.access,
        ...(patch.mode ? { mode: patch.mode } : {}),
        ...(gate !== undefined ? { password: gate } : {}),
      },
    }));
  }

  async rotateShareKey(id: string, clientId: string): Promise<Note> {
    return this.mutate(id, clientId, 'access', (note) => ({
      ...note,
      access: {
        ...note.access,
        shareKey: randomId(12),
        revokedKeys: [note.access.shareKey, ...note.access.revokedKeys].slice(0, 20),
      },
    }));
  }

  async setExpiration(id: string, expiresAt: number | null, clientId: string): Promise<Note> {
    return this.mutate(id, clientId, 'access', (note) => ({ ...note, expiresAt }));
  }

  async listRevisions(id: string): Promise<Revision[]> {
    return this.readRevisions(id);
  }

  async restoreRevision(id: string, revisionId: string, clientId: string): Promise<Note> {
    const revision = this.readRevisions(id).find((r) => r.id === revisionId);
    if (!revision) throw new Error('Revision not found');
    const note = this.mutate(id, clientId, 'content', (current) => ({ ...current, title: revision.title, content: revision.content }));
    // Restoring always starts a fresh revision so the pre-restore state stays in history.
    this.recordRevision(note, true);
    return note;
  }

  async deleteNote(id: string): Promise<void> {
    const deletedAt = this.now();
    this.storage.removeItem(noteKey(id));
    this.storage.removeItem(revisionsKey(id));
    this.storage.setItem(tombstoneKey(id), String(deletedAt));
    this.setOwned(this.getOwned().filter((owned) => owned !== id));
    this.broadcast({ id, event: { type: 'deleted', deletedAt } });
  }

  async listOwnedNotes(): Promise<NoteSummary[]> {
    return this.getOwned()
      .map((id) => this.read(id))
      .filter((note): note is Note => note !== null)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .map((note) => ({ id: note.id, title: note.title, updatedAt: note.updatedAt, preview: previewOf(note.content) }));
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

  joinPresence(id: string, self: Participant, onPeers: (peers: Participant[]) => void): PresenceHandle {
    const channel = new PresenceChannel(id, self, onPeers);
    channel.start();
    return { update: (next) => channel.update(next), leave: () => channel.stop() };
  }

  /** Releases the BroadcastChannel. Mainly useful in tests. */
  dispose(): void {
    this.channel?.close();
    this.listeners.clear();
  }

  private mutate(id: string, clientId: string, kind: 'content' | 'access', change: (note: Note) => Note): Note {
    const current = this.read(id);
    if (!current) throw new NoteNotFoundError(id);
    const changed = change(current);
    if (JSON.stringify(changed) === JSON.stringify(current)) return current;
    const next: Note = {
      ...changed,
      version: current.version + 1,
      updatedAt: Math.max(this.now(), current.updatedAt),
      updatedBy: clientId,
    };
    this.write(next);
    this.broadcast({ id, event: kind === 'content' ? { type: 'content', note: next } : { type: 'access' } });
    return next;
  }

  private recordRevision(note: Note, forceNew = false): void {
    const revisions = this.readRevisions(note.id);
    const time = this.now();
    const [latest, ...rest] = revisions;
    if (latest && latest.title === note.title && latest.content === note.content) return;
    const snapshot: Revision = { id: randomId(8), title: note.title, content: note.content, savedAt: time };
    const next =
      !forceNew && latest && time - latest.savedAt < this.revisionWindowMs
        ? [{ ...snapshot, id: latest.id, savedAt: latest.savedAt }, ...rest]
        : [snapshot, ...revisions].slice(0, this.maxRevisions);
    this.storage.setItem(revisionsKey(note.id), JSON.stringify(next));
  }

  private readRevisions(id: string): Revision[] {
    try {
      const parsed: unknown = JSON.parse(this.storage.getItem(revisionsKey(id)) ?? '[]');
      return Array.isArray(parsed) ? (parsed as Revision[]) : [];
    } catch {
      return [];
    }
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

  private broadcast(message: LocalEvent): void {
    this.channel?.postMessage(message);
  }

  private emit({ id, event }: LocalEvent): void {
    this.listeners.get(id)?.forEach((listener) => listener(event));
  }
}
