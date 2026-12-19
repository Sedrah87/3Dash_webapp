// Modified for 3Dash Shared, see CHANGES.md
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import { SERVER_MODE, loadServerConfig, watchServerChanges } from './services/serverApi';
import { COMPACT } from './services/compactMode';
import './App.css';

if (COMPACT) document.documentElement.classList.add('compact');

const root = createRoot(document.getElementById('root')!);

function renderApp() {
  root.render(
    <StrictMode>
      <HashRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <App />
      </HashRouter>
    </StrictMode>,
  );
}

/** Never fall through to onboarding when the server is down: that could overwrite the shared setup. */
async function startWithServer() {
  try {
    await loadServerConfig();
  } catch {
    root.render(
      <div style={{ display: 'grid', placeItems: 'center', height: '100vh', color: '#888', font: '14px sans-serif' }}>
        The 3Dash server cannot be reached. Trying again…
      </div>,
    );
    setTimeout(startWithServer, 5000);
    return;
  }
  renderApp();
  watchServerChanges();
}

if (SERVER_MODE) {
  startWithServer();
} else {
  renderApp();
  // Auto-update service worker when new version is available
  registerSW({ immediate: true });
}
