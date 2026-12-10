import React, { useEffect, useState } from 'react';
import ReactDOM from 'react-dom/client';
import '../app/styles/tokens.css';
import '../app/styles/global.css';
import './landing.css';
import { ThemeMode, ThemePalette } from '../app/types';
import { LandingPage } from './LandingPage';

export const StandaloneLanding: React.FC = () => {
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem('context_theme_mode_v1');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });
  const [palette, setPalette] = useState<ThemePalette>(() => {
    try {
      const saved = window.localStorage.getItem('context_theme_palette_v1');
      return saved === 'orbit' || saved === 'greenhouse' || saved === 'archive' ? saved : 'studio';
    } catch {
      return 'studio';
    }
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    document.documentElement.setAttribute('data-palette', palette);
    try {
      window.localStorage.setItem('context_theme_mode_v1', theme);
      window.localStorage.setItem('context_theme_palette_v1', palette);
    } catch {
      // ignore
    }
  }, [palette, theme]);

  return (
    <LandingPage
      theme={theme}
      palette={palette}
      onSelectPalette={setPalette}
      onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
      onEnterApp={(view) => {
        const suffix = view ? `?view=${view}` : '?view=current-tabs';
        window.location.href = `./index.html${suffix}`;
      }}
    />
  );
};

ReactDOM.createRoot(document.getElementById('landing-root')!).render(
  <React.StrictMode>
    <StandaloneLanding />
  </React.StrictMode>
);
