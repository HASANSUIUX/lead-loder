// Lead Loder — video prompt builder (pure functions, no DOM).
// Fixed format: duration first, all 4 keyframes in order with timestamps,
// one continuous motion, no-morphing lock, screen geography + timeline + camera.

export const KEYFRAMES = ["START", "MIDDLE 1", "MIDDLE 2", "END"];

export const REALISM_TAG =
  "35mm film, real-life footage, documentary realism, handheld micro-shake, " +
  "24fps motion blur, real skin texture with pores, natural blinking and breathing, " +
  "micro-expressions, practical light sources only, muted natural colours, soft grain, " +
  "lens imperfections, natural focus pulls, real physics";

export const ANTI_AI_NEGATIVE =
  "no plastic skin, no perfect symmetry, no airbrushed look, no 3D render, " +
  "no cartoon, no frozen background people, no morphing faces, " +
  "no extra fingers, no warped hands, no flickering, no text, no watermark";

export function keyframeTimestamps(durationSec) {
  const d = Math.max(1, Number(durationSec) || 5);
  return [0, d / 3, (2 * d) / 3, d].map((t) => Math.round(t * 10) / 10);
}

function fmtTime(t) {
  return `${t.toFixed(1)}s`;
}

/**
 * Build the fixed Seedance-style video prompt for one shot.
 * shot: { serial, title, durationSec, camera, action, dialogue,
 *         keyframes: [{ note }] x4 (notes may be empty), location, characters }
 */
export function buildVideoPrompt(shot) {
  const d = Math.max(1, Number(shot.durationSec) || 5);
  const times = keyframeTimestamps(d);
  const frames = KEYFRAMES.map((label, i) => {
    const note = (shot.keyframes && shot.keyframes[i] && shot.keyframes[i].note) || "";
    const base = shot.action || shot.title || "Continue the scene";
    const desc = note ? `${base} — ${note}` : base;
    return `Frame ${i + 1} — ${label} (${fmtTime(times[i])}): ${desc}`;
  });

  const lines = [];
  lines.push(`Duration: ${d}s`);
  lines.push(`Shot ${shot.serial || ""}${shot.title ? ` — ${shot.title}` : ""}`.trim());
  lines.push("");
  lines.push("SCREEN GEOGRAPHY:");
  if (shot.location) lines.push(`Location: ${shot.location}`);
  if (shot.characters) lines.push(`Characters: ${shot.characters}`);
  lines.push("Keep every element in the same screen position across all frames.");
  lines.push("");
  lines.push("TIMELINE:");
  frames.forEach((f) => lines.push(f));
  lines.push("");
  lines.push(
    "One continuous motion through all four frames. " +
      "The camera and the action move; the world, the faces and the clothes do not change."
  );
  lines.push("");
  lines.push(`CAMERA: ${shot.camera || "Match the previous shot. Same lens, same height, same angle."}`);
  if (shot.dialogue) {
    lines.push("");
    lines.push(`DIALOGUE: ${shot.dialogue}`);
  }
  lines.push("");
  lines.push(
    "NO-MORPHING LOCK: the same character, same face, same clothes, same location in every frame. " +
      "No face change, no outfit change, no location change. Only camera and action move."
  );
  lines.push("");
  lines.push(`REALISM: ${REALISM_TAG}`);
  lines.push(`NEGATIVE: ${ANTI_AI_NEGATIVE}`);
  return lines.join("\n");
}

/** One-line main prompt for a shot (used as the editable main prompt field). */
export function buildMainPrompt(shot) {
  const bits = [];
  if (shot.action) bits.push(shot.action);
  if (shot.camera) bits.push(`Camera: ${shot.camera}.`);
  if (shot.dialogue) bits.push(`Dialogue: ${shot.dialogue}`);
  bits.push("One main action only. Realistic, natural movement.");
  return bits.join(" ");
}
