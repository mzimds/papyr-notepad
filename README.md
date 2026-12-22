# Papyr

**Open. Write. Share.** Papyr is a radically simple notepad: open the site, start typing, and share the link. No sign-up, no onboarding, and no toolbar.

Papyr runs in one of two modes, chosen at build time:

| Mode | When | Notes are stored | Sharing and permissions |
| --- | --- | --- | --- |
| **Cloud** | Firebase variables are set | Firebase Realtime Database (free Spark plan) | Real: any device with the link; access is enforced by security rules on the server |
| **Local** | No Firebase variables | This browser's `localStorage` | Simulated, same browser only (useful for development and tests) |

## Features

- **Instant notes.** *Create a note* (or press <kbd>N</kbd>) opens a new note with a unique URL, ready to type.
- **Quiet plain-text editor** with an editable title, comfortable line height and a readable width. Line breaks, tabs and pasted text are preserved.
- **Auto-save.** Saves are debounced (450 ms, max wait 2 s) and flushed on blur, tab hide, navigation and <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>S</kbd>. A minimal indicator shows *Saving…*, *Saved*, *Updated* or *Not saved*. In cloud mode, leaving the page while a save is still in flight asks for confirmation.
- **Real-time collaboration.** Everyone with the note open sees edits live, with presence avatars and an "editing" indicator. Simultaneous edits are merged (see [Collaboration model](#collaboration-model)).
- **Sharing.**
  - Copy the share link (with a fallback when the clipboard is unavailable).
  - Choose link access: *Can edit*, *Can view* or *No access*.
  - Require a password.
  - Reset the link, which revokes the old one immediately.
  - *Preview as guest* to see what recipients see.
- **Settings.** Expiration (10 minutes to 30 days), version history with restore, and delete with confirmation.
- **Clear dead-end states.** Not found, deleted, expired, revoked/invalid link, access disabled, password required and connection error. Each has its own screen and a way back.
- **Accessible and responsive.** Semantic HTML, labelled controls, visible focus, focus-trapped dialogs that close with <kbd>Esc</kbd>, WCAG AA contrast, reduced motion, light/dark themes and mobile bottom sheets.

## Tech stack

React 19 · TypeScript (strict) · Vite · Tailwind CSS 4 · React Router · Lucide icons · Firebase (Realtime Database + Anonymous Auth) · Vitest + React Testing Library · Playwright · ESLint

## Prerequisites

- Node.js **20.19+** (22 LTS recommended) and npm 10+
- For cloud mode: a free Firebase project (no credit card needed)
- For the security-rules tests only: Java 11+

## Getting started

```bash
npm ci          # install the exact locked dependencies
npm run dev     # http://localhost:5173 (local mode unless .env is configured)
```

To develop against Firebase, copy `.env.example` to `.env` and fill in the values.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Type-checks and builds the production bundle to `dist/` |
| `npm run preview` | Serves the production build locally (http://localhost:4173) |
| `npm run typecheck` | TypeScript validation |
| `npm run lint` | ESLint |
| `npm test` | Unit and component tests (Vitest + jsdom) |
| `npm run test:e2e` | End-to-end tests (Playwright, desktop and mobile; local mode). First run `npx playwright install chromium` |
| `npm run test:rules` | Security-rules tests against the Firebase Database emulator (downloads `firebase-tools`; needs Java) |

## Cloud mode setup (Firebase, free)

1. In the [Firebase console](https://console.firebase.google.com), create a project (Google Analytics is not needed). It stays on the free **Spark** plan.
2. **Build → Authentication → Get started → Sign-in method:** enable **Anonymous**.
3. **Build → Realtime Database → Create database** (start in *locked mode*). In the **Rules** tab, paste the contents of `database.rules.json` and click **Publish**.
4. **Project settings → Your apps → Web (`</>`):** register an app and copy its config values.
5. In GitHub, go to **Settings → Secrets and variables → Actions → Variables** and add:
   `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_DATABASE_URL`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`.
6. Re-run the **Deploy to GitHub Pages** workflow. The site now runs in cloud mode.

These config values identify the project; they are public by design. All access control lives in `database.rules.json`. Whenever that file changes, paste it into the console again (or run `firebase deploy --only database`).

### Free-tier limits (Spark plan)

100 simultaneous connections, 1 GB stored and 10 GB downloaded per month. That is plenty for a free launch. If you outgrow it, Firebase stops serving requests rather than billing you, unless you upgrade.

## Security model (cloud mode)

Every visitor signs in anonymously, so each browser gets a stable, private ID. The browser that creates a note is its **owner**. Data is split by sensitivity:

| Path | Contains | Who can read |
| --- | --- | --- |
| `public/{id}` | owner ID, link mode, expiration, password salt | anyone |
| `secrets/{id}` | share key, password digest | owner |
| `docs/{id}` | title and content | owner, or valid members while the link is active |
| `members/{id}/{uid}` | the key (and password digest) a guest presented | that guest |
| `presence/{id}` | who is online | owner and valid members |
| `revisions/{id}` | version snapshots | owner |
| `tombstones/{id}` | deletion time | anyone |

A guest becomes a member by writing the share key from the link (and the password digest, if one is set). The rules accept the write only if the key matches. Every later read re-checks that the key and digest still match and that the link is enabled and not expired. Resetting the link, changing the password, disabling access or expiring the note therefore cuts off access immediately, even for people who already had it open.

Known limits:
- The password is checked by the server, but the salt is public and SHA-256 is fast, so a weak password could be guessed offline by someone who can reach the database. Encourage strong, unique passwords.
- Ownership is tied to the browser. Clearing site data, or switching devices, makes the owner a regular guest.
- Notes are not end-to-end encrypted.
- There is no abuse protection (rate limiting, App Check). Consider enabling Firebase App Check before a wide launch.

## Collaboration model

Each save sends the edited text **and the text it started from**. The server-side transaction merges it with whatever others saved in the meantime: non-overlapping edits are both kept, and when edits overlap, both texts are kept side by side rather than dropping one. Text typed while a save is in flight is re-applied on top of the merged result, and the caret is mapped so it does not jump. This works well for a few people editing at once. It is not a full CRDT: heavy simultaneous editing of the same sentence can interleave text oddly. For that, replace the merge with Yjs behind the same `NoteRepository` interface.

## Project structure

```
src/
  app/            App shell, routes, service context (repository + tab identity)
  components/     Reusable UI: Button, Dialog, Switch, Notice, StatusScreen, toast
  features/
    landing/      Landing page and recent notes
    editor/       NotePage (open + access states), Editor, autosave/merge hook, presence UI, demo collaborator
    share/        Share dialog (link, access mode, password, reset link)
    settings/     Settings (expiration, version history) and delete confirmation
    access/       Not found / deleted / expired / revoked / password / error screens
  hooks/          useCreateNote, useNow, usePresence
  services/       NoteRepository interface, access rules, passwords, presence channel, Firebase config
  storage/        LocalNoteRepository, FirebaseNoteRepository, merge helper
  types/          Note data model
  utils/          ids, text merge and caret mapping, time, clipboard, URLs
  test/           Test setup and helpers, app-level component tests
rules-tests/      Security-rules tests (Firebase emulator)
e2e/              Playwright specs
database.rules.json   Realtime Database security rules
```

## Deployment

The **Deploy to GitHub Pages** workflow builds with `BASE_PATH=/<repo>/`, copies `index.html` to `404.html` so deep links work, and publishes `dist/`. Any static host works as long as unknown paths serve `index.html`.
