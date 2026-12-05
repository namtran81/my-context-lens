export const VALID_THEMES = Object.freeze(['auto', 'dark', 'light']);
export const FONT_SIZE_MIN = 10;
export const FONT_SIZE_MAX = 18;
export const FONT_SIZE_DEFAULT = 12;

export const DEFAULT_APPEARANCE = Object.freeze({
  theme: 'auto',
  fontSize: FONT_SIZE_DEFAULT,
  fontColor: ''
});

export const SWATCHES = Object.freeze({
  dark: Object.freeze([
    Object.freeze({ hex: '#f4f4f5', label: 'Crisp Zinc' }),
    Object.freeze({ hex: '#e2e8f0', label: 'Soft Slate' }),
    Object.freeze({ hex: '#fef3c7', label: 'Warm Cream' }),
    Object.freeze({ hex: '#bae6fd', label: 'Ice Sky' }),
    Object.freeze({ hex: '#bbf7d0', label: 'Soft Mint' }),
    Object.freeze({ hex: '#fde68a', label: 'Soft Amber' })
  ]),
  light: Object.freeze([
    Object.freeze({ hex: '#0f172a', label: 'Deep Slate' }),
    Object.freeze({ hex: '#27272a', label: 'Charcoal' }),
    Object.freeze({ hex: '#3f2e21', label: 'Warm Espresso' }),
    Object.freeze({ hex: '#1e3a8a', label: 'Deep Navy' }),
    Object.freeze({ hex: '#064e3b', label: 'Deep Forest' }),
    Object.freeze({ hex: '#7f1d1d', label: 'Deep Burgundy' })
  ])
});

export const INITIAL_ATTRS_PLACEHOLDER = '<!-- INITIAL_APPEARANCE_ATTRS -->';
export const INITIAL_JSON_PLACEHOLDER = '<!-- INITIAL_APPEARANCE_JSON -->';

/**
 * Normalize a CSS hex color string to lowercase `#rrggbb`, or `''` if empty/invalid.
 */
export function normalizeHexColor(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    const r = trimmed[1];
    const g = trimmed[2];
    const b = trimmed[3];
    return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
  }
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) {
    return trimmed.toLowerCase();
  }
  return '';
}

/**
 * Sanitize and clamp HUD appearance settings into a valid Appearance Profile.
 */
export function normalizeAppearance(raw, fallback = DEFAULT_APPEARANCE) {
  const base = fallback && typeof fallback === 'object' ? fallback : DEFAULT_APPEARANCE;
  const baseTheme = typeof base.theme === 'string' && VALID_THEMES.includes(base.theme)
    ? base.theme
    : DEFAULT_APPEARANCE.theme;
  const baseSize = typeof base.fontSize === 'number' && Number.isFinite(base.fontSize)
    ? Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(base.fontSize)))
    : FONT_SIZE_DEFAULT;
  const baseColor = normalizeHexColor(base.fontColor);

  const obj = raw && typeof raw === 'object' ? raw : {};

  const rawTheme = typeof obj.theme === 'string' ? obj.theme.trim().toLowerCase() : '';
  const theme = VALID_THEMES.includes(rawTheme) ? rawTheme : baseTheme;

  let fontSize = baseSize;
  if (typeof obj.fontSize === 'number' && Number.isFinite(obj.fontSize)) {
    fontSize = Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(obj.fontSize)));
  } else if (typeof obj.fontSize === 'string' && obj.fontSize.trim() !== '') {
    const parsed = Number(obj.fontSize);
    if (Number.isFinite(parsed)) {
      fontSize = Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, Math.round(parsed)));
    }
  }

  const fontColor = Object.prototype.hasOwnProperty.call(obj, 'fontColor')
    ? normalizeHexColor(obj.fontColor)
    : baseColor;

  return { theme, fontSize, fontColor };
}

function hexToRgb(hex) {
  const norm = normalizeHexColor(hex);
  if (!norm) return null;
  return {
    r: parseInt(norm.slice(1, 3), 16),
    g: parseInt(norm.slice(3, 5), 16),
    b: parseInt(norm.slice(5, 7), 16)
  };
}

function relativeLuminance(rgb) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(rgb.r) + 0.7152 * toLinear(rgb.g) + 0.0722 * toLinear(rgb.b);
}

/**
 * Compute WCAG 2.1 contrast ratio (`1` to `21`) between two hex colors, or `NaN` if invalid.
 */
export function contrastRatio(hexA, hexB) {
  const rgbA = hexToRgb(hexA);
  const rgbB = hexToRgb(hexB);
  if (!rgbA || !rgbB) return Number.NaN;
  const lumA = relativeLuminance(rgbA);
  const lumB = relativeLuminance(rgbB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Build initial `<html>` attributes for zero-flicker first paint.
 */
export function buildInitialAppearanceAttrs(appearance) {
  const normalized = normalizeAppearance(appearance);
  const scale = Number((normalized.fontSize / FONT_SIZE_DEFAULT).toFixed(4));
  const styleParts = [`--mcl-font-scale:${scale}`];
  if (normalized.fontColor) {
    styleParts.push(`--mcl-custom-fg:${normalized.fontColor}`);
  }
  const attrs = [
    `data-mcl-theme-pref="${normalized.theme}"`,
    ...(normalized.theme === 'dark' || normalized.theme === 'light'
      ? [`data-mcl-resolved-theme="${normalized.theme}"`]
      : []),
    ...(normalized.fontColor ? ['data-mcl-custom-color="1"'] : []),
    `style="${styleParts.join(';')}"`
  ];
  return ` ${attrs.join(' ')}`;
}

/**
 * Hydrate the active Appearance Profile into the MCP App HTML template.
 */
export function hydrateAppearanceHtml(html, appearance) {
  const normalized = normalizeAppearance(appearance);
  const attrs = buildInitialAppearanceAttrs(normalized);
  const json = JSON.stringify(normalized).replace(/</g, '\\u003c');

  let out = String(html || '');
  out = out.replace(INITIAL_ATTRS_PLACEHOLDER, () => attrs);
  out = out.replace(INITIAL_JSON_PLACEHOLDER, () => json);
  return out;
}
