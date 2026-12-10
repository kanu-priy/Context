import React from 'react';
import ReactDOM from 'react-dom/client';
import '../app/styles/tokens.css';
import '../app/styles/global.css';
import './popup.css';
import { PopupApp } from './PopupApp';

ReactDOM.createRoot(document.getElementById('popup-root')!).render(
  <React.StrictMode>
    <PopupApp />
  </React.StrictMode>
);
