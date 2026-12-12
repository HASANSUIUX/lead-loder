// Lead Loder — app UI (browser only).
import { createStore, getSettings, saveSettings, getEffectiveConfig, getDefaultLocation, formatDateTime } from "./store.js";
import { buildVideoPrompt, buildMainPrompt, KEYFRAMES } from "./prompt.js";
import { parseStory } from "./story.js";
import { sketchPlan, drawSketch } from "./sketch.js";
import { buildProductionPack } from "./export.js";

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function download(filename, text, mime = "text/plain") {
  const blob = new Blob([text], { type: mime + ";charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function showNotice(msg) {
  const n = $("#notice");
  if (!msg) {
    n.hidden = true;
    n.textContent = "";
    return;
  }
  n.hidden = false;
  n.textContent = msg;
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------
let store = null;
let accounts = [];
let projects = [];
let currentProject = null;
let currentShot = null;
let parsedStory = null;
let kfUploadTarget = null; // { shotId, slot }

function activeAccount() {
  return accounts.find((a) => a.is_active) || null;
}

async function refreshAccounts() {
  accounts = await store.listAccounts();
  const sel = $("#active-account-select");
  sel.innerHTML = accounts.length
    ? accounts.map((a) => `<option value="${esc(a.id)}" ${a.is_active ? "selected" : ""}>${esc(a.name)} (${esc(a.service)})</option>`).join("")
    : `<option value="">— কোনো অ্যাকাউন্ট নেই —</option>`;
  renderAccountList();
}

function renderAccountList() {
  const wrap = $("#account-list");
  if (!accounts.length) {
    wrap.innerHTML = `<p class="hint">এখনো কোনো AI অ্যাকাউন্ট নেই। উপরে একটা যোগ করুন — যেমন আপনার নিজের Muse অ্যাকাউন্ট, বা ভাইয়ার USA অ্যাকাউন্ট।</p>`;
    return;
  }
  wrap.innerHTML = accounts
    .map(
      (a) => `<div class="card account-card">
        <h3>${esc(a.name)} <span class="pill ${a.is_active ? "active" : ""}">${a.is_active ? "● চালু" : "বন্ধ"}</span></h3>
        <p>সার্ভিস: ${esc(a.service)}</p>
        ${a.note ? `<p>${esc(a.note)}</p>` : ""}
        <div class="row">
          ${a.is_active ? "" : `<button class="btn small" data-activate="${esc(a.id)}">চালু করুন</button>`}
          <button class="btn small danger" data-del-account="${esc(a.id)}">মুছুন</button>
        </div>
      </div>`
    )
    .join("");
  wrap.querySelectorAll("[data-activate]").forEach((b) =>
    b.addEventListener("click", async () => {
      await store.setActiveAccount(b.dataset.activate);
      await refreshAccounts();
      showNotice("");
    })
  );
  wrap.querySelectorAll("[data-del-account]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (!confirm("এই অ্যাকাউন্টটা মুছে ফেলবেন? প্রজেক্টগুলো থাকবে।")) return;
      await store.deleteAccount(b.dataset.delAccount);
      await refreshAccounts();
    })
  );
}

async function refreshProjects() {
  projects = await store.listProjects();
  const wrap = $("#project-list");
  if (!projects.length) {
    wrap.innerHTML = `<p class="hint">এখনো কোনো প্রজেক্ট নেই। উপরে নতুন প্রজেক্ট বানান।</p>`;
    return;
  }
  wrap.innerHTML = projects
    .map((p) => {
      const hues = [[262, 190], [210, 160], [18, 330], [150, 90], [330, 262], [190, 262]];
      let h = 0;
      for (const c of String(p.title || "")) h = (h * 31 + c.charCodeAt(0)) % hues.length;
      const [h1, h2] = hues[h];
      return `<div class="card project-card" data-open="${esc(p.id)}">
        <div class="project-thumb" style="background:linear-gradient(135deg,hsl(${h1} 70% 22%),hsl(${h2} 80% 12%) 60%,#050505)">
          <span class="thumb-play">▶</span>
          <span class="thumb-title">${esc(p.title)}</span>
        </div>
        <h3>${esc(p.title)}</h3>
        <p>${esc(p.style || "")}</p>
        <p><span class="pill">${esc(p.aspect_ratio || "")}</span> <span class="pill">${esc(p.language || "")}</span></p>
      </div>`;
    })
    .join("");
  wrap.querySelectorAll("[data-open]").forEach((el) =>
    el.addEventListener("click", () => openProject(el.dataset.open))
  );
}

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
function switchView(name) {
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
  $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
  if (name === "history") renderHistory();
  if (name === "library") renderLibrary();
  if (name === "settings") renderSettings();
}
$$(".tab").forEach((t) => t.addEventListener("click", () => switchView(t.dataset.view)));

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------
async function boot() {
  store = await createStore();
  const cfg = getEffectiveConfig();
  const badge = $("#mode-badge");
  if (store.mode === "supabase") {
    badge.textContent = "Supabase — synced";
    badge.classList.add("on");
    showNotice("Supabase সংযুক্ত — ডেটা সব ডিভাইসে সিঙ্ক হবে। সাইন ইন করুন (Settings)।");
  } else {
    badge.textContent = "Local mode — এই ব্রাউজারেই";
    badge.classList.remove("on");
    if (cfg.supabaseUrl || cfg.supabaseAnonKey) {
      showNotice("Supabase সেটিংস অসম্পূর্ণ — Local mode-এ চলছে। Settings-এ URL + key দিন।");
    } else {
      showNotice("Local mode — ডেটা শুধু এই ব্রাউজারেই থাকবে। সব ডিভাইসে সিঙ্ক করতে Settings-এ Supabase যোগ করুন।");
    }
  }

  try {
    await refreshAccounts();
    await refreshProjects();
  } catch (e) {
    showNotice(`ডেটা লোড হয়নি: ${e.message} — Supabase হলে Settings-এ সাইন ইন করুন।`);
  }

  $("#active-account-select").addEventListener("change", async (ev) => {
    if (!ev.target.value) return;
    await store.setActiveAccount(ev.target.value);
    await refreshAccounts();
  });

  $("#new-account-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const service = $("#na-service").value;
    const name = $("#na-name").value.trim();
    const note = $("#na-note").value.trim();
    if (!name) return;
    await store.addAccount({ service, name, note });
    $("#na-name").value = "";
    $("#na-note").value = "";
    await refreshAccounts();
  });

  $("#new-project-form").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const title = $("#np-title").value.trim();
    if (!title) return;
    const p = await store.addProject({
      title,
      style: $("#np-style").value.trim(),
      aspect_ratio: $("#np-aspect").value,
      language: $("#np-language").value,
    });
    $("#np-title").value = "";
    $("#np-style").value = "";
    await refreshProjects();
    openProject(p.id);
  });

  $("#back-to-projects").addEventListener("click", () => {
    currentProject = null;
    currentShot = null;
    $("#project-detail").hidden = true;
    $("#project-list-wrap").hidden = false;
  });

  wireProjectDetail();
  wireSettings();
  wireHiggsfieldUx();
}

// Higgsfield-style UX: hero prompt box, preset chips, search, Ctrl+K, + Create.
function wireHiggsfieldUx() {
  const heroPrompt = $("#hero-prompt");
  const heroBtn = $("#hero-create-btn");
  if (heroBtn && heroPrompt) {
    heroBtn.addEventListener("click", async () => {
      const text = heroPrompt.value.trim();
      if (!text) { heroPrompt.focus(); return; }
      const title = text.split(/[.\n]/)[0].slice(0, 60).trim() || "Untitled Project";
      const p = await store.addProject({
        title,
        style: text,
        aspect_ratio: "2.39:1",
        language: "English",
      });
      heroPrompt.value = "";
      await refreshProjects();
      openProject(p.id);
    });
    heroPrompt.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) heroBtn.click();
    });
  }
  $$(".preset-chip").forEach((chip) =>
    chip.addEventListener("click", () => {
      if (!heroPrompt) return;
      heroPrompt.value = heroPrompt.value
        ? `${heroPrompt.value.replace(/[\s.]+$/, "")}. ${chip.dataset.preset}`
        : chip.dataset.preset;
      heroPrompt.focus();
    })
  );
  const search = $("#global-search");
  if (search) {
    search.addEventListener("input", () => {
      const q = search.value.trim().toLowerCase();
      $$("#project-list .project-card").forEach((card) => {
        card.style.display = !q || card.textContent.toLowerCase().includes(q) ? "" : "none";
      });
    });
  }
  document.addEventListener("keydown", (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "k") {
      ev.preventDefault();
      if (search) search.focus();
    }
  });
  const topCreate = $("#top-create-btn");
  if (topCreate) {
    topCreate.addEventListener("click", () => {
      switchView("projects");
      const detail = $("#project-detail");
      if (detail) detail.hidden = true;
      const wrap = $("#project-list-wrap");
      if (wrap) wrap.hidden = false;
      if (heroPrompt) { heroPrompt.scrollIntoView({ behavior: "smooth", block: "center" }); heroPrompt.focus(); }
    });
  }
}

document.addEventListener("DOMContentLoaded", boot);

// ---------------------------------------------------------------------------
// Project detail
// ---------------------------------------------------------------------------
async function openProject(id) {
  currentProject = projects.find((p) => p.id === id) || null;
  if (!currentProject) return;
  currentShot = null;
  $("#project-list-wrap").hidden = true;
  $("#project-detail").hidden = false;
  $("#shot-editor").hidden = true;
  $("#pd-title").textContent = currentProject.title;
  $("#pd-meta").textContent = `${currentProject.style || ""} • ${currentProject.aspect_ratio || ""} • ${currentProject.language || ""}`;
  await renderScenes();
  renderLibrary();
}

async function renderScenes() {
  const wrap = $("#scene-list");
  const scenes = await store.listScenes(currentProject.id);
  const shots = await store.listShots(currentProject.id);
  if (!scenes.length) {
    wrap.innerHTML = `<p class="hint">এখনো কোনো সিন নেই — “+ সিন যোগ করুন” চাপুন, বা উপরে গল্প পেস্ট করুন।</p>`;
    return;
  }
  wrap.innerHTML = scenes
    .map((sc) => {
      const scShots = shots.filter((s) => s.scene_id === sc.id);
      const rows = scShots
        .map(
          (s) => `<div class="shot-row ${currentShot && currentShot.id === s.id ? "selected" : ""}" data-shot="${esc(s.id)}">
            <span class="serial">${esc(s.serial)}</span>
            <strong>${esc(s.title)}</strong>
            <span class="hint">${s.duration_sec || 5}s</span>
            <span class="status ${esc(s.status || "todo")}">${esc(s.status || "todo")}</span>
            <span class="hint">${esc((s.action || "").slice(0, 60))}</span>
          </div>`
        )
        .join("");
      return `<div class="scene-block">
        <div class="scene-head">
          <strong>${esc(sc.title)}</strong>
          <span class="row">
            <button class="btn small" data-add-shot="${esc(sc.id)}">+ শট</button>
            <button class="btn small danger" data-del-scene="${esc(sc.id)}">সিন মুছুন</button>
          </span>
        </div>
        ${rows || `<p class="hint">এই সিনে এখনো শট নেই।</p>`}
      </div>`;
    })
    .join("");
  wrap.querySelectorAll("[data-shot]").forEach((el) =>
    el.addEventListener("click", () => openShot(el.dataset.shot))
  );
  wrap.querySelectorAll("[data-add-shot]").forEach((b) =>
    b.addEventListener("click", async () => {
      const shot = await store.addShot(currentProject.id, b.dataset.addShot, { title: "New shot" });
      shot.main_prompt = buildMainPrompt(shot);
      await store.updateShot(shot.id, { main_prompt: shot.main_prompt });
      await renderScenes();
      openShot(shot.id);
    })
  );
  wrap.querySelectorAll("[data-del-scene]").forEach((b) =>
    b.addEventListener("click", async () => {
      if (!confirm("এই সিন আর এর সব শট মুছে ফেলবেন?")) return;
      await store.deleteScene(b.dataset.delScene);
      await renderScenes();
    })
  );
}

async function openShot(id) {
  const shots = await store.listShots(currentProject.id);
  currentShot = shots.find((s) => s.id === id) || null;
  if (!currentShot) return;
  $("#shot-editor").hidden = false;
  $("#se-heading").textContent = `${currentShot.serial} — শট এডিট`;
  $("#se-title").value = currentShot.title || "";
  $("#se-duration").value = currentShot.duration_sec || 5;
  $("#se-camera").value = currentShot.camera || "";
  $("#se-status").value = currentShot.status || "todo";
  $("#se-action").value = currentShot.action || "";
  $("#se-dialogue").value = currentShot.dialogue || "";
  $("#se-main-prompt").value = currentShot.main_prompt || "";
  $("#se-correction-prompt").value = currentShot.correction_prompt || "";
  $("#video-prompt-out").hidden = true;
  renderKeyframes();
  renderScenes();
  $("#shot-editor").scrollIntoView({ behavior: "smooth", block: "start" });
}

function renderKeyframes() {
  const grid = $("#keyframe-grid");
  const kfs = currentShot.keyframes && currentShot.keyframes.length === 4
    ? currentShot.keyframes
    : [{ note: "", image_url: "" }, { note: "", image_url: "" }, { note: "", image_url: "" }, { note: "", image_url: "" }];
  grid.innerHTML = KEYFRAMES.map((label, i) => {
    const kf = kfs[i] || { note: "", image_url: "" };
    const img = kf.image_url
      ? `<img src="${esc(kf.image_url)}" alt="${label} frame">`
      : `<div class="kf-empty">কোনো ছবি নেই</div>`;
    return `<div class="kf-slot">
      <strong>${label}</strong>
      ${img}
      <input data-kf-note="${i}" placeholder="নোট (এই ফ্রেমে কী দেখা যাবে)" value="${esc(kf.note || "")}">
      <div class="row">
        <button class="btn small" data-kf-upload="${i}">ছবি আপলোড</button>
        <button class="btn small" data-kf-sketch="${i}">✏️ স্কেচ বানান</button>
      </div>
    </div>`;
  }).join("");
  grid.querySelectorAll("[data-kf-upload]").forEach((b) =>
    b.addEventListener("click", () => {
      kfUploadTarget = { shotId: currentShot.id, slot: Number(b.dataset.kfUpload) };
      $("#hidden-file-input").click();
    })
  );
  grid.querySelectorAll("[data-kf-sketch]").forEach((b) =>
    b.addEventListener("click", async () => {
      const slot = Number(b.dataset.kfSketch);
      const canvas = document.createElement("canvas");
      canvas.width = 640;
      canvas.height = 360;
      drawSketch(canvas, sketchPlan(currentShot), `${currentShot.serial} — ${KEYFRAMES[slot]}`);
      const url = canvas.toDataURL("image/png");
      const kfs = currentShot.keyframes.slice();
      kfs[slot] = { ...kfs[slot], image_url: url };
      currentShot = await store.updateShot(currentShot.id, { keyframes: kfs });
      renderKeyframes();
    })
  );
}

function collectShotForm() {
  const kfs = (currentShot.keyframes || []).map((kf, i) => ({
    note: (document.querySelector(`[data-kf-note="${i}"]`) || {}).value || kf.note || "",
    image_url: kf.image_url || "",
  }));
  return {
    title: $("#se-title").value.trim(),
    duration_sec: Number($("#se-duration").value) || 5,
    camera: $("#se-camera").value.trim(),
    status: $("#se-status").value.trim() || "todo",
    action: $("#se-action").value.trim(),
    dialogue: $("#se-dialogue").value.trim(),
    main_prompt: $("#se-main-prompt").value.trim(),
    correction_prompt: $("#se-correction-prompt").value.trim(),
    keyframes: kfs,
  };
}

function wireProjectDetail() {
  $("#add-scene-btn").addEventListener("click", async () => {
    if (!currentProject) return;
    await store.addScene(currentProject.id, {});
    await renderScenes();
  });

  $("#se-save-btn").addEventListener("click", async () => {
    if (!currentShot) return;
    currentShot = await store.updateShot(currentShot.id, collectShotForm());
    await renderScenes();
    showNotice("");
    $("#se-save-btn").textContent = "✓ সেভ করা আছে";
    setTimeout(() => ($("#se-save-btn").textContent = "💾 সেভ করুন"), 1500);
  });

  $("#se-delete-btn").addEventListener("click", async () => {
    if (!currentShot) return;
    if (!confirm(`শট ${currentShot.serial} মুছে ফেলবেন? সিরিয়াল নম্বরটা আর ব্যবহার হবে না।`)) return;
    await store.deleteShot(currentShot.id);
    currentShot = null;
    $("#shot-editor").hidden = true;
    await renderScenes();
  });

  $("#se-build-prompt-btn").addEventListener("click", async () => {
    if (!currentShot) return;
    const patch = collectShotForm();
    if (!patch.main_prompt) patch.main_prompt = buildMainPrompt({ ...currentShot, ...patch });
    currentShot = await store.updateShot(currentShot.id, patch);
    const chars = await store.listCharacters(currentProject.id);
    const shot = {
      ...currentShot,
      characters: chars.filter((c) => c.kind === "character").map((c) => c.name).join(", "),
      location: chars.filter((c) => c.kind === "location").map((c) => c.name).join(", "),
    };
    $("#video-prompt-text").textContent = buildVideoPrompt(shot);
    $("#video-prompt-out").hidden = false;
  });

  $("#copy-prompt-btn").addEventListener("click", async () => {
    await navigator.clipboard.writeText($("#video-prompt-text").textContent);
    $("#copy-prompt-btn").textContent = "✓ কপি হয়েছে";
    setTimeout(() => ($("#copy-prompt-btn").textContent = "কপি করুন"), 1500);
  });

  $("#hidden-file-input").addEventListener("change", async (ev) => {
    const file = ev.target.files && ev.target.files[0];
    ev.target.value = "";
    if (!file || !kfUploadTarget || !currentShot) return;
    try {
      const { url } = await store.uploadImage(file, currentProject.id, kfUploadTarget.shotId, KEYFRAMES[kfUploadTarget.slot]);
      const kfs = currentShot.keyframes.slice();
      kfs[kfUploadTarget.slot] = { ...kfs[kfUploadTarget.slot], image_url: url };
      currentShot = await store.updateShot(currentShot.id, { keyframes: kfs });
      renderKeyframes();
    } catch (e) {
      alert(`ছবি আপলোড হয়নি: ${e.message}`);
    }
    kfUploadTarget = null;
  });

  $("#export-pack-btn").addEventListener("click", async () => {
    if (!currentProject) return;
    const scenes = await store.listScenes(currentProject.id);
    const shots = await store.listShots(currentProject.id);
    const shotsByScene = new Map(scenes.map((s) => [s.id, shots.filter((x) => x.scene_id === s.id)]));
    const md = buildProductionPack({
      project: currentProject,
      activeAccount: activeAccount(),
      characters: await store.listCharacters(currentProject.id),
      scenes,
      shotsByScene,
      history: await store.listHistory(currentProject.id),
    });
    download(`${currentProject.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-production-pack.md`, md, "text/markdown");
    await store.logEvent(currentProject.id, "Production pack exported", `${shots.length} shots`);
  });

  $("#delete-project-btn").addEventListener("click", async () => {
    if (!currentProject) return;
    if (!confirm(`“${currentProject.title}” প্রজেক্ট আর এর সব সিন/শট মুছে ফেলবেন?`)) return;
    await store.deleteProject(currentProject.id);
    currentProject = null;
    $("#project-detail").hidden = true;
    $("#project-list-wrap").hidden = false;
    await refreshProjects();
  });

  // Story import
  $("#story-parse-btn").addEventListener("click", () => {
    const text = $("#story-input").value.trim();
    if (!text) return;
    parsedStory = parseStory(text);
    const totalShots = parsedStory.scenes.reduce((n, s) => n + s.shots.length, 0);
    $("#story-preview").innerHTML =
      `<strong>${parsedStory.scenes.length}টি সিন, ${totalShots}টি শট হবে:</strong>\n` +
      parsedStory.scenes.map((s) => `• ${esc(s.title)} — ${s.shots.length} শট`).join("\n");
    $("#story-import-btn").disabled = false;
  });

  $("#story-import-btn").addEventListener("click", async () => {
    if (!parsedStory || !currentProject) return;
    for (const scene of parsedStory.scenes) {
      const sc = await store.addScene(currentProject.id, { title: scene.title });
      for (const sh of scene.shots) {
        const shot = await store.addShot(currentProject.id, sc.id, { title: sh.title, action: sh.action });
        await store.updateShot(shot.id, { main_prompt: buildMainPrompt(shot) });
      }
    }
    $("#story-input").value = "";
    $("#story-preview").textContent = "";
    $("#story-import-btn").disabled = true;
    parsedStory = null;
    await renderScenes();
  });
}

// ---------------------------------------------------------------------------
// Library
// ---------------------------------------------------------------------------
async function renderLibrary() {
  const hint = $("#library-project-hint");
  const form = $("#new-asset-form");
  const wrap = $("#asset-list");
  if (!currentProject) {
    hint.hidden = false;
    form.hidden = true;
    wrap.innerHTML = "";
    return;
  }
  hint.hidden = true;
  form.hidden = false;
  hint.textContent = "";
  const items = await store.listCharacters(currentProject.id);
  if (!items.length) {
    wrap.innerHTML = `<p class="hint">লাইব্রেরি খালি — ক্যারেক্টার বা লোকেশন যোগ করুন।</p>`;
    return;
  }
  wrap.innerHTML = items
    .map(
      (c) => `<div class="card asset-card">
        <h3>${esc(c.name)} <span class="pill">${esc(c.kind)}</span></h3>
        <p>${esc(c.lock_text || "")}</p>
        <button class="btn small danger" data-del-asset="${esc(c.id)}">মুছুন</button>
      </div>`
    )
    .join("");
  wrap.querySelectorAll("[data-del-asset]").forEach((b) =>
    b.addEventListener("click", async () => {
      await store.deleteCharacter(b.dataset.delAsset);
      renderLibrary();
    })
  );
}

// ---------------------------------------------------------------------------
// History
// ---------------------------------------------------------------------------
async function renderHistory() {
  const wrap = $("#history-list");
  // The History tab is the full log: every event, across all projects.
  const items = await store.listHistory(null);
  if (!items.length) {
    wrap.innerHTML = `<p class="hint">এখনো কোনো হিস্টোরি নেই।</p>`;
    return;
  }
  wrap.innerHTML = items
    .map(
      (h) => `<div class="history-item"><time>${esc(formatDateTime(h.created_at))}</time><strong>${esc(h.event)}</strong>${h.detail ? ` — ${esc(h.detail)}` : ""}</div>`
    )
    .join("");
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
function renderSettings() {
  const cfg = getEffectiveConfig();
  $("#settings-mode-text").textContent =
    store.mode === "supabase"
      ? `মোড: Supabase (synced) — ${cfg.supabaseUrl}`
      : "মোড: Local — ডেটা শুধু এই ব্রাউজারেই।";
  $("#set-sb-url").value = cfg.supabaseUrl || "";
  $("#set-sb-key").value = cfg.supabaseAnonKey || "";
  $("#auth-card").hidden = store.mode !== "supabase";
  if (store.mode === "supabase" && store.getUser) {
    store.getUser().then((u) => {
      $("#auth-status").textContent = u ? `সাইন ইন করা আছে: ${u.email || u.id}` : "সাইন ইন করা নেই।";
    }).catch(() => {});
  }
}

function wireSettings() {
  $("#save-settings-btn").addEventListener("click", () => {
    const url = $("#set-sb-url").value.trim();
    const key = $("#set-sb-key").value.trim();
    const s = getSettings();
    if (url && key) {
      saveSettings({ ...s, supabaseUrl: url, supabaseAnonKey: key, mode: "supabase" });
      alert("সেভ হয়েছে — পেজ রিলোড করলে Supabase চালু হবে।");
      location.reload();
    } else {
      alert("URL আর key দুটোই দিন।");
    }
  });

  $("#use-local-btn").addEventListener("click", () => {
    const s = getSettings();
    saveSettings({ ...s, mode: "local" });
    location.reload();
  });

  $("#signup-btn").addEventListener("click", async () => {
    const email = $("#auth-email").value.trim();
    const password = $("#auth-password").value;
    if (!email || !password) return alert("ইমেইল আর পাসওয়ার্ড দিন।");
    try {
      await store.signUp(email, password);
      alert("অ্যাকাউন্ট তৈরি হয়েছে — এখন সাইন ইন করুন।");
    } catch (e) {
      alert(`হয়নি: ${e.message}`);
    }
  });

  $("#signin-btn").addEventListener("click", async () => {
    const email = $("#auth-email").value.trim();
    const password = $("#auth-password").value;
    if (!email || !password) return alert("ইমেইল আর পাসওয়ার্ড দিন।");
    try {
      await store.signIn(email, password);
      location.reload();
    } catch (e) {
      alert(`সাইন ইন হয়নি: ${e.message}`);
    }
  });

  $("#signout-btn").addEventListener("click", async () => {
    await store.signOut();
    location.reload();
  });

  $("#backup-btn").addEventListener("click", async () => {
    const data = {
      exported_at: new Date().toISOString(),
      accounts: await store.listAccounts(),
      projects: await store.listProjects(),
      history: await store.listHistory(null),
    };
    for (const p of data.projects) {
      p.scenes = await store.listScenes(p.id);
      p.shots = await store.listShots(p.id);
      p.characters = await store.listCharacters(p.id);
    }
    download(`lead-loder-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json");
  });
}
