import { describe, expect, it } from 'vitest';
import { createTestRepository } from '../test/renderApp';
import type { NoteChangeEvent } from '../types/note';

describe('LocalNoteRepository', () => {
  it('creates, reads and lists owned notes', async () => {
    const repo = createTestRepository();
    const note = await repo.createNote();
    expect(note.id).toHaveLength(10);
    expect(repo.isOwner(note.id)).toBe(true);
    expect(await repo.getNote(note.id)).toEqual({ status: 'found', note });
    await repo.updateNote(note.id, { title: 'Groceries', content: '\nMilk\nEggs' }, 'me');
    expect(await repo.listOwnedNotes()).toEqual([expect.objectContaining({ id: note.id, title: 'Groceries', preview: 'Milk' })]);
  });

  it('persists across repository instances (page reloads)', async () => {
    const note = await createTestRepository().createNote();
    await createTestRepository().updateNote(note.id, { content: 'line 1\nline 2' }, 'me');
    const lookup = await createTestRepository().getNote(note.id);
    expect(lookup.status === 'found' && lookup.note.content).toBe('line 1\nline 2');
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

  it('coalesces revisions inside the window and starts new ones after it', async () => {
    let now = 0;
    const repo = createTestRepository({ now: () => now, revisionWindowMs: 1_000 });
    const note = await repo.createNote();
    await repo.updateNote(note.id, { content: 'a' }, 'me');
    now = 500;
    await repo.updateNote(note.id, { content: 'ab' }, 'me');
    now = 2_000;
    const latest = await repo.updateNote(note.id, { content: 'abc' }, 'me');
    expect(latest.revisions.map((r) => r.content)).toEqual(['abc', 'ab']);

    const restored = await repo.restoreRevision(note.id, latest.revisions[1]!.id, 'me');
    expect(restored.content).toBe('ab');
    expect(restored.revisions.map((r) => r.content)).toEqual(['ab', 'abc', 'ab']);
  });

  it('rotating the share key revokes the old key', async () => {
    const repo = createTestRepository();
    const note = await repo.createNote();
    const rotated = await repo.rotateShareKey(note.id, 'me');
    expect(rotated.access.shareKey).not.toBe(note.access.shareKey);
    expect(rotated.access.revokedKeys).toContain(note.access.shareKey);
  });

  it('updates permissions and expiration', async () => {
    const repo = createTestRepository();
    const note = await repo.createNote();
    const viewOnly = await repo.updatePermissions(note.id, { mode: 'view' }, 'me');
    expect(viewOnly.access.mode).toBe('view');
    const expiring = await repo.setExpiration(note.id, 123, 'me');
    expect(expiring.expiresAt).toBe(123);
  });

  it('leaves a tombstone on delete', async () => {
    const repo = createTestRepository({ now: () => 42 });
    const note = await repo.createNote();
    await repo.deleteNote(note.id);
    expect(await repo.getNote(note.id)).toEqual({ status: 'deleted', deletedAt: 42 });
    expect(await repo.getNote('missing123')).toEqual({ status: 'not-found' });
    expect(repo.isOwner(note.id)).toBe(false);
    await expect(repo.updateNote(note.id, { content: 'x' }, 'me')).rejects.toThrow(/does not exist/);
  });

  it('notifies other tabs about changes', async () => {
    const tabA = createTestRepository();
    const tabB = createTestRepository();
    const note = await tabA.createNote();
    const events: NoteChangeEvent[] = [];
    tabB.subscribeToNoteChanges(note.id, (event) => events.push(event));
    await tabA.updateNote(note.id, { content: 'hello' }, 'tab-a');
    await tabA.deleteNote(note.id);
    await expect.poll(() => events.map((e) => e.type)).toEqual(['updated', 'deleted']);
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
