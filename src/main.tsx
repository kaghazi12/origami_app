import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import '@fontsource-variable/instrument-sans/wdth.css';
import '@fontsource/ibm-plex-mono/400.css';
import App from './App';
import { installLinkHandling, redirectHashLink } from './router';
import './index.css';

// old #/… links move to their path before the first render; in-app links navigate without reloading
redirectHashLink();
installLinkHandling();

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
