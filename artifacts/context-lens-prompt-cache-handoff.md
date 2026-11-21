# Handoff: Add Prompt Cache Measurements to Context Lens

## Context & Goal
We completed a full design interview (`/grill-with-docs`) for adding **LLM Prompt Cache** telemetry to the `context-lens` Antigravity Desktop plugin (`c:\.NT\Coding\_My Projects\context-lens`). All design decisions, domain terms, edge cases, API contracts, and HUD details are confirmed by the user.

No files have been modified or created yet because the prior session was read-only. The next session should write the agreed docs (`GLOSSARY.md`, ADR-0001), implement the feature with tests, and verify with `npm test`.

## Suggested Skills
- `domain-modeling` — persist `GLOSSARY.md` and `docs/adr/0001-prefix-retention-and-cache-break-detection.md`, and keep code/UI naming strictly aligned with the glossary.
- `test-driven-development` — write unit tests for transcript parsing, Prompt Cache analytics, and stats assembly before/alongside implementation (`node:test`).
- `verification-before-completion` — run `cd sidecars/lens && npm test` and verify clean output before reporting completion.

## Verified Codebase Facts
- `README.md` already lists *"Cache Reads vs. Fresh Input"* as a feature, and `sidecars/lens/lib/parse.mjs` already parses `input_tokens` and `cache_read_tokens` into `lastRequest`, but `sidecars/lens/index.html` never renders `lastRequest`.
- Real Antigravity 2.24.0+ `PLANNER_RESPONSE` entries in `~/.gemini/antigravity/brain/<id>/.system_generated/logs/transcript_full.jsonl` include: `step_index`, `status`, `created_at` (ISO UTC), `model` (raw slug, e.g., `gemini-pro-orchestrator-neon`), `input_tokens`, `cache_read_tokens`, `output_tokens`.
- `parse.mjs` currently extracts `parsed.model` only from `USER_INPUT` `changed setting \`Model Selection\`` text (human-readable names matching `sidecars/lens/lens.config.json` `windows` keys) and does not parse `PLANNER_RESPONSE.created_at` or `PLANNER_RESPONSE.model`.
- `sidecars/lens/lib/cache.mjs` holds **internal sidecar server caches** (`createFileCache`, `createTtlCache`) plus `resolveWindow`—keep it separate from LLM Prompt Cache analytics.
- Existing tests use `node --test` (`cd sidecars/lens && npm test`).

## Agreed Constraints & Scope
- **Scope**: LLM **Prompt Cache** telemetry only, for the **single currently inspected session**. Sidecar internal caches (`cache.mjs`) and unrelated plugin changes are out of scope.
- **Delivery surface**: Extend `POST /api/context-stats` and render inside the existing sidecar HUD (`sidecars/lens/index.html`), plus matching docs (`README.md`, `skills/context-lens/SKILL.md`, `GLOSSARY.md`, `docs/adr/0001-...`). No new endpoints, CLI, or export files.
- **Technical constraints**: Zero `npm` dependencies, zero CDN requests (keep existing strict CSP in `server.mjs`), no frontend build step (inline HTML/CSS/JS only).
- **Units**: Pure tokens and percentages only (no dollar cost estimation or pricing tables).
- **Granularity**: Every `PLANNER_RESPONSE` (**Model Request**), not collapsed to User Turns.

## Docs to Create First

### 1. `GLOSSARY.md`
```md
# Context Lens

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
```

### 2. `docs/adr/0001-prefix-retention-and-cache-break-detection.md`
```md
# Measure Prefix Retention Separately and Detect Cache Breaks Against Prior Cache Reads

Raw Cache Hit Rate drops sharply whenever a Model Request appends a large new tool output (such as reading big files), even when 100% of the prior prompt prefix stayed cached. We decided to track Prefix Retention (`min(100%, curr.cacheRead / prev.context)`) alongside Cache Hit Rate, flag a break/reset only on a full miss (`curr.cacheRead === 0`) or a material shrinkage of the previously cached prefix (`curr.cacheRead < prev.cacheRead * 0.9` with `≥ 1,000` cached tokens lost), and classify compaction checkpoints and model switches as Expected Resets rather than unexpected Cache Breaks.

## Considered Options

- **Alert on low Cache Hit Rate**: Rejected because normal tool-heavy turns produce frequent false alarms whenever newly appended output is large relative to existing context.
- **Alert whenever `curr.cacheRead < prev.context`**: Rejected because small tokenizer-boundary jitter (1–2 tokens) and block-aligned provider caching (where the previously cached prefix stays intact while a new tail block has not yet been promoted) would trigger false positives.
- **Treat all cache drops identically**: Rejected because `/compact` checkpoints and intentional model switches are expected prefix resets and should not be conflated with idle TTL expiry or unexpected prompt/schema invalidation.
```

## Implementation Spec

### 1. Transcript Parsing (`sidecars/lens/lib/parse.mjs`)
- Keep top-level `parsed.model` behavior untouched (tracks latest `USER_INPUT` `changed setting \`Model Selection\`` display name for `resolveWindow()` against `lens.config.json`).
- Add a helper `toNonNegativeFinite(v)` returning `typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null`.
- On each `PLANNER_RESPONSE`, preserve existing fields (`step`, `input`, `cache`, `output`, `context`, `contentChars`, `argsChars`) and add/update:
  - `input`: `toNonNegativeFinite(s.input_tokens) ?? 0`
  - `rawCacheRead`: `toNonNegativeFinite(s.cache_read_tokens)` (local helper variable)
  - `cache`: `rawCacheRead ?? 0`
  - `rawCacheWrite`: `toNonNegativeFinite(s.cache_creation_input_tokens) ?? toNonNegativeFinite(s.cache_write_tokens)` (evaluates candidates in order so `NaN`, `""`, negative, or non-number values in the first field cleanly fall through to the second)
  - `cacheWrite`: `rawCacheWrite ?? 0`
  - `output`: `toNonNegativeFinite(s.output_tokens) ?? 0`
  - `hasCacheTelemetry`: `rawCacheRead !== null || rawCacheWrite !== null` (distinguishes absent/corrupted telemetry from a real `0` miss, and recognizes cache-write-only cold starts when a provider reports `cache_creation_input_tokens` / `cache_write_tokens` while omitting `cache_read_tokens`)
  - `context`: `input + cacheWrite + cache` (intentionally flows into `total`, `categories`, `forecast`, and `verification` because `Cache Write` tokens consume prompt context window; `stats.lastRequest` remains `{ step, input, cache, output }` for backward compatibility)
  - `model`: `typeof s.model === 'string' && s.model.trim() ? s.model.trim() : null` (raw slug from `PLANNER_RESPONSE.model` only—never mixed with `USER_INPUT` display names)
  - `settingModel`: `model || null` (the active `USER_INPUT` `Model Selection` display name in effect at this request, kept in a separate field to avoid cross-namespace false positives)
  - `createdAt`: parsed epoch ms from `s.created_at` only when `typeof s.created_at === 'string' && s.created_at.trim()` and `Number.isFinite(Date.parse(s.created_at))`, otherwise `null` (numeric/non-string timestamps are explicitly rejected to avoid seconds-vs-ms ambiguity)
  - `status`: `typeof s.status === 'string' ? s.status : null`

### 2. Prompt Cache Analytics (`sidecars/lens/lib/prompt-cache.mjs` — NEW)
Export `computePromptCache(parsed, config = {})`:
- **Null / sparse input handling**:
  - Safely guard `parsed == null` and sparse mock fixtures by defaulting `parsed?.requests || []`, `parsed?.steps || []`, `r.input ?? 0`, `r.cache ?? 0`, `r.cacheWrite ?? 0`, `r.model ?? null`, `r.settingModel ?? null`, `r.createdAt ?? null`, `r.status ?? null`, and `Boolean(r.hasCacheTelemetry)`. This allows `emptyStatsResponse()` to return `promptCache: computePromptCache(null, config)`.
- **`idleThresholdMs` resolution** (from `config?.cacheIdleTtlMinutes`):
  - `undefined` → `5 * 60_000` (`300000` ms, matching the default `cacheIdleTtlMinutes: 5` even when existing configs or tests omit the key).
  - `null` → `null` (explicitly disables idle-TTL attribution).
  - Any finite number `> 0` → `Math.round(config.cacheIdleTtlMinutes * 60_000)`.
  - Any value `<= 0`, non-finite (`NaN`, `Infinity`), or non-number → `null` (prevents non-positive thresholds from matching `(curr.createdAt - prev.createdAt) >= 0`).
- **Percentage precision**:
  - Round all API percentages (`hitRatePct`, `retentionPct`, `cumulative.hitRatePct`) to **1 decimal place** via `const roundPct = n => Number(n.toFixed(1))` (matching `forecast.mjs`).
- **Request filtering**:
  - Filter `parsed?.requests || []` to `validRequests`: `r.status !== 'ERROR' && r.context > 0`.
  - **Intentional filter scope**: `computePromptCache` excludes `r.status === 'ERROR'` so failed calls do not distort hit rates or trigger false Cache Breaks; existing `stats.mjs` (`lastRequest`), `breakdown.mjs`, and `forecast.mjs` remain unchanged and continue filtering only `r.context > 0`.
- **Empty / unavailable returns**:
  - If `validRequests.length === 0` →
    ```js
    { available: false, status: 'waiting', latest: null, cumulative: null, breakCount: 0, resetCount: 0, history: [], idleThresholdMs }
    ```
  - If `validRequests.length > 0` and none have `Boolean(r.hasCacheTelemetry)` →
    ```js
    { available: false, status: 'unavailable', latest: null, cumulative: null, breakCount: 0, resetCount: 0, history: [], idleThresholdMs }
    ```
- **Session Cumulative** (whole session, step 0 to latest, across all telemetry-bearing valid requests including cold starts so token totals reconcile 100%):
  - `cumulative`:
    ```js
    {
      requests: number,     // count of telemetry-bearing valid requests
      cacheRead: number,    // sum of cacheRead
      freshInput: number,   // sum of freshInput
      cacheWrite: number,   // sum of cacheWrite
      totalInput: number,   // cacheRead + freshInput + cacheWrite
      hitRatePct: number    // totalInput > 0 ? roundPct((cacheRead / totalInput) * 100) : 0
    }
    ```
  - `breakCount` and `resetCount` are **whole-session totals** across all telemetry-bearing valid requests (NOT capped to the 30-item `history` window) and live at the **top level** of the returned `promptCache` object (not nested inside `cumulative`).
- **Consecutive-pair evaluation**:
  - Collect checkpoint step indices: `(parsed?.steps || []).filter(s => s.type === 'CHECKPOINT' && typeof s.step_index === 'number').map(s => s.step_index)`.
  - Iterate `validRequests` in order (`i = 0 .. validRequests.length - 1`). Skip requests where `!r.hasCacheTelemetry` when building history/cumulative, and only pair `(prev, curr)` where `prev = i > 0 ? validRequests[i - 1] : null` when **both** `prev` and `curr` are directly adjacent elements of `validRequests` with `hasCacheTelemetry === true` (never pair across an unreported-telemetry gap; excluded `ERROR` / `context <= 0` requests were already removed before adjacency pairing).
  - For each telemetry-bearing `curr`:
    - Normalize `freshInput = toNonNegativeFinite(curr.input) ?? 0`, `cacheRead = toNonNegativeFinite(curr.cache) ?? 0`, `cacheWrite = toNonNegativeFinite(curr.cacheWrite) ?? 0`, `reqTotal = freshInput + cacheWrite + cacheRead`.
    - `hitRatePct = reqTotal > 0 ? roundPct((cacheRead / reqTotal) * 100) : 0`.
    - When paired with `prev`: `retentionPct = prev.context > 0 ? roundPct(Math.min(100, (cacheRead / prev.context) * 100)) : null`; otherwise `retentionPct = null`.
  - **Break/Reset trigger** (evaluated only when paired with `prev`):
    - Full miss: `cacheRead === 0 && prev.context > 0`, OR
    - Partial prefix drop: `prevCache > 0 && cacheRead < prevCache * 0.9 && (prevCache - cacheRead) >= 1000` (where `prevCache = toNonNegativeFinite(prev.cache) ?? 0`).
  - **Same-namespace model switch helper** (prevents false positives when one request has raw `PLANNER_RESPONSE.model` and an adjacent request omits it):
    ```js
    function isModelSwitch(prev, curr) {
      if (prev.model && curr.model) return prev.model !== curr.model;
      if (prev.settingModel && curr.settingModel) return prev.settingModel !== curr.settingModel;
      return false;
    }
    ```
  - **Cause attribution & `event` schema** (priority order; `event` is `null` when no break/reset occurred or when unpaired):
    - `tokensLost = Math.max(0, (prevCache > 0 ? prevCache : prev.context) - cacheRead)`.
    1. Any `CHECKPOINT` step with `prev.step < cp && cp < curr.step` → `{ kind: 'reset', cause: 'compaction', tokensLost }`
    2. `isModelSwitch(prev, curr)` → `{ kind: 'reset', cause: 'model_switch', tokensLost }`
    3. `idleThresholdMs !== null && prev.createdAt !== null && curr.createdAt !== null && (curr.createdAt - prev.createdAt) >= idleThresholdMs` → `{ kind: 'break', cause: 'ttl_expiry', tokensLost, idleMs: curr.createdAt - prev.createdAt }`
    4. Otherwise (including missing/unparseable `createdAt` or negative clock delta) → `{ kind: 'break', cause: 'invalidated', tokensLost }`
    - Increment top-level `resetCount` for `kind === 'reset'` and `breakCount` for `kind === 'break'`.
- **Entry, `latest`, `history`, and `status` schemas**:
  - Every `history` entry has the exact shape:
    ```js
    {
      step: number,
      cacheRead: number,
      freshInput: number,
      cacheWrite: number,
      context: number,        // curr.context
      hitRatePct: number,     // 1-decimal rounded
      retentionPct: number | null, // 1-decimal rounded or null
      event: { kind: 'break' | 'reset', cause: 'compaction' | 'model_switch' | 'ttl_expiry' | 'invalidated', tokensLost: number, idleMs?: number } | null
    }
    ```
  - `history`: up to the **30 most recent** telemetry-bearing valid requests, **newest-first**.
  - `latest`: exact same object/shape as `history[0]` (the latest telemetry-bearing valid request), or `null` when `available === false`.
  - Card `status` (when `available === true`, derived from `latest`):
    1. `'break'` if `latest.event?.kind === 'break'`
    2. `'reset'` if `latest.event?.kind === 'reset'`
    3. `'cold'` if `latest.cacheRead === 0` (covers initial single-request cold start as well as a zero-cache-read request immediately following an unreported-telemetry gap where `event` is `null`)
    4. `'warm'` otherwise (UI displays muted prior-break count when `breakCount > 0`)
- **Return shape (complete)**:
  ```js
  {
    available: boolean,
    status: 'waiting' | 'unavailable' | 'cold' | 'warm' | 'reset' | 'break',
    latest: HistoryEntry | null,
    cumulative: CumulativeSummary | null,
    breakCount: number,
    resetCount: number,
    history: HistoryEntry[], // max 30, newest-first
    idleThresholdMs: number | null
  }
  ```

### 3. Config & Stats Integration
- `sidecars/lens/lens.config.json` & `loadLensConfig()` fallback in `sidecars/lens/server.mjs`: add `"cacheIdleTtlMinutes": 5` (`null` disables idle-TTL attribution; existing user configs omitting the key inherit the 5-minute default inside `computePromptCache`).
- `sidecars/lens/lib/stats.mjs`:
  - Keep `lastRequest` strictly `{ step, input, cache, output }` untouched for backward compatibility.
  - Add top-level `promptCache: computePromptCache(parsed, config)` to `buildStats()` and `promptCache: computePromptCache(null, config)` to `emptyStatsResponse()`.

### 4. Sidecar HUD (`sidecars/lens/index.html`)
- Add a dedicated **Prompt Cache** card (`id="prompt-cache-card"`) directly below **Usage Summary** (above `<!-- Category Breakdown List -->`).
- Keep Cache Break alerts inside this card only—do **not** push break alerts into the top `#warnings-banner`.
- **Inline `<style>` additions** (`index.html` has no Tailwind build, so add these explicit CSS rules to `<style>`):
  - Split-bar segment utility: `.bg-zinc-500 { background-color: #71717a; }` (existing `.bg-emerald-500` and `.bg-cyan-500` are already defined).
  - Status pills (base `.pc-pill` + variant classes):
    - `.pc-pill-warm`: `background-color: rgba(16, 185, 129, 0.15); color: #6ee7b7; border-color: rgba(16, 185, 129, 0.3);`
    - `.pc-pill-cold`: `background-color: rgba(6, 182, 212, 0.15); color: #67e8f9; border-color: rgba(6, 182, 212, 0.3);`
    - `.pc-pill-reset`: `background-color: rgba(245, 158, 11, 0.15); color: #fcd34d; border-color: rgba(245, 158, 11, 0.3);`
    - `.pc-pill-break`: `background-color: rgba(244, 63, 94, 0.15); color: #fda4af; border-color: rgba(244, 63, 94, 0.35);`
    - `.pc-pill-muted`: `background-color: rgba(63, 63, 70, 0.45); color: #a1a1aa; border-color: rgba(113, 113, 122, 0.35);`
  - Inline cause banner variants:
    - `.pc-cause-break`: `background-color: rgba(244, 63, 94, 0.1); border-color: rgba(244, 63, 94, 0.25); color: #fda4af;`
    - `.pc-cause-reset`: `background-color: rgba(245, 158, 11, 0.1); border-color: rgba(245, 158, 11, 0.25); color: #fcd34d;`
- **Card contents** (inline CSS/HTML only, zero deps, no SVG sparkline; format percentages via `Number.isFinite(v) ? v.toFixed(1) + '%' : '—'`):
  - **Header**: title `Prompt Cache` + status pill (`Warm` [`.pc-pill-warm`], `Cold` [`.pc-pill-cold`], `Reset` [`.pc-pill-reset`], `Break` [`.pc-pill-break`], `Unavailable` [`.pc-pill-muted`], or `—` [`.pc-pill-muted`] when `waiting`). When `status === 'warm'` and `breakCount > 0`, show a muted secondary label beside the pill: `· ${breakCount} prior ${breakCount === 1 ? 'break' : 'breaks'}`.
  - **`waiting` and `unavailable` states** (`available === false`): keep the card header and status pill visible, **hide** the inline cause banner, split bar, 2-column metrics grid, and Request History drawer, and show a single muted status line:
    - `waiting`: `Waiting for first model request…`
    - `unavailable`: `Prompt cache metrics not reported by this session's transcript.`
  - **Inline cause line** (visible only when `status === 'break'` or `'reset'`, styled with `.pc-cause-break` / `.pc-cause-reset`):
    - Duration helper `formatDuration(ms)`: let `totalSec = Math.max(0, Math.round(ms / 1000))`; if `totalSec < 60` → `${totalSec}s`; else let `totalMin = Math.floor(totalSec / 60)`; if `totalMin < 60` → `${totalMin}m`; else let `hrs = Math.floor(totalMin / 60)`, `remMin = totalMin % 60` → `remMin > 0 ? `${hrs}h ${remMin}m` : `${hrs}h``.
    - Cause copy helper `formatEventCause(event)` (appends ` · ${fmt(event.tokensLost)} tokens dropped` whenever `event.tokensLost > 0`):
      - `ttl_expiry`: `Likely TTL expiry · idle ${formatDuration(event.idleMs)}` (+ dropped suffix)
      - `compaction`: `Compaction reset` (+ dropped suffix)
      - `model_switch`: `Model switch` (+ dropped suffix)
      - `invalidated`: `Prefix invalidated` (+ dropped suffix)
  - **Compact horizontal split bar** for Latest Request (`h-2 w-full bg-[var(--secondary,#27272a)] rounded-full overflow-hidden flex`):
    - Segments in order: `Cache Read` (`.bg-emerald-500`), `Cache Write` (`.bg-cyan-500`, rendered only when `latest.cacheWrite > 0`), `Fresh Input` (`.bg-zinc-500`).
  - **2-column grid** matching `Previous Verification`:
    - **Latest Request**: Hit Rate %, Prefix Retention %, Read / Fresh (+ Write only when `latest.cacheWrite > 0`).
    - **Session Cumulative**: Hit Rate % (`cumulative.hitRatePct`), Total Read / Total Fresh (+ Total Write only when `cumulative.cacheWrite > 0`), request count (`cumulative.requests`), and whole-session break/reset counts (read from top-level `promptCache.breakCount` and `promptCache.resetCount`).
  - **Collapsed-by-default Request History drawer**:
    - Toggle button (wired via event delegation in `DOMContentLoaded`, matching `#categories-container`, never inline `onclick`) displaying `Request History (${history.length})`, hidden when `history.length === 0`.
    - Up to 30 newest-first rows inside a scrollable container (`max-h-48 overflow-y-auto`, e.g., `id="pc-history-list"`), showing step #, Hit %, Retention %, Read/Fresh (+ Write if `> 0`) tokens, and when `row.event !== null`, a badged `Break` (`.pc-pill-break`) or `Reset` (`.pc-pill-reset`) tag with `formatEventCause(row.event)`.
    - **State retention & session switching**: preserve drawer open/collapsed boolean and `#pc-history-list` `scrollTop` across 3-second polls of the **same** `conversationId`. Whenever the active `conversationId` changes (via `#session-select` or Auto-Active switching sessions), reset the drawer back to collapsed (`false`) and `scrollTop = 0` (leave existing `expandedIds` for Category Breakdown untouched).

### 5. Tests & Docs Updates
- Create `sidecars/lens/test/prompt-cache.test.mjs` covering: waiting (`[]` and `computePromptCache(null, config)`), unavailable (missing `cache_read_tokens` and `cacheWrite`), cold start, cold after telemetry gap (`cacheRead === 0` with `event === null`), large fresh tool output (low hit rate, 100% retention, no break), tokenizer jitter & block-aligned plateau (no break), full miss, partial prefix drop (`>10%` & `≥1,000`), compaction reset, same-namespace model switch reset (raw `model` switch, `settingModel` fallback switch when raw `model` absent, and **no** false switch when one request has raw `model` and adjacent request omits it while `settingModel` matches), idle TTL expiry (`cacheIdleTtlMinutes`), `cacheIdleTtlMinutes: undefined` (defaults to `300000`), `cacheIdleTtlMinutes: null` / `0` / `-5` / `NaN` (resolves to `null`), missing `created_at` fallback, `ERROR` / `context <= 0` exclusion, mixed-telemetry gap handling, `Cache Write` inclusion, 1-decimal percentage rounding, `latest` identical to `history[0]`, `event` schema (`null` vs `tokensLost` on all 4 causes & `idleMs` only on `ttl_expiry`), whole-session `breakCount`/`resetCount` exceeding the 30-item `history` cap, and defensive defaults on sparse request fixtures.
- Update `sidecars/lens/test/parse.test.mjs` covering: `toNonNegativeFinite` sanitization & `cache_creation_input_tokens` → `cache_write_tokens` fallback (including invalid/NaN/negative first candidate), `hasCacheTelemetry: true` on cache-write-only cold start, separate `model` (raw slug) vs `settingModel` (display name) fields, `created_at` ISO string parsing vs numeric/invalid rejection, `context = input + cacheWrite + cache`, and `status` extraction.
- Update `sidecars/lens/test/stats.test.mjs`:
  - Assert `emptyStatsResponse(...).promptCache` returns the `'waiting'` structure with `idleThresholdMs: 300000`.
  - Update the `buildStats` test fixture to include `hasCacheTelemetry: true` and `steps: []` (while verifying `stats.lastRequest` remains `{ step, input, cache, output }`) so the integration test exercises a populated `stats.promptCache` (`available: true`, `status: 'warm'`).
- Update `README.md` (document `cacheIdleTtlMinutes` and accurate Prompt Cache HUD capabilities) and `skills/context-lens/SKILL.md`.
- Run `cd sidecars/lens && npm test` and verify all tests pass.