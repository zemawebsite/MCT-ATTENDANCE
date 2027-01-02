import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { LandingPage } from './landing/LandingPage';

// Preserve the 1-time legacy PWA scope-shrink redirect hop silently
const params = new URLSearchParams(window.location.search);
if (params.has('return_to')) {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  window.location.replace(`${normalizedBase}mct-as/${window.location.search}${window.location.hash}`);
} else {
  const rootEl = document.getElementById('root');
  if (rootEl) {
    createRoot(rootEl).render(
      <StrictMode>
        <LandingPage />
      </StrictMode>
    );
  }
}
