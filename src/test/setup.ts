import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { disposeTestRepositories } from './renderApp';

afterEach(() => {
  cleanup();
  disposeTestRepositories();
  localStorage.clear();
  sessionStorage.clear();
});
