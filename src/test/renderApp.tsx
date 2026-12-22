import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AppProviders } from '../app/AppProviders';
import { AppRoutes } from '../app/routes';
import { createLocalParticipant } from '../services/presence';
import { LocalNoteRepository } from '../storage/localNoteRepository';

const repositories: LocalNoteRepository[] = [];

export function createTestRepository(options: ConstructorParameters<typeof LocalNoteRepository>[0] = {}) {
  const repository = new LocalNoteRepository(options);
  repositories.push(repository);
  return repository;
}

export function disposeTestRepositories() {
  while (repositories.length) repositories.pop()?.dispose();
}

export function renderApp(path: string, repository = createTestRepository()) {
  const participant = createLocalParticipant();
  const result = render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders services={{ repository, participant }}>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
  return { ...result, repository, participant };
}
