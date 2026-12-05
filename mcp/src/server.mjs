import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { createLensService } from '../lib/service.mjs';

const SERVER_DIR = typeof __dirname !== 'undefined'
  ? __dirname
  : dirname(fileURLToPath(import.meta.url));

export const APP_RESOURCE_URI = 'ui://my-context-lens/app.html';
export const APP_MIME_TYPE = 'text/html;profile=mcp-app';

function resolveAppHtmlPath() {
  if (process.env.MY_CONTEXT_LENS_APP_HTML) {
    return process.env.MY_CONTEXT_LENS_APP_HTML;
  }
  const siblingHtml = join(SERVER_DIR, 'app.html');
  if (existsSync(siblingHtml)) {
    return siblingHtml;
  }
  return join(SERVER_DIR, '..', 'dist', 'app.html');
}

const configPath = process.env.MY_CONTEXT_LENS_CONFIG || join(SERVER_DIR, '..', 'lens.config.json');
const service = createLensService({ configPath });

const server = new McpServer({
  name: 'my-context-lens',
  version: '2.0.0'
});

server.registerResource(
  'my-context-lens-ui',
  APP_RESOURCE_URI,
  {
    title: 'My Context Lens UI',
    description: 'Interactive context window breakdown, Prompt Cache telemetry, and next-message forecast HUD.',
    mimeType: APP_MIME_TYPE,
    _meta: {
      ui: {
        prefersBorder: false
      }
    }
  },
  async () => {
    const htmlPath = resolveAppHtmlPath();
    if (!existsSync(htmlPath)) {
      throw new Error(`MCP App bundle not found at ${htmlPath}. Run "npm run build" in mcp/.`);
    }
    const html = readFileSync(htmlPath, 'utf8');
    return {
      contents: [
        {
          uri: APP_RESOURCE_URI,
          mimeType: APP_MIME_TYPE,
          text: html,
          _meta: {
            ui: {
              prefersBorder: false
            }
          }
        }
      ]
    };
  }
);

const snapshotInputSchema = {
  conversationId: z.string().optional().describe(
    'Optional Antigravity conversation ID; defaults to the most recent session.'
  ),
  workspaceDirs: z.array(z.string()).optional().describe(
    'Optional workspace directory paths or file:// URIs to scan for rules.'
  )
};

server.registerTool(
  'open_context_lens',
  {
    title: 'My Context Lens',
    description: 'Open My Context Lens to inspect real-time context window usage, Prompt Cache telemetry, and next-message forecast.',
    inputSchema: snapshotInputSchema,
    _meta: {
      ui: {
        resourceUri: APP_RESOURCE_URI
      },
      'com.google.antigravity/ui': {
        entrypoints: [
          { type: 'aux_pane', title: 'My Context Lens' },
          { type: 'global', title: 'My Context Lens' }
        ]
      }
    }
  },
  async (args = {}) => {
    const snapshot = service.getContextSnapshot(args);
    return {
      content: [
        {
          type: 'text',
          text: service.formatSummaryText(snapshot)
        }
      ],
      structuredContent: snapshot
    };
  }
);

server.registerTool(
  'get_context_stats',
  {
    title: 'Get Context Stats',
    description: 'App-only telemetry polling tool for My Context Lens.',
    inputSchema: snapshotInputSchema,
    _meta: {
      ui: {
        visibility: ['app']
      }
    }
  },
  async (args = {}) => {
    const snapshot = service.getContextSnapshot(args);
    return {
      content: [
        {
          type: 'text',
          text: 'ok'
        }
      ],
      structuredContent: snapshot
    };
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('[my-context-lens] Fatal MCP server error:', err);
  process.exit(1);
});
