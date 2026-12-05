import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables
} from '@modelcontextprotocol/ext-apps';
import {
  DEFAULT_APPEARANCE,
  FONT_SIZE_MIN,
  FONT_SIZE_MAX,
  FONT_SIZE_DEFAULT,
  SWATCHES,
  normalizeAppearance,
  contrastRatio
} from '../../lib/appearance.mjs';

// Formatting helpers
const fmt = (n) => (Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '—');
const fmtPct = (v) => (Number.isFinite(v) ? `${v.toFixed(1)}%` : '—');
const pct = (n, w) => (
  Number.isFinite(n) && Number.isFinite(w) && w > 0
    ? `${((n / w) * 100).toFixed(1)}%`
    : '—'
);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

function formatDuration(ms) {
  const totalSec = Math.max(0, Math.round((ms || 0) / 1000));
  if (totalSec < 60) return `${totalSec}s`;
  const totalMin = Math.floor(totalSec / 60);
  if (totalMin < 60) return `${totalMin}m`;
  const hrs = Math.floor(totalMin / 60);
  const remMin = totalMin % 60;
  return remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h`;
}

function formatEventCause(event) {
  if (!event) return '';
  let base;
  if (event.cause === 'ttl_expiry') {
    base = `Likely TTL expiry · idle ${formatDuration(event.idleMs)}`;
  } else if (event.cause === 'compaction') {
    base = 'Compaction reset';
  } else if (event.cause === 'model_switch') {
    base = 'Model switch';
  } else {
    base = 'Prefix invalidated';
  }
  return event.tokensLost > 0
    ? `${base} · ${fmt(event.tokensLost)} tokens dropped`
    : base;
}

const COLOR_CLASSES = {
  blue: { bg: 'bg-blue-500', dot: 'bg-blue-500' },
  emerald: { bg: 'bg-emerald-500', dot: 'bg-emerald-500' },
  amber: { bg: 'bg-amber-500', dot: 'bg-amber-500' },
  cyan: { bg: 'bg-cyan-500', dot: 'bg-cyan-500' },
  indigo: { bg: 'bg-indigo-400', dot: 'bg-indigo-400' },
  purple: { bg: 'bg-purple-400', dot: 'bg-purple-400' }
};

const PROMPT_CACHE_PILLS = {
  warm: { label: 'Warm', cls: 'pc-pill-warm' },
  cold: { label: 'Cold', cls: 'pc-pill-cold' },
  reset: { label: 'Reset', cls: 'pc-pill-reset' },
  break: { label: 'Break', cls: 'pc-pill-break' },
  unavailable: { label: 'Unavailable', cls: 'pc-pill-muted' },
  waiting: { label: '—', cls: 'pc-pill-muted' }
};

// State retention across polls
const expandedIds = new Set();
let promptCacheHistoryOpen = false;
let lastPromptCacheConvId = null;
let currentData = null;
let currentBrainPath = '';
let manualSessionId = null;
let recentConversations = [];
let activeConversationId = '';
let lastDropdownKey = '';
let statsInFlight = null;
let compactArmedTimer = null;
let noticeHideTimer = null;

// HUD Appearance state & host theme tracking
const mediaQuery = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: light)')
  : null;
let hostTheme = mediaQuery?.matches ? 'light' : 'dark';
let appearanceState = readInitialAppearance();
let appearancePersistTimer = null;
let appearanceSaveInFlight = false;
let appearanceContrastFrame = null;
let renderedSwatchTheme = '';

function readInitialAppearance() {
  try {
    const el = document.getElementById('mcl-initial-appearance');
    const raw = el ? el.textContent.trim() : '';
    if (raw && !raw.startsWith('<!--')) {
      return normalizeAppearance(JSON.parse(raw));
    }
  } catch {}
  return { ...DEFAULT_APPEARANCE };
}

function resolveTheme(pref) {
  if (pref === 'dark' || pref === 'light') return pref;
  return hostTheme === 'light' ? 'light' : 'dark';
}

function parseCssColorToHex(cssColor) {
  if (typeof cssColor !== 'string') return '';
  const m = cssColor.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (!m) return '';
  if (m[4] !== undefined && Number(m[4]) === 0) return '';
  const toHex = (n) => Math.min(255, Math.max(0, Number(n))).toString(16).padStart(2, '0');
  return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
}

function updateContrastBanner() {
  const contrastWarn = document.getElementById('mcl-contrast-warning');
  const contrastMsg = document.getElementById('mcl-contrast-msg');
  if (!contrastWarn) return;

  if (!appearanceState.fontColor) {
    contrastWarn.hidden = true;
    return;
  }
  if (appearanceContrastFrame) {
    cancelAnimationFrame(appearanceContrastFrame);
  }
  appearanceContrastFrame = requestAnimationFrame(() => {
    appearanceContrastFrame = null;
    const bBg = document.body ? parseCssColorToHex(getComputedStyle(document.body).backgroundColor) : '';
    const cardEl = document.querySelector('.bg-surface-secondary');
    const cBg = cardEl ? parseCssColorToHex(getComputedStyle(cardEl).backgroundColor) : '';
    const ratios = [bBg, cBg]
      .filter(Boolean)
      .map((bg) => contrastRatio(appearanceState.fontColor, bg))
      .filter((r) => Number.isFinite(r));
    if (ratios.length === 0) {
      contrastWarn.hidden = true;
      return;
    }
    const minRatio = Math.min(...ratios);
    if (minRatio < 4.5) {
      if (contrastMsg) {
        contrastMsg.textContent = `Low contrast (${minRatio.toFixed(1)}:1) on current theme`;
      }
      contrastWarn.hidden = false;
    } else {
      contrastWarn.hidden = true;
    }
  });
}

function renderSwatches(resolved) {
  const swatchesWrap = document.getElementById('mcl-swatches');
  if (!swatchesWrap) return;

  if (renderedSwatchTheme !== resolved) {
    const list = SWATCHES[resolved] || SWATCHES.dark;
    swatchesWrap.innerHTML = '';
    for (const item of list) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mcl-swatch';
      btn.style.backgroundColor = item.hex;
      btn.title = `${item.label} (${item.hex})`;
      btn.setAttribute('aria-label', item.label);
      btn.setAttribute('data-mcl-swatch', item.hex);
      btn.addEventListener('click', () => {
        applyAppearanceState({ ...appearanceState, fontColor: item.hex }, { persist: 'immediate' });
      });
      swatchesWrap.appendChild(btn);
    }
    renderedSwatchTheme = resolved;
  }

  for (const btn of swatchesWrap.children) {
    btn.setAttribute('aria-pressed', String(appearanceState.fontColor === btn.getAttribute('data-mcl-swatch')));
  }
}

function syncAppearanceControls(resolved) {
  const themeBtns = document.querySelectorAll('[data-mcl-theme]');
  for (const btn of themeBtns) {
    btn.setAttribute('aria-pressed', String(btn.getAttribute('data-mcl-theme') === appearanceState.theme));
  }

  const slider = document.getElementById('mcl-font-slider');
  const fontSizeVal = document.getElementById('mcl-font-size-val');
  const btnDec = document.getElementById('mcl-font-dec');
  const btnInc = document.getElementById('mcl-font-inc');
  if (slider) slider.value = String(appearanceState.fontSize);
  if (fontSizeVal) fontSizeVal.textContent = `${appearanceState.fontSize}px`;
  if (btnDec) btnDec.disabled = appearanceState.fontSize <= FONT_SIZE_MIN;
  if (btnInc) btnInc.disabled = appearanceState.fontSize >= FONT_SIZE_MAX;

  const btnAutoColor = document.getElementById('mcl-color-auto');
  const fontColorVal = document.getElementById('mcl-font-color-val');
  const colorPicker = document.getElementById('mcl-color-picker');
  if (btnAutoColor) btnAutoColor.setAttribute('aria-pressed', String(!appearanceState.fontColor));
  if (fontColorVal) fontColorVal.textContent = appearanceState.fontColor || 'Auto';
  if (colorPicker) {
    const fallbackPicker = resolved === 'light' ? '#0f172a' : '#f4f4f5';
    const nextPicker = appearanceState.fontColor || fallbackPicker;
    if (String(colorPicker.value || '').toLowerCase() !== nextPicker) {
      colorPicker.value = nextPicker;
    }
  }
  renderSwatches(resolved);
}

function applyAppearanceDom() {
  const root = document.documentElement;
  const resolved = resolveTheme(appearanceState.theme);
  const scale = Number((appearanceState.fontSize / FONT_SIZE_DEFAULT).toFixed(4));

  root.setAttribute('data-mcl-theme-pref', appearanceState.theme);
  root.setAttribute('data-mcl-resolved-theme', resolved);
  root.style.setProperty('--mcl-font-scale', String(scale));

  if (appearanceState.fontColor) {
    root.setAttribute('data-mcl-custom-color', '1');
    root.style.setProperty('--mcl-custom-fg', appearanceState.fontColor);
  } else {
    root.removeAttribute('data-mcl-custom-color');
    root.style.removeProperty('--mcl-custom-fg');
  }

  applyDocumentTheme(resolved);
  syncAppearanceControls(resolved);
  updateContrastBanner();
}

async function persistAppearance(next) {
  appearanceSaveInFlight = true;
  try {
    await app.callServerTool({
      name: 'save_appearance',
      arguments: next
    });
  } catch (err) {
    console.error('Failed saving HUD appearance:', err);
  } finally {
    appearanceSaveInFlight = false;
  }
}

function applyAppearanceState(nextRaw, { persist = 'immediate', fromServer = false } = {}) {
  if (fromServer && (appearancePersistTimer || appearanceSaveInFlight)) {
    return;
  }
  const next = normalizeAppearance(nextRaw);
  const changed = next.theme !== appearanceState.theme
    || next.fontSize !== appearanceState.fontSize
    || next.fontColor !== appearanceState.fontColor;

  if (!changed) {
    if (!fromServer && persist === 'immediate' && appearancePersistTimer) {
      clearTimeout(appearancePersistTimer);
      appearancePersistTimer = null;
      persistAppearance(appearanceState);
    }
    return;
  }

  appearanceState = next;
  applyAppearanceDom();
  if (fromServer) return;

  if (appearancePersistTimer) {
    clearTimeout(appearancePersistTimer);
    appearancePersistTimer = null;
  }
  if (persist === 'debounced') {
    appearancePersistTimer = setTimeout(() => {
      appearancePersistTimer = null;
      persistAppearance(appearanceState);
    }, 120);
  } else {
    persistAppearance(appearanceState);
  }
}

function setAppearancePanelOpen(open) {
  const panel = document.getElementById('mcl-appearance-panel');
  const btnToggle = document.getElementById('mcl-settings-btn');
  if (!panel || !btnToggle) return;
  panel.hidden = !open;
  btnToggle.setAttribute('aria-expanded', String(open));
  if (open) updateContrastBanner();
}

function applyHostContext(ctx) {
  if (!ctx) return;
  if (ctx.theme === 'light' || ctx.theme === 'dark') {
    hostTheme = ctx.theme;
  }
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  applyAppearanceDom();
}

function showNotice(msg, durationMs = 5000) {
  const banner = document.getElementById('notice-banner');
  if (!banner) return;
  banner.textContent = msg;
  banner.classList.remove('hidden');
  if (noticeHideTimer) {
    clearTimeout(noticeHideTimer);
    noticeHideTimer = null;
  }
  if (durationMs > 0) {
    noticeHideTimer = setTimeout(() => {
      banner.classList.add('hidden');
      noticeHideTimer = null;
    }, durationMs);
  }
}

function toggleCategory(catId) {
  if (expandedIds.has(catId)) {
    expandedIds.delete(catId);
  } else {
    expandedIds.add(catId);
  }
  if (currentData) {
    renderCategories(currentData);
  }
}

async function copySessionPath() {
  const path = currentBrainPath || currentData?.brainPath || '';
  if (!path) return;

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(path);
      const textSpan = document.getElementById('conv-text');
      const prev = textSpan ? textSpan.textContent : '';
      if (textSpan) {
        textSpan.textContent = 'Copied Path!';
        setTimeout(() => {
          textSpan.textContent = prev;
        }, 1800);
      }
      return;
    }
  } catch {}

  showNotice(`Session folder path: ${path}`, 10000);
}

function updateSessionSelectDropdown() {
  const select = document.getElementById('session-select');
  if (!select) return;
  // Rebuilding while the user has the list open closes it, so skip that and unchanged lists.
  if (document.activeElement === select) return;
  const autoLabel = 'Auto (Latest)';
  const key = `${autoLabel}|${manualSessionId || ''}|${recentConversations.map((c) => c.id).join(',')}`;
  if (key === lastDropdownKey) return;
  lastDropdownKey = key;

  let optionsHtml = `<option value="">${autoLabel}</option>`;
  for (const conv of recentConversations) {
    const shortId = conv.id.slice(0, 8);
    const isSelected = manualSessionId === conv.id ? 'selected' : '';
    optionsHtml += `<option value="${esc(conv.id)}" ${isSelected}>${esc(shortId)}</option>`;
  }
  select.innerHTML = optionsHtml;
  if (manualSessionId) {
    select.value = manualSessionId;
  }
}

function renderCategories(data) {
  const container = document.getElementById('categories-container');
  if (!container) return;
  const categories = data.categories || [];
  const windowTokens = data.window || 1048576;

  let html = '';
  for (const cat of categories) {
    const colorStyle = COLOR_CLASSES[cat.color] || COLOR_CLASSES.blue;
    const hasItems = Array.isArray(cat.items) && cat.items.length > 0;
    const isExpanded = expandedIds.has(cat.id);
    const cursorClass = hasItems ? 'cursor-pointer hover-surface' : '';
    const toggleAttr = hasItems ? `data-cat-toggle="${esc(cat.id)}"` : '';

    html += `
      <div class="p-1.5 rounded transition-colors ${cursorClass}" ${toggleAttr} title="${hasItems ? 'Click to toggle itemized list' : esc(cat.label)}">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-2 overflow-hidden">
            <span class="w-2.5 h-2.5 rounded-sm ${colorStyle.bg} shrink-0"></span>
            <span class="font-medium truncate">${esc(cat.label)}</span>
            <span class="text-[9px] px-1 py-0.2 rounded bg-surface-tertiary text-secondary font-mono shrink-0">${esc(cat.kind)}</span>
            ${hasItems ? `<span class="text-[10px] text-tertiary font-mono shrink-0">(${cat.items.length})</span>` : ''}
          </div>
          <div class="flex items-center gap-2 font-mono text-[11px] shrink-0">
            <span class="text-secondary">${fmt(cat.tokens)}</span>
            <span class="font-semibold w-12 text-right">${pct(cat.tokens, windowTokens)}</span>
          </div>
        </div>
    `;

    if (hasItems) {
      html += `
        <div id="sub-${esc(cat.id)}" class="${isExpanded ? '' : 'hidden'} mt-2 pl-4 pr-1 py-1 space-y-1 text-[11px] text-secondary font-mono border-l border-secondary ml-1.5 max-h-48 overflow-y-auto">
          ${cat.items.map((item) => `
            <div class="flex justify-between items-center py-1 px-1 rounded hover-subtle transition-colors border-b border-subtle" title="${esc(item.hint || item.label)}">
              <span class="truncate max-w-[210px] text-primary font-normal">${esc(item.label)}</span>
              <span class="text-secondary font-mono text-right shrink-0">${fmt(item.tokens)}</span>
            </div>
          `).join('')}
        </div>
      `;
    }

    html += '</div>';
  }

  // Available window row at bottom of breakdown
  const freeTokens = data.free;
  html += `
    <div class="flex items-center justify-between p-1.5 text-tertiary border-t border-primary pt-2" title="Remaining available token headroom in the context window">
      <div class="flex items-center gap-2">
        <span class="w-2.5 h-2.5 rounded-sm bg-track"></span>
        <span>Available window</span>
      </div>
      <div class="font-mono text-[11px]">${fmt(freeTokens)} free (${pct(freeTokens, windowTokens)})</div>
    </div>
  `;

  // Keep each expanded list's scroll position across the 3s re-render.
  const scrollTops = {};
  container.querySelectorAll('[id^="sub-"]').forEach((el) => {
    scrollTops[el.id] = el.scrollTop;
  });
  container.innerHTML = html;
  for (const [id, top] of Object.entries(scrollTops)) {
    const el = document.getElementById(id);
    if (el) el.scrollTop = top;
  }
}

function renderPromptCache(data) {
  const card = document.getElementById('prompt-cache-card');
  if (!card) return;

  const convId = data?.conversationId || '';
  let prevScrollTop = 0;
  if (convId !== lastPromptCacheConvId) {
    lastPromptCacheConvId = convId;
    promptCacheHistoryOpen = false;
    prevScrollTop = 0;
  } else {
    prevScrollTop = document.getElementById('pc-history-list')?.scrollTop || 0;
  }

  const pc = data?.promptCache || {
    available: false,
    status: 'waiting',
    latest: null,
    cumulative: null,
    breakCount: 0,
    resetCount: 0,
    history: []
  };

  const pill = PROMPT_CACHE_PILLS[pc.status] || PROMPT_CACHE_PILLS.waiting;
  const priorBreaksNote = (pc.status === 'warm' && pc.breakCount > 0)
    ? `<span class="text-[10px] text-secondary font-mono">· ${pc.breakCount} prior ${pc.breakCount === 1 ? 'break' : 'breaks'}</span>`
    : '';

  let html = `
    <div class="flex items-center justify-between border-b border-primary pb-1.5 gap-2">
      <div class="flex items-center gap-1.5 overflow-hidden">
        <span class="font-semibold text-primary">Prompt Cache</span>
        ${priorBreaksNote}
      </div>
      <span class="pc-pill ${pill.cls} shrink-0">${pill.label}</span>
    </div>
  `;

  if (!pc.available) {
    const msg = pc.status === 'unavailable'
      ? "Prompt cache metrics not reported by this session's transcript."
      : 'Waiting for first model request…';
    html += `<div class="text-[11px] text-secondary">${msg}</div>`;
    card.innerHTML = html;
    return;
  }

  if ((pc.status === 'break' || pc.status === 'reset') && pc.latest?.event) {
    const causeCls = pc.status === 'break' ? 'pc-cause-break' : 'pc-cause-reset';
    html += `<div class="border rounded-lg px-2 py-1 text-[11px] ${causeCls}">${esc(formatEventCause(pc.latest.event))}</div>`;
  }

  const latest = pc.latest || {};
  const cum = pc.cumulative || {};
  const latestTotal = (latest.cacheRead || 0) + (latest.cacheWrite || 0) + (latest.freshInput || 0);

  let splitBarHtml = '';
  if (latestTotal > 0) {
    const segs = [
      { label: 'Cache Read', tokens: latest.cacheRead || 0, cls: 'bg-emerald-500' },
      ...(latest.cacheWrite > 0 ? [{ label: 'Cache Write', tokens: latest.cacheWrite, cls: 'bg-cyan-500' }] : []),
      { label: 'Fresh Input', tokens: latest.freshInput || 0, cls: 'bg-zinc-500' }
    ];
    for (const seg of segs) {
      if (seg.tokens <= 0) continue;
      const wPct = Math.max((seg.tokens / latestTotal) * 100, 0.4).toFixed(2);
      splitBarHtml += `<div style="width: ${wPct}%" class="${seg.cls} transition-all duration-300" title="${seg.label}: ${fmt(seg.tokens)} (${pct(seg.tokens, latestTotal)})"></div>`;
    }
  }

  html += `
    <div class="space-y-1">
      <div class="h-2 w-full bg-track rounded-full overflow-hidden flex" title="Latest Model Request input split">
        ${splitBarHtml}
      </div>
      <div class="flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-secondary">
        <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-emerald-500"></span>Cache Read</span>
        ${latest.cacheWrite > 0 ? '<span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-cyan-500"></span>Cache Write</span>' : ''}
        <span class="flex items-center gap-1"><span class="w-2 h-2 rounded-full bg-zinc-500"></span>Fresh Input</span>
      </div>
    </div>

    <div class="grid grid-cols-2 gap-2 pt-0.5">
      <div class="bg-surface-tertiary-soft border border-primary rounded-lg p-2 space-y-0.5">
        <div class="text-[10px] text-secondary font-medium">Latest Request</div>
        <div class="text-sm font-bold font-mono text-success">${fmtPct(latest.hitRatePct)} <span class="text-[10px] font-normal text-secondary">hit rate</span></div>
        <div class="text-[10px] text-primary font-mono">Retention ${fmtPct(latest.retentionPct)}</div>
        <div class="text-[10px] text-secondary font-mono">Read ${fmt(latest.cacheRead)} · Fresh ${fmt(latest.freshInput)}${latest.cacheWrite > 0 ? ` · <span class="text-info">Write ${fmt(latest.cacheWrite)}</span>` : ''}</div>
      </div>

      <div class="bg-surface-tertiary-soft border border-primary rounded-lg p-2 space-y-0.5">
        <div class="text-[10px] text-secondary font-medium">Session Cumulative</div>
        <div class="text-sm font-bold font-mono text-primary">${fmtPct(cum.hitRatePct)} <span class="text-[10px] font-normal text-secondary">hit rate</span></div>
        <div class="text-[10px] text-secondary font-mono">Read ${fmt(cum.cacheRead)} · Fresh ${fmt(cum.freshInput)}${(cum.cacheWrite || 0) > 0 ? ` · <span class="text-info">Write ${fmt(cum.cacheWrite)}</span>` : ''}</div>
        <div class="text-[10px] text-tertiary font-mono">${fmt(cum.requests)} ${cum.requests === 1 ? 'req' : 'reqs'} · ${pc.breakCount || 0} ${(pc.breakCount || 0) === 1 ? 'break' : 'breaks'} · ${pc.resetCount || 0} ${(pc.resetCount || 0) === 1 ? 'reset' : 'resets'}</div>
      </div>
    </div>
  `;

  const history = Array.isArray(pc.history) ? pc.history : [];
  if (history.length > 0) {
    const rowsHtml = history.map((row) => {
      const eventBadge = row.event
        ? `<div class="mt-0.5 flex items-center gap-1.5 flex-wrap">
             <span class="pc-tag ${row.event.kind === 'break' ? 'pc-pill-break' : 'pc-pill-reset'}">${row.event.kind === 'break' ? 'Break' : 'Reset'}</span>
             <span class="text-primary truncate">${esc(formatEventCause(row.event))}</span>
           </div>`
        : '';
      return `
        <div class="py-1 px-1.5 rounded bg-surface-tertiary-soft border-b border-subtle">
          <div class="flex items-center justify-between gap-2">
            <span class="text-primary font-semibold">#${esc(row.step)}</span>
            <span class="text-success">Hit ${fmtPct(row.hitRatePct)}</span>
            <span class="text-secondary">Ret ${fmtPct(row.retentionPct)}</span>
          </div>
          <div class="text-secondary">R ${fmt(row.cacheRead)} / F ${fmt(row.freshInput)}${row.cacheWrite > 0 ? ` / W ${fmt(row.cacheWrite)}` : ''}</div>
          ${eventBadge}
        </div>
      `;
    }).join('');

    html += `
      <div class="border-t border-primary pt-2">
        <button type="button" data-pc-history-toggle class="w-full flex items-center justify-between p-1.5 rounded hover-surface transition-colors text-[11px] text-primary cursor-pointer">
          <span>Request History (${history.length})</span>
          <span class="text-[10px] text-secondary font-mono">${promptCacheHistoryOpen ? 'Hide' : 'Show'}</span>
        </button>
        <div id="pc-history-list" class="${promptCacheHistoryOpen ? '' : 'hidden'} mt-2 space-y-1 text-[10px] font-mono max-h-48 overflow-y-auto pr-1">
          ${rowsHtml}
        </div>
      </div>
    `;
  }

  card.innerHTML = html;
  if (prevScrollTop > 0) {
    const listEl = document.getElementById('pc-history-list');
    if (listEl) listEl.scrollTop = prevScrollTop;
  }
}

function updateUI(data) {
  if (!data) return;

  // Model badge
  const modelBadge = document.getElementById('model-badge');
  if (modelBadge) {
    if (data.model) {
      modelBadge.textContent = data.model;
      modelBadge.title = `Active Model: ${data.model}`;
    } else {
      modelBadge.textContent = '—';
    }
  }

  // Usage Header
  const total = data.total;
  const windowTokens = data.window || 1048576;
  const percentUsedEl = document.getElementById('percent-used');
  if (percentUsedEl) percentUsedEl.textContent = pct(total, windowTokens);
  const ratioEl = document.getElementById('token-ratio');
  if (ratioEl) ratioEl.textContent = `${fmt(total)} / ${fmt(windowTokens)}`;

  // Warnings
  const banner = document.getElementById('warnings-banner');
  if (banner) {
    if (data.warnings && data.warnings.length > 0) {
      banner.innerHTML = data.warnings.map((w) => `<div>${esc(w)}</div>`).join('');
      banner.classList.remove('hidden');
    } else {
      banner.classList.add('hidden');
    }
  }

  // Proportional Segmented Bar
  const barContainer = document.getElementById('segmented-bar');
  const legendContainer = document.getElementById('legend-container');
  const categories = data.categories || [];

  let barHtml = '';
  let legendHtml = '';

  for (const cat of categories) {
    if (!cat.tokens || cat.tokens <= 0) continue;
    const colorStyle = COLOR_CLASSES[cat.color] || COLOR_CLASSES.blue;
    const widthPct = Math.max((cat.tokens / windowTokens) * 100, 0.4).toFixed(2);

    barHtml += `<div style="width: ${widthPct}%" class="${colorStyle.bg} transition-all duration-300" title="${esc(cat.label)}: ${fmt(cat.tokens)} (${pct(cat.tokens, windowTokens)})"></div>`;
    legendHtml += `
      <span class="flex items-center gap-1 cursor-help" title="${esc(cat.label)}: ${fmt(cat.tokens)} (${pct(cat.tokens, windowTokens)})">
        <span class="w-2 h-2 rounded-full ${colorStyle.dot}"></span>
        ${esc(cat.label.split(' ')[0])}
      </span>
    `;
  }
  if (barContainer) barContainer.innerHTML = barHtml;
  if (legendContainer) legendContainer.innerHTML = legendHtml;

  // Autocompact threshold: <= 1 is a fraction of the window, larger is a token count.
  const marker = document.getElementById('autocompact-marker');
  const note = document.getElementById('autocompact-note');
  if (marker && note) {
    const ac = Number(data.autocompact);
    const acTokens = Number.isFinite(ac) && ac > 0 ? (ac <= 1 ? ac * windowTokens : ac) : null;
    if (acTokens !== null && acTokens <= windowTokens) {
      const leftPct = (acTokens / windowTokens) * 100;
      marker.style.left = `calc(${leftPct.toFixed(2)}% - 1px)`;
      marker.title = `Autocompact at ${fmt(acTokens)} tokens`;
      marker.classList.remove('hidden');
      const remaining = Number.isFinite(total) ? acTokens - total : null;
      note.textContent = `Autocompact at ${fmt(acTokens)} (${pct(acTokens, windowTokens)})` +
        (remaining !== null ? (remaining > 0 ? ` · ${fmt(remaining)} to go` : ' · reached') : '');
      note.classList.remove('hidden');
    } else {
      marker.classList.add('hidden');
      note.classList.add('hidden');
    }
  }

  // Render Prompt Cache telemetry card
  renderPromptCache(data);

  // Render Categories Breakdown List
  renderCategories(data);

  // Forecast Next Message
  const fNext = data.forecast?.next;
  const fDelta = data.forecast?.delta;
  const fDeltaText = fDelta !== null && Number.isFinite(fDelta)
    ? (fDelta >= 0 ? '+' : '') + fmt(fDelta)
    : '—';
  const deltaEl = document.getElementById('val-forecast-delta');
  if (deltaEl) deltaEl.textContent = fDeltaText;
  const landingEl = document.getElementById('val-landing');
  if (landingEl) landingEl.textContent = fNext !== null ? fmt(fNext) : '—';

  // Previous Verification
  const v = data.verification || {};
  const prevForecastEl = document.getElementById('stat-prev-forecast');
  if (prevForecastEl) prevForecastEl.textContent = fmt(v.forecast);
  const actualCtxEl = document.getElementById('stat-actual-context');
  if (actualCtxEl) actualCtxEl.textContent = fmt(v.actual);

  const varianceEl = document.getElementById('stat-variance-text');
  if (varianceEl) {
    if (v.delta !== null && Number.isFinite(v.delta) && v.errorPct !== null) {
      const sign = v.delta >= 0 ? '+' : '';
      varianceEl.textContent = `${sign}${fmt(v.delta)} (${v.errorPct}%)`;
    } else {
      varianceEl.textContent = '—';
    }
  }
}

function applySnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return;
  if (Array.isArray(snapshot.recentConversations)) {
    recentConversations = snapshot.recentConversations;
  }
  if (typeof snapshot.activeConversationId === 'string') {
    activeConversationId = snapshot.activeConversationId;
  }

  const convId = activeConversationId || snapshot.stats?.conversationId || '';
  const textSpan = document.getElementById('conv-text');
  if (textSpan) {
    textSpan.textContent = convId ? `${convId.substring(0, 8)}...` : 'session';
  }

  updateSessionSelectDropdown();

  if (snapshot.appearance) {
    applyAppearanceState(snapshot.appearance, { fromServer: true });
  }

  if (snapshot.stats) {
    currentData = snapshot.stats;
    if (snapshot.stats.brainPath) {
      currentBrainPath = snapshot.stats.brainPath;
    }
    updateUI(snapshot.stats);
  }
}

const app = new App({ name: 'My Context Lens', version: '2.0.0' }, {});

async function doPollStats() {
  try {
    const args = manualSessionId ? { conversationId: manualSessionId } : {};
    const result = await app.callServerTool({
      name: 'get_context_stats',
      arguments: args
    });
    if (result?.structuredContent) {
      applySnapshot(result.structuredContent);
    }
  } catch (err) {
    console.error('Failed polling context stats:', err);
  }
}

function pollStats() {
  if (!statsInFlight) {
    statsInFlight = doPollStats().finally(() => {
      statsInFlight = null;
    });
  }
  return statsInFlight;
}

async function onSessionSelectChange() {
  const select = document.getElementById('session-select');
  manualSessionId = select?.value || null;
  promptCacheHistoryOpen = false;
  await pollStats();
}

// Two-click confirm: window.confirm() is blocked inside isolated MCP App frames.
async function triggerCompact() {
  const btn = document.getElementById('btn-compact');
  const label = btn?.querySelector('div');
  if (!btn || !label) return;

  if (!compactArmedTimer) {
    label.textContent = 'Click again to compact';
    compactArmedTimer = setTimeout(() => {
      compactArmedTimer = null;
      label.textContent = 'Compact Session';
    }, 4000);
    return;
  }

  clearTimeout(compactArmedTimer);
  compactArmedTimer = null;
  label.textContent = 'Compact Session';

  try {
    if (!app.getHostCapabilities()?.message) {
      showNotice('Messaging capability unavailable in this view.');
      return;
    }
    await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: '/compact' }]
    });
    showNotice('Compaction request (/compact) sent to conversation.');
  } catch (err) {
    showNotice(`Failed sending /compact: ${err?.message || String(err)}`);
  }
}

function wireDomListeners() {
  document.getElementById('session-select')?.addEventListener('change', onSessionSelectChange);
  document.getElementById('conv-badge')?.addEventListener('click', copySessionPath);
  document.getElementById('btn-compact')?.addEventListener('click', triggerCompact);
  document.getElementById('btn-refresh')?.addEventListener('click', pollStats);

  const pcCard = document.getElementById('prompt-cache-card');
  if (pcCard) {
    pcCard.addEventListener('click', (ev) => {
      const trigger = ev.target.closest('[data-pc-history-toggle]');
      if (trigger) {
        promptCacheHistoryOpen = !promptCacheHistoryOpen;
        if (currentData) renderPromptCache(currentData);
      }
    });
  }

  const catContainer = document.getElementById('categories-container');
  if (catContainer) {
    catContainer.addEventListener('click', (ev) => {
      const trigger = ev.target.closest('[data-cat-toggle]');
      if (trigger) {
        const catId = trigger.getAttribute('data-cat-toggle');
        if (catId) toggleCategory(catId);
      }
    });
  }

  // HUD Appearance Controls
  const btnToggle = document.getElementById('mcl-settings-btn');
  const btnClose = document.getElementById('mcl-panel-close');
  const panel = document.getElementById('mcl-appearance-panel');
  if (btnToggle && panel) {
    btnToggle.addEventListener('click', () => {
      setAppearancePanelOpen(panel.hidden);
    });
  }
  btnClose?.addEventListener('click', () => {
    setAppearancePanelOpen(false);
    btnToggle?.focus();
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && panel && !panel.hidden) {
      setAppearancePanelOpen(false);
      btnToggle?.focus();
    }
  });

  document.querySelectorAll('[data-mcl-theme]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextTheme = btn.getAttribute('data-mcl-theme');
      applyAppearanceState({ ...appearanceState, theme: nextTheme }, { persist: 'immediate' });
    });
  });

  const slider = document.getElementById('mcl-font-slider');
  slider?.addEventListener('input', () => {
    applyAppearanceState({ ...appearanceState, fontSize: Number(slider.value) }, { persist: 'debounced' });
  });
  slider?.addEventListener('change', () => {
    applyAppearanceState({ ...appearanceState, fontSize: Number(slider.value) }, { persist: 'immediate' });
  });
  document.getElementById('mcl-font-dec')?.addEventListener('click', () => {
    applyAppearanceState({ ...appearanceState, fontSize: appearanceState.fontSize - 1 }, { persist: 'immediate' });
  });
  document.getElementById('mcl-font-inc')?.addEventListener('click', () => {
    applyAppearanceState({ ...appearanceState, fontSize: appearanceState.fontSize + 1 }, { persist: 'immediate' });
  });

  document.getElementById('mcl-color-auto')?.addEventListener('click', () => {
    applyAppearanceState({ ...appearanceState, fontColor: '' }, { persist: 'immediate' });
  });
  document.getElementById('mcl-contrast-reset')?.addEventListener('click', () => {
    applyAppearanceState({ ...appearanceState, fontColor: '' }, { persist: 'immediate' });
  });
  const colorPicker = document.getElementById('mcl-color-picker');
  colorPicker?.addEventListener('input', () => {
    applyAppearanceState({ ...appearanceState, fontColor: colorPicker.value }, { persist: 'debounced' });
  });
  colorPicker?.addEventListener('change', () => {
    applyAppearanceState({ ...appearanceState, fontColor: colorPicker.value }, { persist: 'immediate' });
  });

  document.getElementById('mcl-reset-btn')?.addEventListener('click', async () => {
    if (appearancePersistTimer) {
      clearTimeout(appearancePersistTimer);
      appearancePersistTimer = null;
    }
    appearanceSaveInFlight = true;
    try {
      const result = await app.callServerTool({
        name: 'reset_appearance',
        arguments: {}
      });
      const resetProfile = result?.structuredContent?.appearance || DEFAULT_APPEARANCE;
      appearanceState = normalizeAppearance(resetProfile);
      applyAppearanceDom();
    } catch (err) {
      console.error('Failed resetting HUD appearance:', err);
      appearanceState = { ...DEFAULT_APPEARANCE };
      applyAppearanceDom();
    } finally {
      appearanceSaveInFlight = false;
    }
  });

  if (mediaQuery) {
    const onMediaChange = (ev) => {
      if (!app.getHostContext()?.theme) {
        hostTheme = ev.matches ? 'light' : 'dark';
        if (appearanceState.theme === 'auto') applyAppearanceDom();
      }
    };
    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', onMediaChange);
    }
  }
}

async function init() {
  applyAppearanceDom();
  wireDomListeners();

  // Register lifecycle handlers before connect() so no initial notification is missed.
  app.ontoolinput = (params) => {
    const argConv = params?.arguments?.conversationId;
    if (typeof argConv === 'string' && argConv.trim()) {
      manualSessionId = argConv.trim();
    }
  };

  app.ontoolresult = (result) => {
    if (result?.structuredContent) {
      applySnapshot(result.structuredContent);
    }
  };

  app.ontoolcancelled = () => {
    // No pending client-side mutation to roll back.
  };

  app.onhostcontextchanged = (ctx) => {
    applyHostContext(ctx);
  };

  await app.connect();
  applyHostContext(app.getHostContext());

  const canMessage = Boolean(app.getHostCapabilities()?.message);
  if (!canMessage) {
    const btnCompact = document.getElementById('btn-compact');
    const actionsGrid = document.getElementById('actions-grid');
    btnCompact?.classList.add('hidden');
    if (actionsGrid) {
      actionsGrid.classList.remove('grid-cols-2');
      actionsGrid.classList.add('grid-cols-1');
    }
  }

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      pollStats();
    }
  });

  setInterval(() => {
    if (!document.hidden && !statsInFlight) {
      pollStats();
    }
  }, 3000);

  // If the host didn't deliver an immediate ontoolresult payload, fetch initial stats promptly.
  setTimeout(() => {
    if (!currentData && !document.hidden) {
      pollStats();
    }
  }, 150);
}

init().catch((err) => {
  console.error('[my-context-lens] Failed initializing MCP App:', err);
});
