import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

import { createLensService, formatSummaryText, DEFAULT_CONFIG } from '../lib/service.mjs';

function writeTranscript(brainDir, convId, lines, mtimeSec, useShortName = false) {
  const logsDir = join(brainDir, convId, '.system_generated', 'logs');
  mkdirSync(logsDir, { recursive: true });
  const filePath = join(logsDir, useShortName ? 'transcript.jsonl' : 'transcript_full.jsonl');
  writeFileSync(filePath, lines.map(l => JSON.stringify(l)).join('\n') + '\n', 'utf8');
  if (typeof mtimeSec === 'number') {
    const t = new Date(mtimeSec * 1000);
    utimesSync(filePath, t, t);
  }
  return filePath;
}

function sampleTranscriptLines(model = 'Gemini 4 Argon (Medium)') {
  return [
    {
      step_index: 0,
      source: 'USER_EXPLICIT',
      type: 'USER_INPUT',
      content: `Hello!\n<USER_SETTINGS_CHANGE>\nThe user changed setting \`Model Selection\` from None to ${model}.\n</USER_SETTINGS_CHANGE>`
    },
    {
      step_index: 1,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-12-05T10:00:05.000Z',
      model,
      input_tokens: 8000,
      cache_read_tokens: 2000,
      output_tokens: 150,
      content: 'Hi there.'
    },
    {
      step_index: 2,
      source: 'USER_EXPLICIT',
      type: 'USER_INPUT',
      content: 'Check my context please.'
    },
    {
      step_index: 3,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-12-05T10:01:05.000Z',
      model,
      input_tokens: 1000,
      cache_read_tokens: 13000,
      output_tokens: 200,
      content: 'Done checking.'
    }
  ];
}

test('loadLensConfig reads custom config and falls back to defaults when missing or invalid', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cl-svc-cfg-'));
  try {
    const missingService = createLensService({ configPath: join(dir, 'missing.json') });
    const fallback = missingService.loadLensConfig();
    assert.equal(fallback.defaultWindow, 1048576);
    assert.equal(fallback.cacheIdleTtlMinutes, 5);
    assert.equal(fallback.windows['Gemini 3.1 Flash Image'], 65536);
    assert.equal(fallback.windows['Claude Sonnet 5.5'], 1000000);
    assert.equal(fallback.windows['GPT-OSS'], 131072);

    const badPath = join(dir, 'bad.json');
    writeFileSync(badPath, '{not valid json', 'utf8');
    const badService = createLensService({ configPath: badPath });
    assert.equal(badService.loadLensConfig().defaultWindow, DEFAULT_CONFIG.defaultWindow);

    const customPath = join(dir, 'lens.config.json');
    writeFileSync(customPath, JSON.stringify({
      defaultWindow: 500000,
      windows: { 'Gemini 4': 1048576 },
      workspaceDirs: [],
      autocompactThreshold: 0.85,
      cacheIdleTtlMinutes: 10,
      brainDir: dir
    }), 'utf8');
    const customService = createLensService({ configPath: customPath });
    const loaded = customService.loadLensConfig();
    assert.equal(loaded.defaultWindow, 500000);
    assert.equal(loaded.autocompactThreshold, 0.85);
    assert.equal(loaded.cacheIdleTtlMinutes, 10);
    assert.equal(loaded.brainDir, dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('listRecentConversations returns top 5 valid conversations sorted newest-first', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cl-svc-recent-'));
  try {
    const brainDir = join(dir, 'brain');
    mkdirSync(brainDir);

    // Invalid IDs and dirs without transcripts should be ignored
    mkdirSync(join(brainDir, '.hidden'));
    mkdirSync(join(brainDir, 'no-logs-conv'));
    writeFileSync(join(brainDir, 'not-a-dir'), 'x', 'utf8');

    const ids = [
      'conv-1111',
      'conv-2222',
      'conv-3333',
      'conv-4444',
      'conv-5555',
      'conv-6666'
    ];
    ids.forEach((id, idx) => {
      writeTranscript(brainDir, id, sampleTranscriptLines(), 1700000000 + idx * 100, idx === 4);
    });

    const service = createLensService({ configPath: join(dir, 'missing.json') });
    const recents = service.listRecentConversations({ ...DEFAULT_CONFIG, brainDir });
    assert.equal(recents.length, 5);
    assert.deepEqual(
      recents.map(r => r.id),
      ['conv-6666', 'conv-5555', 'conv-4444', 'conv-3333', 'conv-2222']
    );
    assert.ok(recents[0].mtimeMs > recents[1].mtimeMs);
    assert.ok(recents[0].brainPath.includes('conv-6666'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('getContextSnapshot handles auto-latest fallback, explicit id, missing, invalid, and oversized transcripts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cl-svc-snap-'));
  try {
    const brainDir = join(dir, 'brain');
    mkdirSync(brainDir);

    writeTranscript(brainDir, 'conv-old-1111', sampleTranscriptLines('Claude Sonnet'), 1700000100);
    writeTranscript(brainDir, 'conv-new-2222', sampleTranscriptLines('Gemini 4 Argon (Medium)'), 1700000200);

    const cfgPath = join(dir, 'lens.config.json');
    writeFileSync(cfgPath, JSON.stringify({
      ...DEFAULT_CONFIG,
      brainDir
    }), 'utf8');

    const service = createLensService({ configPath: cfgPath });

    // Auto-latest fallback
    const autoSnap = service.getContextSnapshot({});
    assert.equal(autoSnap.activeConversationId, 'conv-new-2222');
    assert.equal(autoSnap.recentConversations.length, 2);
    assert.equal(autoSnap.stats.conversationId, 'conv-new-2222');
    assert.equal(autoSnap.stats.model, 'Gemini 4 Argon (Medium)');
    assert.equal(autoSnap.stats.total, 14000);
    assert.equal(autoSnap.stats.window, 1048576);
    assert.equal(autoSnap.stats.promptCache.status, 'warm');

    // Explicit conversationId overrides auto-latest
    const explicitSnap = service.getContextSnapshot({ conversationId: 'conv-old-1111' });
    assert.equal(explicitSnap.activeConversationId, 'conv-old-1111');
    assert.equal(explicitSnap.stats.model, 'Claude Sonnet');
    assert.equal(explicitSnap.stats.window, 200000);

    // Invalid conversationId format
    const invalidSnap = service.getContextSnapshot({ conversationId: '../escape' });
    assert.equal(invalidSnap.activeConversationId, '');
    assert.equal(invalidSnap.stats.total, null);
    assert.deepEqual(invalidSnap.stats.warnings, ['Invalid conversationId format']);

    // Missing transcript
    const missingSnap = service.getContextSnapshot({ conversationId: 'conv-missing-9999' });
    assert.equal(missingSnap.activeConversationId, 'conv-missing-9999');
    assert.equal(missingSnap.stats.total, null);
    assert.deepEqual(missingSnap.stats.warnings, ['Conversation log not found on disk']);

    // Empty brainDir with no conversationId
    const emptyBrainDir = join(dir, 'empty-brain');
    mkdirSync(emptyBrainDir);
    const emptyCfgPath = join(dir, 'empty.config.json');
    writeFileSync(emptyCfgPath, JSON.stringify({ ...DEFAULT_CONFIG, brainDir: emptyBrainDir }), 'utf8');
    const emptySvc = createLensService({ configPath: emptyCfgPath });
    const noConvSnap = emptySvc.getContextSnapshot({});
    assert.equal(noConvSnap.activeConversationId, '');
    assert.deepEqual(noConvSnap.stats.warnings, ['No conversationId provided']);

    // Oversized transcript guard
    const smallLimitSvc = createLensService({ configPath: cfgPath, maxTranscriptBytes: 100 });
    const oversizedSnap = smallLimitSvc.getContextSnapshot({ conversationId: 'conv-new-2222' });
    assert.equal(oversizedSnap.stats.total, null);
    assert.deepEqual(oversizedSnap.stats.warnings, ['Transcript file exceeds 50MB safety limit']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('formatSummaryText formats populated and empty snapshots cleanly', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cl-svc-fmt-'));
  try {
    const brainDir = join(dir, 'brain');
    mkdirSync(brainDir);
    writeTranscript(brainDir, 'conv-fmt-1234', sampleTranscriptLines(), 1700000300);
    const cfgPath = join(dir, 'lens.config.json');
    writeFileSync(cfgPath, JSON.stringify({ ...DEFAULT_CONFIG, brainDir }), 'utf8');

    const service = createLensService({ configPath: cfgPath });
    const snap = service.getContextSnapshot({});
    const summary = formatSummaryText(snap);

    assert.match(summary, /My Context Lens/);
    assert.match(summary, /conv-fmt-1234/);
    assert.match(summary, /Gemini 4 Argon \(Medium\)/);
    assert.match(summary, /14,000/);
    assert.match(summary, /1,048,576/);
    assert.match(summary, /Prompt Cache: Warm/);
    assert.match(summary, /Hit Rate 92\.9%/);
    assert.match(summary, /Prefix Retention 100\.0%/);
    assert.match(summary, /Next-message forecast/);

    const emptySummary = formatSummaryText({
      activeConversationId: '',
      recentConversations: [],
      stats: {
        conversationId: null,
        model: null,
        total: null,
        window: 1048576,
        free: null,
        promptCache: { available: false, status: 'waiting', breakCount: 0, resetCount: 0 },
        forecast: { next: null, delta: null },
        warnings: ['No conversationId provided']
      }
    });
    assert.match(emptySummary, /Waiting for telemetry/);
    assert.match(emptySummary, /No conversationId provided/);
    assert.ok(!emptySummary.includes('NaN'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('loadAppearance, saveAppearance, resetAppearance, and getContextSnapshot layer plugin data over config defaults', () => {
  const dir = mkdtempSync(join(tmpdir(), 'cl-svc-app-'));
  try {
    const brainDir = join(dir, 'brain');
    const dataDir = join(dir, 'plugin-data');
    mkdirSync(brainDir);
    writeTranscript(brainDir, 'conv-app-1234', sampleTranscriptLines(), 1700000400);

    const cfgPath = join(dir, 'lens.config.json');
    writeFileSync(cfgPath, JSON.stringify({
      ...DEFAULT_CONFIG,
      brainDir,
      appearance: {
        theme: 'dark',
        fontSize: 14,
        fontColor: '#e2e8f0'
      }
    }), 'utf8');

    const service = createLensService({ configPath: cfgPath, dataDir });

    // Falls back to lens.config.json appearance defaults when appearance.json does not exist
    assert.deepEqual(service.loadAppearance(), {
      theme: 'dark',
      fontSize: 14,
      fontColor: '#e2e8f0'
    });

    // saveAppearance persists normalized override to dataDir/appearance.json
    const saved = service.saveAppearance({ theme: 'LIGHT', fontSize: 22, fontColor: '#1E3A8A' });
    assert.deepEqual(saved, {
      theme: 'light',
      fontSize: 18,
      fontColor: '#1e3a8a'
    });
    const persistedPath = join(dataDir, 'appearance.json');
    assert.ok(existsSync(persistedPath));
    assert.deepEqual(JSON.parse(readFileSync(persistedPath, 'utf8')), saved);

    // Partial patch keeps other saved fields
    const patched = service.saveAppearance({ fontColor: '' });
    assert.deepEqual(patched, {
      theme: 'light',
      fontSize: 18,
      fontColor: ''
    });

    // getContextSnapshot includes active appearance
    const snap = service.getContextSnapshot({});
    assert.deepEqual(snap.appearance, patched);

    // resetAppearance deletes appearance.json and reverts to lens.config.json defaults
    const reset = service.resetAppearance();
    assert.equal(existsSync(persistedPath), false);
    assert.deepEqual(reset, {
      theme: 'dark',
      fontSize: 14,
      fontColor: '#e2e8f0'
    });
    assert.deepEqual(service.getContextSnapshot({}).appearance, reset);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
