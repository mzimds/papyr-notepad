import { initializeApp, type FirebaseApp, type FirebaseOptions } from 'firebase/app';
import { getAuth, onAuthStateChanged, signInAnonymously, type Auth } from 'firebase/auth';
import {
  get,
  getDatabase,
  limitToLast,
  onDisconnect,
  onValue,
  query,
  ref,
  remove,
  runTransaction,
  set,
  update,
  type Database,
} from 'firebase/database';
import { resolveAccess } from '../services/access';
import { NoteNotFoundError, type NoteRepository } from '../services/noteRepository';
import { forgetUnlock, hashPassword, rememberUnlock, rememberedUnlock } from '../services/password';
import type {
  AccessMode,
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

/** Server data layout. Rules for each path live in `database.rules.json`. */
interface PublicRecord {
  owner: string;
  mode: AccessMode;
  createdAt: number;
  expiresAt?: number;
  passwordSalt?: string;
}
interface SecretRecord {
  shareKey: string;
  passwordHash?: string;
}
interface DocRecord {
  title: string;
  content: string;
  updatedAt: number;
  updatedBy: string;
  version: number;
}
interface PresenceRecord {
  name: string;
  color: string;
  typingAt: number;
  lastSeen: number;
}

const OWNED_KEY = 'papyr:cloud-owned';
const REVISION_INTERVAL_MS = 60_000;
const MAX_REVISIONS = 25;

const paths = {
  public: (id: string) => `public/${id}`,
  secrets: (id: string) => `secrets/${id}`,
  doc: (id: string) => `docs/${id}`,
  member: (id: string, uid: string) => `members/${id}/${uid}`,
  members: (id: string) => `members/${id}`,
  presence: (id: string) => `presence/${id}`,
  revisions: (id: string) => `revisions/${id}`,
  tombstone: (id: string) => `tombstones/${id}`,
};

export function isPermissionError(error: unknown): boolean {
  return /permission/i.test(String((error as { code?: string; message?: string })?.code ?? (error as Error)?.message ?? error));
}

/** Combines the stored records into the app's `Note` shape. */
export function toNote(id: string, pub: PublicRecord, doc: DocRecord | null, secret: SecretRecord | null): Note {
  return {
    id,
    title: doc?.title ?? '',
    content: doc?.content ?? '',
    createdAt: pub.createdAt,
    updatedAt: doc?.updatedAt ?? pub.createdAt,
    version: doc?.version ?? 0,
    updatedBy: doc?.updatedBy ?? '',
    expiresAt: pub.expiresAt ?? null,
    access: {
      mode: pub.mode,
      shareKey: secret?.shareKey ?? '',
      revokedKeys: [],
      password: pub.passwordSalt ? { salt: pub.passwordSalt, hash: secret?.passwordHash ?? '' } : null,
    },
  };
}

/**
 * Firebase Realtime Database adapter (free Spark plan). Every visitor signs in anonymously;
 * the browser that creates a note becomes its owner. Guests prove they hold the share link
 * (and password) by registering as a member, which the security rules validate.
 */
export class FirebaseNoteRepository implements NoteRepository {
  readonly mode = 'cloud' as const;
  private readonly app: FirebaseApp;
  private readonly auth: Auth;
  private readonly db: Database;
  private readonly ready: Promise<string>;
  /** Last known metadata per open note, so content events can be turned into full notes. */
  private readonly cache = new Map<string, Note>();
  private readonly lastRevisionAt = new Map<string, number>();

  constructor(config: FirebaseOptions) {
    this.app = initializeApp(config);
    this.auth = getAuth(this.app);
    this.db = getDatabase(this.app);
    this.ready = new Promise<string>((resolve, reject) => {
      const stop = onAuthStateChanged(
        this.auth,
        (user) => {
          if (user) {
            stop();
            resolve(user.uid);
          } else {
            signInAnonymously(this.auth).catch(reject);
          }
        },
        reject,
      );
    });
  }

  async createNote(): Promise<Note> {
    const uid = await this.ready;
    const id = randomId();
    const now = Date.now();
    const pub: PublicRecord = { owner: uid, mode: 'edit', createdAt: now };
    const secret: SecretRecord = { shareKey: randomId(12) };
    const doc: DocRecord = { title: '', content: '', updatedAt: now, updatedBy: uid, version: 1 };
    await update(ref(this.db), {
      [paths.public(id)]: pub,
      [paths.secrets(id)]: secret,
      [paths.doc(id)]: doc,
    });
    const note = toNote(id, pub, doc, secret);
    this.cache.set(id, note);
    this.remember(note);
    return note;
  }

  async openNote(id: string, request: OpenRequest): Promise<OpenResult> {
    try {
      return await this.open(id, request);
    } catch (error) {
      console.error('Papyr: failed to open note', error);
      return { status: 'error' };
    }
  }

  private async open(id: string, request: OpenRequest): Promise<OpenResult> {
    const uid = await this.ready;
    const pub = (await get(ref(this.db, paths.public(id)))).val() as PublicRecord | null;
    if (!pub) {
      const deletedAt = (await get(ref(this.db, paths.tombstone(id)))).val() as number | null;
      if (!deletedAt) this.forget(id);
      return deletedAt ? { status: 'deleted', deletedAt } : { status: 'not-found' };
    }
    const now = Date.now();
    const expired = pub.expiresAt !== undefined && pub.expiresAt <= now;
    const expiresAt = pub.expiresAt ?? null;

    if (pub.owner === uid) {
      const [docSnap, secretSnap] = await Promise.all([get(ref(this.db, paths.doc(id))), get(ref(this.db, paths.secrets(id)))]);
      const note = toNote(id, pub, docSnap.val() as DocRecord | null, secretSnap.val() as SecretRecord | null);
      this.cache.set(id, note);
      if (!request.asGuest) {
        if (expired) return { status: 'blocked', reason: 'expired', expiresAt, isOwner: true };
        return { status: 'open', note, role: 'owner' };
      }
      // Preview as guest: the owner can read everything, so apply the same rules in the UI.
      let passwordRejected = false;
      if (note.access.password && request.password !== undefined) {
        const digest = await hashPassword(note.access.password.salt, request.password);
        if (digest === note.access.password.hash) rememberUnlock(id, digest);
        else passwordRejected = true;
      }
      const decision = resolveAccess(note, {
        isOwner: false,
        key: request.key,
        unlocked: note.access.password !== null && rememberedUnlock(id) === note.access.password.hash,
        now,
      });
      return decision.kind === 'blocked'
        ? { status: 'blocked', reason: decision.reason, expiresAt, isOwner: false, passwordRejected }
        : { status: 'open', note, role: decision.kind };
    }

    const blocked = (reason: 'expired' | 'disabled' | 'invalid-link' | 'password', passwordRejected = false): OpenResult => ({
      status: 'blocked',
      reason,
      expiresAt,
      isOwner: false,
      passwordRejected,
    });
    if (expired) return blocked('expired');
    if (pub.mode === 'disabled') return blocked('disabled');
    if (!request.key) return blocked('invalid-link');

    let digest: string | null = null;
    if (pub.passwordSalt) {
      if (request.password !== undefined) digest = await hashPassword(pub.passwordSalt, request.password);
      else digest = rememberedUnlock(id);
      if (!digest) return blocked('password');
    }

    try {
      await set(ref(this.db, paths.member(id, uid)), digest ? { key: request.key, pw: digest } : { key: request.key });
    } catch (error) {
      if (isPermissionError(error)) return blocked('invalid-link');
      throw error;
    }

    let doc: DocRecord | null;
    try {
      doc = (await get(ref(this.db, paths.doc(id)))).val() as DocRecord | null;
    } catch (error) {
      if (!isPermissionError(error)) throw error;
      forgetUnlock(id);
      return pub.passwordSalt ? blocked('password', request.password !== undefined) : blocked('invalid-link');
    }
    if (digest) rememberUnlock(id, digest);
    const note = toNote(id, pub, doc, null);
    this.cache.set(id, note);
    return { status: 'open', note, role: pub.mode === 'view' ? 'view' : 'edit' };
  }

  async updateNote(id: string, patch: NoteContentPatch, clientId: string, base?: NoteContentPatch): Promise<Note> {
    const result = await runTransaction(
      ref(this.db, paths.doc(id)),
      (current: DocRecord | null) => {
        const stored = current ?? { title: '', content: '', updatedAt: 0, updatedBy: '', version: 0 };
        const next = applyPatch(stored, patch, base);
        if (current && next.title === stored.title && next.content === stored.content) return undefined;
        return { ...next, updatedAt: Date.now(), updatedBy: clientId, version: (stored.version ?? 0) + 1 };
      },
      { applyLocally: false },
    );
    const doc = result.snapshot.val() as DocRecord | null;
    const cached = this.cache.get(id);
    if (!doc || !cached) throw new NoteNotFoundError(id);
    const note: Note = { ...cached, ...doc };
    this.cache.set(id, note);
    if (result.committed) {
      this.remember(note);
      void this.maybeRecordRevision(note);
    }
    return note;
  }

  async updatePermissions(id: string, patch: AccessPatch): Promise<Note> {
    const changes: Record<string, unknown> = {};
    if (patch.mode) changes[`${paths.public(id)}/mode`] = patch.mode;
    if (patch.password === null) {
      changes[`${paths.public(id)}/passwordSalt`] = null;
      changes[`${paths.secrets(id)}/passwordHash`] = null;
    } else if (patch.password !== undefined) {
      const salt = randomId(16);
      changes[`${paths.public(id)}/passwordSalt`] = salt;
      changes[`${paths.secrets(id)}/passwordHash`] = await hashPassword(salt, patch.password);
    }
    await update(ref(this.db), changes);
    return this.reloadOwned(id);
  }

  async rotateShareKey(id: string): Promise<Note> {
    await set(ref(this.db, `${paths.secrets(id)}/shareKey`), randomId(12));
    return this.reloadOwned(id);
  }

  async setExpiration(id: string, expiresAt: number | null): Promise<Note> {
    await set(ref(this.db, `${paths.public(id)}/expiresAt`), expiresAt);
    return this.reloadOwned(id);
  }

  async listRevisions(id: string): Promise<Revision[]> {
    const snap = await get(query(ref(this.db, paths.revisions(id)), limitToLast(MAX_REVISIONS)));
    const revisions: Revision[] = [];
    snap.forEach((child) => {
      const value = child.val() as Omit<Revision, 'id'>;
      revisions.push({ id: child.key ?? '', ...value });
    });
    return revisions.sort((a, b) => b.savedAt - a.savedAt);
  }

  async restoreRevision(id: string, revisionId: string, clientId: string): Promise<Note> {
    const revision = (await get(ref(this.db, `${paths.revisions(id)}/${revisionId}`))).val() as Omit<Revision, 'id'> | null;
    if (!revision) throw new Error('Revision not found');
    this.lastRevisionAt.delete(id);
    return this.updateNote(id, { title: revision.title, content: revision.content }, clientId);
  }

  async deleteNote(id: string): Promise<void> {
    await update(ref(this.db), {
      [paths.public(id)]: null,
      [paths.secrets(id)]: null,
      [paths.doc(id)]: null,
      [paths.members(id)]: null,
      [paths.presence(id)]: null,
      [paths.revisions(id)]: null,
      [paths.tombstone(id)]: Date.now(),
    });
    this.cache.delete(id);
    this.forget(id);
  }

  async listOwnedNotes(): Promise<NoteSummary[]> {
    return Object.values(this.readOwned()).sort((a, b) => b.updatedAt - a.updatedAt);
  }

  subscribeToNoteChanges(id: string, listener: (event: NoteChangeEvent) => void): () => void {
    let active = true;
    let firstPublic = true;
    const stopDoc = onValue(
      ref(this.db, paths.doc(id)),
      (snap) => {
        const doc = snap.val() as DocRecord | null;
        const cached = this.cache.get(id);
        if (!doc || !cached) return;
        const note: Note = { ...cached, ...doc };
        this.cache.set(id, note);
        listener({ type: 'content', note });
      },
      // Fired when the server stops allowing reads (link reset, access disabled, deleted).
      () => active && listener({ type: 'access' }),
    );
    const stopPublic = onValue(
      ref(this.db, paths.public(id)),
      async (snap) => {
        if (firstPublic) {
          firstPublic = false;
          return;
        }
        if (snap.exists()) {
          listener({ type: 'access' });
          return;
        }
        const deletedAt = (await get(ref(this.db, paths.tombstone(id)))).val() as number | null;
        if (active) listener(deletedAt ? { type: 'deleted', deletedAt } : { type: 'access' });
      },
      () => undefined,
    );
    return () => {
      active = false;
      stopDoc();
      stopPublic();
    };
  }

  joinPresence(id: string, self: Participant, onPeers: (peers: Participant[]) => void): PresenceHandle {
    let stopped = false;
    let stopListening: (() => void) | null = null;
    let myKey = '';
    const record = (p: Participant): PresenceRecord => ({ name: p.name, color: p.color, typingAt: p.typingAt, lastSeen: Date.now() });

    void this.ready.then(async (uid) => {
      if (stopped) return;
      myKey = `${uid}_${self.id}`;
      const mine = ref(this.db, `${paths.presence(id)}/${myKey}`);
      try {
        await onDisconnect(mine).remove();
        await set(mine, record(self));
      } catch {
        return; // No access (yet): presence is optional.
      }
      if (stopped) {
        void remove(mine);
        return;
      }
      stopListening = onValue(
        ref(this.db, paths.presence(id)),
        (snap) => {
          const peers: Participant[] = [];
          snap.forEach((child) => {
            if (child.key === myKey) return;
            const value = child.val() as PresenceRecord;
            peers.push({ id: child.key ?? '', ...value });
          });
          onPeers(peers);
        },
        () => onPeers([]),
      );
    });

    return {
      update: (next) => {
        if (myKey && !stopped) void set(ref(this.db, `${paths.presence(id)}/${myKey}`), record(next)).catch(() => undefined);
      },
      leave: () => {
        stopped = true;
        stopListening?.();
        if (myKey) void remove(ref(this.db, `${paths.presence(id)}/${myKey}`)).catch(() => undefined);
      },
    };
  }

  private async maybeRecordRevision(note: Note): Promise<void> {
    const last = this.lastRevisionAt.get(note.id) ?? 0;
    if (Date.now() - last < REVISION_INTERVAL_MS) return;
    this.lastRevisionAt.set(note.id, Date.now());
    const key = `${Date.now().toString(36)}${randomId(4)}`;
    await set(ref(this.db, `${paths.revisions(note.id)}/${key}`), {
      title: note.title,
      content: note.content,
      savedAt: Date.now(),
    }).catch(() => undefined);
  }

  private async reloadOwned(id: string): Promise<Note> {
    const result = await this.open(id, { key: null });
    if (result.status === 'open') return result.note;
    if (result.status === 'blocked' && result.isOwner) {
      const cached = this.cache.get(id);
      if (cached) return cached;
    }
    throw new NoteNotFoundError(id);
  }

  private readOwned(): Record<string, NoteSummary> {
    try {
      const parsed: unknown = JSON.parse(localStorage.getItem(OWNED_KEY) ?? '{}');
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, NoteSummary>) : {};
    } catch {
      return {};
    }
  }

  /** Keeps a small local index of notes this browser owns, for the "Recent" list. */
  private remember(note: Note): void {
    const owned = this.readOwned();
    const isMine = note.access.shareKey !== '';
    if (!isMine) return;
    owned[note.id] = { id: note.id, title: note.title, updatedAt: note.updatedAt, preview: previewOf(note.content) };
    localStorage.setItem(OWNED_KEY, JSON.stringify(owned));
  }

  private forget(id: string): void {
    const owned = this.readOwned();
    if (!(id in owned)) return;
    delete owned[id];
    localStorage.setItem(OWNED_KEY, JSON.stringify(owned));
  }
}
