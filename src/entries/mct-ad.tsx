import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from '../App';
import { registerIsolatedPortalServiceWorker } from '../lib/pwa';
import '../index.css';

void registerIsolatedPortalServiceWorker('super_admin');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App portal="super_admin" />
  </StrictMode>
);
