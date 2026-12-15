import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { AppProviders } from './app/providers';
import { BUILDER_PREVIEW_PATH, BuilderPreviewPage, router } from './app/router';
import { initTelegram } from './features/telegram/telegram';
import './styles/index.css';

// The builder's live preview is an iframe of this same app: no Telegram wiring, and its own router (see `router.tsx`).
const preview = window.location.pathname === BUILDER_PREVIEW_PATH;
if (!preview) initTelegram();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProviders>
      {preview ? (
        <Suspense fallback={null}>
          <BuilderPreviewPage />
        </Suspense>
      ) : (
        <RouterProvider router={router} />
      )}
    </AppProviders>
  </StrictMode>,
);
