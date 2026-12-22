import type { NoteContent, NoteContentPatch } from '../types/note';
import { mergeText } from '../utils/text';

/**
 * Applies a patch on top of the current stored content. When the editor tells us which text
 * its edit started from (`base`), edits made by others in the meantime are merged.
 */
export function applyPatch(current: NoteContent, patch: NoteContentPatch, base?: NoteContentPatch): NoteContent {
  return {
    title: mergeField(current.title, patch.title, base?.title),
    content: mergeField(current.content, patch.content, base?.content),
  };
}

function mergeField(current: string, next: string | undefined, base: string | undefined): string {
  if (next === undefined) return current;
  if (base === undefined) return next;
  return mergeText(base, next, current);
}
