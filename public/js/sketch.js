// Lead Loder — storyboard sketch (deterministic, derived from shot data).
// sketchPlan(shot) is pure and unit-testable: it returns drawing instructions.
// drawSketch(canvas, plan) renders them as a pencil-style schematic.
// This is a schematic storyboard aid, NOT an AI image: real frames are
// uploaded from the Muse app and attached to the keyframe slots.

function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < String(str).length; i++) {
    h ^= String(str).charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Framing guess from the camera text. */
export function guessFraming(camera) {
  const c = (camera || "").toLowerCase();
  if (/close|ecu|extreme|চোখ|মুখ/.test(c)) return "close";
  if (/wide|establish|aerial|drone|skyline|দূর/.test(c)) return "wide";
  return "medium";
}

/**
 * Deterministic sketch plan for a shot. Same shot -> same sketch.
 * Returns { framing, horizonY, figures, notes } where figures are
 * { x, y, s } in 0..1 canvas coordinates.
 */
export function sketchPlan(shot) {
  const rnd = mulberry32(hashSeed(`${shot.serial || ""}|${shot.title || ""}|${shot.action || ""}`));
  const framing = guessFraming(shot.camera);
  const horizonY = 0.32 + rnd() * 0.18;
  const figureCount = framing === "close" ? 1 : framing === "wide" ? 3 : 2;
  const figures = [];
  for (let i = 0; i < figureCount; i++) {
    const spread = framing === "close" ? 0.1 : 0.55;
    figures.push({
      x: 0.5 + (rnd() - 0.5) * spread,
      y: horizonY + 0.08 + rnd() * 0.1,
      s: framing === "close" ? 0.5 + rnd() * 0.15 : 0.16 + rnd() * 0.12,
    });
  }
  return { framing, horizonY, figures, seed: hashSeed(shot.serial || "SH00") };
}

/** Render a plan onto a canvas (browser only). */
export function drawSketch(canvas, plan, label) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  const rnd = mulberry32(plan.seed || 1);

  // Paper
  ctx.fillStyle = "#f7f4ec";
  ctx.fillRect(0, 0, W, H);

  const pencil = (alpha = 0.75) => `rgba(60,58,52,${alpha})`;
  const sketchyLine = (x1, y1, x2, y2) => {
    ctx.strokeStyle = pencil(0.55 + rnd() * 0.3);
    ctx.lineWidth = 1 + rnd() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    const mx = (x1 + x2) / 2 + (rnd() - 0.5) * 4;
    const my = (y1 + y2) / 2 + (rnd() - 0.5) * 4;
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.stroke();
  };

  // Rule-of-thirds guides (light)
  ctx.strokeStyle = "rgba(60,58,52,0.12)";
  ctx.lineWidth = 1;
  [1 / 3, 2 / 3].forEach((f) => {
    ctx.beginPath(); ctx.moveTo(W * f, 0); ctx.lineTo(W * f, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, H * f); ctx.lineTo(W, H * f); ctx.stroke();
  });

  // Horizon + ground
  const hy = plan.horizonY * H;
  sketchyLine(0, hy, W, hy + (rnd() - 0.5) * 6);
  sketchyLine(0, hy + H * 0.22, W, hy + H * 0.22 + (rnd() - 0.5) * 8);

  // Figures: head circle + shoulders + body (pencil style)
  for (const fig of plan.figures) {
    const cx = fig.x * W;
    const base = fig.y * H;
    const s = fig.s * H;
    ctx.strokeStyle = pencil(0.85);
    ctx.lineWidth = 1.6;
    // head
    ctx.beginPath();
    ctx.arc(cx, base - s * 0.72, s * 0.16, 0, Math.PI * 2);
    ctx.stroke();
    // shoulders + torso
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.3, base - s * 0.42);
    ctx.quadraticCurveTo(cx, base - s * 0.55, cx + s * 0.3, base - s * 0.42);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.22, base - s * 0.42);
    ctx.lineTo(cx - s * 0.16, base + s * 0.5);
    ctx.moveTo(cx + s * 0.22, base - s * 0.42);
    ctx.lineTo(cx + s * 0.16, base + s * 0.5);
    ctx.stroke();
    // ground shadow
    ctx.strokeStyle = pencil(0.3);
    ctx.beginPath();
    ctx.moveTo(cx - s * 0.3, base + s * 0.52);
    ctx.lineTo(cx + s * 0.3, base + s * 0.52);
    ctx.stroke();
  }

  // Label
  ctx.fillStyle = "rgba(60,58,52,0.85)";
  ctx.font = `bold ${Math.round(H * 0.055)}px sans-serif`;
  ctx.fillText(label || "", W * 0.03, H * 0.09);
  ctx.font = `${Math.round(H * 0.04)}px sans-serif`;
  ctx.fillStyle = "rgba(60,58,52,0.55)";
  ctx.fillText("storyboard sketch — schematic", W * 0.03, H * 0.95);
}
