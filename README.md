# My Context Lens

[![Antigravity Desktop](https://img.shields.io/badge/Antigravity%20Desktop-MCP%20App-blue.svg)](https://antigravity.google)
[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A5%2020.4-green.svg)](https://nodejs.org)
[![Runtime Dependencies](https://img.shields.io/badge/Runtime%20Dependencies-0%20(Bundled)-brightgreen.svg)](#)
[![Offline Ready](https://img.shields.io/badge/CDN-None%20(Self--Contained)-blue.svg)](#)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

> Real-time context window usage breakdown, Prompt Cache telemetry, token allocation HUD, and next-message forecast **MCP App** for Google Antigravity Desktop.

---

## Upstream Attribution & Fork Highlights

**My Context Lens** (`namtran81/my-context-lens`) is an enhanced fork of [danilofaugusto/context-lens](https://github.com/danilofaugusto/context-lens), expanded and re-architected around Antigravity Desktop's official **MCP App** platform:

- **Official MCP App Architecture (`v2.0.0`)**: Replaced the legacy `sidecar_sdk` sidecar with a standard stdio MCP server (`mcp_config.json`, `my-context-lens_lens`) and a self-contained `ui://my-context-lens/app.html` UI built with `@modelcontextprotocol/ext-apps`, supporting both **side pane (`aux_pane`)** and **left sidebar (`global`)** entrypoints as well as inline `open_context_lens` calls.
- **Theme-Adaptive & Zero Runtime `node_modules`**: Uses MCP App host CSS variables (`--color-background-*`, `--color-text-*`, `--color-border-*`) for both light and dark themes, and ships pre-bundled `mcp/dist/server.cjs` and `mcp/dist/app.html`.
- **HUD Appearance Controls**: Built-in top-bar gear toggle (`Auto` / `Dark` / `Light` theme, `10px`–`18px` proportional typography scaling, curated swatches + custom font color picker with WCAG 2.1 contrast warnings), persisted in `${PLUGIN_DATA}/appearance.json` and synchronized across open panes.
- **Prompt Cache Telemetry & Attribution**: Added a dedicated Prompt Cache HUD card tracking Cache Read, Fresh Input, and Cache Write tokens, Cache Hit Rate, Prefix Retention, Cache Break vs. Expected Reset attribution (compaction, model switch, idle TTL expiry, prefix invalidation), and a collapsible 30-request history drawer (documented in [GLOSSARY.md](GLOSSARY.md) and [ADR-0001](docs/adr/0001-prefix-retention-and-cache-break-detection.md)).
- **Expanded Model Windows & Test Coverage**: Added current model window presets (`Orchestrator`, `Gemini 4`, `Gemini 3.8`, `Gemini 3.1 Flash Image`, `Claude Opus 5.5`, `Claude Sonnet 5.5`, `GPT-OSS`, etc.), a pure testable service layer (`mcp/lib/service.mjs`), and 81 automated `node:test` unit and stdio MCP server integration tests.

---

## Why My Context Lens?

When your conversation gets long and nears the model's token capacity, Antigravity triggers an automatic background compaction (`autocompact`). This summarizes your entire chat history in one blunt pass, frequently losing critical nuance, architectural decisions, and specific code context you needed to keep.

**My Context Lens solves this problem.** It gives you live, estimated context telemetry and predictive next-turn forecasting inside Antigravity Desktop. With clear visibility into how much headroom you have left and how well your Prompt Cache is holding, **you decide when to run `/compact` proactively**—allowing you to explicitly instruct the agent on which details, constraints, and files to preserve instead of leaving it to an unguided auto-summary.

---

## Preview

<p align="center">
  <img src="assets/context-lens-hud.png" alt="My Context Lens Auxiliary HUD" width="450" />
</p>
<p align="center">
  <em>Preview from the earlier sidecar HUD; updated MCP App screenshot coming soon.</em>
</p>

---

## Features

- **Official Antigravity Desktop MCP App**: Configured via `mcp_config.json` (`my-context-lens_lens` stdio server) and served as a self-contained `ui://my-context-lens/app.html` MCP App supporting both the **side pane (`aux_pane`)** and **left sidebar (`global`)** entrypoints, plus inline tool invocations (`open_context_lens`).
- **Theme-Adaptive UI & Appearance Controls**: Inherits live Antigravity host theme tokens in `Auto` mode, or switch directly to self-contained `Dark` / `Light` palettes, scale typography (`10px`–`18px`), and customize primary font color with WCAG AA contrast checks from the top-bar gear panel.
- **Segmented Capacity Bar**: Visualizes used vs. available tokens relative to model-specific context limits (`Orchestrator`, `Gemini 2.5/3/3.8/4`, `Claude Opus/Sonnet/Haiku`, `GPT-OSS`, etc.), with an optional autocompact threshold marker.
- **Granular Token Breakdown**:
  - **Conversation Turns**: User prompts and assistant responses over time.
  - **Rules & Directives**: Active system instructions and project `AGENTS.md` rules.
  - **Skills**: Injected skill runbooks and metadata.
  - **Subagents & Tools**: Tool declarations, schemas, and subagent prompts.
  - **Prompt Cache Telemetry**: Dedicated HUD card tracking Cache Read, Fresh Input, and Cache Write tokens per Model Request and cumulatively, with Cache Hit Rate, Prefix Retention, Cache Break vs. Expected Reset attribution (compaction, model switch, idle TTL expiry, prefix invalidation), and a collapsible 30-request history drawer.
- **Next-Message Forecast Engine**: Real-time projection predicting total context consumption on your next prompt, backed by walk-forward MAPE (Mean Absolute Percentage Error) accuracy verification.
- **Session Switcher**: Follow the latest active session automatically or switch focus to inspect recent conversation sessions.
- **100% Self-Contained & Offline-Ready**: Zero external CDN dependencies (`mcp/dist/app.html` bundles all JS/CSS inline) and zero runtime `node_modules` required (`mcp/dist/server.cjs` is bundled as a standalone CommonJS artifact).

---

## Requirements

- **Google Antigravity Desktop** with MCP Apps support.
- **Node.js v20.4 or later on your `PATH`.** `mcp_config.json` launches the bundled MCP server with `node "${PLUGIN_ROOT}/mcp/dist/server.cjs"`.

> [!IMPORTANT]
> **Older sessions show no data.** My Context Lens reads the token counts (`input_tokens`, `cache_read_tokens`, `output_tokens`) that Antigravity writes for each model response. Sessions created by older Antigravity builds without these fields stay on "Waiting for first model response telemetry".
>
> **Transcript storage**: My Context Lens reads session transcripts from `~/.gemini/antigravity/brain/<conversation-id>/.system_generated/logs/transcript_full.jsonl` (or `transcript.jsonl`).

---

## Platform Support

| Platform | Status |
|---|---|
| Windows 11 | Tested with Antigravity Desktop. |
| macOS | Not tested. The code is portable, but see the notes below. |
| Linux | Not tested. The code is portable, but see the notes below. |
| Googlebook | Not tested. |

The runtime server uses only Node.js built-ins (`node:path`, `node:fs`, `node:os`, etc.) bundled into `mcp/dist/server.cjs`, with no native modules and no platform-specific commands.

**macOS tip:** apps launched from the Dock or Finder may not see a `node` installed through Homebrew or nvm. If the MCP server fails to start, make sure `node` is available system-wide (for example, the installer from [nodejs.org](https://nodejs.org)).

---

## Installation

Because prebuilt `mcp/dist/server.cjs` and `mcp/dist/app.html` bundles are included in the repository, cloning into your plugins directory works out-of-the-box without running `npm install` there.

### Method 1: Ask Your Antigravity Agent

Copy and paste this prompt into your Antigravity chat:

```text
Install this plugin from https://github.com/namtran81/my-context-lens into ~/.gemini/config/plugins/my-context-lens and configure it to be available globally.
```

### Method 2: Global Git Clone (Manual)

Clone this repository into your global Antigravity plugins directory as `my-context-lens`:

#### Linux / macOS
```bash
git clone https://github.com/namtran81/my-context-lens.git ~/.gemini/config/plugins/my-context-lens
```

#### Windows (PowerShell)
```powershell
git clone https://github.com/namtran81/my-context-lens.git "$HOME\.gemini\config\plugins\my-context-lens"
```

*Restart Antigravity (or refresh MCP servers) after cloning.*

### Method 3: Team / Project-Specific (`.agents/plugins/`)

To bundle My Context Lens for all collaborators in a specific repository:

1. Clone or copy it into your project's `.agents/plugins/` directory:
   ```bash
   git clone https://github.com/namtran81/my-context-lens.git .agents/plugins/my-context-lens
   ```
2. Commit `.agents/plugins/my-context-lens` into Git.
3. Teammates get the plugin when they open the workspace, with no individual setup.

---

## Usage

### For Humans

1. Open Antigravity Desktop.
2. Open **My Context Lens** from:
   - The side pane `+` menu (`aux_pane` entrypoint)
   - The left sidebar (`global` entrypoint)
   - Or a chat prompt such as `"Open My Context Lens"`, `"Check my Prompt Cache hit rate and any cache breaks"`, or `"Forecast next-message context usage for this session"`.

### For AI Agents

When assisting in a session where `my-context-lens` is installed:
- **Inspect / Open UI**: Call the `open_context_lens` tool (namespaced `my-context-lens_lens:open_context_lens`) with `{}` (or optional `conversationId` / `workspaceDirs`).
- **Proactive Compaction Advice**: Check context health before large multi-file operations. If usage exceeds 70% of window capacity, remind the user to trigger a selective `/compact` to retain critical architectural decisions.

---

## Configuration

Customize context window targets and paths in `mcp/lens.config.json`:

```json
{
  "defaultWindow": 1048576,
  "windows": {
    "Orchestrator": 1048576,
    "Gemini 4": 1048576,
    "Gemini 3.8": 1048576,
    "Gemini 3.1 Flash Image": 65536,
    "Gemini 3": 1048576,
    "Gemini 2.5": 1048576,
    "Claude Opus 5.5": 1000000,
    "Claude Opus": 1000000,
    "Claude Sonnet 5.5": 1000000,
    "Claude Sonnet": 200000,
    "Claude Haiku": 200000,
    "GPT-OSS": 131072
  },
  "workspaceDirs": [],
  "autocompactThreshold": null,
  "cacheIdleTtlMinutes": 5,
  "brainDir": null
}
```

- `defaultWindow`: Fallback token capacity if the active model cannot be detected.
- `windows`: Model name to token limit mapping. The longest name contained in the active model's name wins.
- `workspaceDirs`: Extra workspace folders to scan for `AGENTS.md`, `GEMINI.md` and `.agents/rules/*.md`, used when workspace paths are not supplied.
- `autocompactThreshold`: Optional marker on the usage bar. A value up to `1` is a fraction of the window (for example `0.8`); a larger value is a token count. `null` hides it.
- `cacheIdleTtlMinutes`: Idle duration in minutes before a Cache Break is attributed to likely TTL expiry (default `5`; `null` disables idle-TTL attribution).
- `brainDir`: Explicit path override for Antigravity conversation storage (defaults to `~/.gemini/antigravity/brain`).
- `appearance` (optional): Default **Appearance Profile** (`{ "theme": "auto" | "dark" | "light", "fontSize": 10..18, "fontColor": "#rrggbb" | "" }`) used when no user override exists in `${PLUGIN_DATA}/appearance.json`.

---

## Architecture & Documentation

- [GLOSSARY.md](GLOSSARY.md) — Ubiquitous language for session units (`User Turn`, `Model Request`), **Prompt Cache** telemetry, and **Context HUD** appearance terms.
- [ADR-0001: Prefix Retention & Cache Break Detection](docs/adr/0001-prefix-retention-and-cache-break-detection.md) — Rationale for measuring Prefix Retention separately from Cache Hit Rate and distinguishing Cache Breaks from Expected Resets.
- [ADR-0002: Persist HUD Appearance in Plugin Data](docs/adr/0002-persist-hud-appearance-in-plugin-data.md) — Rationale for storing **Appearance Profiles** in `${PLUGIN_DATA}` via app-only MCP tools instead of `localStorage` or `mcp/lens.config.json`.
- [CHANGELOG.md](CHANGELOG.md) — Release history and fork changes.

---

## Development & Testing

Install dependencies, build the self-contained MCP server and HTML bundles, and run the native Node.js test suite (`node:test`):

```bash
npm --prefix mcp install
npm --prefix mcp run build
npm --prefix mcp test
```

> **Windows PowerShell note**: If PowerShell execution policy blocks `npm.ps1`, use `npm.cmd` (for example `npm.cmd --prefix mcp test`).

- **Live UI iteration**: Set `MY_CONTEXT_LENS_APP_HTML` to point at an alternate HTML file or re-run `npm --prefix mcp run build` to regenerate `mcp/dist/app.html` and `mcp/dist/server.cjs`.
- **Tests**: Covers all telemetry and appearance `mcp/lib/` modules (`parse`, `breakdown`, `forecast`, `prompt-cache`, `stats`, `scan`, `paths`, `cache`, `appearance`, `service`) plus stdio MCP protocol integration tests (`mcp/test/mcp-server.test.mjs`).

---

## License

[MIT](LICENSE) — originally created by `danilofaugusto`, extended in this fork by `namtran81`.
