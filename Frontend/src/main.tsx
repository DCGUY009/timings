import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary';
import './index.css';
import { initAnalytics } from './analytics';
import { setupPwa } from './pwa/register';
import { watchTheme } from './utils/theme';

watchTheme();
initAnalytics();
setupPwa();

// Background promise failures (e.g. an interrupted audio.play()) are logged,
// never shown as a full-page error.
window.addEventListener('unhandledrejection', (e) => {
  console.warn('[unhandled rejection]', e.reason);
});

// After a release the old screen files are gone. An open tab that asks for one
// reloads once to get the new version (the URL already points at that screen).
window.addEventListener('vite:preloadError', (e) => {
  const last = Number(sessionStorage.getItem('timings_reloaded_at') || 0);
  if (Date.now() - last < 60_000) return;
  sessionStorage.setItem('timings_reloaded_at', String(Date.now()));
  e.preventDefault();
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
