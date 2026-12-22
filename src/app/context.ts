import { createContext, useContext } from 'react';
import type { NoteRepository } from '../services/noteRepository';
import type { Participant } from '../services/presence';

export interface AppServices {
  repository: NoteRepository;
  /** Identity of this browser tab for presence and change attribution. */
  participant: Participant;
}

export const ServicesContext = createContext<AppServices | null>(null);

export function useServices(): AppServices {
  const services = useContext(ServicesContext);
  if (!services) throw new Error('useServices must be used inside <AppProviders>');
  return services;
}
