import type { FirebaseOptions } from 'firebase/app';

/**
 * Reads the Firebase web config from Vite env variables (see `.env.example`). These values
 * identify the project and are public by design; `database.rules.json` enforces access.
 * Returns null when not configured, in which case the app runs in local-only mode.
 */
export function readFirebaseConfig(env: Record<string, string | undefined> = import.meta.env): FirebaseOptions | null {
  const config = {
    apiKey: env.VITE_FIREBASE_API_KEY,
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    databaseURL: env.VITE_FIREBASE_DATABASE_URL,
    projectId: env.VITE_FIREBASE_PROJECT_ID,
    appId: env.VITE_FIREBASE_APP_ID,
  };
  if (!config.apiKey || !config.databaseURL || !config.projectId) return null;
  return Object.fromEntries(Object.entries(config).filter(([, v]) => v)) as FirebaseOptions;
}
