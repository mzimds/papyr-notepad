import { Route, Routes } from 'react-router-dom';
import { LandingPage } from '../features/landing/LandingPage';
import { NotePage } from '../features/editor/NotePage';
import { NotFoundPage } from '../features/access/NotFoundPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
      <Route path="/n/:noteId" element={<NotePage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
