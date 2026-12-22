import { describe, expect, it } from 'vitest';
import { displayTitle, mergeText, previewOf, transformOffset } from './text';

describe('transformOffset', () => {
  it('keeps the caret when text is appended after it', () => {
    expect(transformOffset('hello world', 'hello world!!', 5)).toBe(5);
  });

  it('shifts the caret when text is inserted before it', () => {
    expect(transformOffset('hello world', 'oh hello world', 8)).toBe(11);
  });

  it('shifts the caret back when text before it is removed', () => {
    expect(transformOffset('abc def ghi', 'abc ghi', 10)).toBe(6);
  });

  it('moves a caret inside a replaced region to the end of the replacement', () => {
    expect(transformOffset('abcXYZdef', 'abc12def', 4)).toBe(5);
  });

  it('is the identity for unchanged text', () => {
    expect(transformOffset('same', 'same', 2)).toBe(2);
  });
});

describe('mergeText', () => {
  const base = 'Shopping\nmilk\neggs\n';

  it('takes the only side that changed', () => {
    expect(mergeText(base, base, `${base}bread\n`)).toBe(`${base}bread\n`);
    expect(mergeText(base, `${base}bread\n`, base)).toBe(`${base}bread\n`);
  });

  it('keeps both edits when they touch different places', () => {
    const local = 'Shopping list\nmilk\neggs\n';
    const remote = 'Shopping\nmilk\neggs\nbread\n';
    expect(mergeText(base, local, remote)).toBe('Shopping list\nmilk\neggs\nbread\n');
    expect(mergeText(base, remote, local)).toBe('Shopping list\nmilk\neggs\nbread\n');
  });

  it('keeps both texts when two people type at the same spot', () => {
    expect(mergeText('ab', 'aXb', 'aYb')).toBe('aXYb');
  });

  it('does not duplicate identical edits', () => {
    expect(mergeText('ab', 'aXb', 'aXb')).toBe('aXb');
  });

  it('never drops typed text when edits overlap', () => {
    const merged = mergeText('hello world', 'hello brave world', 'hello wide world');
    expect(merged).toContain('brave');
    expect(merged).toContain('wide');
  });

  it('handles deletions on one side and insertions on the other', () => {
    expect(mergeText('one two three', 'one three', 'one two three four')).toBe('one three four');
  });
});

describe('text helpers', () => {
  it('falls back to Untitled for blank titles', () => {
    expect(displayTitle('   ')).toBe('Untitled');
    expect(displayTitle(' Plan ')).toBe('Plan');
  });

  it('previews the first non-empty line, truncated', () => {
    expect(previewOf('\n\n  First line\nsecond')).toBe('First line');
    expect(previewOf('x'.repeat(100), 10)).toBe(`${'x'.repeat(9)}…`);
  });
});
