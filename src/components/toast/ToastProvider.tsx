import { AlertCircle, Check } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ToastContext, type ToastTone } from './toastContext';

interface ToastState {
  id: number;
  message: string;
  tone: ToastTone;
}

/** Single, subtle notification at the bottom of the screen. New messages replace older ones. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const counter = useRef(0);

  const show = useCallback((message: string, tone: ToastTone = 'neutral') => {
    counter.current += 1;
    setToast({ id: counter.current, message, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(timer);
  }, [toast]);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-[60] flex justify-center px-4"
      >
        {toast && (
          <div
            key={toast.id}
            className="animate-rise inline-flex items-center gap-2 rounded-full bg-ink px-4 py-2 text-sm font-medium text-canvas shadow-soft"
          >
            {toast.tone === 'success' && <Check className="size-4" aria-hidden="true" />}
            {toast.tone === 'error' && <AlertCircle className="size-4" aria-hidden="true" />}
            {toast.message}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}
