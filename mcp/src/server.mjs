import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { createLensService } from '../lib/service.mjs';
import { hydrateAppearanceHtml } from '../lib/appearance.mjs';

const SERVER_DIR = typeof __dirname !== 'undefined'
  ? __dirname
  : dirname(fileURLToPath(import.meta.url));

export const APP_RESOURCE_URI = 'ui://my-context-lens/app.html';
export const APP_MIME_TYPE = 'text/html;profile=mcp-app';

function resolveDataDirArg(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--data-dir=')) {
      const val = arg.slice('--data-dir='.length).trim();
      if (val) return val;
    } else if (arg === '--data-dir' && typeof argv[i + 1] === 'string') {
      const val = argv[i + 1].trim();
      if (val) return val;
    }
  }
  return process.env.MY_CONTEXT_LENS_DATA_DIR || undefined;
}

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
const dataDir = resolveDataDirArg(process.argv.slice(2));
const service = createLensService({ configPath, dataDir });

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
    const rawHtml = readFileSync(htmlPath, 'utf8');
    const html = hydrateAppearanceHtml(rawHtml, service.loadAppearance());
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

server.registerTool(
  'save_appearance',
  {
    title: 'Save HUD Appearance',
    description: 'App-only tool to persist HUD Appearance Profile changes.',
    inputSchema: {
      theme: z.enum(['auto', 'dark', 'light']).optional(),
      fontSize: z.number().optional(),
      fontColor: z.string().optional()
    },
    _meta: {
      ui: {
        visibility: ['app']
      }
    }
  },
  async (args = {}) => {
    const appearance = service.saveAppearance(args);
    return {
      content: [
        {
          type: 'text',
          text: 'ok'
        }
      ],
      structuredContent: { appearance }
    };
  }
);

server.registerTool(
  'reset_appearance',
  {
    title: 'Reset HUD Appearance',
    description: 'App-only tool to reset the HUD Appearance Profile to defaults.',
    inputSchema: {},
    _meta: {
      ui: {
        visibility: ['app']
      }
    }
  },
  async () => {
    const appearance = service.resetAppearance();
    return {
      content: [
        {
          type: 'text',
          text: 'ok'
        }
      ],
      structuredContent: { appearance }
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
