---
name: my-context-lens
description: Open My Context Lens panel in the side pane to inspect real-time context token usage, prompt-cache telemetry, and next-message forecast.
---

# My Context Lens

Use this skill when the user wants to view, inspect, or manage context window usage, Prompt Cache telemetry, or next-message token forecasts across a session.

## Opening My Context Lens

- **From an agent turn**: Call the `open_context_lens` MCP tool (server `my-context-lens_lens`). Pass `{}` to inspect the latest active session, or optionally provide `conversationId` and/or `workspaceDirs`.
- **Directly in Antigravity Desktop UI**: Users can also open **My Context Lens** directly at any time from the side pane `+` menu (`aux_pane`) or from the left sidebar (`global`).

## Capabilities
- Visual color-coded segmented usage bar with optional autocompact threshold marker.
- Prompt Cache card showing Cache Hit Rate, Prefix Retention, Cache Read / Fresh Input / Cache Write split bar, Session Cumulative totals, Cache Break vs. Expected Reset attribution, and collapsible Model Request history.
- Interactive token breakdown for Tools, Rules, Skills, Agents, and Conversation Turns.
- Projected token growth for the next message with walk-forward verification.
- Session actions (`Compact Session` via `/compact` in conversation panes and `Refresh Calculation`).
