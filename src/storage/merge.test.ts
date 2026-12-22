import { describe, expect, it } from 'vitest';
import { applyPatch } from './merge';

describe('applyPatch', () => {
  const current = { title: 'Plan', content: 'a\nb\nc' };

  it('overwrites when no base is given', () => {
    expect(applyPatch(current, { content: 'x' })).toEqual({ title: 'Plan', content: 'x' });
  });

  it('merges with changes made by others since the base', () => {
    // Someone else appended "c"; we edited the first line starting from "a\nb".
    expect(applyPatch(current, { content: 'A\nb' }, { content: 'a\nb' })).toEqual({ title: 'Plan', content: 'A\nb\nc' });
  });

  it('leaves untouched fields alone', () => {
    expect(applyPatch(current, { title: 'Plan B' }, { title: 'Plan' })).toEqual({ title: 'Plan B', content: 'a\nb\nc' });
  });
});
