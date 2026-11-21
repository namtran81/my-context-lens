import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeArg, MODEL_RE, parseTranscript } from '../lib/parse.mjs';

test('decodeArg unquotes nested JSON strings and primitives', () => {
  assert.equal(decodeArg('"\\"Check log\\""'), 'Check log');
  assert.equal(decodeArg('"Check log"'), 'Check log');
  assert.equal(decodeArg('true'), true);
  assert.equal(decodeArg('false'), false);
  assert.equal(decodeArg('123'), 123);
  assert.deepEqual(decodeArg('{"key":"value"}'), { key: 'value' });
  assert.equal(decodeArg('plain string'), 'plain string');
});

test('MODEL_RE extracts model names from user settings change prompt text', () => {
  const geminiText = 'The user changed setting `Model Selection` from None to Gemini 3.8 Flash (High). No need to comment...';
  const m1 = geminiText.match(MODEL_RE);
  assert.ok(m1);
  assert.equal(m1[1].trim(), 'Gemini 3.8 Flash (High)');

  const claudeText = 'The user changed setting `Model Selection` from Gemini 3.8 Flash to Claude Opus 5.5 (High).';
  const m2 = claudeText.match(MODEL_RE);
  assert.ok(m2);
  assert.equal(m2[1].trim(), 'Claude Opus 5.5 (High)');
});

test('parseTranscript pairs parallel tool calls with sequential GENERIC output steps', () => {
  const sample = [
    JSON.stringify({
      step_index: 0,
      source: 'USER_EXPLICIT',
      type: 'USER_INPUT',
      content: 'Hello\n<USER_SETTINGS_CHANGE>\nThe user changed setting `Model Selection` from None to Gemini 3.8 Flash (High).\n</USER_SETTINGS_CHANGE>'
    }),
    JSON.stringify({
      step_index: 1,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      input_tokens: 15000,
      cache_read_tokens: 2000,
      output_tokens: 120,
      content: 'Running parallel calls',
      tool_calls: [
        { name: 'view_file', args: { AbsolutePath: '"/path/to/a.txt"', toolSummary: '"View A"' } },
        { name: 'run_command', args: { CommandLine: '"npm test"', toolSummary: '"Run tests"' } }
      ]
    }),
    JSON.stringify({
      step_index: 2,
      source: 'MODEL',
      type: 'GENERIC',
      content: 'Content of a.txt which is 50 chars long...................'
    }),
    JSON.stringify({
      step_index: 3,
      source: 'MODEL',
      type: 'GENERIC',
      content: 'Tests passed 100%'
    })
  ].join('\n');

  const parsed = parseTranscript(sample);
  assert.equal(parsed.model, 'Gemini 3.8 Flash (High)');
  assert.equal(parsed.requests.length, 1);
  assert.equal(parsed.requests[0].context, 17000);
  assert.equal(parsed.toolCalls.length, 2);
  assert.equal(parsed.toolCalls[0].name, 'view_file');
  assert.equal(parsed.toolCalls[0].summary, 'View A');
  assert.equal(parsed.toolCalls[0].outputChars, 'Content of a.txt which is 50 chars long...................'.length);
  assert.equal(parsed.toolCalls[1].name, 'run_command');
  assert.equal(parsed.toolCalls[1].summary, 'Run tests');
  assert.equal(parsed.toolCalls[1].outputChars, 'Tests passed 100%'.length);
});

test('parseTranscript counts both content and thinking in contentChars', () => {
  const line = JSON.stringify({
    step_index: 1,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    input_tokens: 100,
    output_tokens: 50,
    content: 'Final reply.',
    thinking: 'Detailed chain of thought.'
  });
  const parsed = parseTranscript(line);
  assert.equal(parsed.requests.length, 1);
  assert.equal(
    parsed.requests[0].contentChars,
    'Final reply.'.length + 'Detailed chain of thought.'.length
  );
});

test('parseTranscript sanitizes token counts and supports cacheWrite fallbacks', () => {
  const sample = [
    JSON.stringify({
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      input_tokens: 1200,
      cache_read_tokens: 300,
      cache_creation_input_tokens: Number.NaN,
      cache_write_tokens: 500,
      output_tokens: -10
    }),
    JSON.stringify({
      step_index: 2,
      type: 'PLANNER_RESPONSE',
      input_tokens: 'bad',
      cache_read_tokens: -5,
      cache_creation_input_tokens: '',
      cache_write_tokens: 250,
      output_tokens: 40
    }),
    JSON.stringify({
      step_index: 3,
      type: 'PLANNER_RESPONSE',
      input_tokens: 800,
      cache_creation_input_tokens: -100,
      cache_write_tokens: 400,
      output_tokens: 50
    })
  ].join('\n');

  const parsed = parseTranscript(sample);
  assert.equal(parsed.requests.length, 3);

  // JSON.stringify(NaN) becomes null, so also test direct string "" and negative fallback
  assert.deepEqual(parsed.requests[0], {
    step: 1,
    input: 1200,
    cache: 300,
    cacheWrite: 500,
    hasCacheTelemetry: true,
    output: 0,
    context: 2000,
    model: null,
    settingModel: null,
    createdAt: null,
    status: null,
    contentChars: 0,
    argsChars: 0
  });

  assert.equal(parsed.requests[1].input, 0);
  assert.equal(parsed.requests[1].cache, 0);
  assert.equal(parsed.requests[1].cacheWrite, 250);
  assert.equal(parsed.requests[1].hasCacheTelemetry, true);
  assert.equal(parsed.requests[1].context, 250);
  assert.equal(parsed.requests[1].output, 40);

  assert.equal(parsed.requests[2].cacheWrite, 400);
  assert.equal(parsed.requests[2].context, 1200);
});

test('parseTranscript sets hasCacheTelemetry accurately for zero-read, write-only, and missing telemetry', () => {
  const sample = [
    JSON.stringify({
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      input_tokens: 1000,
      cache_read_tokens: 0,
      output_tokens: 20
    }),
    JSON.stringify({
      step_index: 2,
      type: 'PLANNER_RESPONSE',
      input_tokens: 500,
      cache_creation_input_tokens: 4000,
      output_tokens: 30
    }),
    JSON.stringify({
      step_index: 3,
      type: 'PLANNER_RESPONSE',
      input_tokens: 700,
      output_tokens: 15
    }),
    JSON.stringify({
      step_index: 4,
      type: 'PLANNER_RESPONSE',
      input_tokens: 700,
      cache_read_tokens: -1,
      cache_write_tokens: 'invalid',
      output_tokens: 15
    })
  ].join('\n');

  const parsed = parseTranscript(sample);
  assert.equal(parsed.requests[0].hasCacheTelemetry, true);
  assert.equal(parsed.requests[0].cache, 0);
  assert.equal(parsed.requests[0].context, 1000);

  assert.equal(parsed.requests[1].hasCacheTelemetry, true);
  assert.equal(parsed.requests[1].cacheWrite, 4000);
  assert.equal(parsed.requests[1].context, 4500);

  assert.equal(parsed.requests[2].hasCacheTelemetry, false);
  assert.equal(parsed.requests[3].hasCacheTelemetry, false);
});

test('parseTranscript separates raw model slug from settingModel and validates createdAt and status', () => {
  const iso = '2026-11-21T15:35:19.000Z';
  const sample = [
    JSON.stringify({
      step_index: 0,
      type: 'USER_INPUT',
      content: 'The user changed setting `Model Selection` from None to Gemini 4 Neon (XHigh).'
    }),
    JSON.stringify({
      step_index: 1,
      type: 'PLANNER_RESPONSE',
      model: '  gemini-pro-orchestrator-neon  ',
      created_at: iso,
      status: 'DONE',
      input_tokens: 100,
      cache_read_tokens: 50,
      output_tokens: 10
    }),
    JSON.stringify({
      step_index: 2,
      type: 'PLANNER_RESPONSE',
      model: '   ',
      created_at: 1700000000000,
      status: 'ERROR',
      input_tokens: 100,
      cache_read_tokens: 0,
      output_tokens: 0
    }),
    JSON.stringify({
      step_index: 3,
      type: 'PLANNER_RESPONSE',
      created_at: 'not-a-date',
      status: 500,
      input_tokens: 100,
      cache_read_tokens: 0,
      output_tokens: 0
    })
  ].join('\n');

  const parsed = parseTranscript(sample);
  assert.equal(parsed.model, 'Gemini 4 Neon (XHigh)');

  assert.equal(parsed.requests[0].model, 'gemini-pro-orchestrator-neon');
  assert.equal(parsed.requests[0].settingModel, 'Gemini 4 Neon (XHigh)');
  assert.equal(parsed.requests[0].createdAt, Date.parse(iso));
  assert.equal(parsed.requests[0].status, 'DONE');

  assert.equal(parsed.requests[1].model, null);
  assert.equal(parsed.requests[1].settingModel, 'Gemini 4 Neon (XHigh)');
  assert.equal(parsed.requests[1].createdAt, null);
  assert.equal(parsed.requests[1].status, 'ERROR');

  assert.equal(parsed.requests[2].model, null);
  assert.equal(parsed.requests[2].settingModel, 'Gemini 4 Neon (XHigh)');
  assert.equal(parsed.requests[2].createdAt, null);
  assert.equal(parsed.requests[2].status, null);
});


