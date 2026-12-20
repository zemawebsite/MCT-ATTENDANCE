import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../App';
import { registerIsolatedPortalServiceWorker } from '../lib/pwa';
import '../index.css';

void registerIsolatedPortalServiceWorker('cr');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App portal="cr" />
  </StrictMode>
);
