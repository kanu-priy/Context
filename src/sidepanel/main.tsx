import React from 'react';
import ReactDOM from 'react-dom/client';
import '../app/styles/tokens.css';
import '../app/styles/global.css';
import { SidePanelApp } from './SidePanelApp';
import { ErrorBoundary } from '../app/components/ErrorBoundary';

ReactDOM.createRoot(document.getElementById('sidepanel-root')!).render(
  <React.StrictMode>
    <ErrorBoundary surfaceName="sidepanel">
      <SidePanelApp />
    </ErrorBoundary>
  </React.StrictMode>
);
