import type { PasswordGate } from '../types/note';
import { randomId } from '../utils/id';

/** Builds a salted SHA-256 digest of a password. The plain password is never stored. */
export async function createPasswordGate(password: string): Promise<PasswordGate> {
  const salt = randomId(16);
  return { salt, hash: await hashPassword(salt, password) };
}

export async function verifyPassword(gate: PasswordGate, password: string): Promise<boolean> {
  return (await hashPassword(gate.salt, password)) === gate.hash;
}

export async function hashPassword(salt: string, password: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

const unlockKey = (id: string) => `papyr:unlocked:${id}`;

/** Remembers a successful unlock for this tab session, tied to the current password digest. */
export function rememberUnlock(noteId: string, digest: string): void {
  sessionStorage.setItem(unlockKey(noteId), digest);
}

export function rememberedUnlock(noteId: string): string | null {
  return sessionStorage.getItem(unlockKey(noteId));
}

export function forgetUnlock(noteId: string): void {
  sessionStorage.removeItem(unlockKey(noteId));
}
