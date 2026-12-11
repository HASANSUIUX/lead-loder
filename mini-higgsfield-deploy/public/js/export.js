// Lead Loder — markdown production-pack export (pure function).
import { buildVideoPrompt, KEYFRAMES } from "./prompt.js";

/**
 * Build the full markdown production pack for a project.
 * Input: { project, activeAccount, accounts, characters, scenes,
 *          shotsByScene: Map<sceneId, shot[]>, history }
 * Returns a markdown string.
 */
export function buildProductionPack(input) {
  const { project, activeAccount, characters, scenes, shotsByScene, history } = input;
  const L = [];
  const title = project.title || "Untitled Project";
  L.push(`# ${title} — Production Pack`);
  L.push("");
  L.push(`- Project: ${title}`);
  if (project.style) L.push(`- Style: ${project.style}`);
  if (project.aspect_ratio) L.push(`- Aspect ratio: ${project.aspect_ratio}`);
  if (project.language) L.push(`- Language: ${project.language}`);
  L.push(`- Active AI account: ${activeAccount ? `${activeAccount.name} (${activeAccount.service})` : "none"}`);
  L.push(`- Exported: ${new Date().toISOString()}`);
  L.push("");

  const chars = (characters || []).filter((c) => c.kind === "character");
  const locs = (characters || []).filter((c) => c.kind === "location");

  L.push("## Characters");
  L.push("");
  if (!chars.length) L.push("_No characters yet._");
  for (const c of chars) {
    L.push(`### ${c.name}`);
    if (c.lock_text) L.push(c.lock_text);
    L.push("");
  }

  L.push("## Locations");
  L.push("");
  if (!locs.length) L.push("_No locations yet._");
  for (const c of locs) {
    L.push(`### ${c.name}`);
    if (c.lock_text) L.push(c.lock_text);
    L.push("");
  }

  L.push("## Scenes & Shots");
  L.push("");
  for (const scene of scenes || []) {
    L.push(`### ${scene.title}`);
    L.push("");
    const shots = shotsByScene.get(scene.id) || [];
    if (!shots.length) {
      L.push("_No shots yet._");
      L.push("");
      continue;
    }
    for (const shot of shots) {
      L.push(`#### ${shot.serial} — ${shot.title || "Untitled"}`);
      L.push("");
      L.push(`- Duration: ${shot.duration_sec || 5}s`);
      if (shot.camera) L.push(`- Camera: ${shot.camera}`);
      if (shot.status) L.push(`- Status: ${shot.status}`);
      if (shot.action) L.push(`- Action: ${shot.action}`);
      if (shot.dialogue) L.push(`- Dialogue: ${shot.dialogue}`);
      L.push("");
      if (shot.main_prompt) {
        L.push("Main prompt:");
        L.push("```");
        L.push(shot.main_prompt);
        L.push("```");
        L.push("");
      }
      if (shot.correction_prompt) {
        L.push("Correction prompt:");
        L.push("```");
        L.push(shot.correction_prompt);
        L.push("```");
        L.push("");
      }
      L.push("Keyframes:");
      (shot.keyframes || []).forEach((kf, i) => {
        const hasImage = kf && kf.image_url ? " (image attached)" : "";
        L.push(`- ${KEYFRAMES[i]}: ${kf && kf.note ? kf.note : "_no note_"}${hasImage}`);
      });
      L.push("");
      L.push("Video prompt:");
      L.push("```");
      L.push(buildVideoPrompt(shot));
      L.push("```");
      L.push("");
    }
  }

  L.push("## History");
  L.push("");
  if (!history || !history.length) L.push("_No history yet._");
  for (const h of history || []) {
    L.push(`- ${h.created_at || ""} — ${h.event}${h.detail ? `: ${h.detail}` : ""}`);
  }
  L.push("");
  return L.join("\n");
}
