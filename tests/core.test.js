import { test } from "node:test";
import assert from "node:assert/strict";
import {
  randomInt,
  shuffle,
  groups,
  roundRobin,
  elimination,
  advance,
  standings,
  scoreTyping,
  encodeState,
  decodeState,
  safeState,
  csv,
  entries,
} from "../src/core.js";
test("random selection rejects modulo-biased tail", () => {
  let calls = 0;
  const source = {
    getRandomValues(a) {
      a[0] = calls++ === 0 ? 4294967295 : 7;
    },
  };
  assert.equal(randomInt(10, source), 7);
  assert.equal(calls, 2);
});
test("shuffle preserves entries and groups stay balanced", () => {
  const a = ["a", "b", "c", "d", "e"];
  assert.deepEqual(shuffle(a, () => 0).sort(), a);
  const g = groups(a, 2);
  assert.deepEqual(
    g.map((x) => x.length),
    [3, 2],
  );
  assert.throws(() => groups(a, 0));
});
test("round robin pairs occur exactly once with no double booking", () => {
  for (let n = 2; n <= 35; n++) {
    const rounds = roundRobin(Array.from({ length: n }, (_, i) => "" + i)),
      pairs = new Set();
    for (const round of rounds) {
      const players = new Set();
      for (const m of round) {
        assert(!players.has(m.a));
        assert(!players.has(m.b));
        players.add(m.a);
        players.add(m.b);
        const pair = [m.a, m.b].sort((a, b) => a - b).join("-");
        assert(!pairs.has(pair));
        pairs.add(pair);
      }
    }
    assert.equal(pairs.size, (n * (n - 1)) / 2);
  }
});
test("elimination byes and all rounds produce one winner", () => {
  for (let n = 2; n <= 64; n++) {
    const names = Array.from({ length: n }, (_, i) => "" + i);
    let [r] = elimination(names),
      matches = 0;
    while (true) {
      for (const m of r) {
        assert(!(m.a === null && m.b === null));
        if (m.winner === null) {
          m.winner = m.a;
          matches++;
        }
      }
      if (r.length === 1) break;
      r = advance(r);
    }
    assert.equal(matches, n - 1);
  }
});
test("league standings include draws and goal difference", () => {
  const r = standings(
    ["A", "B", "C"],
    [
      [
        { a: 0, b: 1, sa: 2, sb: 0 },
        { a: 1, b: 2, sa: 1, sb: 1 },
      ],
    ],
  );
  assert.deepEqual(
    r.map((x) => [x.name, x.pts]),
    [
      ["A", 3],
      ["C", 1],
      ["B", 1],
    ],
  );
});
test("typing measures Unicode normalized characters and final-position accuracy", () => {
  assert.deepEqual(scoreTyping("hello", "hello", 60), {
    correct: 5,
    total: 5,
    wpm: 1,
    cpm: 5,
    accuracy: 100,
  });
  assert.equal(scoreTyping("가", "가", 60).correct, 1);
  assert.equal(scoreTyping("hello", "hxllo", 60).accuracy, 80);
  assert.equal(scoreTyping("a", "a", 0).wpm, 0);
});
test("snapshot roundtrip and malicious states rejected", () => {
  const s = { v: 1, kind: "spin", names: ["한글", "日本語", "español"] };
  assert.deepEqual(safeState("spin", decodeState(encodeState(s))), s);
  assert.throws(() => safeState("spin", { ...s, names: [{}] }));
  assert.throws(() =>
    safeState("type", { v: 1, kind: "type", text: "x", seconds: 5 }),
  );
  assert.throws(() => decodeState("x".repeat(24001)));
});
test("completed knockout snapshot restores only valid advancing results", () => {
  const s = {
    v: 1,
    kind: "bracket",
    names: ["A", "B", "C"],
    mode: "knockout",
    scores: [
      [
        [null, null],
        [2, 1],
      ],
      [[1, 3]],
    ],
  };
  const restored = safeState("bracket", s);
  assert.equal(restored.rounds.length, 2);
  assert.equal(restored.rounds[1][0].winner, 1);
  assert.throws(() =>
    safeState("bracket", {
      ...s,
      scores: [
        [
          [null, null],
          [1, 1],
        ],
      ],
    }),
  );
});
test("CSV neutralizes spreadsheet formulas and quotes", () => {
  assert(csv([['=HYPERLINK("x")']]).includes("'=HYPERLINK"));
  assert.throws(() => entries("only one"));
  assert.throws(() => entries("a\n" + "b".repeat(61)));
});

test("league state accepts preset sizes up to 35 and rejects 36", () => {
  for (const n of [28, 35]) {
    const names = Array.from({ length: n }, (_, i) => "참가자 " + (i + 1));
    const state = safeState("bracket", { v: 1, kind: "bracket", mode: "league", names });
    assert.equal(state.rounds.flat().length, (n * (n - 1)) / 2);
    assert.equal(standings(names, state.rounds).length, n);
  }
  const names36 = Array.from({ length: 36 }, (_, i) => "참가자 " + (i + 1));
  assert.throws(() => safeState("bracket", { v: 1, kind: "bracket", mode: "league", names: names36 }));
});
test("result card lines cover league standings and knockout champion", async () => {
  const { cardLines, roundRobin, elimination } = await import("../src/core.js");
  const labels = { standings: "순위표", points: " 승점", wins: " 승", played: " 경기", round: "라운드", bye: "부전승", champion: "우승" };
  const names = ["가", "나", "다"];
  const league = roundRobin(names);
  league[0][0].sa = 3; league[0][0].sb = 1;
  const lines = cardLines({ names, mode: "league", rounds: league, labels });
  assert.equal(lines[0], "순위표");
  assert.match(lines[1], /^1\. .+ — 3 승점 \(1 승 · 1 경기 · \+2\)$/);
  const ko = elimination(["가", "나"]);
  ko[0][0].sa = 2; ko[0][0].sb = 0; ko[0][0].winner = ko[0][0].a;
  const koLines = cardLines({ names: ["가", "나"], mode: "knockout", rounds: ko, labels });
  assert.deepEqual(koLines, ["라운드 1", "  가 vs 나  2 : 0", "🏆 우승: 가"]);
});

test("duplicate tournament clears results and optionally resets the roster", async () => {
  const { duplicateTournament, firstIncompleteRound } = await import("../src/core.js");
  const names = ["가", "나", "다", "라"];
  const league = duplicateTournament(names, "league");
  assert.deepEqual(league.names, names);
  assert.notEqual(league.names, names);
  assert.equal(league.rounds.flat().length, 6);
  assert.ok(league.rounds.flat().every((m) => m.sa === null && m.sb === null));
  const reset = duplicateTournament(names, "knockout", { keepNames: false, placeholder: "참가자" });
  assert.deepEqual(reset.names, ["참가자 1", "참가자 2", "참가자 3", "참가자 4"]);
  assert.equal(reset.rounds[0].length, 2);
  assert.throws(() => duplicateTournament(names, "groups"));
  const rounds = duplicateTournament(names, "league").rounds;
  assert.equal(firstIncompleteRound(rounds), 0);
  for (const m of rounds[0]) { m.sa = 1; m.sb = 0; }
  assert.equal(firstIncompleteRound(rounds), 1);
  for (const round of rounds) for (const m of round) { m.sa = 1; m.sb = 0; }
  assert.equal(firstIncompleteRound(rounds), rounds.length - 1);
});
