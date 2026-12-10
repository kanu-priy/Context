(function () {
  try {
    var p = localStorage.getItem('context_theme_palette_v1') || 'studio';
    var m = localStorage.getItem('context_theme_mode_v1') || 'light';
    var resolved =
      m === 'system'
        ? window.matchMedia('(prefers-color-scheme: dark)').matches
          ? 'dark'
          : 'light'
        : m;
    document.documentElement.setAttribute('data-palette', p);
    document.documentElement.setAttribute('data-theme', resolved);
  } catch (e) {}
})();
