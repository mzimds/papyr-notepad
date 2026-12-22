import type { BlockReason, Note, Role } from '../types/note';

export type AccessDecision = { kind: Role } | { kind: 'blocked'; reason: BlockReason };

export interface AccessContext {
  /** Whether the visitor owns the note (and is not previewing as a guest). */
  isOwner: boolean;
  /** Share key from the URL, if any. */
  key: string | null;
  /** Whether the password has been entered in this session. */
  unlocked: boolean;
  now: number;
}

/**
 * Access rules in one place. The local adapter enforces them in the browser (simulation);
 * the cloud adapter mirrors them in `database.rules.json`, where the server enforces them.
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

export function isExpired(note: Pick<Note, 'expiresAt'>, now: number): boolean {
  return note.expiresAt !== null && note.expiresAt <= now;
}
