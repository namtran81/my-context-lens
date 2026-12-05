import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_APPEARANCE,
  FONT_SIZE_MIN,
  FONT_SIZE_MAX,
  SWATCHES,
  INITIAL_ATTRS_PLACEHOLDER,
  INITIAL_JSON_PLACEHOLDER,
  normalizeHexColor,
  normalizeAppearance,
  contrastRatio,
  buildInitialAppearanceAttrs,
  hydrateAppearanceHtml
} from '../lib/appearance.mjs';

test('normalizeHexColor expands 3-digit hex, lowercases 6-digit hex, and rejects invalid payloads', () => {
  assert.equal(normalizeHexColor('#FFF'), '#ffffff');
  assert.equal(normalizeHexColor('  #AbC123 '), '#abc123');
  assert.equal(normalizeHexColor(''), '');
  assert.equal(normalizeHexColor(null), '');
  assert.equal(normalizeHexColor('red'), '');
  assert.equal(normalizeHexColor('#12345'), '');
  assert.equal(normalizeHexColor('#fff; background: red'), '');
  assert.equal(normalizeHexColor('rgb(0,0,0)'), '');
});

test('normalizeAppearance validates theme, clamps fontSize, sanitizes fontColor, and honors fallback', () => {
  assert.deepEqual(normalizeAppearance(null), DEFAULT_APPEARANCE);

  assert.deepEqual(normalizeAppearance({
    theme: ' LIGHT ',
    fontSize: 15.6,
    fontColor: '#1E3A8A'
  }), {
    theme: 'light',
    fontSize: 16,
    fontColor: '#1e3a8a'
  });

  assert.deepEqual(normalizeAppearance({
    theme: 'invalid',
    fontSize: 4,
    fontColor: 'not-a-color'
  }), {
    theme: 'auto',
    fontSize: FONT_SIZE_MIN,
    fontColor: ''
  });

  assert.deepEqual(normalizeAppearance({
    theme: 'dark',
    fontSize: '99'
  }), {
    theme: 'dark',
    fontSize: FONT_SIZE_MAX,
    fontColor: ''
  });

  const customFallback = { theme: 'dark', fontSize: 14, fontColor: '#e2e8f0' };
  assert.deepEqual(normalizeAppearance({ theme: 'bogus', fontSize: 'NaN', fontColor: 'bad' }, customFallback), {
    theme: 'dark',
    fontSize: 14,
    fontColor: ''
  });
  assert.deepEqual(normalizeAppearance({}, customFallback), customFallback);
});

test('contrastRatio computes WCAG 2.1 ratios and curated swatches satisfy >= 4.5:1', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.01);
  assert.equal(contrastRatio('#123456', '#123456'), 1);
  assert.ok(Number.isNaN(contrastRatio('bad', '#ffffff')));

  for (const s of SWATCHES.dark) {
    assert.ok(contrastRatio(s.hex, '#09090b') >= 4.5, `Dark swatch ${s.hex} vs body`);
    assert.ok(contrastRatio(s.hex, '#18181b') >= 4.5, `Dark swatch ${s.hex} vs card`);
  }
  for (const s of SWATCHES.light) {
    assert.ok(contrastRatio(s.hex, '#f8fafc') >= 4.5, `Light swatch ${s.hex} vs body`);
    assert.ok(contrastRatio(s.hex, '#ffffff') >= 4.5, `Light swatch ${s.hex} vs card`);
  }
});

test('hydrateAppearanceHtml injects root attrs and escaped JSON without leaving placeholders', () => {
  const sampleHtml = [
    `<html lang="en"${INITIAL_ATTRS_PLACEHOLDER}>`,
    `<head><title>Test</title></head>`,
    `<body>`,
    `<script id="mcl-initial-appearance" type="application/json">${INITIAL_JSON_PLACEHOLDER}</script>`,
    `</body></html>`
  ].join('\n');

  const hydrated = hydrateAppearanceHtml(sampleHtml, {
    theme: 'light',
    fontSize: 15,
    fontColor: '#1e3a8a'
  });

  assert.ok(!hydrated.includes(INITIAL_ATTRS_PLACEHOLDER));
  assert.ok(!hydrated.includes(INITIAL_JSON_PLACEHOLDER));
  assert.match(hydrated, /data-mcl-theme-pref="light"/);
  assert.match(hydrated, /data-mcl-resolved-theme="light"/);
  assert.match(hydrated, /data-mcl-custom-color="1"/);
  assert.match(hydrated, /style="--mcl-font-scale:1\.25;--mcl-custom-fg:#1e3a8a"/);
  assert.match(hydrated, /"theme":"light","fontSize":15,"fontColor":"#1e3a8a"/);

  const autoAttrs = buildInitialAppearanceAttrs({ theme: 'auto', fontSize: 12, fontColor: '' });
  assert.equal(autoAttrs, ' data-mcl-theme-pref="auto" style="--mcl-font-scale:1"');
  assert.ok(!autoAttrs.includes('data-mcl-resolved-theme'));
  assert.ok(!autoAttrs.includes('data-mcl-custom-color'));
});
