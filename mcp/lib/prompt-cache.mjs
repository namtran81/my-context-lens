const DEFAULT_IDLE_TTL_MINUTES = 5;
const HISTORY_LIMIT = 30;

function toNonNegativeFinite(v) {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;
}

function roundPct(n) {
  return Number(n.toFixed(1));
}

function resolveIdleThresholdMs(config) {
  const ttlMinutes = config?.cacheIdleTtlMinutes;
  if (ttlMinutes === undefined) {
    return DEFAULT_IDLE_TTL_MINUTES * 60_000;
  }
  if (typeof ttlMinutes === 'number' && Number.isFinite(ttlMinutes) && ttlMinutes > 0) {
    return Math.round(ttlMinutes * 60_000);
  }
  return null;
}

function isModelSwitch(prev, curr) {
  if (prev.model && curr.model) return prev.model !== curr.model;
  if (prev.settingModel && curr.settingModel) return prev.settingModel !== curr.settingModel;
  return false;
}

function classifyBreakOrReset(prev, curr, prevCache, cacheRead, checkpoints, idleThresholdMs) {
  const tokensLost = Math.max(0, (prevCache > 0 ? prevCache : prev.context) - cacheRead);

  if (checkpoints.some(cp => prev.step < cp && cp < curr.step)) {
    return { kind: 'reset', cause: 'compaction', tokensLost };
  }
  if (isModelSwitch(prev, curr)) {
    return { kind: 'reset', cause: 'model_switch', tokensLost };
  }

  const prevCreatedAt = typeof prev.createdAt === 'number' && Number.isFinite(prev.createdAt)
    ? prev.createdAt
    : null;
  const currCreatedAt = typeof curr.createdAt === 'number' && Number.isFinite(curr.createdAt)
    ? curr.createdAt
    : null;

  if (
    idleThresholdMs !== null &&
    prevCreatedAt !== null &&
    currCreatedAt !== null &&
    (currCreatedAt - prevCreatedAt) >= idleThresholdMs
  ) {
    return {
      kind: 'break',
      cause: 'ttl_expiry',
      tokensLost,
      idleMs: currCreatedAt - prevCreatedAt
    };
  }

  return { kind: 'break', cause: 'invalidated', tokensLost };
}

/**
 * Compute session-level and per-request Prompt Cache telemetry from a parsed transcript.
 */
export function computePromptCache(parsed, config = {}) {
  const idleThresholdMs = resolveIdleThresholdMs(config);
  const validRequests = (parsed?.requests || []).filter(r => r && r.status !== 'ERROR' && r.context > 0);

  if (validRequests.length === 0) {
    return {
      available: false,
      status: 'waiting',
      latest: null,
      cumulative: null,
      breakCount: 0,
      resetCount: 0,
      history: [],
      idleThresholdMs
    };
  }

  if (!validRequests.some(r => Boolean(r.hasCacheTelemetry))) {
    return {
      available: false,
      status: 'unavailable',
      latest: null,
      cumulative: null,
      breakCount: 0,
      resetCount: 0,
      history: [],
      idleThresholdMs
    };
  }

  const checkpoints = (parsed?.steps || [])
    .filter(s => s && s.type === 'CHECKPOINT' && typeof s.step_index === 'number')
    .map(s => s.step_index);

  const entries = [];
  let sumCacheRead = 0;
  let sumFreshInput = 0;
  let sumCacheWrite = 0;
  let breakCount = 0;
  let resetCount = 0;

  for (let i = 0; i < validRequests.length; i++) {
    const curr = validRequests[i];
    if (!curr.hasCacheTelemetry) continue;

    const prev = i > 0 ? validRequests[i - 1] : null;
    const paired = Boolean(prev && prev.hasCacheTelemetry === true);

    const freshInput = toNonNegativeFinite(curr.input) ?? 0;
    const cacheRead = toNonNegativeFinite(curr.cache) ?? 0;
    const cacheWrite = toNonNegativeFinite(curr.cacheWrite) ?? 0;
    const reqTotal = freshInput + cacheWrite + cacheRead;
    const hitRatePct = reqTotal > 0 ? roundPct((cacheRead / reqTotal) * 100) : 0;

    let retentionPct = null;
    let event = null;

    if (paired) {
      retentionPct = prev.context > 0
        ? roundPct(Math.min(100, (cacheRead / prev.context) * 100))
        : null;

      const prevCache = toNonNegativeFinite(prev.cache) ?? 0;
      const fullMiss = cacheRead === 0 && prev.context > 0;
      const partialDrop = prevCache > 0 && cacheRead < prevCache * 0.9 && (prevCache - cacheRead) >= 1000;

      if (fullMiss || partialDrop) {
        event = classifyBreakOrReset(prev, curr, prevCache, cacheRead, checkpoints, idleThresholdMs);
        if (event.kind === 'reset') {
          resetCount += 1;
        } else {
          breakCount += 1;
        }
      }
    }

    sumCacheRead += cacheRead;
    sumFreshInput += freshInput;
    sumCacheWrite += cacheWrite;

    entries.push({
      step: curr.step,
      cacheRead,
      freshInput,
      cacheWrite,
      context: curr.context,
      hitRatePct,
      retentionPct,
      event
    });
  }

  const history = entries.slice(-HISTORY_LIMIT).reverse();
  const latest = history[0] ?? null;
  const totalInput = sumCacheRead + sumFreshInput + sumCacheWrite;

  let status = 'warm';
  if (latest?.event?.kind === 'break') {
    status = 'break';
  } else if (latest?.event?.kind === 'reset') {
    status = 'reset';
  } else if (latest && latest.cacheRead === 0) {
    status = 'cold';
  }

  return {
    available: true,
    status,
    latest,
    cumulative: {
      requests: entries.length,
      cacheRead: sumCacheRead,
      freshInput: sumFreshInput,
      cacheWrite: sumCacheWrite,
      totalInput,
      hitRatePct: totalInput > 0 ? roundPct((sumCacheRead / totalInput) * 100) : 0
    },
    breakCount,
    resetCount,
    history,
    idleThresholdMs
  };
}
