import type { PasswordGate } from '../types/note';
import { randomId } from '../utils/id';

/**
 * Simulated password gate. The digest lives in localStorage next to the note, so this only
 * demonstrates the flow. Never use a real password here.
 */
export async function createPasswordGate(password: string): Promise<PasswordGate> {
  const salt = randomId(16);
  return { salt, hash: await digest(salt, password) };
}

export async function verifyPassword(gate: PasswordGate, password: string): Promise<boolean> {
  return (await digest(gate.salt, password)) === gate.hash;
}

async function digest(salt: string, password: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const buffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, '0')).join('');
}

const unlockKey = (id: string) => `papyr:unlocked:${id}`;

/** Remembers a successful unlock for this tab session, tied to the current password digest. */
export function rememberUnlock(noteId: string, gate: PasswordGate): void {
  sessionStorage.setItem(unlockKey(noteId), gate.hash);
}

export function isUnlocked(noteId: string, gate: PasswordGate | null): boolean {
  return gate !== null && sessionStorage.getItem(unlockKey(noteId)) === gate.hash;
}
