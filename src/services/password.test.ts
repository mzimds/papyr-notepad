import { describe, expect, it } from 'vitest';
import { createPasswordGate, isUnlocked, rememberUnlock, verifyPassword } from './password';

describe('simulated password gate', () => {
  it('stores a salted digest, never the password', async () => {
    const gate = await createPasswordGate('correct horse');
    expect(JSON.stringify(gate)).not.toContain('correct horse');
    expect(await verifyPassword(gate, 'correct horse')).toBe(true);
    expect(await verifyPassword(gate, 'wrong')).toBe(false);
  });

  it('remembers unlocks per session and relocks when the password changes', async () => {
    const gate = await createPasswordGate('a');
    expect(isUnlocked('n1', gate)).toBe(false);
    rememberUnlock('n1', gate);
    expect(isUnlocked('n1', gate)).toBe(true);
    expect(isUnlocked('n1', await createPasswordGate('a'))).toBe(false);
  });
});
