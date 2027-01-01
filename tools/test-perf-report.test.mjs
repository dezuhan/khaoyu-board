import assert from "node:assert/strict";
import test from "node:test";
import { formatPerformanceReport } from "../app/web/js/perf-overlay.js";

const stats = {
  fps: 120,
  median: 8.1,
  p90: 9.2,
  p99: 12,
  worst: 20,
  over25: 0,
  over50: 0,
  longTasks: 1,
  longestTask: 14.5,
  longTaskTotal: 14.5,
};

const graphics = {
  platform: "linux",
  gpuEnabled: true,
  gpus: ["NVIDIA GeForce RTX 4050 Max-Q", "AMD Radeon 760M"],
  linux: {
    session: "wayland",
    desktop: "KDE",
    webkitGtkVersion: "2.54.6",
    requestedGpuPolicy: "always",
    appliedGpuPolicy: "always",
    environment: {
      forceGpu: false,
      requestedDmabufOff: false,
      requestedCompositingOff: false,
      disableDmabufRenderer: false,
      disableCompositingMode: false,
      nvDisableExplicitSync: true,
      libglAlwaysSoftware: false,
    },
  },
};

function format(overrides = {}) {
  return formatPerformanceReport({
    stats,
    gpuInfo: "masked",
    graphics,
    viewport: { width: 1440, height: 900 },
    pixelRatio: 1,
    cards: 500,
    domNodes: 2000,
    userAgent: "test-agent",
    performanceMode: "true",
    now: new Date("2027-01-01T00:00:00Z"),
    ...overrides,
  });
}

test("includes Linux graphics diagnostics in the performance report", () => {
  const text = format();
  assert.match(text, /fps: 120/);
  assert.match(text, /linux session: wayland \(KDE\)/);
  assert.match(text, /webkitgtk: 2\.54\.6/);
  assert.match(text, /gpu policy: requested always, applied always/);
  assert.match(text, /graphics env: .*"nvDisableExplicitSync":true/);
  assert.match(text, /system gpus: NVIDIA GeForce RTX 4050 Max-Q; AMD Radeon 760M/);
});

test("keeps the report usable without graphics info", () => {
  const text = format({ graphics: null });
  assert.match(text, /graphics info: unavailable/);
});

test("omits Linux-only lines on other platforms", () => {
  const text = format({
    graphics: { platform: "win32", gpuEnabled: true, gpus: ["GPU"], linux: null },
  });
  assert.match(text, /platform: win32/);
  assert.match(text, /system gpus: GPU/);
  assert.doesNotMatch(text, /linux session:/);
});
