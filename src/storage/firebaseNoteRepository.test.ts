import { describe, expect, it } from 'vitest';
import { isPermissionError, toNote } from './firebaseNoteRepository';

describe('firebase mapping', () => {
  const pub = { owner: 'u1', mode: 'view' as const, createdAt: 10, expiresAt: 99, passwordSalt: 'salt' };

  it('builds a full note for the owner', () => {
    const note = toNote('abc', pub, { title: 'T', content: 'C', updatedAt: 20, updatedBy: 'x', version: 3 }, { shareKey: 'k', passwordHash: 'h' });
    expect(note).toMatchObject({
      id: 'abc',
      title: 'T',
      content: 'C',
      updatedAt: 20,
      version: 3,
      expiresAt: 99,
      access: { mode: 'view', shareKey: 'k', password: { salt: 'salt', hash: 'h' } },
    });
  });

  it('hides secrets from guests', () => {
    const note = toNote('abc', { owner: 'u1', mode: 'edit', createdAt: 10 }, null, null);
    expect(note.access.shareKey).toBe('');
    expect(note.access.password).toBeNull();
    expect(note.expiresAt).toBeNull();
    expect(note.content).toBe('');
  });

  it('recognises permission errors', () => {
    expect(isPermissionError({ code: 'PERMISSION_DENIED' })).toBe(true);
    expect(isPermissionError(new Error('permission_denied at /docs/x'))).toBe(true);
    expect(isPermissionError(new Error('network'))).toBe(false);
  });
});
