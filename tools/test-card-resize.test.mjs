// Unit tests for 2D card resize helpers (model.js).
// Run with:
//   node --test tools/test-card-resize.test.mjs
import assert from "node:assert/strict";
import test from "node:test";
import {
  CARD_ASPECTS,
  cardHeightFor,
  createCard,
  hasCustomHeight,
  isAspectLockedCard,
  MIN_CARD_H,
  MIN_SIZES,
} from "../app/web/js/model.js";

test("model 2D resize helpers preserve aspect-locked types and honor customHeight on regular cards", () => {
  const note = createCard("note", 0, 0);
  assert.equal(hasCustomHeight(note), false);
  assert.equal(isAspectLockedCard(note), false);

  note.customHeight = 240;
  assert.equal(hasCustomHeight(note), true);
  assert.equal(cardHeightFor(note), 240);

  // Tiny customHeight clamps to the card's minimum height.
  note.customHeight = 12;
  assert.equal(cardHeightFor(note), MIN_SIZES.note[1]);

  // Color cards default to CARD_ASPECTS.color, then honor customHeight when vertically resized.
  const color = createCard("color", 0, 0);
  assert.equal(isAspectLockedCard(color), false);
  assert.equal(cardHeightFor(color), Math.max(MIN_CARD_H, Math.round(color.w / CARD_ASPECTS.color)));
  color.customHeight = 310;
  assert.equal(cardHeightFor(color), 310);

  // Image and sketch cards stay aspect-locked even if customHeight is present.
  const image = createCard("image", 0, 0);
  image.w = 320;
  image.customHeight = 500;
  assert.equal(isAspectLockedCard(image), true);
  assert.equal(cardHeightFor(image), Math.round(320 / CARD_ASPECTS.image + 24));

  const sketch = createCard("sketch", 0, 0);
  sketch.w = 320;
  sketch.customHeight = 500;
  assert.equal(isAspectLockedCard(sketch), true);
  assert.equal(cardHeightFor(sketch), Math.round(320 / CARD_ASPECTS.sketch));
});
