import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import { ArenaErrorBoundary } from './components/ArenaErrorBoundary.tsx';
import './index.css';

// Prevent accidental iOS Safari pinch-zoom gestures over the web-app shell
if (typeof document !== 'undefined') {
  const preventGestureZoom = (event: Event) => {
    event.preventDefault();
  };
  document.addEventListener('gesturestart', preventGestureZoom, {passive: false});
  document.addEventListener('gesturechange', preventGestureZoom, {passive: false});
  document.documentElement.dataset.appBooted = 'true';
}

const rootElement = document.getElementById('root');
if (rootElement) {
  createRoot(rootElement).render(
    <ArenaErrorBoundary fullScreen>
      <App />
    </ArenaErrorBoundary>
  );
}
