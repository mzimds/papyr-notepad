# Papyr

**Open. Write. Share.** Papyr is a radically simple notepad: open the site, start typing, and share the link. No sign-up, no onboarding, and no toolbar.

> **This is a frontend-only prototype.** Notes are stored in your browser's `localStorage`. Sharing, permissions, passwords, expiration and collaboration are all **simulated** in this browser. See [Frontend-only limitations](#frontend-only-limitations).

## Features

- **Instant notes.** *Create a note* (or press <kbd>N</kbd>) opens a new note with a unique URL. The cursor is placed in the editor, ready to type.
- **Quiet plain-text editor.** It has an editable title and a large writing area with comfortable line height and a readable width. Line breaks, tabs and pasted text are preserved. The writing area grows with the content, so the page scrolls naturally on mobile.
- **Auto-save.** Saves are debounced (450 ms, with a 2 s maximum wait) and flushed on blur, tab hide, `pagehide`, navigation and <kbd>Ctrl</kbd>/<kbd>⌘</kbd>+<kbd>S</kbd>. A minimal indicator shows *Saving…*, *Saved*, *Updated* or *Not saved*.
- **Sharing.** Copy the share link, with confirmation and a fallback when the clipboard is unavailable. You can also:
  - Choose the link access: *Can edit*, *Can view* or *No access*.
  - Set a simulated password.
  - Reset the link, which revokes the old one.
  - Open a *Preview as guest* tab to see what a link recipient sees.
- **Settings.** Set the note to expire (10 minutes to 30 days), browse and restore locally saved versions, and delete the note with confirmation.
- **Collaboration across tabs.** Tabs of the same browser sync edits and presence through `BroadcastChannel`. A *Demo collaborator* switch shows remote typing inside a single tab; it is clearly labelled as simulated.
- **Clear dead-end states.** Each of these has its own screen and a way back: not found, deleted, expired, revoked link, invalid link, access disabled and password required.
- **Accessible and responsive.** Pages use semantic HTML, labelled controls, visible focus and focus-trapped dialogs that close with <kbd>Esc</kbd>. Text meets WCAG AA contrast, and the layout supports reduced motion, light and dark themes, and mobile bottom sheets.

## Tech stack

React 19 · TypeScript (strict) · Vite · Tailwind CSS 4 · React Router · Lucide icons · Vitest + React Testing Library · Playwright · ESLint

## Prerequisites

- Node.js **20.19+** (22 LTS recommended)
- npm 10+

## Getting started

```bash
npm ci          # install the exact locked dependencies
npm run dev     # start the dev server at http://localhost:5173
```

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Type-checks and builds the production bundle to `dist/` |
| `npm run preview` | Serves the production build locally (http://localhost:4173) |
| `npm run typecheck` | TypeScript validation |
| `npm run lint` | ESLint |
| `npm test` | Unit and component tests (Vitest + jsdom) |
| `npm run test:e2e` | End-to-end tests (Playwright, desktop and mobile viewports) |

Before running the end-to-end tests for the first time, install a browser with `npx playwright install chromium`.

### Deploying

`dist/` is a static single-page app. Configure your host to serve `index.html` for unknown paths, so that deep links like `/n/abc123` work. Netlify, Vercel and Cloudflare Pages all support this.

## Project structure

```
src/
  app/            App shell, routes, service context (repository + tab identity)
  components/     Reusable UI: Button, Dialog, Switch, Notice, StatusScreen, toast
  features/
    landing/      Landing page and recent notes
    editor/       NotePage (load + access gate), Editor, autosave hook, presence UI, demo collaborator
    share/        Share dialog (link, access mode, password, reset link)
    settings/     Settings (expiration, version history) and delete confirmation
    access/       Not found / deleted / expired / revoked / password screens
  hooks/          useCreateNote, useNow, usePresence
  services/       NoteRepository interface, access rules, simulated password, presence channel
  storage/        LocalNoteRepository (localStorage + BroadcastChannel adapter)
  types/          Note data model
  utils/          ids, text and caret mapping, time formatting, clipboard, URLs
  test/           Test setup and helpers, app-level component tests
e2e/              Playwright specs
```

### Data and persistence

Each note is stored as JSON under `papyr:note:<id>`. Each record holds the title, content, version, author tab, access settings, expiration and up to 25 revisions. Other keys:

- Deleting a note leaves a tombstone (`papyr:deleted:<id>`), so its URL can report that it was deleted rather than not found.
- The list of notes created in this browser (`papyr:owned`) marks you as the owner and powers *Recent*.

### Conflict policy (prototype)

**Last write wins, per field.** While a tab has unsaved edits, incoming changes from other tabs are not applied, and the tab's next save overwrites them. When a tab has no pending edits, incoming changes are applied in place, and the caret is remapped using the text's common prefix and suffix so it doesn't jump. This is deterministic and fine for a demo. It is **not** production-grade conflict resolution: simultaneous edits to the same note in two tabs can drop one side's keystrokes.

## Frontend-only limitations

- **No backend.** Notes exist only in the browser profile that created them. A link opened on another device (or in another browser) shows *Note not found*. Clearing site data deletes your notes.
- **Simulated access control.**
  - Link modes, share-key revocation, expiration and passwords are enforced only by this app's UI, in the same browser that stores the note.
  - Anyone with access to the device can read the note from `localStorage`.
  - The password is kept only as a salted SHA-256 digest, but it is **not** real protection and does not encrypt the note. Don't use a real password.
- **Ownership.** The browser that created a note counts as its owner. Use *Preview as guest* to see a link recipient's view.
- **Collaboration.** Collaboration works only between tabs of the same browser on one device. Presence is based on heartbeats.
- **Storage quota.** `localStorage` holds a few MB per origin. If a save fails, the indicator shows *Not saved* and the edit is retried on the next change.

## Future backend integration

The UI only talks to the `NoteRepository` interface (`src/services/noteRepository.ts`):

`createNote`, `getNote`, `updateNote`, `updatePermissions`, `rotateShareKey`, `setExpiration`, `restoreRevision`, `deleteNote`, `listOwnedNotes`, `isOwner`, `subscribeToNoteChanges`.

To add a server:

1. Implement `NoteRepository` with HTTP for reads and writes, and WebSocket or SSE for `subscribeToNoteChanges`. Then return it from `getRepository()` in `src/services/repository.ts`.
2. Move every access decision (`resolveAccess`), password check and expiration check to the server. The client should only render the server's decision. Hash passwords with a slow KDF such as Argon2 or bcrypt, on the server.
3. Replace last-write-wins with a CRDT or operational transform (for example Yjs) for real concurrent editing. `PresenceChannel` maps naturally to the presence features of a WebSocket room.
4. Replace the `papyr:owned` ownership list with real identity, or with a secret owner token issued at creation.

The editor, dialogs and access screens should not need structural changes.
