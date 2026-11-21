import test from 'node:test';
import assert from 'node:assert/strict';

import { computePromptCache } from '../lib/prompt-cache.mjs';

test('waiting state for null parsed and empty requests', () => {
  const expected = {
    available: false,
    status: 'waiting',
    latest: null,
    cumulative: null,
    breakCount: 0,
    resetCount: 0,
    history: [],
    idleThresholdMs: 300000
  };
  assert.deepEqual(computePromptCache(null), expected);
  assert.deepEqual(computePromptCache({ steps: [], requests: [] }, {}), expected);
});

test('unavailable state when valid requests lack cache telemetry', () => {
  const res = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 1000, cache: 0, context: 1000, hasCacheTelemetry: false },
      { step: 2, input: 1500, cache: 0, context: 1500, hasCacheTelemetry: false }
    ]
  });
  assert.deepEqual(res, {
    available: false,
    status: 'unavailable',
    latest: null,
    cumulative: null,
    breakCount: 0,
    resetCount: 0,
    history: [],
    idleThresholdMs: 300000
  });
});

test('cold start single request with zero cacheRead sets status cold and latest equals history[0]', () => {
  const res = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 5000, cache: 0, cacheWrite: 0, context: 5000, hasCacheTelemetry: true }
    ]
  });
  assert.equal(res.available, true);
  assert.equal(res.status, 'cold');
  assert.equal(res.breakCount, 0);
  assert.equal(res.resetCount, 0);
  assert.equal(res.history.length, 1);
  assert.deepEqual(res.latest, res.history[0]);
  assert.deepEqual(res.latest, {
    step: 1,
    cacheRead: 0,
    freshInput: 5000,
    cacheWrite: 0,
    context: 5000,
    hitRatePct: 0,
    retentionPct: null,
    event: null
  });
  assert.deepEqual(res.cumulative, {
    requests: 1,
    cacheRead: 0,
    freshInput: 5000,
    cacheWrite: 0,
    totalInput: 5000,
    hitRatePct: 0
  });
});

test('warm first request when cacheRead > 0', () => {
  const res = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 1000, cache: 4000, context: 5000, hasCacheTelemetry: true }
    ]
  });
  assert.equal(res.available, true);
  assert.equal(res.status, 'warm');
  assert.equal(res.latest.hitRatePct, 80);
  assert.equal(res.latest.retentionPct, null);
  assert.equal(res.latest.event, null);
});

test('cold after telemetry gap leaves latest unpaired with status cold and no false break', () => {
  const res = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 1000, cache: 5000, context: 6000, hasCacheTelemetry: true },
      { step: 2, input: 6500, cache: 0, context: 6500, hasCacheTelemetry: false },
      { step: 3, input: 7000, cache: 0, context: 7000, hasCacheTelemetry: true }
    ]
  });
  assert.equal(res.status, 'cold');
  assert.equal(res.breakCount, 0);
  assert.equal(res.latest.step, 3);
  assert.equal(res.latest.retentionPct, null);
  assert.equal(res.latest.event, null);
  assert.equal(res.history.length, 2);
  assert.equal(res.cumulative.requests, 2);
  assert.equal(res.cumulative.cacheRead, 5000);
  assert.equal(res.cumulative.freshInput, 8000);
});

test('large fresh tool output drops hitRatePct without breaking 100% prefix retention', () => {
  const res = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 5000, cache: 0, context: 5000, hasCacheTelemetry: true },
      { step: 2, input: 45000, cache: 5050, context: 50050, hasCacheTelemetry: true }
    ]
  });
  assert.equal(res.status, 'warm');
  assert.equal(res.breakCount, 0);
  assert.equal(res.latest.hitRatePct, 10.1);
  assert.equal(res.latest.retentionPct, 100);
  assert.equal(res.latest.event, null);
});

test('tokenizer jitter and block-aligned plateau do not trigger cache break', () => {
  const res = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 1000, cache: 10000, context: 11000, hasCacheTelemetry: true },
      // Block-aligned plateau: prev.cache (10000) stays intact while new tail is unpromoted
      { step: 2, input: 2000, cache: 10000, context: 12000, hasCacheTelemetry: true },
      // Small jitter: 2 tokens fewer cached than prev.cache
      { step: 3, input: 1500, cache: 9998, context: 11498, hasCacheTelemetry: true }
    ]
  });
  assert.equal(res.status, 'warm');
  assert.equal(res.breakCount, 0);
  assert.equal(res.latest.event, null);
  assert.equal(res.latest.retentionPct, 83.3);
});

test('full miss triggers break and consecutive full miss attributes prev.context tokensLost', () => {
  const res = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 2000, cache: 8000, context: 10000, hasCacheTelemetry: true },
      { step: 2, input: 10500, cache: 0, context: 10500, hasCacheTelemetry: true },
      { step: 3, input: 11000, cache: 0, context: 11000, hasCacheTelemetry: true }
    ]
  });
  assert.equal(res.status, 'break');
  assert.equal(res.breakCount, 2);
  assert.deepEqual(res.history[1].event, {
    kind: 'break',
    cause: 'invalidated',
    tokensLost: 8000
  });
  assert.deepEqual(res.history[0].event, {
    kind: 'break',
    cause: 'invalidated',
    tokensLost: 10500
  });
});

test('partial prefix drop requires strictly < 90% of prev.cache AND >= 1000 tokens lost', () => {
  const res = computePromptCache({
    steps: [],
    requests: [
      // Base: 20000 cached
      { step: 1, input: 1000, cache: 20000, context: 21000, hasCacheTelemetry: true },
      // Loss 1500 (>= 1000), but 18500 >= 18000 (90% of 20000) -> NOT a break
      { step: 2, input: 2500, cache: 18500, context: 21000, hasCacheTelemetry: true },
      // Exact 10% drop from 18500? Let's test exact 10% on 10000 -> 9000 in separate sequence
      // Drop from 18500 -> 15000: < 16650 (0.9 * 18500) AND loss 3500 >= 1000 -> BREAK
      { step: 3, input: 6000, cache: 15000, context: 21000, hasCacheTelemetry: true }
    ]
  });
  assert.equal(res.breakCount, 1);
  assert.equal(res.history[1].event, null);
  assert.deepEqual(res.latest.event, {
    kind: 'break',
    cause: 'invalidated',
    tokensLost: 3500
  });

  // Exact 10% drop (10000 -> 9000) is NOT strictly < 0.9 * prev.cache
  const exactBoundary = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 500, cache: 10000, context: 10500, hasCacheTelemetry: true },
      { step: 2, input: 1500, cache: 9000, context: 10500, hasCacheTelemetry: true }
    ]
  });
  assert.equal(exactBoundary.breakCount, 0);
  assert.equal(exactBoundary.latest.event, null);

  // >10% drop (5000 -> 4100 = 18% drop), but < 1000 tokens lost (900) -> NOT a break
  const smallDrop = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 1000, cache: 5000, context: 6000, hasCacheTelemetry: true },
      { step: 2, input: 1900, cache: 4100, context: 6000, hasCacheTelemetry: true }
    ]
  });
  assert.equal(smallDrop.breakCount, 0);
  assert.equal(smallDrop.latest.event, null);
});

test('cause attribution priority: compaction > model_switch > ttl_expiry > invalidated', () => {
  const baseTime = Date.parse('2026-11-21T10:00:00Z');
  const res = computePromptCache({
    steps: [
      { step_index: 2, type: 'CHECKPOINT' }
    ],
    requests: [
      {
        step: 1, input: 1000, cache: 20000, context: 21000, hasCacheTelemetry: true,
        model: 'slug-a', settingModel: 'Model A', createdAt: baseTime
      },
      // Compaction wins even though model changed and 20 minutes elapsed
      {
        step: 3, input: 5000, cache: 0, context: 5000, hasCacheTelemetry: true,
        model: 'slug-b', settingModel: 'Model B', createdAt: baseTime + 20 * 60_000
      },
      {
        step: 4, input: 500, cache: 5000, context: 5500, hasCacheTelemetry: true,
        model: 'slug-b', settingModel: 'Model B', createdAt: baseTime + 21 * 60_000
      },
      // Model switch (raw slug) wins over TTL expiry
      {
        step: 5, input: 5500, cache: 0, context: 5500, hasCacheTelemetry: true,
        model: 'slug-c', settingModel: 'Model B', createdAt: baseTime + 35 * 60_000
      },
      // TTL expiry (6 minutes >= 5 minutes default)
      {
        step: 6, input: 500, cache: 5000, context: 5500, hasCacheTelemetry: true,
        model: 'slug-c', settingModel: 'Model B', createdAt: baseTime + 36 * 60_000
      },
      {
        step: 7, input: 5500, cache: 0, context: 5500, hasCacheTelemetry: true,
        model: 'slug-c', settingModel: 'Model B', createdAt: baseTime + 42 * 60_000
      }
    ]
  });

  assert.equal(res.resetCount, 2);
  assert.equal(res.breakCount, 1);
  assert.equal(res.status, 'break');

  const byStep = Object.fromEntries(res.history.map(h => [h.step, h]));
  assert.deepEqual(byStep[3].event, {
    kind: 'reset',
    cause: 'compaction',
    tokensLost: 20000
  });
  assert.deepEqual(byStep[5].event, {
    kind: 'reset',
    cause: 'model_switch',
    tokensLost: 5000
  });
  assert.deepEqual(byStep[7].event, {
    kind: 'break',
    cause: 'ttl_expiry',
    tokensLost: 5000,
    idleMs: 6 * 60_000
  });
});

test('same-namespace model switch: settingModel fallback triggers, mixed raw/omitted does not', () => {
  const baseTime = Date.parse('2026-11-21T10:00:00Z');
  const res = computePromptCache({
    steps: [],
    requests: [
      // Both lack raw model, settingModel changed -> model_switch
      {
        step: 1, input: 1000, cache: 9000, context: 10000, hasCacheTelemetry: true,
        model: null, settingModel: 'Gemini 4', createdAt: baseTime
      },
      {
        step: 2, input: 10000, cache: 0, context: 10000, hasCacheTelemetry: true,
        model: null, settingModel: 'Claude Opus', createdAt: baseTime + 10_000
      },
      // One has raw model, next omits raw model while settingModel matches -> NOT a model_switch
      {
        step: 3, input: 1000, cache: 9000, context: 10000, hasCacheTelemetry: true,
        model: 'claude-opus-5-5', settingModel: 'Claude Opus', createdAt: baseTime + 20_000
      },
      {
        step: 4, input: 10000, cache: 0, context: 10000, hasCacheTelemetry: true,
        model: null, settingModel: 'Claude Opus', createdAt: baseTime + 30_000
      }
    ]
  });

  const byStep = Object.fromEntries(res.history.map(h => [h.step, h]));
  assert.deepEqual(byStep[2].event, {
    kind: 'reset',
    cause: 'model_switch',
    tokensLost: 9000
  });
  assert.deepEqual(byStep[4].event, {
    kind: 'break',
    cause: 'invalidated',
    tokensLost: 9000
  });
  assert.equal(res.resetCount, 1);
  assert.equal(res.breakCount, 1);
});

test('idleThresholdMs resolution and missing/invalid createdAt fallback', () => {
  const baseTime = Date.parse('2026-11-21T10:00:00Z');
  const reqs = [
    { step: 1, input: 1000, cache: 9000, context: 10000, hasCacheTelemetry: true, createdAt: baseTime },
    { step: 2, input: 10000, cache: 0, context: 10000, hasCacheTelemetry: true, createdAt: baseTime + 150_000 }
  ];

  // Custom 2.5 minutes = 150000ms -> ttl_expiry
  const custom = computePromptCache({ steps: [], requests: reqs }, { cacheIdleTtlMinutes: 2.5 });
  assert.equal(custom.idleThresholdMs, 150000);
  assert.equal(custom.latest.event.cause, 'ttl_expiry');
  assert.equal(custom.latest.event.idleMs, 150000);

  // Disabled via null, 0, negative, NaN, Infinity, non-number
  for (const invalid of [null, 0, -5, Number.NaN, Number.POSITIVE_INFINITY, '5']) {
    const disabled = computePromptCache({ steps: [], requests: reqs }, { cacheIdleTtlMinutes: invalid });
    assert.equal(disabled.idleThresholdMs, null);
    assert.deepEqual(disabled.latest.event, {
      kind: 'break',
      cause: 'invalidated',
      tokensLost: 9000
    });
  }

  // Missing createdAt or negative clock delta falls back to invalidated without idleMs
  const missingTime = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 1000, cache: 9000, context: 10000, hasCacheTelemetry: true, createdAt: null },
      { step: 2, input: 10000, cache: 0, context: 10000, hasCacheTelemetry: true, createdAt: baseTime + 900_000 }
    ]
  });
  assert.deepEqual(missingTime.latest.event, {
    kind: 'break',
    cause: 'invalidated',
    tokensLost: 9000
  });

  const negativeDelta = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 1000, cache: 9000, context: 10000, hasCacheTelemetry: true, createdAt: baseTime + 600_000 },
      { step: 2, input: 10000, cache: 0, context: 10000, hasCacheTelemetry: true, createdAt: baseTime }
    ]
  });
  assert.deepEqual(negativeDelta.latest.event, {
    kind: 'break',
    cause: 'invalidated',
    tokensLost: 9000
  });
});

test('ERROR and context <= 0 requests are excluded before adjacency pairing and cumulative sums', () => {
  const res = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 1000, cache: 9000, context: 10000, status: 'DONE', hasCacheTelemetry: true },
      { step: 2, input: 99999, cache: 0, context: 99999, status: 'ERROR', hasCacheTelemetry: true },
      { step: 3, input: 0, cache: 0, context: 0, status: 'DONE', hasCacheTelemetry: true },
      { step: 4, input: 1000, cache: 10000, context: 11000, status: 'DONE', hasCacheTelemetry: true }
    ]
  });

  assert.equal(res.status, 'warm');
  assert.equal(res.breakCount, 0);
  assert.equal(res.cumulative.requests, 2);
  assert.equal(res.cumulative.freshInput, 2000);
  assert.equal(res.cumulative.cacheRead, 19000);
  assert.equal(res.latest.retentionPct, 100);
});

test('Cache Write tokens are included in totalInput, hitRatePct, history, and cumulative', () => {
  const res = computePromptCache({
    steps: [],
    requests: [
      { step: 1, input: 100, cache: 0, cacheWrite: 3900, context: 4000, hasCacheTelemetry: true },
      { step: 2, input: 200, cache: 3900, cacheWrite: 900, context: 5000, hasCacheTelemetry: true }
    ]
  });

  assert.equal(res.status, 'warm');
  assert.equal(res.latest.cacheWrite, 900);
  assert.equal(res.latest.hitRatePct, 78);
  assert.equal(res.latest.retentionPct, 97.5);
  assert.deepEqual(res.cumulative, {
    requests: 2,
    cacheRead: 3900,
    freshInput: 300,
    cacheWrite: 4800,
    totalInput: 9000,
    hitRatePct: 43.3
  });
});

test('history is capped at 30 newest-first items while breakCount and resetCount reflect whole session', () => {
  const requests = [];
  for (let i = 1; i <= 35; i++) {
    const isFirst = i === 1;
    // Break on step 2, model reset on step 3, warm thereafter (steps 6..35 are the last 30)
    if (isFirst) {
      requests.push({ step: i, input: 1000, cache: 9000, context: 10000, model: 'm1', hasCacheTelemetry: true });
    } else if (i === 2) {
      requests.push({ step: i, input: 10000, cache: 0, context: 10000, model: 'm1', hasCacheTelemetry: true });
    } else if (i === 3) {
      requests.push({ step: i, input: 500, cache: 9500, context: 10000, model: 'm1', hasCacheTelemetry: true });
    } else if (i === 4) {
      requests.push({ step: i, input: 10000, cache: 0, context: 10000, model: 'm2', hasCacheTelemetry: true });
    } else {
      requests.push({ step: i, input: 500, cache: 9500, context: 10000, model: 'm2', hasCacheTelemetry: true });
    }
  }

  const res = computePromptCache({ steps: [], requests });
  assert.equal(res.history.length, 30);
  assert.equal(res.history[0].step, 35);
  assert.equal(res.history[29].step, 6);
  assert.deepEqual(res.latest, res.history[0]);
  assert.equal(res.cumulative.requests, 35);
  assert.equal(res.breakCount, 1);
  assert.equal(res.resetCount, 1);
  assert.equal(res.status, 'warm');
});

test('defensive defaults on sparse request fixtures without steps/cacheWrite/model/createdAt/status', () => {
  const res = computePromptCache({
    requests: [
      { step: 1, input: 1000, cache: 4000, context: 5000, hasCacheTelemetry: true },
      { step: 2, input: 500, cache: 4500, context: 5000, hasCacheTelemetry: true }
    ]
  });

  assert.equal(res.available, true);
  assert.equal(res.status, 'warm');
  assert.equal(res.latest.cacheWrite, 0);
  assert.equal(res.latest.retentionPct, 90);
  assert.equal(res.latest.hitRatePct, 90);
  assert.equal(res.latest.event, null);
});
