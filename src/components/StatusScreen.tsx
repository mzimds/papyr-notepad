import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Logo } from './Logo';

interface StatusScreenProps {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  tone?: 'neutral' | 'danger';
}

export function StatusScreen({ icon: Icon, title, children, actions, tone = 'neutral' }: StatusScreenProps) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="px-5 py-4 sm:px-8">
        <Logo />
      </header>
      <main className="flex flex-1 items-center justify-center px-6 pb-24">
        <div className="animate-rise w-full max-w-sm text-center">
          <div
            className={`mx-auto mb-5 flex size-12 items-center justify-center rounded-xl ${
              tone === 'danger' ? 'bg-danger-soft text-danger' : 'bg-raised text-muted'
            }`}
          >
            <Icon className="size-[22px]" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
          <div className="mt-2 text-[15px] leading-relaxed text-muted">{children}</div>
          {actions && <div className="mt-6 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
        </div>
      </main>
    </div>
  );
}
