import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { hydrateTheme } from './shared/stores/portalStore';
import '@fontsource-variable/inter';
import '@fontsource-variable/space-grotesk';
import '@fontsource-variable/jetbrains-mono';
import './index.css';

hydrateTheme();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
