import { createRoot } from 'react-dom/client';
import 'maplibre-gl/dist/maplibre-gl.css';
import './styles.css';
import { App } from './App';
import { applyAppearance, initialAppearance } from './shared/appearance';

// Service Worker registration for offline-first
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => {
        console.log('[SW] Registered:', reg.scope);
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (newWorker) {
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                console.log('[SW] Update available, reloading...');
                window.location.reload();
              }
            });
          }
        });
      })
      .catch(err => console.error('[SW] Registration failed:', err));
  });
}

applyAppearance(initialAppearance());
createRoot(document.getElementById('root')!).render(<App />);
