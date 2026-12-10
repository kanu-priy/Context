import React from 'react';
import ReactDOM from 'react-dom/client';
import '../app/styles/tokens.css';
import '../app/styles/global.css';
import { SidePanelApp } from './SidePanelApp';

ReactDOM.createRoot(document.getElementById('sidepanel-root')!).render(
  <React.StrictMode>
    <SidePanelApp />
  </React.StrictMode>
);
