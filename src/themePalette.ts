export interface ThemeSwatch {
  id: string;
  hex: string;
}

export type ThemeColorRole = 'primary' | 'secondary';

export interface ThemePaletteSelection {
  palette: ThemeSwatch[];
  activeIndex: number;
}

export type ThemePalettes = Record<ThemeColorRole, ThemePaletteSelection>;

export const DEFAULT_THEME_PALETTE: ThemeSwatch[] = [
  { id: 'c1', hex: '#bff55c' },
  { id: 'c2', hex: '#bb2649' },
  { id: 'c3', hex: '#1abccb' },
  { id: 'c4', hex: '#8b1e2d' },
  { id: 'c5', hex: '#a78bfa' },
  { id: 'c6', hex: '#7dd3fc' },
  { id: 'c7', hex: '#f48fb1' },
  { id: 'c8', hex: '#fb923c' },
];
const DEFAULT_SECONDARY_INDEX = 0;
const LAST_SECONDARY_INDEX = DEFAULT_THEME_PALETTE.length - 1;
export const DEFAULT_SECONDARY_HEX = '#ebbc63';
export const DEFAULT_SECONDARY_PALETTE: ThemeSwatch[] = DEFAULT_THEME_PALETTE.map(({ hex }, index) => ({
  id: 's' + (index + 1),
  hex: index === DEFAULT_SECONDARY_INDEX ? DEFAULT_SECONDARY_HEX : hex,
}));

const ACCENT_CONTRAST = {
  text: { light: '#b9bec0', dark: '#36383b', minimum: 4.8 },
  signal: { light: '#d4d6d3', dark: '#161719', minimum: 1.8 },
};

export function normalizeHex(raw: string): string | null {
  const s = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(s)) return `#${s.toLowerCase()}`;
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    return `#${s[0]}${s[0]}${s[1]}${s[1]}${s[2]}${s[2]}`.toLowerCase();
  }
  return null;
}

function channels(hex: string) {
  return [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
}

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const aLuminance = luminance(a);
  const bLuminance = luminance(b);
  return (Math.max(aLuminance, bLuminance) + 0.05) / (Math.min(aLuminance, bLuminance) + 0.05);
}

export function computeContrastInk(hex: string): '#000000' | '#ffffff' {
  const clean = normalizeHex(hex) || DEFAULT_THEME_PALETTE[0].hex;
  return contrast(clean, '#000000') >= contrast(clean, '#ffffff') ? '#000000' : '#ffffff';
}

export function fitAccent(hex: string, surface: string, minimum: number) {
  if (contrast(hex, surface) >= minimum) return hex;

  const source = channels(hex);
  const toward = computeContrastInk(surface) === '#000000' ? 0 : 255;
  const mix = (amount: number) => '#' + source.map((channel) =>
    Math.round(channel + (toward - channel) * amount / 255).toString(16).padStart(2, '0'),
  ).join('');
  let low = 1;
  let high = 255;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (contrast(mix(mid), surface) >= minimum) high = mid;
    else low = mid + 1;
  }
  return mix(low);
}

function accentInks(hex: string, role: keyof typeof ACCENT_CONTRAST) {
  const { light, dark, minimum } = ACCENT_CONTRAST[role];
  return { light: fitAccent(hex, light, minimum), dark: fitAccent(hex, dark, minimum) };
}

export function buildThemeVars(primaryHex: string, secondaryHex: string, mode: 'light' | 'dark') {
  const primary = normalizeHex(primaryHex) || DEFAULT_THEME_PALETTE[0].hex;
  const secondary = normalizeHex(secondaryHex) || DEFAULT_SECONDARY_HEX;
  const ink = accentInks(primary, 'text');
  const signal = accentInks(primary, 'signal');
  const secondaryInk = accentInks(secondary, 'text');
  const secondarySignal = accentInks(secondary, 'signal');
  const primaryReadsOnDark = contrast(primary, '#1c1d1f') >= 3;
  return {
    '--workshop-accent': primary,
    '--accent': primary,
    '--accent-ink': computeContrastInk(primary),
    '--accent-on-light': ink.light,
    '--accent-on-dark': ink.dark,
    '--accent-signal-on-light': signal.light,
    '--accent-signal-on-dark': signal.dark,
    '--ws-accent-signal': signal[mode],
    '--accent-foreground': primary,
    '--accent-tint': primary,
    '--accent-lamp-surface': primaryReadsOnDark ? 'var(--ws-panel)' : '#fff',
    '--accent-lamp-label': primaryReadsOnDark ? 'var(--ws-ink-1)' : '#171717',
    '--ws-accent-text': ink[mode],
    '--accent-soft': `color-mix(in srgb, ${primary} ${mode === 'light' ? 12 : 14}%, transparent)`,
    '--accent-glow': `color-mix(in srgb, ${primary} 45%, transparent)`,
    '--secondary-accent': secondary,
    '--secondary-ink': computeContrastInk(secondary),
    '--secondary-on-light': secondaryInk.light,
    '--secondary-on-dark': secondaryInk.dark,
    '--ws-secondary-text': secondaryInk[mode],
    '--ws-secondary-signal': secondarySignal[mode],
    '--secondary-soft': `color-mix(in srgb, ${secondary} 12%, transparent)`,
    '--secondary-glow': `color-mix(in srgb, ${secondary} 40%, transparent)`,
  };
}
