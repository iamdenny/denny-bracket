import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const read = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
test("resume banner is built, translated and wired to saved session", () => {
  assert.match(read("scripts/build.mjs"), /id="resume-banner"/);
  assert.match(read("scripts/build.mjs"), /id="resume-saved"/);
  for (const key of ["resumeTitle", "resumeBody", "resumeButton", "resumeDismiss"])
    assert.match(read("src/i18n.js"), new RegExp(key + ":"));
  assert.match(read("src/i18n.js"), /저장한 대회 이어하기/);
  const js = read("src/bracket.js");
  assert.match(js, /denny-bracket-session-v1/);
  assert.match(js, /resume_saved_tournament/);
  assert.match(read("src/workspace.css"), /\.resume-banner/);
});
