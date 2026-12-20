import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../App';
import { registerIsolatedPortalServiceWorker } from '../lib/pwa';
import '../index.css';

void registerIsolatedPortalServiceWorker('student');

const params = new URLSearchParams(window.location.search);
const returnTo = params.get('return_to');

if (returnTo !== 'mct-cr' && returnTo !== 'mct-ad') {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App portal="student" />
    </StrictMode>
  );
}
