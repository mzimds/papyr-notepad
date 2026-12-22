import { useState, type ReactNode } from 'react';
import { ToastProvider } from '../components/toast/ToastProvider';
import { createLocalParticipant } from '../services/presence';
import { getRepository } from '../services/repository';
import { ServicesContext, type AppServices } from './context';

interface AppProvidersProps {
  children: ReactNode;
  services?: AppServices;
}

export function AppProviders({ children, services }: AppProvidersProps) {
  const [value] = useState<AppServices>(
    () => services ?? { repository: getRepository(), participant: createLocalParticipant() },
  );
  return (
    <ServicesContext.Provider value={value}>
      <ToastProvider>{children}</ToastProvider>
    </ServicesContext.Provider>
  );
}
