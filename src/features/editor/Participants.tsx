import { useEffect, useId, useRef, useState } from 'react';
import { Switch } from '../../components/Switch';
import { useNow } from '../../hooks/useNow';
import type { Participant } from '../../types/note';

interface ParticipantsProps {
  self: Participant;
  peers: Participant[];
  demoEnabled: boolean;
  onDemoChange: ((enabled: boolean) => void) | null;
  cloud: boolean;
}

const TYPING_WINDOW_MS = 3_000;

function initials(name: string) {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function Avatar({ participant, size = 'sm' }: { participant: Participant; size?: 'sm' | 'md' }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-canvas ${
        size === 'sm' ? 'size-7 text-[10px]' : 'size-8 text-[11px]'
      }`}
      style={{ backgroundColor: participant.color }}
      aria-hidden="true"
    >
      {initials(participant.name)}
    </span>
  );
}

export function Participants({ self, peers, demoEnabled, onDemoChange, cloud }: ParticipantsProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const everyone = [self, ...peers];
  const visible = everyone.slice(0, 3);
  const overflow = everyone.length - visible.length;
  // Ticks so "editing" indicators fade out even when no new update arrives.
  const now = useNow(null, peers.length > 0 ? 1_000 : 60_000);
  const someoneTyping = peers.some((p) => now - p.typingAt < TYPING_WINDOW_MS);

  useEffect(() => {
    if (!open) return;
    function onPointer(event: PointerEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const where = (p: Participant, typing: boolean) => {
    if (p.isDemo) return 'Simulated in this tab';
    if (typing) return 'Editing…';
    if (p.id === self.id) return cloud ? 'You' : 'This tab';
    return cloud ? 'Viewing' : 'Another tab';
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`${everyone.length} ${everyone.length === 1 ? 'person' : 'people'} here${someoneTyping ? ', someone is editing' : ''}`}
        onClick={() => setOpen((v) => !v)}
        className="relative flex h-9 items-center rounded-lg px-1.5 transition-colors hover:bg-raised"
      >
        <span className="flex -space-x-2">
          {visible.map((p) => (
            <Avatar key={p.id} participant={p} />
          ))}
        </span>
        {overflow > 0 && <span className="ml-1 text-[12px] font-medium text-muted">+{overflow}</span>}
        {someoneTyping && (
          <span className="animate-pulse-dot absolute top-1 right-1 size-2 rounded-full bg-success ring-2 ring-canvas" aria-hidden="true" />
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="region"
          aria-label="People in this note"
          className="animate-rise z-30 rounded-xl border border-line bg-surface p-1.5 shadow-soft max-sm:fixed max-sm:inset-x-3 max-sm:top-14 sm:absolute sm:right-0 sm:mt-2 sm:w-72"
        >
          <ul className="max-h-64 overflow-y-auto">
            {everyone.map((p) => {
              const typing = p.id !== self.id && now - p.typingAt < TYPING_WINDOW_MS;
              return (
                <li key={p.id} className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
                  <Avatar participant={p} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {p.name}
                      {p.id === self.id && <span className="font-normal text-muted"> (you)</span>}
                    </div>
                    <div className="text-[12px] text-muted">{where(p, typing)}</div>
                  </div>
                  {typing && <span className="animate-pulse-dot size-2 rounded-full bg-success" aria-hidden="true" />}
                </li>
              );
            })}
          </ul>
          <div className="mt-1 border-t border-line px-2 pt-3 pb-2">
            {onDemoChange && (
              <Switch
                checked={demoEnabled}
                onChange={onDemoChange}
                label="Demo collaborator"
                description="Simulates someone typing into this note."
              />
            )}
            <p className={`text-[12px] leading-snug text-muted ${onDemoChange ? 'mt-3' : ''}`}>
              {cloud
                ? 'Everyone with this note open sees changes live, on any device.'
                : 'Live sync works between tabs of this browser only. Other devices won’t see this note.'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
