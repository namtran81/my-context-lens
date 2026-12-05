import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

import { parseTranscript } from './parse.mjs';
import { getEnabledPlugins, scanRules, scanSkills, scanAgents, redactHomePath } from './scan.mjs';
import { SAFE_CONV_ID_RE, resolveSafeBrainPath } from './paths.mjs';
import { createFileCache, createTtlCache } from './cache.mjs';
import { buildStats, emptyStatsResponse, normalizeWorkspaceDirs } from './stats.mjs';
import { DEFAULT_APPEARANCE, normalizeAppearance } from './appearance.mjs';

const MODULE_DIR = typeof __dirname !== 'undefined'
  ? __dirname
  : dirname(fileURLToPath(import.meta.url));

const DEFAULT_CONFIG_PATH = join(MODULE_DIR, '..', 'lens.config.json');

export const DEFAULT_MAX_TRANSCRIPT_BYTES = 50 * 1024 * 1024;

export const DEFAULT_CONFIG = {
  defaultWindow: 1048576,
  windows: {
    'Orchestrator': 1048576,
    'Gemini 4': 1048576,
    'Gemini 3.8': 1048576,
    'Gemini 3.1 Flash Image': 65536,
    'Gemini 3': 1048576,
    'Gemini 2.5': 1048576,
    'Claude Opus 5.5': 1000000,
    'Claude Opus': 1000000,
    'Claude Sonnet 5.5': 1000000,
    'Claude Sonnet': 200000,
    'Claude Haiku': 200000,
    'GPT-OSS': 131072
  },
  workspaceDirs: [],
  autocompactThreshold: null,
  cacheIdleTtlMinutes: 5,
  brainDir: null
};

function cloneDefaultConfig() {
  return {
    ...DEFAULT_CONFIG,
    windows: { ...DEFAULT_CONFIG.windows },
    workspaceDirs: []
  };
}

function fmtInt(n) {
  return Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : '—';
}

function fmtPct(v) {
  return Number.isFinite(v) ? `${v.toFixed(1)}%` : '—';
}

function capitalize(str) {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : '—';
}

/**
 * Format a compact, model-readable text summary of a context snapshot.
 */
export function formatSummaryText(snapshot) {
  const stats = snapshot?.stats || {};
  const convId = snapshot?.activeConversationId || stats.conversationId || 'none';
  const model = stats.model || 'Unknown model';
  const windowTokens = Number.isFinite(stats.window) && stats.window > 0
    ? stats.window
    : DEFAULT_CONFIG.defaultWindow;

  const lines = [`My Context Lens (${convId})`];

  if (Number.isFinite(stats.total)) {
    const usedPct = ((stats.total / windowTokens) * 100).toFixed(1);
    const freeTokens = Number.isFinite(stats.free) ? stats.free : Math.max(0, windowTokens - stats.total);
    lines.push(
      `Model: ${model} | Context: ${fmtInt(stats.total)} / ${fmtInt(windowTokens)} (${usedPct}%) | Headroom: ${fmtInt(freeTokens)} tokens`
    );
  } else {
    lines.push(`Model: ${model} | Context: Waiting for telemetry (window ${fmtInt(windowTokens)} tokens)`);
  }

  const pc = stats.promptCache;
  if (pc?.available && pc.latest) {
    lines.push(
      `Prompt Cache: ${capitalize(pc.status)} | Hit Rate ${fmtPct(pc.latest.hitRatePct)} | Prefix Retention ${fmtPct(pc.latest.retentionPct)} | Breaks ${pc.breakCount || 0}, Resets ${pc.resetCount || 0}`
    );
  } else if (pc?.status === 'unavailable') {
    lines.push('Prompt Cache: Unavailable');
  } else {
    lines.push('Prompt Cache: Waiting');
  }

  const fNext = stats.forecast?.next;
  const fDelta = stats.forecast?.delta;
  if (Number.isFinite(fNext)) {
    const deltaStr = Number.isFinite(fDelta)
      ? ` (${fDelta >= 0 ? '+' : ''}${fmtInt(fDelta)})`
      : '';
    lines.push(`Next-message forecast: ${fmtInt(fNext)} tokens${deltaStr}`);
  }

  if (Array.isArray(stats.warnings) && stats.warnings.length > 0) {
    lines.push(`Warnings: ${stats.warnings.join('; ')}`);
  }

  return lines.join('\n');
}

/**
 * Create a pure, testable lens service for reading configuration, scanning
 * recent Antigravity sessions, and computing context telemetry snapshots.
 */
export function createLensService(options = {}) {
  const configPath = options.configPath || DEFAULT_CONFIG_PATH;
  const resolvedDataDir = options.dataDir
    || process.env.MY_CONTEXT_LENS_DATA_DIR
    || join(homedir(), '.gemini', 'antigravity', 'plugin_data', 'my-context-lens');
  const appearancePath = join(resolvedDataDir, 'appearance.json');
  const fileCache = options.fileCache || createFileCache(20);
  const ttlCache = options.ttlCache || createTtlCache(30000, 20);
  const maxTranscriptBytes = Number.isFinite(options.maxTranscriptBytes) && options.maxTranscriptBytes > 0
    ? options.maxTranscriptBytes
    : DEFAULT_MAX_TRANSCRIPT_BYTES;

  function loadLensConfig() {
    if (existsSync(configPath)) {
      try {
        const parsed = JSON.parse(readFileSync(configPath, 'utf8'));
        const defaults = cloneDefaultConfig();
        return {
          ...defaults,
          ...parsed,
          windows: {
            ...defaults.windows,
            ...(parsed?.windows && typeof parsed.windows === 'object' ? parsed.windows : {})
          },
          workspaceDirs: Array.isArray(parsed?.workspaceDirs) ? parsed.workspaceDirs : []
        };
      } catch {}
    }
    return cloneDefaultConfig();
  }

  function listRecentConversations(config = loadLensConfig()) {
    const brainBase = config.brainDir || join(homedir(), '.gemini', 'antigravity', 'brain');
    if (!existsSync(brainBase)) return [];

    const recentCacheKey = `recent:${brainBase}`;
    const cachedRecents = ttlCache.get(recentCacheKey);
    if (cachedRecents) return cachedRecents;

    const recents = [];
    try {
      const entries = readdirSync(brainBase, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isDirectory() || !SAFE_CONV_ID_RE.test(ent.name)) continue;
        const id = ent.name;
        const bPath = join(brainBase, id);
        const logFull = join(bPath, '.system_generated', 'logs', 'transcript_full.jsonl');
        const logNorm = join(bPath, '.system_generated', 'logs', 'transcript.jsonl');

        let mtimeMs = 0;
        if (existsSync(logFull)) {
          try { mtimeMs = statSync(logFull).mtimeMs; } catch {}
        } else if (existsSync(logNorm)) {
          try { mtimeMs = statSync(logNorm).mtimeMs; } catch {}
        }

        if (mtimeMs > 0) {
          recents.push({ id, mtimeMs, brainPath: redactHomePath(bPath) });
        }
      }
    } catch {}

    recents.sort((a, b) => b.mtimeMs - a.mtimeMs);
    const topRecents = recents.slice(0, 5);
    ttlCache.set(recentCacheKey, topRecents, 3000);
    return topRecents;
  }

  function getDefaultAppearance(config = loadLensConfig()) {
    return normalizeAppearance(config?.appearance, DEFAULT_APPEARANCE);
  }

  function loadAppearance(config = loadLensConfig()) {
    const defaults = getDefaultAppearance(config);
    if (existsSync(appearancePath)) {
      try {
        const parsed = JSON.parse(readFileSync(appearancePath, 'utf8'));
        return normalizeAppearance({ ...defaults, ...parsed }, defaults);
      } catch {}
    }
    return defaults;
  }

  function saveAppearance(patch = {}) {
    const config = loadLensConfig();
    const defaults = getDefaultAppearance(config);
    const current = loadAppearance(config);
    const input = patch && typeof patch === 'object' ? patch : {};
    const merged = {
      theme: input.theme !== undefined ? input.theme : current.theme,
      fontSize: input.fontSize !== undefined ? input.fontSize : current.fontSize,
      fontColor: input.fontColor !== undefined ? input.fontColor : current.fontColor
    };
    const normalized = normalizeAppearance(merged, defaults);
    mkdirSync(resolvedDataDir, { recursive: true });
    writeFileSync(appearancePath, JSON.stringify(normalized, null, 2) + '\n', 'utf8');
    return normalized;
  }

  function resetAppearance() {
    if (existsSync(appearancePath)) {
      rmSync(appearancePath, { force: true });
    }
    return getDefaultAppearance();
  }

  function getContextSnapshot({ conversationId, workspaceDirs } = {}) {
    const config = loadLensConfig();
    const appearance = loadAppearance(config);
    const recentConversations = listRecentConversations(config);

    const requestedConvId = typeof conversationId === 'string' ? conversationId.trim() : '';
    const activeConvId = requestedConvId || recentConversations[0]?.id || '';

    if (!activeConvId) {
      return {
        stats: emptyStatsResponse(config, null, '', 'No conversationId provided'),
        recentConversations,
        activeConversationId: '',
        appearance
      };
    }

    const brainBase = config.brainDir || join(homedir(), '.gemini', 'antigravity', 'brain');
    const brainPath = resolveSafeBrainPath(brainBase, activeConvId);
    if (!brainPath) {
      return {
        stats: emptyStatsResponse(config, null, '', 'Invalid conversationId format'),
        recentConversations,
        activeConversationId: '',
        appearance
      };
    }

    const displayBrainPath = redactHomePath(brainPath);
    const logFull = join(brainPath, '.system_generated', 'logs', 'transcript_full.jsonl');
    const logNorm = join(brainPath, '.system_generated', 'logs', 'transcript.jsonl');
    const activeLogPath = existsSync(logFull) ? logFull : (existsSync(logNorm) ? logNorm : null);

    if (!activeLogPath) {
      return {
        stats: emptyStatsResponse(config, activeConvId, displayBrainPath, 'Conversation log not found on disk'),
        recentConversations,
        activeConversationId: activeConvId,
        appearance
      };
    }

    let parsed = fileCache.get(activeLogPath);
    if (!parsed) {
      try {
        const st = statSync(activeLogPath);
        if (st.size > maxTranscriptBytes) {
          return {
            stats: emptyStatsResponse(config, activeConvId, displayBrainPath, 'Transcript file exceeds 50MB safety limit'),
            recentConversations,
            activeConversationId: activeConvId,
            appearance
          };
        }
        const text = readFileSync(activeLogPath, 'utf8');
        parsed = parseTranscript(text);
        fileCache.set(activeLogPath, st, parsed);
      } catch {
        return {
          stats: emptyStatsResponse(config, activeConvId, displayBrainPath, 'Failed reading conversation transcript'),
          recentConversations,
          activeConversationId: activeConvId,
          appearance
        };
      }
    }

    const inputWs = Array.isArray(workspaceDirs) && workspaceDirs.length > 0
      ? workspaceDirs
      : (config.workspaceDirs || []);
    const normWorkspaceDirs = normalizeWorkspaceDirs(inputWs);

    const wsKey = normWorkspaceDirs.join('|');
    const ttlKey = `scan:${wsKey}`;
    let scanned = ttlCache.get(ttlKey);
    if (!scanned) {
      const enabledPlugins = getEnabledPlugins();
      const rules = scanRules(enabledPlugins, normWorkspaceDirs);
      const skills = scanSkills(enabledPlugins);
      const agents = scanAgents(enabledPlugins);
      scanned = { rules, skills, agents };
      ttlCache.set(ttlKey, scanned);
    }

    const stats = buildStats(parsed, scanned, config, {
      conversationId: activeConvId,
      brainPath: displayBrainPath
    });

    return {
      stats,
      recentConversations,
      activeConversationId: activeConvId,
      appearance
    };
  }

  return {
    loadLensConfig,
    listRecentConversations,
    getContextSnapshot,
    formatSummaryText,
    loadAppearance,
    saveAppearance,
    resetAppearance
  };
}
