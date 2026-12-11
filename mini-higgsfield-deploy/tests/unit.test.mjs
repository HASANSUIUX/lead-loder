// Lead Loder — unit tests (pure functions only, no DOM, no accounts).
// Run: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { buildVideoPrompt, buildMainPrompt, keyframeTimestamps, KEYFRAMES } from "../public/js/prompt.js";
import { parseStory } from "../public/js/story.js";
import { sketchPlan, guessFraming } from "../public/js/sketch.js";
import { buildProductionPack } from "../public/js/export.js";

test("keyframes are evenly timestamped", () => {
  assert.deepEqual(keyframeTimestamps(6), [0, 2, 4, 6]);
  assert.deepEqual(keyframeTimestamps(5), [0, 1.7, 3.3, 5]);
  assert.equal(KEYFRAMES.length, 4);
});

test("video prompt follows the fixed format", () => {
  const shot = {
    serial: "SH01",
    title: "Rooftop entry",
    durationSec: 6,
    camera: "35mm, drone push-in",
    action: "Rayhan steps out of the elevator into the party.",
    dialogue: "Water. Room temperature. I'm working.",
    keyframes: [{ note: "Doors open" }, { note: "" }, { note: "He scans the room" }, { note: "Stops at the bar" }],
    location: "Rooftop",
    characters: "Rayhan",
  };
  const p = buildVideoPrompt(shot);
  assert.match(p, /^Duration: 6s/m);
  assert.ok(p.indexOf("Duration:") < p.indexOf("Frame 1"));
  assert.match(p, /Frame 1 — START \(0\.0s\): .*Doors open/);
  assert.match(p, /Frame 2 — MIDDLE 1 \(2\.0s\)/);
  assert.match(p, /Frame 3 — MIDDLE 2 \(4\.0s\): .*scans the room/);
  assert.match(p, /Frame 4 — END \(6\.0s\): .*Stops at the bar/);
  assert.match(p, /One continuous motion/);
  assert.match(p, /NO-MORPHING LOCK/);
  assert.match(p, /CAMERA: 35mm, drone push-in/);
  assert.match(p, /DIALOGUE: Water\. Room temperature/);
  assert.match(p, /REALISM:/);
  assert.match(p, /NEGATIVE:/);
});

test("main prompt is built from action + camera + dialogue", () => {
  const p = buildMainPrompt({ action: "He runs.", camera: "50mm", dialogue: "Go!" });
  assert.match(p, /He runs\./);
  assert.match(p, /Camera: 50mm/);
  assert.match(p, /Dialogue: Go!/);
  assert.match(p, /One main action only/);
});

test("story parser splits headings into scenes and paragraphs into shots", () => {
  const text = `Scene 1: Rooftop Party

Rayhan steps out of the elevator. The party turns to look at him.

He walks to the bar and orders water.

Scene 2: Corridor

Two guards escort him down. He smiles.`;
  const { scenes } = parseStory(text);
  assert.equal(scenes.length, 2);
  assert.match(scenes[0].title, /Rooftop Party/);
  assert.equal(scenes[0].shots.length, 2);
  assert.equal(scenes[1].shots.length, 1);
  assert.match(scenes[1].shots[0].action, /Two guards escort him down/);
});

test("story parser handles empty text", () => {
  const { scenes } = parseStory("");
  assert.equal(scenes.length, 1);
  assert.equal(scenes[0].shots.length, 0);
});

test("sketch plan is deterministic and framing-aware", () => {
  const shot = { serial: "SH01", title: "Entry", action: "He walks in.", camera: "35mm wide" };
  const a = sketchPlan(shot);
  const b = sketchPlan(shot);
  assert.deepEqual(a, b);
  assert.equal(a.framing, "wide");
  assert.equal(guessFraming("85mm close-up"), "close");
  assert.equal(guessFraming("50mm"), "medium");
  assert.ok(a.figures.length >= 1);
});

test("production pack contains project, shots, prompts and history", () => {
  const project = { title: "GREY: Zero Hour", style: "cinematic", aspect_ratio: "2.39:1", language: "English" };
  const scene = { id: "sc1", title: "Scene 1" };
  const shot = {
    id: "sh1",
    serial: "SH01",
    title: "Entry",
    duration_sec: 6,
    camera: "35mm",
    action: "He enters.",
    dialogue: "",
    status: "done",
    main_prompt: "He enters.",
    correction_prompt: "",
    keyframes: [{ note: "a" }, { note: "" }, { note: "" }, { note: "b" }],
  };
  const md = buildProductionPack({
    project,
    activeAccount: { name: "My Muse", service: "Muse" },
    characters: [{ name: "Rayhan", kind: "character", lock_text: "Grey suit, lavender shirt." }],
    scenes: [scene],
    shotsByScene: new Map([["sc1", [shot]]]),
    history: [{ created_at: "2026-12-12T00:00:00.000Z", event: "Shot added", detail: "SH01 — Entry" }],
  });
  assert.match(md, /# GREY: Zero Hour — Production Pack/);
  assert.match(md, /Active AI account: My Muse \(Muse\)/);
  assert.match(md, /Rayhan/);
  assert.match(md, /#### SH01 — Entry/);
  assert.match(md, /Duration: 6s/);
  assert.match(md, /Frame 1 — START/);
  assert.match(md, /Shot added.*SH01 — Entry/);
});
