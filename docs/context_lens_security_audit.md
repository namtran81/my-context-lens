# Security Audit & Installation Report: `context-lens`

> [!NOTE]
> **Audit Verdict: PASS** — Zero confirmed security vulnerabilities and zero malicious indicators found across all 29 repository files at commit `0d813f13dfaddf1a3d27744f9541caa97382ca36`. The plugin has been verified, configured, and installed globally to `C:/Users/u7207007/.gemini/config/plugins/context-lens`.

---

## 1. Source Verification & Provenance

| Attribute | Verified Value |
| :--- | :--- |
| **Repository** | `https://github.com/danilofaugusto/context-lens` (GitHub ID `1425815404`, public, non-fork, non-archived) |
| **Owner** | `danilofaugusto` (GitHub User ID `23296213`, account created `2016-11-06T16:24:23Z`, `4` public repos) |
| **License** | MIT (`LICENSE`, copyright `2026 danilofaugusto`) |
| **Pinned Branch & Commit** | `main` @ `0d813f13dfaddf1a3d27744f9541caa97382ca36` (`2026-10-19T16:53:15Z`) |
| **Git Tree SHA** | `0832a233717b117cc772402f6606df14d3b34d6d` (29 blob objects) |
| **Commit History** | 2 commits total: initial release (`ffd8975f35e054ca042f55ab9e59fba07d07e590`) and README doc cleanup removing 56 lines (`0d813f13dfaddf1a3d27744f9541caa97382ca36`) |
| **Commit Signature Status** | Unsigned (`verification.verified: false`, `reason: "unsigned"`) — mitigated by inspecting every file and verifying all 29 Git blob SHA-1 digests |
| **NPM Dependencies** | `0` dependencies (`dependencies`/`devDependencies` absent in [package.json](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/package.json)); `"scripts"` contains only `"test": "node --test"` (no `postinstall` or lifecycle hooks) |

---

## 2. Cryptographic Integrity Summary

All 29 repository blobs were fetched over TLS-verified `https://api.github.com`, reconstructed locally, and verified against their Git tree `sha` (`sha1("blob <size>\0" + raw_bytes)`). After configuring [lens.config.json](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/lens.config.json) and installing globally, all 28 unmodified upstream files were re-verified by SHA-1 at the installed destination.

<details>
<summary>All 29 Verified Git Tree Blobs (SHA-1 & Size)</summary>

| Repository Path | Git Blob SHA-1 | Bytes | Post-Install State |
| :--- | :--- | ---: | :--- |
| `.gitignore` | `8595bbed42cffe49eaf94264019af894ab314bea` | 80 | Unmodified (SHA-1 verified) |
| `LICENSE` | `569adab041650dcf2b8f1898c45c0b6a7a0f33c5` | 1071 | Unmodified (SHA-1 verified) |
| `README.md` | `8c99a61a71589fc50ab0f534b9e41f19121885cf` | 8561 | Unmodified (SHA-1 verified) |
| `assets/context-lens-hud.png` | `6b1d2bae8873dcfaac8f455e14b40652782dd69d` | 54388 | Unmodified (SHA-1 & PNG chunk verified) |
| `plugin.json` | `a602ebd969d90fa48801414ebea3955eeb7630e4` | 225 | Unmodified (SHA-1 verified) |
| `skills/context-lens/SKILL.md` | `4b6653881019e05f3a2e8c3c5a041aa91d93a2dc` | 641 | Unmodified (SHA-1 verified) |
| `sidecars/lens/sidecar.json` | `9dc867a04d1b5e40e08644828d42aef11b39a494` | 442 | Unmodified (SHA-1 verified) |
| `sidecars/lens/package.json` | `629764d375821371550c5f9d93e0627dd8268f73` | 189 | Unmodified (SHA-1 verified) |
| `sidecars/lens/lens.config.json` | `58945ee057ae04263e31602d17d6ebc704fa422b` | 346 | Configured with local model window entries |
| `sidecars/lens/server.mjs` | `901215d25908d7f02b83b1e9f4b5f882e30135ce` | 5715 | Unmodified (SHA-1 verified) |
| `sidecars/lens/index.html` | `8085316a09d64e0c09d26d75f431f1e533febb9c` | 31902 | Unmodified (SHA-1 verified) |
| `sidecars/lens/lib/breakdown.mjs` | `13bdb1eae87b5bcfb1376de4631b91cd7fc2c638` | 7315 | Unmodified (SHA-1 verified) |
| `sidecars/lens/lib/cache.mjs` | `1411c04e4e4014f1446b41985ed91c03759bcf81` | 2257 | Unmodified (SHA-1 verified) |
| `sidecars/lens/lib/forecast.mjs` | `8ea54fc1c6ac999c1434c16650611e9e2428c5fb` | 4296 | Unmodified (SHA-1 verified) |
| `sidecars/lens/lib/parse.mjs` | `922f91ae9f9c813bb2bb823c0dce76a847c920dc` | 3129 | Unmodified (SHA-1 verified) |
| `sidecars/lens/lib/paths.mjs` | `edb2277f70a17bebc2ac2948da79896b4a1210aa` | 735 | Unmodified (SHA-1 verified) |
| `sidecars/lens/lib/scan.mjs` | `b6fbc619b6b8d78f5ae34ad112082df77731c6bb` | 9846 | Unmodified (SHA-1 verified) |
| `sidecars/lens/lib/stats.mjs` | `08bc62fbf6ce317d43122d86d585e94989f3f6ad` | 2581 | Unmodified (SHA-1 verified) |
| `sidecars/lens/test/audit-bugs.test.mjs` | `56c3a7094753853728fa9edf8435a1fcc3193d55` | 1126 | Unmodified (SHA-1 verified) |
| `sidecars/lens/test/audit-fixes.test.mjs` | `18549249989a394dee96027ada93065598a990d9` | 9287 | Unmodified (SHA-1 verified) |
| `sidecars/lens/test/breakdown.test.mjs` | `77b988c1191df6ad5fb4448fcced902e33305231` | 3374 | Unmodified (SHA-1 verified) |
| `sidecars/lens/test/forecast.test.mjs` | `e24c5d36eeae139e204ea16047437599f56a64c0` | 3340 | Unmodified (SHA-1 verified) |
| `sidecars/lens/test/parse.test.mjs` | `f792cba7e9388ce408f80f3b59ea345295e72913` | 3476 | Unmodified (SHA-1 verified) |
| `sidecars/lens/test/paths-cache.test.mjs` | `9f06954d5d3a5e044acc787044f6802ecc268d97` | 2474 | Unmodified (SHA-1 verified) |
| `sidecars/lens/test/proposed-bugs.test.mjs` | `559b187994c1ad99458c8fdfa7dfcc524a354bf1` | 2691 | Unmodified (SHA-1 verified) |
| `sidecars/lens/test/proposed-strength.test.mjs` | `d8760537b8a6290bfca1acb3e1316ce923c552fd` | 6138 | Unmodified (SHA-1 verified) |
| `sidecars/lens/test/scan.test.mjs` | `f06cddcd0387818170a6a5b8114960f45c8d0aa0` | 4398 | Unmodified (SHA-1 verified) |
| `sidecars/lens/test/stats.test.mjs` | `794bd9b5a63c16b3e33de20ca7f90e6bd65fcae9` | 3493 | Unmodified (SHA-1 verified) |
| `sidecars/lens/test/verify-invariants.test.mjs` | `f83529e1359472f98bb05c531eddfefebc5cdf60` | 3361 | Unmodified (SHA-1 verified) |

</details>

Binary asset verification on [context-lens-hud.png](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/assets/context-lens-hud.png) confirmed a valid PNG header (`89504e470d0a1a0a`), strictly well-formed chunks (`IHDR`, 15 `IDAT`, `IEND`), and exact byte length (`54388` bytes) with zero trailing payload.

---

## 3. Security & Trust-Boundary Review

### Execution & Network Isolation
- Runtime code in [server.mjs](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/server.mjs) and `sidecars/lens/lib/*.mjs` imports only `sidecar_sdk` and Node.js built-ins (`node:fs`, `node:path`, `node:url`, `node:os`).
- Zero invocations of `child_process`, `eval`, `Function`, `vm`, `worker_threads`, or dynamic `import()`.
- Zero outbound or client network modules (`http`, `https`, `net`, `tls`, `dns`, `WebSocket`, or server-side `fetch`). Does not read `ANTIGRAVITY_LS_ADDRESS` or `ANTIGRAVITY_CSRF_TOKEN`.

### Filesystem, Privacy & Resource Bounds
- **Read-only runtime**: Uses only `readFileSync`, `existsSync`, `readdirSync`, and `statSync`; performs zero filesystem writes or deletions.
- **Path traversal defense**: `resolveSafeBrainPath` in [paths.mjs](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/lib/paths.mjs) validates conversation IDs against `SAFE_CONV_ID_RE` (`/^[a-zA-Z0-9_-]{1,128}$/`) and verifies the resolved path begins with the resolved `brainBase` prefix (case-insensitive on Windows).
- **DoS defense**: Enforces `MAX_TRANSCRIPT_BYTES` (`50 * 1024 * 1024` bytes) before reading JSONL transcripts and uses bounded LRU (`createFileCache(20)`) and TTL (`createTtlCache(30000, 20)`) caches in [cache.mjs](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/lib/cache.mjs).
- **Data minimization**: `getEnabledPlugins` in [scan.mjs](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/lib/scan.mjs) reads `~/.gemini/config/config.json` strictly to check `plugins[dir].enabled` booleans. `parseTranscript` in [parse.mjs](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/lib/parse.mjs) retains only token/character counts, model name, and tool summaries (never raw conversation bodies or secrets). `redactHomePath` masks the OS user home prefix to `~`.

### Webview & Client-Side Security
- [server.mjs](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/server.mjs) serves [index.html](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/index.html) with:
  - `Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self';`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
- Self-contained UI with zero external CDN styles or scripts.
- All dynamic values interpolated into `innerHTML` pass through `esc()` (`&`, `<`, `>`, `"`, `'`), no inline DOM event handlers exist, and the "Compact Session" button uses a two-click confirmation sending only the static literal `'/compact'`.

### Agent Customization Surface
- Contains only [plugin.json](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/plugin.json), [SKILL.md](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/skills/context-lens/SKILL.md) (benign 20-line UI skill), and [sidecar.json](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/sidecar.json).
- Contains **no** `hooks.json`, `mcp_config.json`, `rules/`, or `agents/`.
- No name or sidecar namespace collision with existing global plugins (`desktop-context`, `gdrive`, `superpowers`, `swarm`).

### Non-Blocking Informational & Hardening Notes
- **Unsigned upstream commits**: Verified statically at pinned commit `0d813f13dfaddf1a3d27744f9541caa97382ca36` via full file audit and SHA-1 digest validation.
- **Host IPC boundary (`needs_validation` outside repo)**: Loopback listener binding and peer authentication for `SidecarApp` are implemented inside Antigravity's host `sidecar_sdk` package, outside this plugin's repository. `server.mjs` sets no permissive CORS headers and serves only read-only aggregated token telemetry.
- **`MODEL_RE` lazy matching**: In [parse.mjs](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/lib/parse.mjs), `MODEL_RE` uses two `.+?` groups when a `USER_INPUT` step contains ``changed setting `Model Selection` ``, which could incur local regex backtracking on pathological multi-MB user inputs (bounded by the 50 MB transcript cap).
- **Coexistence with `desktop-context`**: An existing plugin (`desktop-context`, titled *Context Usage*) is installed under `C:/Users/u7207007/.gemini/config/plugins/desktop-context` using Python + `GetAvailableModels`. Both plugins use distinct plugin names (`context-lens` vs `desktop-context`) and sidecar IDs (`context-lens/lens` vs `desktop-context/context`) and can coexist safely.

---

## 4. Global Configuration & Verification

### Configuration (`lens.config.json`)
Updated [lens.config.json](file:///C:/Users/u7207007/.gemini/config/plugins/context-lens/sidecars/lens/lens.config.json) with model window entries matching this host's live Antigravity `GetAvailableModels` catalog while keeping all upstream defaults:
- Added `"Orchestrator": 1048576`
- Added `"Gemini 3.1 Flash Image": 65536`
- Added `"Claude Sonnet 5.5": 1000000`
- Added `"GPT-OSS": 131072`

### Post-Edit Verification Results
| Check | Scope & Target | Outcome |
| :--- | :--- | :--- |
| **Upstream Unit Suite** | `node --test` across all 11 test files in `sidecars/lens/test/` (post-config) | **57/57 passed** (`0` failed, `0` skipped) |
| **Live Transcript Smoke Test** | `parseTranscript` + `buildStats` against this session's `transcript_full.jsonl` | **Passed**: detected `model: "Orchestrator (Carbon)"`, `window: 1048576`, `total: 200936`, `free: 847640`, `forecast: { next: 201843, delta: 907 }`, `categoriesCount: 5` |
| **Installed File Integrity** | `C:/Users/u7207007/.gemini/config/plugins/context-lens` (29 files) | **Passed**: 28 upstream files match Git blob SHA-1s; `lens.config.json` valid with 12 model window entries |
| **Global Discovery RPC** | Language Server `GetAllPlugins` | **Passed**: `name: "context-lens"`, `dir: "context-lens"`, `disabled: false`, `isGlobal: true`, `skills: ["context-lens"]` |

---

## 5. Next Steps for Use

1. **Restart Antigravity Desktop** so the new `context-lens/lens` sidecar process starts and registers its Auxiliary Pane web UI.
2. Manage or toggle the plugin at `[context-lens](customization://context-lens)`.
3. After restarting Antigravity Desktop, open the HUD by asking `"Open Context Lens"` or navigating to `sidecar://context-lens/lens/`.
