# My Context Lens

Real-time context window and prompt-cache telemetry for Google Antigravity Desktop sessions.

## Language

### Session Units

**User Turn**:
A top-level prompt submitted by the user, which may span multiple Model Requests across a tool-use loop.
_Avoid_: Request, step

**Model Request**:
A single LLM inference call within a session, including each intermediate tool-use loop call.
_Avoid_: Turn, step, API call

### Prompt Caching

**Prompt Cache**:
The model provider's prefix cache that reuses already-processed tokens from earlier in a session instead of reprocessing them as fresh input.
_Avoid_: Cache (unqualified), server cache, file cache

**Cache Read**:
Prompt tokens served from the Prompt Cache rather than reprocessed on a Model Request.
_Avoid_: Cached tokens, cache hit tokens

**Fresh Input**:
Prompt tokens processed uncached on a Model Request, excluding any tokens separately reported as Cache Write.
_Avoid_: Uncached input, raw input, new tokens

**Cache Write**:
Prompt tokens explicitly written into the Prompt Cache when a model provider reports cache creation separately from Fresh Input.
_Avoid_: Cache creation, write tokens

**Cache Hit Rate**:
The share of total prompt input served via Cache Read, measured on a single Model Request or cumulatively across a session.
_Avoid_: Cache ratio, hit percentage

**Prefix Retention**:
The share of the immediately preceding Model Request's prompt context that survived in the Prompt Cache on the next request, capped at 100%.
_Avoid_: Reuse rate, cache stickiness

**Cache Break**:
An unexpected loss of cached prefix between consecutive Model Requests—either a full cache miss or a material drop in cached tokens—attributed to idle TTL expiry or prefix invalidation.
_Avoid_: Cache bust, cache miss (for partial drops)

**Expected Reset**:
A predictable drop in cached prefix caused by a compaction checkpoint or a model switch rather than an unexpected invalidation.
_Avoid_: Cache break, cache error

### Context HUD & Appearance

**Context HUD**:
The interactive panel that displays real-time context window usage, **Prompt Cache** telemetry, category breakdowns, and next-message forecasts across Antigravity Desktop's side pane, left sidebar, or inline conversation view.
_Avoid_: Dashboard, widget, sidecar panel

**Appearance Profile**:
The user's persisted visual configuration for the **Context HUD**—theme preference (`Auto`, `Dark`, or `Light`), proportional font scale, and optional custom primary font color.
_Avoid_: UI settings, theme config, style overrides

**Resolved Theme**:
The effective color mode (`Dark` or `Light`) currently active in the **Context HUD** after resolving `Auto` against the host theme, which governs palette surfaces, curated font color swatches, and contrast checks.
_Avoid_: Active theme, theme mode
