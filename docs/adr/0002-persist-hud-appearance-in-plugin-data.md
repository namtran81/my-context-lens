# Persist HUD Appearance in Plugin Data Directory via App-Only MCP Tools

Antigravity Desktop renders each MCP App view inside an isolated iframe with a unique or opaque origin where `localStorage` is discarded on close or reload and never shared across the side pane, left sidebar, and inline views. Meanwhile, writing user-edited appearance state into `mcp/lens.config.json` would dirty the plugin repository and be overwritten on plugin updates. We decided to persist the **Appearance Profile** in `${PLUGIN_DATA}/appearance.json` via app-only MCP tools (`save_appearance` and `reset_appearance`), fall back to optional defaults in `mcp/lens.config.json`, hydrate the active profile into `ui://my-context-lens/app.html` during `resources/read` to prevent first-paint flicker, and include it in telemetry snapshots so all open views stay synchronized.

## Considered Options

- **Store appearance state in browser `localStorage`**: Rejected because isolated MCP App origins do not persist `localStorage` reliably across reloads or share it between `aux_pane`, `global`, and inline views.
- **Write user edits directly to `mcp/lens.config.json`**: Rejected because plugin upgrades or re-syncs overwrite files inside `${PLUGIN_ROOT}` and mix mutable user preferences with repository configuration.
- **Keep appearance state ephemeral in memory**: Rejected because closing or switching panes would discard theme, font size, and font color choices.

## Consequences

- `mcp_config.json` passes `--data-dir=${PLUGIN_DATA}` to `mcp/dist/server.cjs`, keeping user preferences isolated from `${PLUGIN_ROOT}`.
- Clicking **Reset to Defaults** deletes `${PLUGIN_DATA}/appearance.json` so any `appearance` defaults configured in `mcp/lens.config.json` (or built-in `Auto / 12px / Auto`) take effect cleanly.
- Reading `ui://my-context-lens/app.html` on every `resources/read` hydrates initial root attributes and JSON state directly into the HTML response, eliminating theme or font-size flash before `ontoolresult` arrives.
