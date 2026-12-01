import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register ClearWay service worker for mobile & desktop PWA installability and offline caching
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
