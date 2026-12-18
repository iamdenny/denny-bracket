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

const newYear = presets.bracket.find((p) => p.slug === "new-year-party-games-bracket");

test("new year party games bracket preset exists with 16 games per language", () => {
  assert.ok(newYear);
  assert.ok(newYear.title[0].includes("New Year party game"));
  assert.ok(newYear.title[1].includes("새해 파티 게임"));
  assert.equal(newYear.count, 16);
  for (const field of [newYear.title, newYear.desc, newYear.guide]) {
    assert.equal(field.length, 4);
    assert.ok(field.every((s) => typeof s === "string" && s.trim().length > 0));
  }
  assert.equal(newYear.list.length, 4);
  for (const list of newYear.list) {
    assert.equal(list.length, 16);
    assert.equal(new Set(list).size, 16);
  }
});

test("home discovery links the new year party games bracket preset first", () => {
  const html = discovery("bracket", "ko", presets.bracket, (p) => `/ko/tools/${p.slug}/`);
  assert.ok(html.includes('href="/ko/tools/new-year-party-games-bracket/"'));
  assert.ok(
    html.indexOf("new-year-party-games-bracket") <
      html.indexOf("christmas-movie-bracket"),
  );
});

const lunar = presets.bracket.find(
  (p) => p.slug === "lunar-new-year-traditional-games-bracket",
);

test("lunar new year traditional games bracket preset exists with 16 games per language", () => {
  assert.ok(lunar);
  assert.ok(lunar.title[0].includes("Korean traditional game"));
  assert.ok(lunar.title[1].includes("전통놀이"));
  assert.equal(lunar.count, 16);
  for (const field of [lunar.title, lunar.desc, lunar.guide]) {
    assert.equal(field.length, 4);
    assert.ok(field.every((s) => typeof s === "string" && s.trim().length > 0));
  }
  assert.equal(lunar.list.length, 4);
  for (const list of lunar.list) {
    assert.equal(list.length, 16);
    assert.equal(new Set(list).size, 16);
  }
});

test("home discovery links the lunar new year traditional games bracket preset first", () => {
  const html = discovery("bracket", "ko", presets.bracket, (p) => `/ko/tools/${p.slug}/`);
  assert.ok(
    html.includes('href="/ko/tools/lunar-new-year-traditional-games-bracket/"'),
  );
  assert.ok(
    html.indexOf("lunar-new-year-traditional-games-bracket") <
      html.indexOf("new-year-party-games-bracket"),
  );
});
