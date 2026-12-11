// Lead Loder — story parser (pure function, no DOM).
// Pasted story text -> { scenes: [{ title, shots: [{ title, action }] }] }.
// Rules:
//  - Blank lines split blocks.
//  - A block is a scene heading when it starts with Scene/SCENE/দৃশ্য/#,
//    or is a short ALL-CAPS line.
//  - Every other block becomes shots: long blocks are split at sentence
//    boundaries into chunks of ~180 characters so one shot = one action.

const HEADING_RE = /^(scene|দৃশ্য|#+\s*|scène|episode|পর্ব)\s*\d*\s*[:.\-]?\s*(.*)$/i;

function isHeading(line) {
  const t = line.trim();
  if (!t) return null;
  const m = t.match(HEADING_RE);
  if (m) return (m[2] || m[0]).trim() || t;
  // Short ALL-CAPS line (Latin) counts as a heading.
  if (t.length <= 60 && t === t.toUpperCase() && /[A-Z]/.test(t) && !/[.!?।]$/.test(t)) return t;
  return null;
}

function splitSentences(text) {
  // Split on . ! ? । followed by space/newline; keep the punctuation.
  const parts = text.split(/(?<=[.!?।])\s+/);
  return parts.map((p) => p.trim()).filter(Boolean);
}

function chunkSentences(sentences, maxLen = 180) {
  const chunks = [];
  let cur = "";
  for (const s of sentences) {
    if (!cur) {
      cur = s;
    } else if ((cur + " " + s).length <= maxLen) {
      cur += " " + s;
    } else {
      chunks.push(cur);
      cur = s;
    }
  }
  if (cur) chunks.push(cur);
  // A single very long sentence becomes its own chunk.
  return chunks;
}

function shotTitle(action, index) {
  const words = action.replace(/^[“"']+/, "").split(/\s+/).slice(0, 8).join(" ");
  return words.length > 50 ? words.slice(0, 50) : words || `Shot ${index + 1}`;
}

export function parseStory(text) {
  const scenes = [];
  let current = { title: "Scene 1", shots: [] };
  scenes.push(current);

  const blocks = String(text || "")
    .split(/\n\s*\n/)
    .map((b) => b.trim())
    .filter(Boolean);

  for (const block of blocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 1) {
      const heading = isHeading(lines[0]);
      if (heading) {
        // Start a new scene unless the current one is still empty.
        if (current.shots.length > 0 || scenes.length > 1) {
          current = { title: heading, shots: [] };
          scenes.push(current);
        } else {
          current.title = heading;
        }
        continue;
      }
    }
    // Normal block -> one or more shots.
    const joined = lines.join(" ");
    const chunks = chunkSentences(splitSentences(joined));
    for (const chunk of chunks) {
      current.shots.push({
        title: shotTitle(chunk, current.shots.length),
        action: chunk,
      });
    }
  }

  // Drop trailing empty scenes, keep at least one.
  const cleaned = scenes.filter((s) => s.shots.length > 0);
  if (cleaned.length === 0) return { scenes: [{ title: "Scene 1", shots: [] }] };
  // Renumber scene titles that are still the default.
  cleaned.forEach((s, i) => {
    if (s.title === "Scene 1" && i > 0) s.title = `Scene ${i + 1}`;
  });
  return { scenes: cleaned };
}
