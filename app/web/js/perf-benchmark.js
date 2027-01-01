// Optional automated frame benchmark for Linux/WebKitGTK stutter diagnosis.
// A JSON request in the perf_benchmark_request setting runs idle, pan and zoom scenarios on
// synthetic boards and stores the measured result in perf_benchmark_result.
import * as bridge from "./bridge.js";
import { buildPerformanceBoard } from "./performance-fixture.js";
import { render, renderSelection, renderView } from "./render.js";
import { history, notify, saveNow, state } from "./store.js";

const REQUEST_KEY = "perf_benchmark_request";
const RESULT_KEY = "perf_benchmark_result";
const MAX_FRAMES = 600;
const MAX_WARMUP = 120;
const MAX_CASES = 6;
const MAX_CARDS = 5000;
const MAX_TABLES = 2000;
const DEFAULT_CASES = [{ label: "18 notes", cards: 18, tables: 0 }];
const DEFAULT_SCENARIOS = ["idle", "pan", "zoom", "wheel-pan", "ctrl-wheel", "drag"];
const SCENARIOS = new Set(DEFAULT_SCENARIOS);

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

function round1(value) {
  return Math.round(value * 10) / 10;
}

function countOption(value, fallback, min, max, name) {
  const number = value === undefined || value === null ? fallback : Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }
  return number;
}

export function normalizeBenchmarkRequest(raw = {}) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Benchmark request must be an object");
  }
  const frames = countOption(raw.frames, 180, 1, MAX_FRAMES, "frames");
  const warmupFrames = countOption(raw.warmupFrames, 20, 0, MAX_WARMUP, "warmupFrames");
  const inputCases = Array.isArray(raw.cases) && raw.cases.length ? raw.cases : DEFAULT_CASES;
  if (inputCases.length > MAX_CASES) {
    throw new Error(`At most ${MAX_CASES} benchmark cases are supported`);
  }
  const cases = inputCases.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      throw new Error(`Case ${index + 1} must be an object`);
    }
    if (item.current === true) {
      const label =
        typeof item.label === "string" && item.label.trim() ? item.label.trim() : "Current board";
      return { label, current: true };
    }
    const cards = countOption(item.cards, 18, 0, MAX_CARDS, "case cards");
    const tables = countOption(item.tables, 0, 0, MAX_TABLES, "case tables");
    const label =
      typeof item.label === "string" && item.label.trim()
        ? item.label.trim()
        : `${cards} notes + ${tables} tables`;
    return { label, cards, tables };
  });
  const requested = Array.isArray(raw.scenarios) ? raw.scenarios : DEFAULT_SCENARIOS;
  const scenarios = requested.filter((name) => SCENARIOS.has(name));
  if (!scenarios.length) {
    throw new Error("At least one scenario is required: idle, pan or zoom");
  }
  const performanceMode =
    typeof raw.performanceMode === "boolean" ? raw.performanceMode : null;
  return { frames, warmupFrames, performanceMode, cases, scenarios: [...new Set(scenarios)] };
}

export function summarizeBenchmarkFrames(intervals, longTasks = {}) {
  const samples = Array.isArray(intervals)
    ? intervals.filter((value) => Number.isFinite(value))
    : [];
  const sorted = [...samples].sort((a, b) => a - b);
  const at = (fraction) =>
    sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(fraction * sorted.length))] : 0;
  const summed = samples.reduce((total, milliseconds) => total + milliseconds, 0);
  return {
    samples: samples.length,
    fps: summed > 0 ? Math.round((samples.length / summed) * 1000) : 0,
    median: round1(at(0.5)),
    p90: round1(at(0.9)),
    p99: round1(at(0.99)),
    worst: sorted.length ? round1(sorted[sorted.length - 1]) : 0,
    over25: samples.filter((milliseconds) => milliseconds > 25).length,
    over50: samples.filter((milliseconds) => milliseconds > 50).length,
    longTasks: longTasks.count || 0,
    longestTask: round1(longTasks.longest || 0),
    longTaskTotal: round1(longTasks.total || 0),
    elapsedMs: Math.round(summed),
  };
}

function observeLongTasks() {
  const counts = { count: 0, total: 0, longest: 0 };
  let observer = null;
  try {
    observer = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        counts.count += 1;
        counts.total += entry.duration;
        counts.longest = Math.max(counts.longest, entry.duration);
      }
    });
    observer.observe({ entryTypes: ["longtask"] });
  } catch {
    observer = null;
  }
  return {
    summary: () => ({ ...counts }),
    stop: () => observer?.disconnect(),
  };
}

function readWebglRenderer() {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
    const ext = gl && gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "unknown";
  } catch {
    return "unavailable";
  }
}

async function measureScenario(name, frames, update) {
  const longTasks = observeLongTasks();
  const intervals = [];
  try {
    let last = await nextFrame();
    for (let index = 0; index < frames; index += 1) {
      update(index, frames);
      const now = await nextFrame();
      intervals.push(now - last);
      last = now;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
    return { name, ...summarizeBenchmarkFrames(intervals, longTasks.summary()) };
  } finally {
    longTasks.stop();
  }
}

function resetView() {
  state.view = { x: 40, y: 40, zoom: 1 };
  renderView();
}

async function measurePan(frames) {
  resetView();
  await nextFrame();
  return measureScenario("pan", frames, (index) => {
    state.view.x = 40 + (index + 1) * 12;
    state.view.y = 40 + (index + 1) * 3;
    renderView();
  });
}

async function measureZoom(frames) {
  resetView();
  const centerX = window.innerWidth / 2;
  const centerY = window.innerHeight / 2;
  const worldX = centerX - 40;
  const worldY = centerY - 40;
  await nextFrame();
  return measureScenario("zoom", frames, (index) => {
    const zoom = 1 + 0.4 * Math.sin(((index + 1) / frames) * Math.PI * 2);
    state.view.zoom = zoom;
    state.view.x = centerX - worldX * zoom;
    state.view.y = centerY - worldY * zoom;
    renderView();
  });
}

function viewportWheelTarget() {
  const target = document.getElementById("viewport");
  const rect = target?.getBoundingClientRect();
  return {
    target,
    x: rect ? rect.left + rect.width / 2 : window.innerWidth / 2,
    y: rect ? rect.top + rect.height / 2 : window.innerHeight / 2,
  };
}

async function measureWheelPan(frames) {
  resetView();
  await nextFrame();
  const { target, x, y } = viewportWheelTarget();
  return measureScenario("wheel-pan", frames, () => {
    if (!target) return;
    for (let step = 0; step < 4; step += 1) {
      target.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY: 4,
          deltaX: 0,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
  });
}

async function measureCtrlWheel(frames) {
  resetView();
  await nextFrame();
  const { target, x, y } = viewportWheelTarget();
  return measureScenario("ctrl-wheel", frames, (index) => {
    if (!target) return;
    const deltaY = index < frames / 2 ? -1.5 : 1.5;
    for (let step = 0; step < 2; step += 1) {
      target.dispatchEvent(
        new WheelEvent("wheel", {
          deltaY,
          deltaX: 0,
          clientX: x,
          clientY: y,
          ctrlKey: true,
          bubbles: true,
          cancelable: true,
        }),
      );
    }
  });
}

function cloneJson(value) {
  if (typeof structuredClone === "function") return structuredClone(value);
  return JSON.parse(JSON.stringify(value));
}

async function measureDrag(frames) {
  resetView();
  await nextFrame();
  const cardEl =
    document.querySelector('.mn-card[data-type="note"]:not(.is-offscreen)') ||
    document.querySelector(".mn-card:not(.is-offscreen)");
  if (!cardEl) {
    return { name: "drag", skipped: true, reason: "no visible card" };
  }
  const rect = cardEl.getBoundingClientRect();
  const startX = rect.left + rect.width / 2;
  const startY = rect.top + rect.height / 2;
  const pointerId = 777;
  const previousReadOnly = state.readOnly;
  state.readOnly = false;
  cardEl.dispatchEvent(
    new PointerEvent("pointerdown", {
      bubbles: true,
      cancelable: true,
      composed: true,
      pointerId,
      pointerType: "mouse",
      isPrimary: true,
      button: 0,
      buttons: 1,
      clientX: startX,
      clientY: startY,
    }),
  );
  const started = cardEl.classList.contains("is-dragging");
  state.readOnly = true;
  if (!started) {
    state.readOnly = previousReadOnly;
    return { name: "drag", skipped: true, reason: "drag did not start" };
  }
  try {
    return await measureScenario("drag", frames, (index, total) => {
      const x = startX + (index + 1) * 1.5;
      const y = startY + (index + 1) * 0.75;
      if (index === total - 1) {
        state.readOnly = false;
        window.dispatchEvent(
          new PointerEvent("pointerup", {
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId,
            pointerType: "mouse",
            isPrimary: true,
            button: 0,
            buttons: 0,
            clientX: x,
            clientY: y,
          }),
        );
        state.readOnly = true;
      } else {
        window.dispatchEvent(
          new PointerEvent("pointermove", {
            bubbles: true,
            cancelable: true,
            composed: true,
            pointerId,
            pointerType: "mouse",
            isPrimary: true,
            button: -1,
            buttons: 1,
            clientX: x,
            clientY: y,
          }),
        );
      }
    });
  } finally {
    if (cardEl.classList.contains("is-dragging")) {
      window.dispatchEvent(
        new PointerEvent("pointercancel", {
          bubbles: true,
          cancelable: true,
          composed: true,
          pointerId,
          pointerType: "mouse",
          isPrimary: true,
          button: -1,
          buttons: 0,
          clientX: startX,
          clientY: startY,
        }),
      );
    }
    state.readOnly = previousReadOnly;
  }
}

async function runBenchmarkCase(testCase, config, original) {
  if (testCase.current) {
    state.board.cards = cloneJson(original.cards);
    state.board.connections = cloneJson(original.connections || []);
  } else {
    const fixture = buildPerformanceBoard({
      cards: testCase.cards,
      tables: testCase.tables,
      title: testCase.label,
    });
    state.board.cards = fixture.cards;
    state.board.connections = fixture.connections;
  }
  state.board.updatedAt = original.updatedAt;
  state.selection = new Set();
  state.connectionSelection = null;
  renderSelection();
  notify("selection");
  resetView();
  render("board");
  await nextFrame();
  await nextFrame();
  const domNodes = document.querySelectorAll("*").length;
  const cardElements = document.querySelectorAll(".mn-card").length;
  for (let index = 0; index < config.warmupFrames; index += 1) await nextFrame();
  const scenarios = [];
  for (const name of config.scenarios) {
    state.selection = new Set();
    state.connectionSelection = null;
    renderSelection();
    notify("selection");
    await nextFrame();
    if (name === "pan") scenarios.push(await measurePan(config.frames));
    else if (name === "zoom") scenarios.push(await measureZoom(config.frames));
    else if (name === "wheel-pan") scenarios.push(await measureWheelPan(config.frames));
    else if (name === "ctrl-wheel") scenarios.push(await measureCtrlWheel(config.frames));
    else if (name === "drag") scenarios.push(await measureDrag(config.frames));
    else {
      resetView();
      await nextFrame();
      scenarios.push(await measureScenario("idle", config.frames, () => {}));
    }
  }
  return {
    label: testCase.label,
    current: Boolean(testCase.current),
    cards: state.board.cards.length,
    tables: state.board.cards.filter((card) => card.type === "table").length,
    domNodes,
    cardElements,
    scenarios,
  };
}

export async function runBenchmark(rawRequest) {
  const config = normalizeBenchmarkRequest(rawRequest);
  if (!state.board) throw new Error("No board is loaded");
  try {
    await document.fonts?.ready;
  } catch {
    /* keep measuring without font readiness */
  }
  await nextFrame();
  await nextFrame();
  const original = {
    cards: state.board.cards,
    connections: state.board.connections,
    selection: state.selection,
    view: state.view,
    readOnly: state.readOnly,
    dirty: state.dirty,
    saveState: state.saveState,
    updatedAt: state.board.updatedAt,
    connectionSelection: state.connectionSelection,
    past: history.past.slice(),
    future: history.future.slice(),
  };
  state.readOnly = true;
  const graphics = await bridge.graphicsInfo().catch(() => null);
  const version = await bridge.appVersion().catch(() => "");
  const cases = [];
  const root = document.documentElement;
  const previousPerformance = root.dataset.performance;
  if (config.performanceMode !== null) {
    root.dataset.performance = config.performanceMode ? "true" : "false";
  }
  const runPerformanceMode = root.dataset.performance;
  try {
    for (const testCase of config.cases) {
      cases.push(await runBenchmarkCase(testCase, config, original));
    }
  } finally {
    root.dataset.performance = previousPerformance;
    state.board.cards = original.cards;
    state.board.connections = original.connections;
    state.board.updatedAt = original.updatedAt;
    state.selection = original.selection;
    state.connectionSelection = original.connectionSelection;
    state.view = original.view;
    state.readOnly = original.readOnly;
    state.dirty = original.dirty;
    state.saveState = original.saveState;
    history.past.length = 0;
    history.past.push(...original.past);
    history.future.length = 0;
    history.future.push(...original.future);
    render("board");
    renderView();
    notify("selection");
    if (original.dirty && !original.readOnly) void saveNow().catch(() => {});
  }
  return {
    ok: true,
    when: new Date().toISOString(),
    version,
    runtime: {
      userAgent: navigator.userAgent,
      viewport: { width: window.innerWidth, height: window.innerHeight },
      devicePixelRatio: window.devicePixelRatio,
      performanceMode: runPerformanceMode,
      webglRenderer: readWebglRenderer(),
      graphics,
    },
    request: config,
    cases,
  };
}

export async function maybeRunBenchmark() {
  if (!bridge.hasTauri) return null;
  let raw;
  try {
    raw = await bridge.getSetting(REQUEST_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    await bridge.setSetting(REQUEST_KEY, "");
  } catch {
    /* clear later; run still records the result */
  }
  let result;
  try {
    result = await runBenchmark(JSON.parse(raw));
  } catch (error) {
    result = { ok: false, when: new Date().toISOString(), error: String(error?.stack || error) };
  }
  await bridge.setSetting(RESULT_KEY, JSON.stringify(result)).catch(() => {});
  return result;
}
