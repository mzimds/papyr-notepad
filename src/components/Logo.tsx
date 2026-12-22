import { Link } from 'react-router-dom';

export function LogoMark({ className = 'size-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect x="4" y="3" width="24" height="26" rx="6" fill="var(--accent)" />
      <path d="M10 12h12M10 17h12M10 22h7" stroke="var(--accent-ink)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <Link
      to="/"
      className="inline-flex items-center gap-2 rounded-md text-[15px] font-semibold tracking-tight text-ink"
      aria-label="Papyr home"
    >
      <LogoMark />
      {!compact && <span>Papyr</span>}
    </Link>
  );
}
