import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildPerformanceBoard, parseArguments } from "./make-performance-board.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = path.join(root, "tools", "make-performance-board.mjs");

test("builds the 18-note fixture", () => {
  const board = buildPerformanceBoard({ cards: 18, tables: 0 });
  assert.equal(board.cards.length, 18);
  assert.ok(board.cards.every((card) => card.type === "note"));
  assert.equal(board.cards[0].text, "Performance card 1");
  assert.equal(new Set(board.cards.map((card) => card.id)).size, 18);
  assert.deepEqual(board.connections, []);
});

test("builds a mixed note and table fixture", () => {
  const board = buildPerformanceBoard({ cards: 500, tables: 120 });
  assert.equal(board.cards.length, 620);
  assert.equal(board.cards.filter((card) => card.type === "table").length, 120);
  assert.equal(board.cards.filter((card) => card.type === "note").length, 500);
  assert.equal(new Set(board.cards.map((card) => card.id)).size, 620);
});

test("parses fixture options and rejects invalid ones", () => {
  assert.deepEqual(
    parseArguments(["--cards", "18", "--tables", "120", "--out", "/tmp/perf.json"]),
    {
      cards: 18,
      tables: 120,
      out: "/tmp/perf.json",
      help: false,
    },
  );
  assert.deepEqual(parseArguments(["--help"]), { cards: 500, tables: 0, out: null, help: true });
  assert.throws(() => parseArguments(["--cards", "-1"]), /non-negative integer/);
  assert.throws(() => parseArguments(["--out"]), /requires a path/);
  assert.throws(() => parseArguments(["--nope"]), /Unknown argument/);
});

test("writes an importable fixture JSON file", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "khaoyu-perf-"));
  try {
    const output = path.join(directory, "fixture.json");
    execFileSync(
      process.execPath,
      ["--no-warnings", script, "--cards", "12", "--tables", "3", "--out", output],
      { stdio: "pipe" },
    );
    const board = JSON.parse(fs.readFileSync(output, "utf8"));
    assert.equal(board.cards.length, 15);
    assert.equal(board.cards.filter((card) => card.type === "table").length, 3);
    assert.ok(Array.isArray(board.connections));
    assert.ok(board.view && typeof board.view.zoom === "number");
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
