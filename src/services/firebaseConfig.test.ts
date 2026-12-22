import { describe, expect, it } from 'vitest';
import { readFirebaseConfig } from './firebaseConfig';

describe('readFirebaseConfig', () => {
  it('returns null (local mode) when Firebase is not configured', () => {
    expect(readFirebaseConfig({})).toBeNull();
    expect(readFirebaseConfig({ VITE_FIREBASE_API_KEY: 'k', VITE_FIREBASE_PROJECT_ID: 'p' })).toBeNull();
  });

  it('builds the config from env variables', () => {
    expect(
      readFirebaseConfig({
        VITE_FIREBASE_API_KEY: 'key',
        VITE_FIREBASE_DATABASE_URL: 'https://p-default-rtdb.firebaseio.com',
        VITE_FIREBASE_PROJECT_ID: 'p',
        VITE_FIREBASE_APP_ID: '',
      }),
    ).toEqual({ apiKey: 'key', databaseURL: 'https://p-default-rtdb.firebaseio.com', projectId: 'p' });
  });
});
