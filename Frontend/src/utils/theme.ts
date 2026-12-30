/** Colour theme. index.html applies the saved choice before the first paint; keep the two in step. */
export type Theme = 'system' | 'light' | 'dark';

const KEY = 'timings_theme';
const BAR = { light: '#f6f7f8', dark: '#0d1014' };

export const THEME_OPTIONS: { value: Theme; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

export function getTheme(): Theme {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'system') return saved;
  } catch {
    /* storage unavailable */
  }
  return 'dark';
}

const prefersLight = () => window.matchMedia?.('(prefers-color-scheme: light)');

function apply() {
  const theme = getTheme();
  const light = theme === 'light' || (theme === 'system' && !!prefersLight()?.matches);
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? BAR.light : BAR.dark);
}

export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    /* storage unavailable */
  }
  apply();
}

/** Follow the device when it switches between light and dark. */
export function watchTheme() {
  apply();
  prefersLight()?.addEventListener?.('change', apply);
}
