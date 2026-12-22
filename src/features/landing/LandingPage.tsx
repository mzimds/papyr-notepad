import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useServices } from '../../app/context';
import { Button } from '../../components/Button';
import { Logo } from '../../components/Logo';
import { useCreateNote } from '../../hooks/useCreateNote';
import type { NoteSummary } from '../../types/note';
import { displayTitle } from '../../utils/text';
import { formatRelative } from '../../utils/time';
import { notePath } from '../../utils/url';

export function LandingPage() {
  const { repository } = useServices();
  const { create, creating } = useCreateNote();
  const [recent, setRecent] = useState<NoteSummary[]>([]);

  useEffect(() => {
    document.title = 'Papyr — Open. Write. Share.';
    repository.listOwnedNotes().then(
      (notes) => setRecent(notes.slice(0, 5)),
      () => setRecent([])
    );
  }, [repository]);

  // Press "N" anywhere on the landing page to start a note.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement;

      if (
        event.key.toLowerCase() !== 'n' ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      ) return;

      if (
        target.closest(
          'input, textarea, select, [contenteditable="true"]'
        )
      ) return;

      event.preventDefault();
      void create();
    }

    document.addEventListener('keydown', onKeyDown);

    return () => document.removeEventListener('keydown', onKeyDown);
  }, [create]);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="px-5 py-4 sm:px-8">
        <Logo />
      </header>

      <main className="flex flex-1 flex-col items-center px-6 pt-[12dvh] pb-16 sm:pt-[18dvh]">

        <div className="animate-rise flex w-full max-w-xl flex-col items-center text-center">

          {/* Main headline */}
          <h1 className="text-[44px] leading-[1.02] font-semibold tracking-[-0.04em] sm:text-[68px]">
            Open. Write.{' '}
            <span className="text-accent">Share.</span>
          </h1>

          {/* Product description */}
          <p className="mt-5 max-w-md text-[17px] leading-relaxed text-muted sm:text-lg">
            A radically simple notepad. Write instantly,
            collaborate in real time, and share on your terms.
            No sign-up required.
          </p>

          {/* Primary action */}
          <Button
            variant="primary"
            size="lg"
            className="mt-9 rounded-xl"
            onClick={() => void create()}
            disabled={creating}
          >
            Create a note
            <ArrowRight
              className="size-[18px]"
              aria-hidden="true"
            />
          </Button>

          {/* Keyboard shortcut */}
          <p
            className="mt-3 hidden text-[13px] text-muted sm:block"
            aria-hidden="true"
          >
            or press{' '}
            <kbd className="rounded border border-line-strong bg-surface px-1.5 py-0.5 font-sans text-[12px] font-medium text-ink">
              N
            </kbd>
          </p>

          {/* Product capabilities */}
          <p className="mt-5 max-w-md text-center text-[12px] leading-relaxed text-muted">
            No sign-up
            <span className="mx-2 text-faint">·</span>
            Password protection
            <span className="mx-2 text-faint">·</span>
            Revoke access anytime
          </p>

        </div>

        {/* Recent notes */}
        {recent.length > 0 && (
          <section
            aria-labelledby="recent-heading"
            className="animate-fade mt-16 w-full max-w-md sm:mt-20"
          >
            <h2
              id="recent-heading"
              className="mb-2 px-3 text-[13px] font-medium text-muted"
            >
              Your recent notes
            </h2>

            <ul>
              {recent.map((note) => (
                <li key={note.id}>
                  <Link
                    to={notePath(note.id)}
                    className="group flex items-baseline gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-raised"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium">
                        {displayTitle(note.title)}
                      </span>

                      {note.preview && (
                        <span className="block truncate text-[13px] text-muted">
                          {note.preview}
                        </span>
                      )}
                    </span>

                    <span className="shrink-0 text-[12px] text-muted tabular-nums">
                      {formatRelative(note.updatedAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>

      {/* Footer */}
      <footer className="px-6 py-5 text-center text-[12px] leading-relaxed text-muted">
        {repository.mode === 'cloud'
          ? 'Free beta · Anyone with a note’s link can open it. Please don’t store sensitive information.'
          : 'Local mode · Notes are stored only in this browser. Sharing, presence and access controls are simulated.'}
      </footer>
    </div>
  );
}
