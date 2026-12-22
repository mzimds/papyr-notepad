import { describe, expect, it } from 'vitest';
import { isValidNoteId, randomId } from './id';

describe('randomId', () => {
  it('generates unambiguous ids of the requested length', () => {
    const id = randomId(12);
    expect(id).toHaveLength(12);
    expect(id).toMatch(/^[a-hjkmnp-z2-9]+$/);
  });

  it('does not repeat in practice', () => {
    const ids = new Set(Array.from({ length: 2_000 }, () => randomId()));
    expect(ids.size).toBe(2_000);
  });

  it('validates note ids from URLs', () => {
    expect(isValidNoteId('abc234defg')).toBe(true);
    expect(isValidNoteId(undefined)).toBe(false);
    expect(isValidNoteId('../etc')).toBe(false);
    expect(isValidNoteId('a')).toBe(false);
  });
});
