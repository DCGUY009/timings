import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import ErrorBoundary from './components/ErrorBoundary';
import './index.css';
import { initAnalytics } from './analytics';
import { setupPwa } from './pwa/register';

initAnalytics();
setupPwa();

// Background promise failures (e.g. an interrupted audio.play()) are logged,
// never shown as a full-page error.
window.addEventListener('unhandledrejection', (e) => {
  console.warn('[unhandled rejection]', e.reason);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
