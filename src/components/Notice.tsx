import { Info } from 'lucide-react';
import type { ReactNode } from 'react';

/** Quiet inline note used to disclose simulated / prototype-only behaviour. */
export function Notice({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2.5 rounded-lg bg-raised px-3 py-2.5 text-[13px] leading-snug text-muted">
      <Info className="mt-px size-4 shrink-0" aria-hidden="true" />
      <div>{children}</div>
    </div>
  );
}
