import { describe, expect, it } from 'vitest';
import { createPasswordGate, hashPassword, rememberUnlock, rememberedUnlock, verifyPassword } from './password';

describe('password gate', () => {
  it('stores a salted digest, never the password', async () => {
    const gate = await createPasswordGate('correct horse');
    expect(JSON.stringify(gate)).not.toContain('correct horse');
    expect(gate.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await verifyPassword(gate, 'correct horse')).toBe(true);
    expect(await verifyPassword(gate, 'wrong')).toBe(false);
  });

  it('is deterministic for the same salt', async () => {
    expect(await hashPassword('salt', 'pw')).toBe(await hashPassword('salt', 'pw'));
    expect(await hashPassword('salt', 'pw')).not.toBe(await hashPassword('other', 'pw'));
  });

  it('remembers unlocks per session', () => {
    expect(rememberedUnlock('n1')).toBeNull();
    rememberUnlock('n1', 'digest');
    expect(rememberedUnlock('n1')).toBe('digest');
  });
});
