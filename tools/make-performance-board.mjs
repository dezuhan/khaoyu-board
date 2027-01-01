#!/usr/bin/env node
// Generate a board JSON fixture for Linux performance measurements.
// Usage: node --no-warnings tools/make-performance-board.mjs [--cards N] [--tables N] [--out PATH]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createCard, newBoardDoc } from "../app/web/js/model.js";

const USAGE =
  "Usage: node --no-warnings tools/make-performance-board.mjs " +
  "[--cards N] [--tables N] [--out PATH]";
const NOTES_PER_ROW = 12;
const NOTE_STEP_X = 300;
const NOTE_STEP_Y = 140;
const TABLES_PER_ROW = 6;
const TABLE_STEP_X = 400;
const TABLE_STEP_Y = 320;

function assertCount(name, value) {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} must be a non-negative integer`);
  }
}

export function buildPerformanceBoard({ cards = 500, tables = 0, title } = {}) {
  assertCount("--cards", cards);
  assertCount("--tables", tables);
  const board = newBoardDoc(title || `Performance ${cards} notes + ${tables} tables`);
  for (let index = 0; index < cards; index += 1) {
    const x = (index % NOTES_PER_ROW) * NOTE_STEP_X;
    const y = Math.floor(index / NOTES_PER_ROW) * NOTE_STEP_Y;
    board.cards.push(
      createCard("note", x, y, {
        text: `Performance card ${index + 1}`,
      }),
    );
  }
  const tableStartY = Math.ceil(cards / NOTES_PER_ROW) * NOTE_STEP_Y + NOTE_STEP_Y + 60;
  for (let index = 0; index < tables; index += 1) {
    const x = (index % TABLES_PER_ROW) * TABLE_STEP_X;
    const y = tableStartY + Math.floor(index / TABLES_PER_ROW) * TABLE_STEP_Y;
    board.cards.push(createCard("table", x, y));
  }
  return board;
}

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
