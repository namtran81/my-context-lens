import { mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const MCP_ROOT = join(SCRIPT_DIR, '..');
const DIST_DIR = join(MCP_ROOT, 'dist');

const PLACEHOLDER = '<!-- INLINE_APP_SCRIPT -->';
const MAX_APP_BYTES = 10 * 1024 * 1024;

async function build() {
  mkdirSync(DIST_DIR, { recursive: true });

  // 1. Bundle browser UI script and inline into template.html
  const uiResult = await esbuild.build({
    entryPoints: [join(MCP_ROOT, 'src', 'ui', 'app.js')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    minify: true,
    write: false
  });

  if (!uiResult.outputFiles || uiResult.outputFiles.length === 0) {
    throw new Error('esbuild produced no output for src/ui/app.js');
  }

  const rawJs = uiResult.outputFiles[0].text;
  const safeJs = rawJs.replace(/<\/script/gi, '<\\/script');

  const templatePath = join(MCP_ROOT, 'src', 'ui', 'template.html');
  const templateHtml = readFileSync(templatePath, 'utf8');
  if (!templateHtml.includes(PLACEHOLDER)) {
    throw new Error(`Placeholder "${PLACEHOLDER}" not found in ${templatePath}`);
  }

  const distHtml = templateHtml.replace(PLACEHOLDER, () => `<script>${safeJs}</script>`);
  const htmlBytes = Buffer.byteLength(distHtml, 'utf8');
  if (htmlBytes >= MAX_APP_BYTES) {
    throw new Error(`dist/app.html exceeds 10 MiB limit (${htmlBytes} bytes)`);
  }

  const distHtmlPath = join(DIST_DIR, 'app.html');
  writeFileSync(distHtmlPath, distHtml, 'utf8');

  // 2. Bundle stdio MCP server to zero-runtime-dependency CommonJS bundle
  const distServerPath = join(DIST_DIR, 'server.cjs');
  await esbuild.build({
    entryPoints: [join(MCP_ROOT, 'src', 'server.mjs')],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node20',
    define: {
      'import.meta.url': 'undefined'
    },
    outfile: distServerPath
  });

  const serverBytes = statSync(distServerPath).size;
  console.log(`Built dist/app.html (${(htmlBytes / 1024).toFixed(1)} KiB)`);
  console.log(`Built dist/server.cjs (${(serverBytes / 1024).toFixed(1)} KiB)`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
