import assert from "node:assert/strict";
import test from "node:test";
import { normalizeBenchmarkRequest, summarizeBenchmarkFrames } from "../app/web/js/perf-benchmark.js";

test("normalizes benchmark request defaults", () => {
  assert.deepEqual(normalizeBenchmarkRequest({}), {
    frames: 180,
    warmupFrames: 20,
    performanceMode: null,
    cases: [{ label: "18 notes", cards: 18, tables: 0 }],
    scenarios: ["idle", "pan", "zoom", "wheel-pan", "ctrl-wheel", "drag"],
  });
});

test("normalizes custom cases, scenarios and labels", () => {
  const normalized = normalizeBenchmarkRequest({
    frames: 60,
    warmupFrames: 0,
    performanceMode: false,
    cases: [{ cards: 500, tables: 120 }],
    scenarios: ["pan", "zoom", "unknown", "pan"],
  });
  assert.equal(normalized.frames, 60);
  assert.equal(normalized.warmupFrames, 0);
  assert.equal(normalized.performanceMode, false);
  assert.deepEqual(normalized.cases, [{ label: "500 notes + 120 tables", cards: 500, tables: 120 }]);
  assert.deepEqual(normalized.scenarios, ["pan", "zoom"]);
});

test("supports benchmarking the current board", () => {
  const normalized = normalizeBenchmarkRequest({
    cases: [{ current: true, label: "Home board" }],
    scenarios: ["idle"],
  });
  assert.deepEqual(normalized.cases, [{ label: "Home board", current: true }]);
});

test("rejects invalid benchmark requests", () => {
  assert.throws(() => normalizeBenchmarkRequest({ frames: 0 }), /between 1 and 600/);
  assert.throws(() => normalizeBenchmarkRequest({ cases: [{ cards: -1 }] }), /case cards/);
  assert.throws(() => normalizeBenchmarkRequest({ scenarios: ["unknown"] }), /At least one scenario/);
  assert.throws(() => normalizeBenchmarkRequest(null), /must be an object/);
});

test("summarizes frame intervals and long tasks", () => {
  const summary = summarizeBenchmarkFrames([8, 10, 20, 60], {
    count: 1,
    total: 55.5,
    longest: 55.5,
  });
  assert.equal(summary.samples, 4);
  assert.equal(summary.fps, 41);
  assert.equal(summary.median, 20);
  assert.equal(summary.p90, 60);
  assert.equal(summary.p99, 60);
  assert.equal(summary.worst, 60);
  assert.equal(summary.over25, 1);
  assert.equal(summary.over50, 1);
  assert.equal(summary.longTasks, 1);
  assert.equal(summary.longestTask, 55.5);
  assert.equal(summary.longTaskTotal, 55.5);
  assert.equal(summary.elapsedMs, 98);
});

test("handles an empty frame sample", () => {
  const summary = summarizeBenchmarkFrames([], {});
  assert.equal(summary.fps, 0);
  assert.equal(summary.median, 0);
  assert.equal(summary.samples, 0);
});
