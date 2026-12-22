import type { Note } from '../types/note';

export function notePath(id: string): string {
  return `/n/${id}`;
}

/** The link the owner shares. The `k` parameter carries the (simulated) share key. */
export function shareUrl(note: Pick<Note, 'id' | 'access'>, origin = window.location.origin): string {
  return `${origin}${notePath(note.id)}?k=${encodeURIComponent(note.access.shareKey)}`;
}

/** Opens the share link while ignoring this browser's ownership, to preview the guest experience. */
export function guestPreviewUrl(note: Pick<Note, 'id' | 'access'>, origin = window.location.origin): string {
  return `${shareUrl(note, origin)}&as=guest`;
}
