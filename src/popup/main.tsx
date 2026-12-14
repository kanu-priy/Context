import React from 'react';
import ReactDOM from 'react-dom/client';
import '../app/styles/tokens.css';
import '../app/styles/global.css';
import './popup.css';
import { PopupApp } from './PopupApp';
import { ErrorBoundary } from '../app/components/ErrorBoundary';

ReactDOM.createRoot(document.getElementById('popup-root')!).render(
  <React.StrictMode>
    <ErrorBoundary surfaceName="popup">
      <PopupApp />
    </ErrorBoundary>
  </React.StrictMode>
);
