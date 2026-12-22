import { describe, expect, it } from 'vitest';
import { createTestRepository } from '../test/renderApp';
import type { NoteChangeEvent } from '../types/note';

describe('LocalNoteRepository', () => {
  it('creates, opens and lists owned notes', async () => {
    const repo = createTestRepository();
    const note = await repo.createNote();
    expect(note.id).toHaveLength(10);
    expect(await repo.openNote(note.id, { key: null })).toEqual({ status: 'open', note, role: 'owner' });
    await repo.updateNote(note.id, { title: 'Groceries', content: '\nMilk\nEggs' }, 'me');
    expect(await repo.listOwnedNotes()).toEqual([expect.objectContaining({ id: note.id, title: 'Groceries', preview: 'Milk' })]);
  });

  it('applies access rules for guests', async () => {
    const repo = createTestRepository();
    const note = await repo.createNote();
    const key = note.access.shareKey;
    expect(await repo.openNote(note.id, { key, asGuest: true })).toMatchObject({ status: 'open', role: 'edit' });
    await repo.updatePermissions(note.id, { mode: 'view' }, 'me');
    expect(await repo.openNote(note.id, { key, asGuest: true })).toMatchObject({ status: 'open', role: 'view' });
    expect(await repo.openNote(note.id, { key: 'wrong', asGuest: true })).toMatchObject({ status: 'blocked', reason: 'invalid-link' });
  });

  it('checks passwords and remembers a successful unlock', async () => {
    const repo = createTestRepository();
    const note = await repo.createNote();
    const updated = await repo.updatePermissions(note.id, { password: 'secret' }, 'me');
    expect(JSON.stringify(updated)).not.toContain('secret"');
    const request = { key: note.access.shareKey, asGuest: true };
    expect(await repo.openNote(note.id, request)).toMatchObject({ status: 'blocked', reason: 'password', passwordRejected: false });
    expect(await repo.openNote(note.id, { ...request, password: 'nope' })).toMatchObject({ reason: 'password', passwordRejected: true });
    expect(await repo.openNote(note.id, { ...request, password: 'secret' })).toMatchObject({ status: 'open' });
    expect(await repo.openNote(note.id, request)).toMatchObject({ status: 'open' });
  });

  it('persists across repository instances (page reloads)', async () => {
    const note = await createTestRepository().createNote();
    await createTestRepository().updateNote(note.id, { content: 'line 1\nline 2' }, 'me');
    const result = await createTestRepository().openNote(note.id, { key: null });
    expect(result.status === 'open' && result.note.content).toBe('line 1\nline 2');
  });

  it('merges concurrent edits instead of overwriting them', async () => {
    const repo = createTestRepository();
    const note = await repo.createNote();
    await repo.updateNote(note.id, { content: 'one\ntwo' }, 'a');
    // Tab B appends while tab A, still based on "one\ntwo", edits the first line.
    await repo.updateNote(note.id, { content: 'one\ntwo\nthree' }, 'b', { content: 'one\ntwo' });
    const merged = await repo.updateNote(note.id, { content: 'ONE\ntwo' }, 'a', { content: 'one\ntwo' });
    expect(merged.content).toBe('ONE\ntwo\nthree');
  });

  it('bumps the version only for real changes', async () => {
    const repo = createTestRepository();
    const note = await repo.createNote();
    const updated = await repo.updateNote(note.id, { content: 'a' }, 'me');
    const unchanged = await repo.updateNote(note.id, { content: 'a' }, 'me');
    expect(updated.version).toBe(2);
    expect(unchanged.version).toBe(2);
    expect(updated.updatedBy).toBe('me');
  });

  it('coalesces revisions inside the window and restores them', async () => {
    let now = 0;
    const repo = createTestRepository({ now: () => now, revisionWindowMs: 1_000 });
    const note = await repo.createNote();
    await repo.updateNote(note.id, { content: 'a' }, 'me');
    now = 500;
    await repo.updateNote(note.id, { content: 'ab' }, 'me');
    now = 2_000;
    await repo.updateNote(note.id, { content: 'abc' }, 'me');
    const revisions = await repo.listRevisions(note.id);
    expect(revisions.map((r) => r.content)).toEqual(['abc', 'ab']);

    const restored = await repo.restoreRevision(note.id, revisions[1]!.id, 'me');
    expect(restored.content).toBe('ab');
    expect((await repo.listRevisions(note.id)).map((r) => r.content)).toEqual(['ab', 'abc', 'ab']);
  });

  it('rotating the share key revokes the old link', async () => {
    const repo = createTestRepository();
    const note = await repo.createNote();
    const rotated = await repo.rotateShareKey(note.id, 'me');
    expect(rotated.access.shareKey).not.toBe(note.access.shareKey);
    expect(await repo.openNote(note.id, { key: note.access.shareKey, asGuest: true })).toMatchObject({ reason: 'revoked' });
  });

  it('expires notes', async () => {
    const repo = createTestRepository();
    const note = await repo.createNote();
    await repo.setExpiration(note.id, Date.now() - 1, 'me');
    expect(await repo.openNote(note.id, { key: null })).toMatchObject({ status: 'blocked', reason: 'expired', isOwner: true });
  });

  it('leaves a tombstone on delete', async () => {
    const repo = createTestRepository({ now: () => 42 });
    const note = await repo.createNote();
    await repo.deleteNote(note.id);
    expect(await repo.openNote(note.id, { key: null })).toEqual({ status: 'deleted', deletedAt: 42 });
    expect(await repo.openNote('missing123', { key: null })).toEqual({ status: 'not-found' });
    await expect(repo.updateNote(note.id, { content: 'x' }, 'me')).rejects.toThrow(/does not exist/);
  });

  it('notifies other tabs about changes', async () => {
    const tabA = createTestRepository();
    const tabB = createTestRepository();
    const note = await tabA.createNote();
    const events: NoteChangeEvent['type'][] = [];
    tabB.subscribeToNoteChanges(note.id, (event) => events.push(event.type));
    await tabA.updateNote(note.id, { content: 'hello' }, 'tab-a');
    await tabA.updatePermissions(note.id, { mode: 'view' }, 'tab-a');
    await tabA.deleteNote(note.id);
    await expect.poll(() => events).toEqual(['content', 'access', 'deleted']);
  });

  it('surfaces storage failures', async () => {
    const repo = createTestRepository();
    const note = await repo.createNote();
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    try {
      await expect(repo.updateNote(note.id, { content: 'x' }, 'me')).rejects.toThrow('full');
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});
