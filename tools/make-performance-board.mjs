#!/usr/bin/env node
// Generate a board JSON fixture for Linux performance measurements.
// Usage: node --no-warnings tools/make-performance-board.mjs [--cards N] [--tables N] [--out PATH]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildPerformanceBoard } from "../app/web/js/performance-fixture.js";

export { buildPerformanceBoard };

const USAGE =
  "Usage: node --no-warnings tools/make-performance-board.mjs " +
  "[--cards N] [--tables N] [--out PATH]";

export function parseArguments(argv) {
  const options = { cards: 500, tables: 0, out: null, help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--help" || argument === "-h") {
      options.help = true;
      continue;
    }
    if (argument === "--cards" || argument === "--tables") {
      const value = Number(argv[index + 1]);
      if (!Number.isInteger(value) || value < 0) {
        throw new Error(`${argument} must be a non-negative integer`);
      }
      options[argument.slice(2)] = value;
      index += 1;
      continue;
    }
    if (argument === "--out") {
      const value = argv[index + 1];
      if (!value) throw new Error("--out requires a path");
      options.out = value;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }
  return options;
}

function main() {
  let options;
  try {
    options = parseArguments(process.argv.slice(2));
  } catch (error) {
    console.error(error.message);
    console.error(USAGE);
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    console.log(USAGE);
    return;
  }
  const board = buildPerformanceBoard(options);
  const target = path.resolve(
    options.out || path.join(os.tmpdir(), `khaoyu-perf-${options.cards}-${options.tables}.json`),
  );
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, `${JSON.stringify(board, null, 2)}\n`);
  console.log(`Wrote ${board.cards.length} cards to ${target}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) main();
