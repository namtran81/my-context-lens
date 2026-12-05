# Changelog

All notable changes to **My Context Lens** (`namtran81/my-context-lens`) are documented in this file.

## [2.0.0] - 2026-12-05

### Added
- **Official Antigravity Desktop MCP App**: Migrated from legacy `sidecar_sdk` to `mcp_config.json` (`my-context-lens_lens` stdio MCP server) serving `ui://my-context-lens/app.html` with `aux_pane` (side pane `+` menu) and `global` (left sidebar) entrypoints.
- **MCP App Frontend (`@modelcontextprotocol/ext-apps`)**: Theme-adaptive UI using standard MCP App host CSS variables, capability-gated `Compact Session` action, visibility-gated 3-second polling, and inline path fallback banner.
- **Self-Contained Distribution Bundles**: Added `mcp/scripts/build.mjs` (`esbuild`) producing zero-runtime-`node_modules` `mcp/dist/server.cjs` and single-file `mcp/dist/app.html` (`< 10 MiB`).
- **Core Service Layer (`mcp/lib/service.mjs`)**: Extracted config loading, recent conversation discovery, transcript snapshot calculation, and model-readable text formatting (`formatSummaryText`).
- **Prompt Cache Telemetry**: Added `mcp/lib/prompt-cache.mjs` and Prompt Cache HUD card tracking Cache Read, Fresh Input, and Cache Write tokens, Cache Hit Rate, Prefix Retention, Cache Break vs. Expected Reset attribution (`compaction`, `model_switch`, `ttl_expiry`, `invalidated`), and collapsible 30-request history.
- **Domain & Architecture Docs**: Added `GLOSSARY.md` and `docs/adr/0001-prefix-retention-and-cache-break-detection.md`.
- **Expanded Model Windows & Tests**: Added `Orchestrator`, `Gemini 4`, `Gemini 3.8`, `Gemini 3.1 Flash Image`, `Claude Opus 5.5`, `Claude Sonnet 5.5`, and `GPT-OSS` to `mcp/lens.config.json`; expanded test suite to 81 passing tests (`node:test`) including `mcp/test/service.test.mjs` and `mcp/test/mcp-server.test.mjs`.

### Changed
- Renamed skill from `skills/context-lens/SKILL.md` to `skills/my-context-lens/SKILL.md` using `open_context_lens`.
- Updated `plugin.json`, `LICENSE`, and `README.md` with fork metadata and attribution to upstream `danilofaugusto/context-lens`.

### Removed
- Removed legacy `sidecars/` directory and `sidecar_sdk` integration.

## [1.0.0]

- Initial release of Context Lens forked from [danilofaugusto/context-lens](https://github.com/danilofaugusto/context-lens).
