import { readFileSync } from 'node:fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';

const ID = 'note123456';
const KEY = 'sharekey1234';
const HASH = 'a'.repeat(64);
let env: RulesTestEnvironment;

const db = (uid?: string) => (uid ? env.authenticatedContext(uid).database() : env.unauthenticatedContext().database());

function createPayload(owner: string, extra: Record<string, unknown> = {}) {
  return {
    [`public/${ID}`]: { owner, mode: 'edit', createdAt: 1, ...extra },
    [`secrets/${ID}`]: { shareKey: KEY },
    [`docs/${ID}`]: { title: '', content: 'hello', updatedAt: 1, updatedBy: owner, version: 1 },
  };
}

const doc = (content: string) => ({ title: 't', content, updatedAt: 2, updatedBy: 'x', version: 2 });

async function seedNote(publicExtra: Record<string, unknown> = {}, secretExtra: Record<string, unknown> = {}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const payload = createPayload('owner', publicExtra);
    payload[`secrets/${ID}`] = { shareKey: KEY, ...secretExtra };
    await ctx.database().ref().update(payload);
  });
}

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-papyr',
    database: { rules: readFileSync('database.rules.json', 'utf8'), host: '127.0.0.1', port: 9000 },
  });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearDatabase();
});

describe('creating notes', () => {
  it('lets a signed-in visitor create a note they own', async () => {
    await assertSucceeds(db('owner').ref().update(createPayload('owner')));
  });

  it('rejects anonymous-less writes and notes owned by someone else', async () => {
    await assertFails(db().ref().update(createPayload('owner')));
    await assertFails(db('mallory').ref().update(createPayload('owner')));
  });

  it('does not let anyone take over an existing note', async () => {
    await seedNote();
    await assertFails(db('mallory').ref().update(createPayload('mallory')));
    await assertFails(db('mallory').ref(`public/${ID}/owner`).set('mallory'));
  });
});

describe('owner', () => {
  beforeEach(() => seedNote());

  it('reads and edits everything about the note', async () => {
    await assertSucceeds(db('owner').ref(`docs/${ID}`).get());
    await assertSucceeds(db('owner').ref(`secrets/${ID}`).get());
    await assertSucceeds(db('owner').ref(`docs/${ID}`).set(doc('new')));
    await assertSucceeds(db('owner').ref(`public/${ID}/mode`).set('view'));
    await assertSucceeds(db('owner').ref(`secrets/${ID}/shareKey`).set('newsharekey1'));
  });

  it('deletes the note and leaves a tombstone', async () => {
    await assertSucceeds(
      db('owner').ref().update({
        [`public/${ID}`]: null,
        [`secrets/${ID}`]: null,
        [`docs/${ID}`]: null,
        [`members/${ID}`]: null,
        [`presence/${ID}`]: null,
        [`revisions/${ID}`]: null,
        [`tombstones/${ID}`]: 5,
      }),
    );
  });
});

describe('guests', () => {
  it('see only public metadata until they join with the right key', async () => {
    await seedNote();
    await assertSucceeds(db('guest').ref(`public/${ID}`).get());
    await assertFails(db('guest').ref(`docs/${ID}`).get());
    await assertFails(db('guest').ref(`secrets/${ID}`).get());
    await assertFails(db('guest').ref(`members/${ID}/guest`).set({ key: 'wrongkey1234' }));
    await assertSucceeds(db('guest').ref(`members/${ID}/guest`).set({ key: KEY }));
    await assertSucceeds(db('guest').ref(`docs/${ID}`).get());
    await assertSucceeds(db('guest').ref(`docs/${ID}`).set(doc('guest edit')));
  });

  it('cannot change settings, delete the note or register others', async () => {
    await seedNote();
    await assertSucceeds(db('guest').ref(`members/${ID}/guest`).set({ key: KEY }));
    await assertFails(db('guest').ref(`public/${ID}/mode`).set('edit'));
    await assertFails(db('guest').ref(`docs/${ID}`).remove());
    await assertFails(db('guest').ref(`tombstones/${ID}`).set(1));
    await assertFails(db('guest').ref(`members/${ID}/other`).set({ key: KEY }));
  });

  it('can read but not write in view mode', async () => {
    await seedNote({ mode: 'view' });
    await assertSucceeds(db('guest').ref(`members/${ID}/guest`).set({ key: KEY }));
    await assertSucceeds(db('guest').ref(`docs/${ID}`).get());
    await assertFails(db('guest').ref(`docs/${ID}`).set(doc('nope')));
  });

  it('lose access when the link is disabled, reset or expired', async () => {
    await seedNote();
    await assertSucceeds(db('guest').ref(`members/${ID}/guest`).set({ key: KEY }));
    await env.withSecurityRulesDisabled((ctx) => ctx.database().ref(`public/${ID}/mode`).set('disabled'));
    await assertFails(db('guest').ref(`docs/${ID}`).get());

    await env.withSecurityRulesDisabled((ctx) => ctx.database().ref(`public/${ID}/mode`).set('edit'));
    await assertSucceeds(db('guest').ref(`docs/${ID}`).get());
    await env.withSecurityRulesDisabled((ctx) => ctx.database().ref(`secrets/${ID}/shareKey`).set('rotatedkey12'));
    await assertFails(db('guest').ref(`docs/${ID}`).get());

    await assertSucceeds(db('guest').ref(`members/${ID}/guest`).set({ key: 'rotatedkey12' }));
    await env.withSecurityRulesDisabled((ctx) => ctx.database().ref(`public/${ID}/expiresAt`).set(Date.now() - 1000));
    await assertFails(db('guest').ref(`docs/${ID}`).get());
  });

  it('need the right password when one is set', async () => {
    await seedNote({ passwordSalt: 'salt' }, { passwordHash: HASH });
    await assertSucceeds(db('guest').ref(`members/${ID}/guest`).set({ key: KEY, pw: 'b'.repeat(64) }));
    await assertFails(db('guest').ref(`docs/${ID}`).get());
    await assertSucceeds(db('guest').ref(`members/${ID}/guest`).set({ key: KEY, pw: HASH }));
    await assertSucceeds(db('guest').ref(`docs/${ID}`).get());
  });

  it('manage only their own presence entry', async () => {
    await seedNote();
    const entry = { name: 'Calm Fox', color: '#000', typingAt: 0, lastSeen: 1 };
    await assertFails(db('guest').ref(`presence/${ID}/guest_tab1`).set(entry));
    await assertSucceeds(db('guest').ref(`members/${ID}/guest`).set({ key: KEY }));
    await assertSucceeds(db('guest').ref(`presence/${ID}/guest_tab1`).set(entry));
    await assertFails(db('guest').ref(`presence/${ID}/other_tab1`).set(entry));
    await assertSucceeds(db('guest').ref(`presence/${ID}`).get());
  });

  it('reject oversized or malformed content', async () => {
    await seedNote();
    await assertSucceeds(db('guest').ref(`members/${ID}/guest`).set({ key: KEY }));
    await assertFails(db('guest').ref(`docs/${ID}`).set({ ...doc('x'), extra: true }));
    await assertFails(db('guest').ref(`docs/${ID}`).set(doc('x'.repeat(200_001))));
  });
});
