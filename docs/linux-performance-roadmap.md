# Linux performance roadmap

This roadmap covers the Khaoyu Board desktop application on Linux, starting with the `0.37.4`
version branch from `stable` (`7484d3b`). The goal is smooth pan, zoom, drag, drop and editing on
WebKitGTK without removing board features or changing the visual language.

Status: Phase 1 diagnostics and fixture tooling are implemented on `0.37.4`; the baseline run is
pending.

## Primary environment

The initial Linux baseline is collected on the maintainer's host:

- CachyOS Linux, kernel 7.4.0, KDE Plasma on Wayland.
- Hybrid graphics: NVIDIA GeForce RTX 4050 Max-Q/Mobile and AMD Radeon 760M/780M.
- WebKitGTK 2.54.6.

The final verification also covers X11 and hardware acceleration off, so the result is not limited
to one session type.

## Goals and success criteria

- Pan, zoom, drag and drop on an 18-card board at 1440×900 reach p90 frame time of 8.3 ms or less
  and no frame over 50 ms while the gesture is active. No long task over 50 ms should run during the
  gesture.
- A 500-card board reaches at least twice the baseline frame rate after Phase 3. The final target
  after Phase 4 is p90 frame time of 16.7 ms or less and no frame over 50 ms during steady pan and
  zoom.
- Text stays sharp at board zoom from 15% to 400%. Zoom settling does not flicker, tear or shift
  layout.
- Every feature continues to work: editing, selection, drag and drop, columns, media, undo, search,
  nested boards, MCP, backup and restore.

## Measurement protocol

The existing frame-cost HUD is the source of truth for interactive measurements. Press
`Ctrl+Alt+Shift+P` (or load the app with `?perf=1`), then click the HUD to copy a report. It reports
fps, median/p90/p99/worst frame time, frames over 25 ms and 50 ms, long tasks, card and DOM counts,
the GPU string, the user agent and the reduced-effects state.

The copied report also includes the platform, GPU enablement and system GPU names. On Linux it adds
the session type, desktop, WebKitGTK version, requested and applied hardware-acceleration policy and
active graphics environment overrides.

Use a fixed 1440×900 window, run every scenario twice and record the median. Each record includes:

- build or tag and commit;
- Linux session, desktop, GPU names, WebKitGTK version and effective graphics environment;
- reduced-effects state and application zoom;
- board fixture and action.

Scenarios:

1. Cold start to a usable board.
2. Pan with Space+drag and with middle-button drag.
3. Ctrl+wheel zoom in and out, including the settle after the gesture.
4. Drag a card and drop it into a column.
5. Resize a card from its corner grip.
6. Collapse and expand a column.
7. Type in a note.
8. Load boards with media cards.

Fixture sizes:

- 18 note cards.
- 500 note cards.
- 500 note cards and 120 table cards.

Environment matrix:

- GPU acceleration on and off.
- Wayland and X11.
- DMA-BUF renderer on and off (`KHAOYU_WEBKIT_DMABUF=0` for the off case).
- Compositing on and off (`KHAOYU_WEBKIT_COMPOSITING=0` for the off case).
- `KHAOYU_FORCE_GPU=1`.
- NVIDIA explicit sync forced on and off.
- Reduced effects on and off.
- Application zoom at 100%, 125% and 150%.

Generate fixtures with `tools/make-performance-board.mjs`, which uses the same model as the app:

```bash
node --no-warnings tools/make-performance-board.mjs --cards 18 --out /tmp/khaoyu-perf-18.json
node --no-warnings tools/make-performance-board.mjs --cards 500 --out /tmp/khaoyu-perf-500.json
node --no-warnings tools/make-performance-board.mjs --cards 500 --tables 120 \
  --out /tmp/khaoyu-perf-heavy.json
```

The generated files are test inputs and are not committed. Import a fixture with File > Import on a
new board.

Baseline records are kept in this section when Phase 1 runs:

| Build | Board | Action | Environment | fps | p90 | > 50 ms | Long tasks | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0.37.3 | pending | | | | | | | |

## Current evidence

- The 0.36.5 performance work was measured on Windows/Chromium: wheel input per animation frame,
  composited pan and zoom gestures, transform drags, geometry-only drops, reduced effects by default
  and the frame-cost HUD. Linux desktops have no comparable measurement yet.
- `render.js` keeps WebKitGTK on a composited transform at rest because CSS `zoom` leaves text at
  100% there. Chromium swaps to an exact CSS zoom after a zoom gesture settles.
- `app.css` deliberately avoids `will-change` on the world layer because promoting it rasterises
  zoomed text once and makes it soft. Reduced-effects mode is on by default and keeps the dotted
  grid, while removing backdrop blur, heavy shadows and long animations from board chrome.
- The Linux graphics path in `app/src-tauri/src/lib.rs` exposes `KHAOYU_FORCE_GPU`,
  `KHAOYU_WEBKIT_DMABUF`, `KHAOYU_WEBKIT_COMPOSITING` and `KHAOYU_DEBUG_GRAPHICS`. NVIDIA on Wayland
  gets `__NV_DISABLE_EXPLICIT_SYNC=1` automatically. `HardwareAccelerationPolicy` is set through
  `window.with_webview` after the window is built.
- WebKitGTK masks WebGL renderer strings. Settings > Performance shows the stored preference and the
  system GPU names, not the renderer that is actually running.
- The performance HUD does not yet report the Linux session, WebKitGTK version, applied GPU policy
  or active environment overrides.
- `tools/test-performance.mjs` runs in Chromium only. There is no desktop WebKitGTK benchmark in CI
  and no reusable 18/500-card fixture for the desktop app.
- The `stable` CI is currently red from unrelated `tools/test-ui.mjs` syntax and `cargo fmt`
  failures. Performance verification must not rely on that signal until it is fixed separately.

## Phase 1 — Baseline and instrumentation

Goal: measure the problem on the primary host before changing a rendering path.

- Add Linux diagnostics to `graphics_info` as additive fields: session type, desktop, WebKitGTK
  version, requested and applied GPU policy, system GPU names and active overrides for the existing
  graphics environment variables. No secret or credential is exposed.
- Include those fields in the report copied from the performance HUD, with a browser-preview
  fallback. Keep the HUD off by default and keep its sampling work minimal.
- Add the fixture generator and document the import path and measurement protocol above.
- Add unit coverage for the fixture generator and report fields. Keep
  `node tools/test-performance.mjs` as an additional Chromium signal.
- Run the baseline on 0.37.3 and record it in the table above.

Exit when the baseline is recorded and the dominant cost of each scenario is identified as main
thread work, WebKit paint/compositing or the graphics backend. Phase 1 changes diagnostics and tools
only; rendering defaults do not change.

## Phase 2 — WebKitGTK graphics path and safe defaults

Goal: make hardware acceleration work when requested and choose defaults that fit modern
Wayland/NVIDIA systems and hybrid graphics.

- Verify that the `HardwareAccelerationPolicy` set after window construction actually applies. Move
  or correct the application point if needed, and report the effective state instead of only the
  stored preference.
- Test `__NV_DISABLE_EXPLICIT_SYNC=1` on WebKitGTK 2.54.6 with NVIDIA on Wayland. Keep it as a
  default only if the measurements support it; otherwise gate it by version or make it opt-in.
- Run the environment matrix from the measurement protocol, including NVIDIA and AMD selection on
  the hybrid host. Never select a default from measurements taken only on another session type.
- Fix the Settings > Performance mode readout and keep the existing environment overrides
  documented. Any new visible control or label follows the ten-language i18n rule.
- Update `docs/architecture.md` with the verified Linux graphics path.

Exit when measured results select the default, with no flicker or tearing, and the displayed mode
matches what runs. If no configuration beats the current default, record that and continue.

## Phase 3 — Interaction frame path

Goal: reduce per-frame work during pan, zoom, drag and drop on WebKitGTK. Pick changes from the
Phase 1 and Phase 2 profiles rather than applying all of them at once.

- Coalesce pointer-move pan and drag updates to one write per animation frame.
- Evaluate temporary layer promotion only while a gesture is active, then release it at idle so
  text stays sharp.
- Reduce the paint cost of the radial-gradient grid during pan without removing the grid.
- Cull off-screen connection SVG work and avoid rebuilding all connections on pan.
- Audit the remaining expensive effects that sit over the board in reduced-effects mode; keep modal
  overlays glass.
- Retest whether WebKitGTK 2.54.6 can use CSS `zoom` without breaking text scale, and keep the
  transform workaround where it is still required.

Verification: the HUD on every scenario, UI coverage for pan, zoom, drag and selection, and text
sharpness checks at 15%, 100% and 400%.

Exit when the 18-card targets pass, the 500-card board reaches twice the baseline frame rate and no
feature regresses.

## Phase 4 — Large-board scale (conditional)

Goal: keep frame cost low on large boards after the base frame path is fast. Run this phase only
when Phase 3 does not meet the 500-card target.

- Cull or virtualise cards and connections outside the viewport plus a margin, so DOM node count
  stops growing linearly with the whole board.
- Lazy-load media iframes and header images outside the viewport.
- If DOM culling is not enough, consider the Canvas2D/WebGL path for off-screen cards described in
  `docs/architecture.md`; do not rewrite the whole renderer.
- Test selection and marquee over off-screen cards, drag and drop into columns, undo, search,
  comments, crossing connections, sketches, media, collapse/expand, nested boards, board previews
  and editing state.

Exit when the 500-card target passes without feature loss. If the work is too risky for 0.37.4, move
this phase to 0.37.5 after reviewing Phase 3 results.

## Phase 5 — Verification and 0.37.4 release

- Update `ROADMAP.md`, `docs/architecture.md`, `docs/project-status.md`, `CHANGELOG.md`, README and
  the version fields per `CONTRIBUTING.md`.
- Run `node tools/test-version.mjs`, the MCP suite, the UI/Playwright suites, the theme checks and
  `cargo fmt`, `cargo clippy` and `cargo test`. Fix the pre-existing `test-ui.mjs` syntax error and
  Rust formatting in a separate change first.
- Build the Linux `.deb`, AppImage and Flatpak artifacts and rerun the performance matrix on the
  release build.
- Follow the release gates in `AGENTS.md`: push, pull request merge, tag and publish each wait for
  explicit maintainer confirmation. Verify artifacts, checksums and the MCP version; the Discord
  announcement runs automatically 30 minutes after publish.

Exit when 0.37.4 ships with measured before/after Linux results, valid checksums and no feature
regressions.

## API, schema and data flow

- `graphics_info` only gains additive fields. There is no database, migration, board document or MCP
  API change.
- `perf-overlay.js` reads diagnostics through `bridge.graphicsInfo()`; the browser preview keeps its
  fallback.
- The fixture generator uses `model.js`; its JSON output is test input and is not committed.
- No new network access, permissions or secrets.

## Risks, edge cases and assumptions

- Measurement depends on monitor refresh rate, compositor, driver and thermals. Use the same window
  size and repeat runs before comparing.
- Hybrid NVIDIA/AMD systems can pick a different GPU per run. Never infer the active GPU from the
  masked WebGL string.
- `with_webview` runs after the window exists and may be too late for the acceleration policy; Phase
  2 must verify it.
- Promoting the WebKitGTK transform layer can sacrifice text sharpness. Any layer change keeps the
  text quality checks.
- Reduced effects stays on by default and keeps the grid. Removing features is not a performance
  fix.
- The known `test-ui.mjs` and `rustfmt` CI failures are a separate prerequisite; this roadmap does
  not claim a green CI until they are fixed.
- Out of scope: Windows/macOS performance, visual redesign, a WebGPU rewrite, release automation
  changes and new features.
