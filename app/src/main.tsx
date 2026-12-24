import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';

// Both fonts are bundled, so the app looks right offline (DESIGN.md, Type).
import '@fontsource/schibsted-grotesk/400.css';
import '@fontsource/schibsted-grotesk/500.css';
import '@fontsource/schibsted-grotesk/600.css';
import '@fontsource/schibsted-grotesk/700.css';
import '@fontsource/schibsted-grotesk/800.css';
import '@fontsource/spline-sans-mono/500.css';
import '@fontsource/spline-sans-mono/600.css';
import './styles/tokens.css';
import './styles/app.css';

import { router } from './App.tsx';
import { keepAppUpdated } from './lib/updates.ts';
import { sync } from './sync/engine.ts';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);

keepAppUpdated(router);
sync.start();

// iPhone browsers show the pressed look (:active) only on pages that listen for touches.
document.addEventListener('touchstart', () => {}, { passive: true });
