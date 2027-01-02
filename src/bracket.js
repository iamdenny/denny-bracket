import { createHistory } from "./undo-history.js";
import {
  entries,
  shuffle,
  roundRobin,
  elimination,
  advance,
  standings,
  duplicateTournament,
  firstIncompleteRound,
  cardLines,
  escape,
  csv,
} from "./core.js";
import {
  config,
  t,
  $,
  status,
  track,
  readShared,
  wireStorage,
  download,
} from "./common.js";
let names = config.names,
  mode = config.preset.mode || "knockout",
  rounds = [],
  // Large leagues (up to 35 rounds / 595 matches) render collapsed except
  // for the rounds in this set, so score entry does not lay out ~1,190
  // inputs at once. null means "open the first unfinished round".
  expandedRounds = null;
const undoHistory = createHistory();
const snapshot = () => ({ names: [...names], mode, rounds: structuredClone(rounds) });
function restoreSnapshot(s) {
  names = s.names; mode = s.mode; rounds = s.rounds;
  draftStore.clear();
  $("entries").value = names.join("\n");
  $("format").value = mode;
  render();
}
$("entries").value = names.join("\n");
$("format").value = mode;
function create() {
  try {
    const parsed = entries($("entries").value, 64),
      nextMode = $("format").value;
    if (
      new Set(parsed).size !== parsed.length ||
      (nextMode === "league" && parsed.length > 35)
    )
      throw Error();
    undoHistory.push(snapshot());
    names = $("seed").checked ? shuffle(parsed) : parsed;
    mode = nextMode;
    rounds = mode === "league" ? roundRobin(names) : elimination(names);
    expandedRounds = null;
    draftStore.clear();
    render();
    track("create_tournament", { mode: mode === "league" ? "league" : "tournament", participants_count: names.length });
    status(t("generate"));
  } catch {
    status(t("bracketInvalid"));
  }
}
// Unsaved score inputs survive re-renders (score save, round folding).
// Only forms the user actually typed in are scanned, which keeps a
// 595-match league from walking every form on each save.
// Drafts for matches in collapsed rounds live here until the round is
// expanded again, because collapsed rounds render no inputs at all.
const draftStore = new Map();
function preserveDrafts(update) {
  const board = $("board");
  for (const form of board.querySelectorAll("form[data-dirty]"))
    draftStore.set(`${form.dataset.round}-${form.dataset.match}`,
      [...form.querySelectorAll("input")].map((input) => input.value));
  update();
  for (const [key, values] of draftStore) {
    const [round, match] = key.split("-");
    const restored = board.querySelector(`form[data-round="${round}"][data-match="${match}"]`);
    if (!restored) continue;
    restored.dataset.dirty = "true";
    [...restored.querySelectorAll("input")].forEach((input, index) => { input.value = values[index]; });
  }
}
$("board").addEventListener("input", (e) => {
  const form = e.target.closest("form");
  if (form) form.dataset.dirty = "true";
});
function render() {
  const board = $("board");
  board.classList.toggle("single-round", rounds.length === 1);
  const collapsible = rounds.length > 8;
  if (collapsible) {
    // null opens the first unfinished round; an empty set is the user
    // explicitly collapsing every round and stays collapsed.
    if (!expandedRounds) expandedRounds = new Set([firstIncompleteRound(rounds)]);
    for (const r of expandedRounds) if (r >= rounds.length) expandedRounds.delete(r);
  }
  $("round-tools").hidden = !collapsible;
  board.innerHTML = rounds
    .map((round, r) => {
        const expanded = !collapsible || expandedRounds.has(r);
        const playable = round.filter((m) => m.a !== null && m.b !== null);
        const done = playable.filter((m) => m.sa !== null && m.sb !== null).length;
        const heading = collapsible
          ? `<h3><button type="button" class="round-toggle" data-round="${r}" aria-expanded="${expanded}"><span class="round-dot">${String(r + 1).padStart(2, "0")}</span> ${t("round")} ${r + 1} <span class="round-progress">${done}/${playable.length}</span><span aria-hidden="true">${expanded ? "▾" : "▸"}</span></button></h3>`
          : `<h3><span class="round-dot">${String(r + 1).padStart(2, "0")}</span> ${t("round")} ${r + 1}</h3>`;
        return `<section class="round${expanded ? "" : " collapsed"}">${heading}<div class="matches"${expanded ? "" : " hidden"}>${expanded ? round
          .map((m, i) => {
            const bye = m.a === null || m.b === null,
              locked = mode === "knockout" && r < rounds.length - 1;
            return `<form class="match ${bye ? "bye" : ""}" data-round="${r}" data-match="${i}" data-complete="${bye || (m.sa !== null && m.sb !== null)}"><div class="match-top">${String(r + 1).padStart(2, "0")} / ${String(i + 1).padStart(2, "0")}${bye ? ` · ${t("bye")}` : ""}</div>${["a", "b"].map((side, k) => `<label class="player ${m.winner !== null && m.winner === m[side] ? "won" : ""}"><span>${m[side] === null ? t("bye") : escape(names[m[side]])}</span>${bye ? "<b>—</b>" : `<input aria-label="${escape(names[m[side]])} · ${t("round")} ${r + 1} · ${i + 1}" type="number" inputmode="numeric" min="0" max="999" step="1" value="${m[k ? "sb" : "sa"] ?? ""}" ${locked ? "disabled" : ""} required>`}</label>`).join("")}${!bye && !locked ? `<button class="score-save" type="submit">${t("result")}</button>` : ""}</form>`;
          })
          .join("") : ""}</div></section>`;
      })
    .join("");
  for (const toggle of board.querySelectorAll(".round-toggle"))
    toggle.onclick = () => {
      const r = Number(toggle.dataset.round);
      preserveDrafts(() => {
        expandedRounds.has(r) ? expandedRounds.delete(r) : expandedRounds.add(r);
        render();
      });
      board.querySelector(`.round-toggle[data-round="${r}"]`)?.focus({ preventScroll: true });
    };
  for (const form of board.querySelectorAll("form"))
    form.onsubmit = (e) => {
      e.preventDefault();
      const inputs = [...form.querySelectorAll("input")],
        values = inputs.map((x) => Number(x.value));
      if (
        inputs.some((x) => x.value === "") ||
        values.some((x) => !Number.isInteger(x) || x < 0 || x > 999)
      ) {
        status(t("scoreError"));
        return;
      }
      if (mode === "knockout" && values[0] === values[1]) {
        status(t("incomplete"));
        return;
      }
      const r = Number(form.dataset.round),
        i = Number(form.dataset.match),
        m = rounds[r][i];
      undoHistory.push(snapshot());
      [m.sa, m.sb] = values;
      if (mode === "knockout") m.winner = m.sa > m.sb ? m.a : m.b;
      // Preserve unfinished scores in other matches when this match is saved.
      delete form.dataset.dirty;
      draftStore.delete(`${r}-${i}`);
      preserveDrafts(render);
      const savedForm = board.querySelector(`form[data-round="${r}"][data-match="${i}"]`);
      const focusTarget = savedForm.hidden ? board.querySelector(".match:not([hidden]) input:not(:disabled)") || $("next-round") : savedForm.querySelector("button");
      (focusTarget?.hidden ? $("undo") : focusTarget)?.focus({preventScroll:true});
      status(t("result"));
      track("save_score");
    };
  $("next-round").hidden = mode !== "knockout" || rounds.at(-1).length === 1;
  $("standings-wrap").hidden = mode !== "league";
  $("champion").hidden = true;
  if (mode === "league") {
    $("standings-body").innerHTML = standings(names, rounds)
      .map(
        (r, i) =>
          `<tr><td>${i + 1}</td><th scope="row">${escape(r.name)}</th><td>${r.p}</td><td>${r.w}</td><td>${r.pf - r.pa}</td><td><b>${r.pts}</b></td></tr>`,
      )
      .join("");
  } else {
    const last = rounds.at(-1);
    if (last.length === 1 && last[0].winner !== null) {
      $("champion").hidden = false;
      $("champion-name").textContent = names[last[0].winner];
    }
  }
  $("round-count").textContent =
    mode === "league" ? rounds.length : Math.ceil(Math.log2(names.length));
  $("player-count").textContent = names.length;
  $("undo").disabled = !undoHistory.canUndo;
  $("redo").disabled = !undoHistory.canRedo;
  const playable = rounds.flat().filter((m) => m.a !== null && m.b !== null);
  const completed = playable.filter((m) => m.sa !== null && m.sb !== null).length;
  const total = mode === "knockout" ? names.length - 1 : playable.length;
  $("match-progress").max = Math.max(1, total);
  $("match-progress").value = completed;
  $("match-progress-text").textContent = `${completed} / ${total}`;
  filterMatches();
}
function filterMatches() {
  const pending = $("pending-only").checked;
  for (const match of $("board").querySelectorAll(".match")) match.hidden = pending && match.dataset.complete === "true";
  for (const round of $("board").querySelectorAll(".round"))
    round.hidden = !round.classList.contains("collapsed") &&
      ![...round.querySelectorAll(".match")].some((match) => !match.hidden);
  const unfinished = rounds.flat().some((m) => m.a !== null && m.b !== null && (m.sa === null || m.sb === null));
  $("all-done").hidden = !pending || unfinished;
}
// Collapsed rounds have no match DOM, so expand everything for printing
// and restore the previous folding afterwards.
let printBackup = null;
window.addEventListener("beforeprint", () => {
  if (rounds.length <= 8 || expandedRounds?.size === rounds.length) return;
  printBackup = expandedRounds;
  preserveDrafts(() => { expandedRounds = new Set(rounds.keys()); render(); });
});
window.addEventListener("afterprint", () => {
  if (!printBackup) return;
  const restore = printBackup;
  printBackup = null;
  preserveDrafts(() => { expandedRounds = restore; render(); });
});
$("pending-only").onchange = filterMatches;
$("undo").onclick = () => {
  const previous = undoHistory.undo(snapshot());
  if (previous) { restoreSnapshot(previous); ($("undo").disabled ? $("redo") : $("undo")).focus({preventScroll:true}); status(t("undone")); track("undo_tournament"); }
};
$("redo").onclick = () => {
  const next = undoHistory.redo(snapshot());
  if (next) { restoreSnapshot(next); ($("redo").disabled ? $("undo") : $("redo")).focus({preventScroll:true}); status(t("redone")); }
};
$("generate").onclick = create;
$("duplicate").onclick = () => {
  undoHistory.push(snapshot());
  const source = $("seed").checked ? shuffle(names) : names;
  const next = duplicateTournament(source, mode, {
    keepNames: $("keep-roster").checked,
    placeholder: t("participant"),
  });
  names = next.names;
  rounds = next.rounds;
  expandedRounds = null;
  draftStore.clear();
  $("entries").value = names.join("\n");
  render();
  track("duplicate_tournament", { mode: mode === "league" ? "league" : "tournament", participants_count: names.length });
  status(t("duplicated"));
};
$("expand-rounds").onclick = () =>
  preserveDrafts(() => { expandedRounds = new Set(rounds.keys()); render(); });
$("collapse-rounds").onclick = () =>
  preserveDrafts(() => { expandedRounds = new Set(); render(); });
$("next-round").onclick = () => {
  try {
    const next = advance(rounds.at(-1));
    undoHistory.push(snapshot());
    rounds.push(next);
    render();
    track("advance_round");
    status(t("nextRound"));
  } catch {
    status(t("incomplete"));
  }
};
function state() {
  return {
    v: 1,
    kind: "bracket",
    names,
    mode,
    scores: rounds.map((r) => r.map((m) => [m.sa, m.sb])),
  };
}
function restore(s) {
  if (rounds.length) undoHistory.push(snapshot());
  names = s.names;
  mode = s.mode;
  rounds = s.rounds;
  expandedRounds = null;
  draftStore.clear();
  $("entries").value = names.join("\n");
  $("format").value = mode;
  render();
}
$("download").onclick = () =>
  download(
    "denny-bracket.csv",
    csv([
      ["Round", "Player A", "Player B", "Score A", "Score B"],
      ...rounds.flatMap((r, i) =>
        r.map((m) => [
          i + 1,
          names[m.a] || t("bye"),
          names[m.b] || t("bye"),
          m.sa ?? "",
          m.sb ?? "",
        ]),
      ),
    ]),
  );
$("download-card").onclick = () => {
  const lines = cardLines({
    names, mode, rounds,
    labels: {
      standings: t("standings"), points: " " + t("points"), wins: " " + t("wins"),
      played: " " + t("played"), round: t("round"), bye: t("bye"), champion: t("champion"),
    },
  });
  const scale = 2, width = 1080, pad = 64, lineHeight = 52;
  const height = pad * 2 + 120 + lines.length * lineHeight + 72;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.fillStyle = "#faf7ef";
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = "#754bce";
  ctx.fillRect(0, 0, width, 14);
  const cardTitle =
    document.querySelector("h1")?.textContent?.trim() ||
    (mode === "league" ? t("league") : t("knockout"));
  ctx.fillStyle = "#292a25";
  ctx.font = "700 44px sans-serif";
  let titleText = cardTitle;
  while (ctx.measureText(titleText).width > width - pad * 2 && titleText.length > 4)
    titleText = titleText.slice(0, -2);
  if (titleText !== cardTitle) titleText += "…";
  ctx.fillText(titleText, pad, pad + 52);
  ctx.fillStyle = "#754bce";
  ctx.font = "600 30px sans-serif";
  ctx.fillText(mode === "league" ? t("league") : t("knockout"), pad, pad + 100);
  ctx.font = "400 34px sans-serif";
  lines.forEach((line, i) => {
    const heading = !line.startsWith(" ") && !/^\d+\./.test(line);
    ctx.font = heading ? "700 38px sans-serif" : "400 34px sans-serif";
    ctx.fillStyle = heading ? "#754bce" : "#292a25";
    let text = line;
    while (ctx.measureText(text).width > width - pad * 2 && text.length > 4)
      text = text.slice(0, -2);
    if (text !== line) text += "…";
    ctx.fillText(text, pad, pad + 120 + (i + 1) * lineHeight);
  });
  ctx.fillStyle = "#66685e";
  ctx.font = "400 30px sans-serif";
  ctx.fillText("bracket.iamdenny.com", pad, height - pad + 8);
  canvas.toBlob(async (blob) => {
    if (!blob) return;
    track("download_card");
    const pageUrl = location.origin + location.pathname;
    const file = new File([blob], "denny-bracket-card.png", {
      type: "image/png",
    });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({
          files: [file],
          title: cardTitle,
          text: `${cardTitle}\n${pageUrl}`,
          url: pageUrl,
        });
        status(t("cardSaved"));
        return;
      } catch {
        // Fall through to a plain download when sharing is cancelled/unavailable.
      }
    }
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url;
    a.download = "denny-bracket-card.png";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    status(t("cardSaved"));
  }, "image/png");
};
wireStorage(state, restore);
const shared = readShared();
if (shared) restore(shared);
else {
  rounds = mode === "league" ? roundRobin(names) : elimination(names);
  render();
  // Resume guide: a saved tournament on this device should greet returning
  // organizers instead of hiding behind the restore button at the bottom.
  try {
    const saved = JSON.parse(localStorage.getItem("denny-bracket-session-v1") || "null");
    const count = Array.isArray(saved?.names) ? saved.names.length : 0;
    if (count >= 2 && $("resume-banner")) {
      $("resume-body").textContent = t("resumeBody").replace("{count}", String(count));
      $("resume-banner").hidden = false;
      $("resume-saved").onclick = () => { $("resume-banner").hidden = true; $("load")?.click(); track("resume_saved_tournament"); };
      $("resume-dismiss").onclick = () => { $("resume-banner").hidden = true; $("entries")?.focus({ preventScroll: true }); };
    }
  } catch {}
}
