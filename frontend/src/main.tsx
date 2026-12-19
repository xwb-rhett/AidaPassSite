import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { CloudUserProvider } from './shared/auth/useCloudUser';
import './index.css';
import './shared/styles/armor.css';
import './shared/styles/finish.css';
import './shared/styles/theme.css';
import './pages/site/articleRich.css';
import '@fontsource/outfit/latin-600.css';
import '@fontsource/outfit/latin-500.css';
import '@fontsource/outfit/latin-700.css';
import '@fontsource/dm-sans/latin-700.css';
import '@fontsource/dm-sans/latin-500.css';
import '@fontsource/dm-sans/latin-600.css';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import '@fontsource/jetbrains-mono/latin-600.css';
import '@fontsource/dm-sans/latin-400.css';

// A website logout may have happened while the local desktop assistant was closed.
if (location.origin === 'http://127.0.0.1:3107' && window.top === window &&
    !location.pathname.startsWith('/compute')) {
  try {
    if (localStorage.getItem('aidapass.cat.revoked')) {
      const script = '/cat-link.js';
      void import(/* @vite-ignore */ script).then(cat => cat.retryLogout()).catch(() => {});
    }
  } catch {}
}

createRoot(document.getElementById('root')!).render(<CloudUserProvider><App /></CloudUserProvider>);
