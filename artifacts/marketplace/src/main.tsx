import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { setAuthTokenGetter, setBaseUrl } from '@workspace/api-client-react';

// Point all API calls to the api-server (same origin, different path via Replit proxy)
setBaseUrl('');
setAuthTokenGetter(() => localStorage.getItem('automoto_token'));

createRoot(document.getElementById('root')!).render(<App />);
