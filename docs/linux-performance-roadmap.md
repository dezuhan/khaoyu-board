# Linux performance roadmap

This roadmap covers the Khaoyu Board desktop application on Linux, starting with the `0.37.4`
version branch from `stable` (`7484d3b`). The goal is smooth pan, zoom, drag, drop and editing on
WebKitGTK without removing board features or changing the visual language.

Status: Phases 1–4 are complete on `0.37.4`. Phase 5 is verified locally and ready to publish, pending
the maintainer confirmation gates.

## Primary environment

The initial Linux baseline is collected on the maintainer's host:

- CachyOS Linux, kernel 7.4.0, KDE Plasma on Wayland.
- Hybrid graphics: NVIDIA GeForce RTX 4050 Max-Q/Mobile and AMD Radeon 760M/780M.
- WebKitGTK 2.54.6.
- 1920×1080 built-in panel active at 144 Hz (`kscreen-doctor`).

The final verification also covers X11 and hardware acceleration off, so the result is not limited
to one session type.

## Platform limit discovered

On this host the 144 Hz panel really runs at 144 Hz: a pure GTK3 Cairo window reached about 139 fps
in the same session. WebKitGTK still delivers `requestAnimationFrame` at about 60 Hz: minimal
WebKitGTK 4.1 (GTK3) and WebKitGTK 6.0 (GTK4) windows both measured about 63 fps, including
Mesa/AMD (`DRI_PRIME=1`), NVIDIA, X11 through XWayland, and with
`PreferPageRenderingUpdatesNear60FPS` disabled. This matches upstream
[WebKit bug 199376](https://bugs.webkit.org/show_bug.cgi?id=199376). The accepted Linux target is
therefore a steady 60 fps (p90 17 ms or less), not the display refresh rate. Reaching a higher rAF
rate needs a WebKitGTK fix or a different rendering toolkit, not an app-level CSS or JavaScript
change.

## Goals and success criteria

- Idle, pan, zoom, wheel-pan and Ctrl+wheel on the 18-card and 500-note fixtures hold a steady
  60–62 fps: p90 frame time of 17–18 ms or less and no frame over 50 ms. No long task over 50 ms
  should run during a gesture.
- Drag/drop keeps 60–62 fps and p90 17–18 ms on the 18-note, 500-note and heavy fixtures. The mixed
  Home board has one 53 ms drop frame recorded below as a follow-up.
- The 500-note + 120-table fixture holds the same 60 fps budget after off-screen culling. Before
  culling it dropped to 37 fps idle and 51–60 fps during gestures.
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

For repeatable measurements the app also has an automated WebKitGTK benchmark. Write a JSON request
to the `perf_benchmark_request` meta key in the app database (for example
`$XDG_DATA_HOME/com.dezuhan.khaoyuboard/khaoyu-board.db`) and launch the app. It clears the request
and writes the result JSON to `perf_benchmark_result`:

```json
{
  "frames": 240,
  "warmupFrames": 90,
  "performanceMode": false,
  "cases": [
    { "label": "18 notes", "cards": 18, "tables": 0 },
    { "label": "Home", "current": true }
  ],
  "scenarios": ["idle", "pan", "zoom", "wheel-pan", "ctrl-wheel", "drag"]
}
```

`current: true` benchmarks the loaded board instead of a synthetic fixture. Run in a preview
`XDG_DATA_HOME` so experiments do not touch real board data. The benchmark sets the board read-only
while it runs and restores the original cards, connections, selection and view afterwards; it never
saves a synthetic board. `performanceMode` optionally forces the `data-performance` attribute for
the run (`true` or `false`) and restores the previous UI state afterwards.

Baseline and post-change records use a release build at 1440×900, 180 frames per scenario and 60
warmup frames. The before-culling note comes from an earlier debug-build run of the same heavy
fixture with 240 frames and 120 warmup frames. All rows used Wayland on KDE, WebKitGTK 2.54.6, with
requested and applied GPU policy `always` except the GPU-off row.

| Build | Board | Actions | fps | p90 | > 50 ms | Long tasks | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0.37.4 | Home (18 mixed cards) | all six | 60–62 | 16–18 | 1 | 0 | drag drop worst 53 ms; zoom worst 39 ms |
| 0.37.4 | 18 notes | all six | 60–62 | 16–18 | 0 | 0 | worst 31 ms pan frame |
| 0.37.4 | 500 notes | all six | 60–62 | 17–18 | 0 | 0 | worst 31 ms zoom frame |
| 0.37.4 | 500 notes + 120 tables | all six | 60–62 | 16–18 | 0 | 0 | before culling: idle 37 fps, p90 47 ms, 12 frames over 50 ms; drag worst 41 ms |
| GPU off | Home | idle/pan/zoom/wheel | 62 | 16–17 | 0 | 0 | requested and applied policy `never` |

## Current evidence

- The 0.36.5 performance work was measured on Windows/Chromium: wheel input per animation frame,
  composited pan and zoom gestures, transform drags, geometry-only drops, reduced effects by default
  and the frame-cost HUD. The Linux records above are comparable desktop measurements.
- `render.js` keeps WebKitGTK on a composited transform at rest because CSS `zoom` leaves text at
  100% there. Chromium swaps to an exact CSS zoom after a zoom gesture settles.
- `app.css` deliberately avoids `will-change` on the world layer because promoting it rasterises
  zoomed text once and makes it soft. Reduced-effects mode is on by default and keeps the dotted
  grid, while removing backdrop blur, heavy shadows and long animations from board chrome.
- The Linux graphics path in `app/src-tauri/src/lib.rs` exposes `KHAOYU_FORCE_GPU`,
  `KHAOYU_WEBKIT_DMABUF`, `KHAOYU_WEBKIT_COMPOSITING` and `KHAOYU_DEBUG_GRAPHICS`. NVIDIA on Wayland
  gets `__NV_DISABLE_EXPLICIT_SYNC=1` automatically. `HardwareAccelerationPolicy` is set through
  `window.with_webview` after the window is built and read back into `graphics_info`. The GPU-off
  and DMA-BUF-off checks show the applied policy changing to `never`; Settings > Performance now
  shows the applied policy, not only the stored preference.
- WebKitGTK 2.54 with `HardwareAccelerationPolicy::Never` and the DMA-BUF renderer enabled paints a
  black webview on NVIDIA/Wayland. With the GPU setting off, the host now sets
  `WEBKIT_DISABLE_DMABUF_RENDERER=1` before the window is created; the software fallback paints
  correctly on the same host.
- WebKitGTK masks WebGL renderer strings; the WebGL value remains a hint only.
- The performance HUD report includes the Linux session, desktop, WebKitGTK version, requested and
  applied GPU policy, system GPU names and active environment overrides. The automated benchmark
  and reusable 18/500/heavy fixtures are described above.
- `tools/test-performance.mjs` runs in Chromium only; the desktop WebKitGTK measurement is the
  automated app benchmark above.
- The `stable` CI is currently red from unrelated `tools/test-ui.mjs` syntax and `cargo fmt`
  failures. Performance verification must not rely on that signal until it is fixed separately.

## Phase results

- **Phase 1 — complete.** Diagnostics, fixture tooling, automated benchmark and baseline records
  are in place.
- **Phase 2 — complete, no default changed.** The GPU toggle reaches the applied policy; every
  environment variant in the matrix stayed at the ~60 Hz WebKitGTK cap, so the existing defaults
  remain. Settings now reports the applied policy.
- **Phase 3 — reviewed, no further code change.** Off-screen culling alone brings every measured
  gesture to the 60–62 fps cap, including drag/drop with p90 17–18 ms. Pointer-move coalescing and
  temporary layer promotion remain optional follow-ups if a future profile shows frame gaps.
- **Phase 4 — complete for the measured targets.** Boards with 80 or more cards hide cards that are
  fully outside the viewport plus a 320 px margin using `is-offscreen` (`display: none`); edited and
  focused cards stay rendered while selected off-screen cards keep their selection state. The heavy
  fixture moved from 37 fps idle and 51–60 fps gestures to 60–62 fps in every scenario. Nodes remain
  in the DOM; true DOM virtualisation and
  lazy media/connection culling are follow-ups if much larger boards regress. The mixed Home board
  produced one 53 ms drag-drop frame while its p90 stayed at 18 ms; drop-path tuning is a follow-up.
- **Phase 5 — locally verified, publication pending.** Version 0.37.4, compact CHANGELOG, README and
  landing artifact names, 26 library + 2 MCP Rust tests, 20/20 MCP checks, 20 JS checks, the theme
  check, i18n, and the release build benchmark all pass locally. Push, pull-request merge, draft
  release and publication still need the maintainer confirmation gates; the pre-existing
  `tools/test-ui.mjs` syntax and `cargo fmt` issues remain separate CI prerequisites.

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
