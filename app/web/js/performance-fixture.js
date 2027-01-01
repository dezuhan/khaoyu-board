// Shared synthetic board fixture for performance benchmarks and manual imports.
import { createCard, newBoardDoc } from "./model.js";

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
  assertCount("cards", cards);
  assertCount("tables", tables);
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
