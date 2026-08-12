import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { setAuthTokenGetter, setBaseUrl } from '@workspace/api-client-react';
import { initSentry } from './lib/sentry';

// Initialise Sentry before anything else (no-op when VITE_SENTRY_DSN is unset)
initSentry();

// Point all API calls to the api-server (same origin, different path via Replit proxy)
setBaseUrl('');
setAuthTokenGetter(() => localStorage.getItem('automoto_token'));

createRoot(document.getElementById('root')!).render(<App />);
