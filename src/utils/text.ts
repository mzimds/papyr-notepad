interface Region {
  start: number;
  end: number;
  text: string;
}

/** The single region of `before` that was replaced to produce `after` (common prefix/suffix). */
function changedRegion(before: string, after: string): Region {
  const max = Math.min(before.length, after.length);
  let prefix = 0;
  while (prefix < max && before[prefix] === after[prefix]) prefix++;
  let suffix = 0;
  while (suffix < max - prefix && before[before.length - 1 - suffix] === after[after.length - 1 - suffix]) suffix++;
  return { start: prefix, end: before.length - suffix, text: after.slice(prefix, after.length - suffix) };
}

/**
 * Maps a caret offset from `before` to `after` so that edits elsewhere in the text do not move
 * the local cursor.
 */
export function transformOffset(before: string, after: string, offset: number): number {
  if (before === after) return offset;
  const region = changedRegion(before, after);
  if (offset <= region.start) return offset;
  if (offset >= region.end) return offset + (after.length - before.length);
  return region.start + region.text.length;
}

/**
 * Three-way merge of two edits made from the same `base`. Each side is treated as one
 * contiguous change. Non-overlapping changes are both kept. When they overlap, the remote
 * version of the overlapping area is kept and the local text is added after it (unless one
 * already contains the other), so no typed text is silently dropped.
 */
export function mergeText(base: string, local: string, remote: string): string {
  if (local === remote || remote === base) return local;
  if (local === base) return remote;
  const l = changedRegion(base, local);
  const r = changedRegion(base, remote);
  if (l.end <= r.start) {
    return base.slice(0, l.start) + l.text + base.slice(l.end, r.start) + r.text + base.slice(r.end);
  }
  if (r.end <= l.start) {
    return base.slice(0, r.start) + r.text + base.slice(r.end, l.start) + l.text + base.slice(l.end);
  }
  const start = Math.min(l.start, r.start);
  const end = Math.max(l.end, r.end);
  const remoteArea = base.slice(start, r.start) + r.text + base.slice(r.end, end);
  const localArea = base.slice(start, l.start) + l.text + base.slice(l.end, end);
  let merged: string;
  if (remoteArea.includes(localArea)) merged = remoteArea;
  else if (localArea.includes(remoteArea)) merged = localArea;
  else merged = remoteArea + localArea.slice(commonPrefixLength(remoteArea, localArea));
  return base.slice(0, start) + merged + base.slice(end);
}

function commonPrefixLength(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

export function previewOf(content: string, max = 80): string {
  const line = content.split('\n').find((l) => l.trim().length > 0)?.trim() ?? '';
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

export function displayTitle(title: string): string {
  return title.trim() || 'Untitled';
}
