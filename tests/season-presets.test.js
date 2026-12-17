import test from "node:test";
import assert from "node:assert/strict";
import { presets } from "../src/content.js";
import { discovery } from "../scripts/discovery.mjs";

const preset = presets.bracket.find((p) => p.slug === "christmas-movie-bracket");

test("christmas movie bracket preset exists with 16 movies per language", () => {
  assert.ok(preset);
  assert.ok(preset.title[0].includes("Christmas movie"));
  assert.ok(preset.title[1].includes("크리스마스 영화"));
  assert.equal(preset.count, 16);
  for (const field of [preset.title, preset.desc, preset.guide]) {
    assert.equal(field.length, 4);
    assert.ok(field.every((s) => typeof s === "string" && s.trim().length > 0));
  }
  assert.equal(preset.list.length, 4);
  for (const list of preset.list) {
    assert.equal(list.length, 16);
    assert.equal(new Set(list).size, 16);
  }
});

test("home discovery links the christmas movie bracket preset", () => {
  const html = discovery("bracket", "ko", presets.bracket, (p) => `/ko/tools/${p.slug}/`);
  assert.ok(html.includes('href="/ko/tools/christmas-movie-bracket/"'));
});
