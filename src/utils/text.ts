/**
 * Maps a caret offset from `before` to `after` so that remote edits elsewhere in the text do
 * not move the local cursor. Uses the common prefix/suffix of both strings as the stable region.
 */
export function transformOffset(before: string, after: string, offset: number): number {
  if (before === after) return offset;
  const maxPrefix = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < maxPrefix && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  const maxSuffix = Math.min(before.length, after.length) - prefix;
  while (
    suffix < maxSuffix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix++;
  }
  if (offset <= prefix) return offset;
  if (offset >= before.length - suffix) return offset + (after.length - before.length);
  return after.length - suffix;
}

export function previewOf(content: string, max = 80): string {
  const line = content.split('\n').find((l) => l.trim().length > 0)?.trim() ?? '';
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

export function displayTitle(title: string): string {
  return title.trim() || 'Untitled';
}
