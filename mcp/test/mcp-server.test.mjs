import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const TEST_DIR = dirname(fileURLToPath(import.meta.url));
const MCP_ROOT = join(TEST_DIR, '..');
const SERVER_BUNDLE = join(MCP_ROOT, 'dist', 'server.cjs');

function createJsonRpcClient(child) {
  let buffer = '';
  let nextId = 1;
  const pending = new Map();

  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (chunk) => {
    buffer += chunk;
    let newlineIdx;
    while ((newlineIdx = buffer.indexOf('\n')) !== -1) {
      const line = buffer.slice(0, newlineIdx).trim();
      buffer = buffer.slice(newlineIdx + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      if (Object.prototype.hasOwnProperty.call(msg, 'id') && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) {
          reject(new Error(`RPC error ${msg.error.code}: ${msg.error.message}`));
        } else {
          resolve(msg.result);
        }
      }
    }
  });

  function request(method, params = {}) {
    const id = nextId++;
    const payload = JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n';
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error(`Timed out waiting for response to ${method} (id=${id})`));
      }, 10000);
      pending.set(id, {
        resolve: (res) => { clearTimeout(timer); resolve(res); },
        reject: (err) => { clearTimeout(timer); reject(err); }
      });
      child.stdin.write(payload);
    });
  }

  function notify(method, params = {}) {
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
  }

  return { request, notify };
}

test('dist/server.cjs exposes MCP App tools, ui:// resource, and context snapshots over stdio', async (t) => {
  const tempRoot = mkdtempSync(join(tmpdir(), 'cl-mcp-stdio-'));
  const brainDir = join(tempRoot, 'brain');
  const convId = 'conv-stdio-test-1234';
  const logsDir = join(brainDir, convId, '.system_generated', 'logs');
  mkdirSync(logsDir, { recursive: true });

  const transcriptLines = [
    {
      step_index: 0,
      source: 'USER_EXPLICIT',
      type: 'USER_INPUT',
      content: '<USER_SETTINGS_CHANGE>\nThe user changed setting `Model Selection` from None to Gemini 4 Argon (Medium).\n</USER_SETTINGS_CHANGE>\nHello!'
    },
    {
      step_index: 1,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-12-05T11:00:00.000Z',
      model: 'Gemini 4 Argon (Medium)',
      input_tokens: 7000,
      cache_read_tokens: 3000,
      output_tokens: 180,
      content: 'Initial response'
    },
    {
      step_index: 2,
      source: 'USER_EXPLICIT',
      type: 'USER_INPUT',
      content: 'Second turn question'
    },
    {
      step_index: 3,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-12-05T11:00:30.000Z',
      model: 'Gemini 4 Argon (Medium)',
      input_tokens: 1000,
      cache_read_tokens: 11000,
      output_tokens: 220,
      content: 'Second response'
    }
  ];
  writeFileSync(
    join(logsDir, 'transcript_full.jsonl'),
    transcriptLines.map((l) => JSON.stringify(l)).join('\n') + '\n',
    'utf8'
  );

  const cfgPath = join(tempRoot, 'lens.config.json');
  writeFileSync(cfgPath, JSON.stringify({
    defaultWindow: 1048576,
    windows: { 'Gemini 4': 1048576 },
    workspaceDirs: [],
    autocompactThreshold: null,
    cacheIdleTtlMinutes: 5,
    brainDir
  }), 'utf8');

  const child = spawn(process.execPath, [SERVER_BUNDLE], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      ...process.env,
      MY_CONTEXT_LENS_CONFIG: cfgPath
    }
  });

  let stderr = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (d) => { stderr += d; });

  t.after(async () => {
    try { child.stdin.end(); } catch {}
    if (!child.killed) {
      child.kill();
    }
    await new Promise((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve();
      child.once('exit', resolve);
      setTimeout(resolve, 1000);
    });
    rmSync(tempRoot, { recursive: true, force: true });
  });

  const rpc = createJsonRpcClient(child);

  // 1. Initialize handshake
  const initResult = await rpc.request('initialize', {
    protocolVersion: '2025-03-26',
    capabilities: {},
    clientInfo: { name: 'mcp-test-client', version: '1.0.0' }
  });
  assert.ok(initResult.capabilities?.tools, 'Server must declare tools capability');
  assert.ok(initResult.capabilities?.resources, 'Server must declare resources capability');
  assert.equal(initResult.serverInfo?.name, 'my-context-lens');
  rpc.notify('notifications/initialized', {});

  // 2. tools/list
  const toolsResult = await rpc.request('tools/list', {});
  assert.ok(Array.isArray(toolsResult.tools));
  const openTool = toolsResult.tools.find((tool) => tool.name === 'open_context_lens');
  const statsTool = toolsResult.tools.find((tool) => tool.name === 'get_context_stats');

  assert.ok(openTool, 'open_context_lens tool must be listed');
  assert.equal(openTool._meta?.ui?.resourceUri, 'ui://my-context-lens/app.html');
  assert.deepEqual(openTool._meta?.['com.google.antigravity/ui']?.entrypoints, [
    { type: 'aux_pane', title: 'My Context Lens' },
    { type: 'global', title: 'My Context Lens' }
  ]);

  assert.ok(statsTool, 'get_context_stats tool must be listed');
  assert.deepEqual(statsTool._meta?.ui?.visibility, ['app']);

  // 3. resources/list and resources/read
  const resList = await rpc.request('resources/list', {});
  const uiRes = (resList.resources || []).find((r) => r.uri === 'ui://my-context-lens/app.html');
  assert.ok(uiRes, 'ui://my-context-lens/app.html resource must be listed');
  assert.equal(uiRes.mimeType, 'text/html;profile=mcp-app');

  const resRead = await rpc.request('resources/read', { uri: 'ui://my-context-lens/app.html' });
  assert.equal(resRead.contents?.length, 1);
  const content = resRead.contents[0];
  assert.equal(content.uri, 'ui://my-context-lens/app.html');
  assert.equal(content.mimeType, 'text/html;profile=mcp-app');
  assert.equal(content._meta?.ui?.prefersBorder, false);
  assert.ok(typeof content.text === 'string' && content.text.length > 1000);
  assert.ok(Buffer.byteLength(content.text, 'utf8') < 10 * 1024 * 1024);
  assert.match(content.text, /<!DOCTYPE html>/i);
  assert.match(content.text, /<script>/);
  assert.ok(!content.text.includes('<!-- INLINE_APP_SCRIPT -->'));

  // 4. tools/call on open_context_lens and get_context_stats with {}
  const openCall = await rpc.request('tools/call', {
    name: 'open_context_lens',
    arguments: {}
  });
  assert.notEqual(openCall.isError, true);
  assert.equal(openCall.content?.[0]?.type, 'text');
  assert.match(openCall.content[0].text, /Gemini 4 Argon \(Medium\)/);
  assert.equal(openCall.structuredContent?.activeConversationId, convId);
  assert.equal(openCall.structuredContent?.stats?.total, 12000);
  assert.equal(openCall.structuredContent?.stats?.promptCache?.status, 'warm');

  const statsCall = await rpc.request('tools/call', {
    name: 'get_context_stats',
    arguments: {}
  });
  assert.notEqual(statsCall.isError, true);
  assert.equal(statsCall.content?.[0]?.text, 'ok');
  assert.equal(statsCall.structuredContent?.activeConversationId, convId);
  assert.equal(statsCall.structuredContent?.stats?.total, 12000);
  assert.equal(statsCall.structuredContent?.recentConversations?.length, 1);

  assert.equal(stderr.trim(), '');
});
