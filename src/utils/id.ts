// Unambiguous alphabet: no 0/o/1/l/i to keep links easy to read aloud and type.
const ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

export function randomId(length = 10): string {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let id = '';
  for (const byte of bytes) id += ALPHABET[byte % ALPHABET.length];
  return id;
}

const ID_PATTERN = /^[a-z0-9-]{4,64}$/;

export function isValidNoteId(id: string | undefined): id is string {
  return typeof id === 'string' && ID_PATTERN.test(id);
}
