// Thème clair ou sombre : le choix de l'utilisateur, sinon celui de son appareil
const KEY = 'hospiplan-theme';

export function currentTheme() {
  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch { /* stockage indisponible */ }
  return saved || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
}

export function applyTheme(theme, save = false) {
  document.documentElement.dataset.theme = theme;
  if (save) { try { localStorage.setItem(KEY, theme); } catch { /* stockage indisponible */ } }
}
