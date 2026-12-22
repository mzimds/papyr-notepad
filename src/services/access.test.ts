import { describe, expect, it } from 'vitest';
import type { Note } from '../types/note';
import { resolveAccess } from './access';

const NOW = 1_000_000;

function makeNote(overrides: Partial<Note> = {}, access: Partial<Note['access']> = {}): Note {
  return {
    id: 'note123456',
    title: '',
    content: '',
    createdAt: 0,
    updatedAt: 0,
    version: 1,
    updatedBy: 'x',
    expiresAt: null,
    revisions: [],
    ...overrides,
    access: { mode: 'edit', shareKey: 'key', revokedKeys: ['old'], password: null, ...access },
  };
}

const guest = { isOwner: false, key: 'key', unlocked: false, now: NOW };

describe('resolveAccess', () => {
  it('grants the owner full access', () => {
    expect(resolveAccess(makeNote({}, { mode: 'disabled' }), { ...guest, isOwner: true, key: null })).toEqual({ kind: 'owner' });
  });

  it('follows the link mode for guests', () => {
    expect(resolveAccess(makeNote(), guest)).toEqual({ kind: 'edit' });
    expect(resolveAccess(makeNote({}, { mode: 'view' }), guest)).toEqual({ kind: 'view' });
    expect(resolveAccess(makeNote({}, { mode: 'disabled' }), guest)).toEqual({ kind: 'blocked', reason: 'disabled' });
  });

  it('distinguishes revoked links from invalid ones', () => {
    expect(resolveAccess(makeNote(), { ...guest, key: 'old' })).toEqual({ kind: 'blocked', reason: 'revoked' });
    expect(resolveAccess(makeNote(), { ...guest, key: 'nope' })).toEqual({ kind: 'blocked', reason: 'invalid-link' });
    expect(resolveAccess(makeNote(), { ...guest, key: null })).toEqual({ kind: 'blocked', reason: 'invalid-link' });
  });

  it('asks for the password until unlocked', () => {
    const note = makeNote({}, { password: { salt: 's', hash: 'h' } });
    expect(resolveAccess(note, guest)).toEqual({ kind: 'blocked', reason: 'password' });
    expect(resolveAccess(note, { ...guest, unlocked: true })).toEqual({ kind: 'edit' });
  });

  it('blocks everyone once expired, evaluated against the current time', () => {
    const note = makeNote({ expiresAt: NOW });
    expect(resolveAccess(note, { ...guest, isOwner: true })).toEqual({ kind: 'blocked', reason: 'expired' });
    expect(resolveAccess(note, { ...guest, now: NOW - 1 })).toEqual({ kind: 'edit' });
  });
});
