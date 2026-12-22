import type { Note } from '../types/note';

export type BlockReason = 'expired' | 'disabled' | 'revoked' | 'invalid-link' | 'password';

export type AccessDecision =
  | { kind: 'owner' }
  | { kind: 'edit' }
  | { kind: 'view' }
  | { kind: 'blocked'; reason: BlockReason };

export interface AccessContext {
  /** Whether this browser created the note (and the user is not previewing as a guest). */
  isOwner: boolean;
  /** Share key from the URL, if any. */
  key: string | null;
  /** Whether the simulated password has been entered in this session. */
  unlocked: boolean;
  now: number;
}

/**
 * Simulated access control. This runs entirely in the browser that already holds the note, so
 * it demonstrates the intended UX but cannot protect content from anyone with device access.
 */
export function resolveAccess(note: Note, ctx: AccessContext): AccessDecision {
  if (isExpired(note, ctx.now)) return { kind: 'blocked', reason: 'expired' };
  if (ctx.isOwner) return { kind: 'owner' };
  if (ctx.key !== note.access.shareKey) {
    const revoked = ctx.key !== null && note.access.revokedKeys.includes(ctx.key);
    return { kind: 'blocked', reason: revoked ? 'revoked' : 'invalid-link' };
  }
  if (note.access.mode === 'disabled') return { kind: 'blocked', reason: 'disabled' };
  if (note.access.password && !ctx.unlocked) return { kind: 'blocked', reason: 'password' };
  return { kind: note.access.mode };
}

export function isExpired(note: Note, now: number): boolean {
  return note.expiresAt !== null && note.expiresAt <= now;
}
