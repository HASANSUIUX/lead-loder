(() => {
  // public/js/store.js
  var LOCAL_KEY = "mh_local_v1";
  var SETTINGS_KEY = "mh_settings_v1";
  var US_MODE = {
    enabled: true,
    location: "United States",
    locale: "en-US",
    timeZone: "America/New_York",
    currency: "USD"
  };
  function formatDateTime(iso) {
    try {
      return new Date(iso).toLocaleString(US_MODE.locale, { timeZone: US_MODE.timeZone });
    } catch {
      return new Date(iso).toLocaleString();
    }
  }
  function getSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }
  function saveSettings(s) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s || {}));
  }
  function getEffectiveConfig() {
    const s = getSettings();
    const w = typeof window !== "undefined" && window.LL_CONFIG || {};
    return {
      supabaseUrl: s.supabaseUrl || w.supabaseUrl || "",
      supabaseAnonKey: s.supabaseAnonKey || w.supabaseAnonKey || "",
      mode: s.mode || (s.supabaseUrl || w.supabaseUrl ? "supabase" : "local")
    };
  }
  function uid() {
    if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
    return "id-" + Date.now() + "-" + Math.floor(Math.random() * 1e9);
  }
  function nowIso() {
    return (/* @__PURE__ */ new Date()).toISOString();
  }
  function emptyKeyframes() {
    return [
      { note: "", image_url: "" },
      { note: "", image_url: "" },
      { note: "", image_url: "" },
      { note: "", image_url: "" }
    ];
  }
  var LocalAdapter = class {
    constructor() {
      this.mode = "local";
    }
    _load() {
      try {
        const raw = localStorage.getItem(LOCAL_KEY);
        if (raw) return JSON.parse(raw);
      } catch {
      }
      return {
        accounts: [],
        projects: [],
        scenes: [],
        shots: [],
        characters: [],
        history: [],
        nextSerial: {}
      };
    }
    _save(db) {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(db));
    }
    async _log(db, projectId, event, detail) {
      db.history.unshift({
        id: uid(),
        project_id: projectId || null,
        event,
        detail: detail || "",
        created_at: nowIso()
      });
      return db.history[0];
    }
    // -- auth (local mode needs none) --
    async getUser() {
      return { id: "local-user", email: "local" };
    }
    async signUp() {
      throw new Error("Sign-up needs Supabase. Configure it in Settings first.");
    }
    async signIn() {
      throw new Error("Sign-in needs Supabase. Configure it in Settings first.");
    }
    async signOut() {
    }
    // -- AI accounts --
    async listAccounts() {
      return this._load().accounts.slice().sort((a, b) => a.created_at < b.created_at ? -1 : 1);
    }
    async addAccount({ service, name, note }) {
      const db = this._load();
      const acc = {
        id: uid(),
        service,
        name,
        note: note || "",
        is_active: db.accounts.length === 0,
        created_at: nowIso()
      };
      db.accounts.push(acc);
      await this._log(db, null, "AI account added", `${name} (${service})`);
      this._save(db);
      return acc;
    }
    async setActiveAccount(id) {
      const db = this._load();
      let found = null;
      for (const a of db.accounts) {
        a.is_active = a.id === id;
        if (a.is_active) found = a;
      }
      if (found) {
        await this._log(db, null, "AI account switched", `${found.name} (${found.service}) \u2014 projects untouched`);
      }
      this._save(db);
      return found;
    }
    async deleteAccount(id) {
      const db = this._load();
      const acc = db.accounts.find((a) => a.id === id);
      db.accounts = db.accounts.filter((a) => a.id !== id);
      if (acc && acc.is_active && db.accounts.length) db.accounts[0].is_active = true;
      if (acc) await this._log(db, null, "AI account removed", acc.name);
      this._save(db);
    }
    // -- projects --
    async listProjects() {
      return this._load().projects.slice().sort((a, b) => a.created_at < b.created_at ? 1 : -1);
    }
    async addProject({ title, description, style, aspect_ratio, language }) {
      const db = this._load();
      const p = {
        id: uid(),
        title,
        description: description || "",
        style: style || "",
        aspect_ratio: aspect_ratio || "2.39:1",
        language: language || "English",
        next_serial: 1,
        created_at: nowIso(),
        updated_at: nowIso()
      };
      db.projects.push(p);
      db.nextSerial[p.id] = 1;
      await this._log(db, p.id, "Project created", title);
      this._save(db);
      return p;
    }
    async updateProject(id, patch) {
      const db = this._load();
      const p = db.projects.find((x) => x.id === id);
      if (!p) return null;
      Object.assign(p, patch, { updated_at: nowIso() });
      this._save(db);
      return p;
    }
    async deleteProject(id) {
      const db = this._load();
      const p = db.projects.find((x) => x.id === id);
      db.projects = db.projects.filter((x) => x.id !== id);
      db.scenes = db.scenes.filter((x) => x.project_id !== id);
      db.shots = db.shots.filter((x) => x.project_id !== id);
      db.characters = db.characters.filter((x) => x.project_id !== id);
      db.history = db.history.filter((x) => x.project_id !== id);
      delete db.nextSerial[id];
      if (p) await this._log(db, null, "Project deleted", p.title);
      this._save(db);
    }
    // -- scenes --
    async listScenes(projectId) {
      return this._load().scenes.filter((s) => s.project_id === projectId).sort((a, b) => a.number - b.number);
    }
    async addScene(projectId, { title }) {
      const db = this._load();
      const existing = db.scenes.filter((s) => s.project_id === projectId);
      const scene = {
        id: uid(),
        project_id: projectId,
        number: existing.length + 1,
        title: title || `Scene ${existing.length + 1}`,
        created_at: nowIso()
      };
      db.scenes.push(scene);
      await this._log(db, projectId, "Scene added", scene.title);
      this._save(db);
      return scene;
    }
    async deleteScene(id) {
      const db = this._load();
      const scene = db.scenes.find((s) => s.id === id);
      db.scenes = db.scenes.filter((s) => s.id !== id);
      db.shots = db.shots.filter((x) => x.scene_id !== id);
      if (scene) await this._log(db, scene.project_id, "Scene deleted", scene.title);
      this._save(db);
    }
    // -- shots --
    async listShots(projectId) {
      return this._load().shots.filter((s) => s.project_id === projectId).sort((a, b) => a.serial < b.serial ? -1 : 1);
    }
    async addShot(projectId, sceneId, data) {
      const db = this._load();
      const n = db.nextSerial[projectId] || 1;
      const serial = "SH" + String(n).padStart(2, "0");
      db.nextSerial[projectId] = n + 1;
      const shot = {
        id: uid(),
        project_id: projectId,
        scene_id: sceneId,
        serial,
        title: data.title || "Untitled shot",
        duration_sec: Number(data.duration_sec) || 5,
        camera: data.camera || "",
        action: data.action || "",
        dialogue: data.dialogue || "",
        status: data.status || "todo",
        main_prompt: data.main_prompt || "",
        correction_prompt: data.correction_prompt || "",
        keyframes: data.keyframes || emptyKeyframes(),
        created_at: nowIso(),
        updated_at: nowIso()
      };
      db.shots.push(shot);
      await this._log(db, projectId, "Shot added", `${serial} \u2014 ${shot.title}`);
      this._save(db);
      return shot;
    }
    async updateShot(id, patch) {
      const db = this._load();
      const shot = db.shots.find((x) => x.id === id);
      if (!shot) return null;
      Object.assign(shot, patch, { updated_at: nowIso() });
      this._save(db);
      return shot;
    }
    async deleteShot(id) {
      const db = this._load();
      const shot = db.shots.find((x) => x.id === id);
      db.shots = db.shots.filter((x) => x.id !== id);
      if (shot) await this._log(db, shot.project_id, "Shot deleted", `${shot.serial} \u2014 ${shot.title}`);
      this._save(db);
    }
    // -- characters / locations --
    async listCharacters(projectId) {
      return this._load().characters.filter((c) => c.project_id === projectId).sort((a, b) => a.created_at < b.created_at ? -1 : 1);
    }
    async addCharacter(projectId, { name, kind, lock_text }) {
      const db = this._load();
      const c = {
        id: uid(),
        project_id: projectId,
        name,
        kind: kind || "character",
        lock_text: lock_text || "",
        reference_url: "",
        created_at: nowIso()
      };
      db.characters.push(c);
      await this._log(db, projectId, "Library item added", `${name} (${c.kind})`);
      this._save(db);
      return c;
    }
    async updateCharacter(id, patch) {
      const db = this._load();
      const c = db.characters.find((x) => x.id === id);
      if (!c) return null;
      Object.assign(c, patch);
      this._save(db);
      return c;
    }
    async deleteCharacter(id) {
      const db = this._load();
      const c = db.characters.find((x) => x.id === id);
      db.characters = db.characters.filter((x) => x.id !== id);
      if (c) await this._log(db, c.project_id, "Library item deleted", c.name);
      this._save(db);
    }
    // -- history --
    async listHistory(projectId) {
      const db = this._load();
      const all = projectId ? db.history.filter((h) => h.project_id === projectId) : db.history;
      return all.slice(0, 200);
    }
    async logEvent(projectId, event, detail) {
      const db = this._load();
      const h = await this._log(db, projectId, event, detail);
      this._save(db);
      return h;
    }
    // -- images (local: data URL, capped) --
    async uploadImage(file) {
      if (file.size > 1.5 * 1024 * 1024) {
        throw new Error("Image is larger than 1.5 MB in local mode. Use a smaller image, or connect Supabase for 50 MB uploads.");
      }
      const dataUrl = await new Promise((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(r.result);
        r.onerror = () => reject(new Error("Could not read the image file."));
        r.readAsDataURL(file);
      });
      return { url: dataUrl };
    }
  };
  var SUPABASE_CDN = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
  var SupabaseAdapter = class {
    constructor(url, anonKey) {
      this.mode = "supabase";
      this.url = url;
      this.anonKey = anonKey;
      this.client = null;
      this.user = null;
    }
    async _client() {
      if (this.client) return this.client;
      const mod = await import(SUPABASE_CDN);
      this.client = mod.createClient(this.url, this.anonKey);
      return this.client;
    }
    async getUser() {
      const sb = await this._client();
      const { data } = await sb.auth.getUser();
      this.user = data.user || null;
      return this.user;
    }
    async signUp(email, password) {
      const sb = await this._client();
      const { data, error } = await sb.auth.signUp({ email, password });
      if (error) throw error;
      this.user = data.user;
      return data.user;
    }
    async signIn(email, password) {
      const sb = await this._client();
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
      this.user = data.user;
      return data.user;
    }
    async signOut() {
      const sb = await this._client();
      await sb.auth.signOut();
      this.user = null;
    }
    _needUser() {
      if (!this.user) throw new Error("Sign in first (Settings \u2192 Sign in).");
    }
    _row(table) {
      return { table };
    }
    async _log(projectId, event, detail) {
      const sb = await this._client();
      const { data, error } = await sb.from("history").insert({ project_id: projectId || null, event, detail: detail || "" }).select().single();
      if (error) throw error;
      return data;
    }
    // -- AI accounts --
    async listAccounts() {
      const sb = await this._client();
      const { data, error } = await sb.from("ai_accounts").select("*").order("created_at", { ascending: true });
      if (error) throw error;
      return data;
    }
    async addAccount({ service, name, note }) {
      const sb = await this._client();
      this._needUser();
      const existing = await this.listAccounts();
      const { data, error } = await sb.from("ai_accounts").insert({ service, name, note: note || "", is_active: existing.length === 0 }).select().single();
      if (error) throw error;
      await this._log(null, "AI account added", `${name} (${service})`);
      return data;
    }
    async setActiveAccount(id) {
      const sb = await this._client();
      this._needUser();
      const { error: e1 } = await sb.from("ai_accounts").update({ is_active: false }).neq("id", id);
      if (e1) throw e1;
      const { data, error: e2 } = await sb.from("ai_accounts").update({ is_active: true }).eq("id", id).select().single();
      if (e2) throw e2;
      await this._log(null, "AI account switched", `${data.name} (${data.service}) \u2014 projects untouched`);
      return data;
    }
    async deleteAccount(id) {
      const sb = await this._client();
      const { data } = await sb.from("ai_accounts").select("name,is_active").eq("id", id).single();
      const { error } = await sb.from("ai_accounts").delete().eq("id", id);
      if (error) throw error;
      if (data) await this._log(null, "AI account removed", data.name);
    }
    // -- projects --
    async listProjects() {
      const sb = await this._client();
      const { data, error } = await sb.from("projects").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    }
    async addProject({ title, description, style, aspect_ratio, language }) {
      const sb = await this._client();
      this._needUser();
      const { data, error } = await sb.from("projects").insert({ title, description: description || "", style: style || "", aspect_ratio: aspect_ratio || "2.39:1", language: language || "English" }).select().single();
      if (error) throw error;
      await this._log(data.id, "Project created", title);
      return data;
    }
    async updateProject(id, patch) {
      const sb = await this._client();
      const { data, error } = await sb.from("projects").update(patch).eq("id", id).select().single();
      if (error) throw error;
      return data;
    }
    async deleteProject(id) {
      const sb = await this._client();
      const { data } = await sb.from("projects").select("title").eq("id", id).single();
      const { error } = await sb.from("projects").delete().eq("id", id);
      if (error) throw error;
      if (data) await this._log(null, "Project deleted", data.title);
    }
    // -- scenes --
    async listScenes(projectId) {
      const sb = await this._client();
      const { data, error } = await sb.from("scenes").select("*").eq("project_id", projectId).order("number", { ascending: true });
      if (error) throw error;
      return data;
    }
    async addScene(projectId, { title }) {
      const sb = await this._client();
      const existing = await this.listScenes(projectId);
      const { data, error } = await sb.from("scenes").insert({ project_id: projectId, number: existing.length + 1, title: title || `Scene ${existing.length + 1}` }).select().single();
      if (error) throw error;
      await this._log(projectId, "Scene added", data.title);
      return data;
    }
    async deleteScene(id) {
      const sb = await this._client();
      const { data } = await sb.from("scenes").select("title,project_id").eq("id", id).single();
      const { error } = await sb.from("scenes").delete().eq("id", id);
      if (error) throw error;
      if (data) await this._log(data.project_id, "Scene deleted", data.title);
    }
    // -- shots --
    async listShots(projectId) {
      const sb = await this._client();
      const { data, error } = await sb.from("shots").select("*").eq("project_id", projectId).order("serial", { ascending: true });
      if (error) throw error;
      return data;
    }
    async addShot(projectId, sceneId, data) {
      const sb = await this._client();
      this._needUser();
      const { data: proj, error: pe } = await sb.from("projects").select("next_serial").eq("id", projectId).single();
      if (pe) throw pe;
      const n = proj.next_serial || 1;
      const serial = "SH" + String(n).padStart(2, "0");
      const { data: shot, error } = await sb.from("shots").insert({
        project_id: projectId,
        scene_id: sceneId,
        serial,
        title: data.title || "Untitled shot",
        duration_sec: Number(data.duration_sec) || 5,
        camera: data.camera || "",
        action: data.action || "",
        dialogue: data.dialogue || "",
        status: data.status || "todo",
        main_prompt: data.main_prompt || "",
        correction_prompt: data.correction_prompt || "",
        keyframes: data.keyframes || [
          { note: "", image_url: "" },
          { note: "", image_url: "" },
          { note: "", image_url: "" },
          { note: "", image_url: "" }
        ]
      }).select().single();
      if (error) throw error;
      await sb.from("projects").update({ next_serial: n + 1 }).eq("id", projectId);
      await this._log(projectId, "Shot added", `${serial} \u2014 ${shot.title}`);
      return shot;
    }
    async updateShot(id, patch) {
      const sb = await this._client();
      const { data, error } = await sb.from("shots").update(patch).eq("id", id).select().single();
      if (error) throw error;
      return data;
    }
    async deleteShot(id) {
      const sb = await this._client();
      const { data } = await sb.from("shots").select("serial,title,project_id").eq("id", id).single();
      const { error } = await sb.from("shots").delete().eq("id", id);
      if (error) throw error;
      if (data) await this._log(data.project_id, "Shot deleted", `${data.serial} \u2014 ${data.title}`);
    }
    // -- characters / locations --
    async listCharacters(projectId) {
      const sb = await this._client();
      const { data, error } = await sb.from("characters").select("*").eq("project_id", projectId).order("created_at", { ascending: true });
      if (error) throw error;
      return data;
    }
    async addCharacter(projectId, { name, kind, lock_text }) {
      const sb = await this._client();
      const { data, error } = await sb.from("characters").insert({ project_id: projectId, name, kind: kind || "character", lock_text: lock_text || "" }).select().single();
      if (error) throw error;
      await this._log(projectId, "Library item added", `${name} (${data.kind})`);
      return data;
    }
    async updateCharacter(id, patch) {
      const sb = await this._client();
      const { data, error } = await sb.from("characters").update(patch).eq("id", id).select().single();
      if (error) throw error;
      return data;
    }
    async deleteCharacter(id) {
      const sb = await this._client();
      const { data } = await sb.from("characters").select("name,project_id").eq("id", id).single();
      const { error } = await sb.from("characters").delete().eq("id", id);
      if (error) throw error;
      if (data) await this._log(data.project_id, "Library item deleted", data.name);
    }
    // -- history --
    async listHistory(projectId) {
      const sb = await this._client();
      let q = sb.from("history").select("*").order("created_at", { ascending: false }).limit(200);
      if (projectId) q = q.eq("project_id", projectId);
      const { data, error } = await q;
      if (error) throw error;
      return data;
    }
    async logEvent(projectId, event, detail) {
      return this._log(projectId, event, detail);
    }
    // -- images (Supabase Storage, bucket "frames") --
    async uploadImage(file, projectId, shotId, slot) {
      const sb = await this._client();
      this._needUser();
      const ext = (file.name.split(".").pop() || "png").toLowerCase().replace(/[^a-z0-9]/g, "") || "png";
      const path = `${this.user.id}/${projectId || "misc"}/${shotId || "misc"}/${slot || "frame"}_${Date.now()}.${ext}`;
      const { error } = await sb.storage.from("frames").upload(path, file, { upsert: true });
      if (error) throw error;
      const { data } = sb.storage.from("frames").getPublicUrl(path);
      return { url: data.publicUrl, path };
    }
  };
  async function createStore() {
    const cfg = getEffectiveConfig();
    if (cfg.mode === "supabase" && cfg.supabaseUrl && cfg.supabaseAnonKey) {
      const store2 = new SupabaseAdapter(cfg.supabaseUrl, cfg.supabaseAnonKey);
      await store2.getUser().catch(() => null);
      return store2;
    }
    return new LocalAdapter();
  }

  // public/js/prompt.js
  var KEYFRAMES = ["START", "MIDDLE 1", "MIDDLE 2", "END"];
  var REALISM_TAG = "35mm film, real-life footage, documentary realism, handheld micro-shake, 24fps motion blur, real skin texture with pores, natural blinking and breathing, micro-expressions, practical light sources only, muted natural colours, soft grain, lens imperfections, natural focus pulls, real physics";
  var ANTI_AI_NEGATIVE = "no plastic skin, no perfect symmetry, no airbrushed look, no 3D render, no cartoon, no frozen background people, no morphing faces, no extra fingers, no warped hands, no flickering, no text, no watermark";
  function keyframeTimestamps(durationSec) {
    const d = Math.max(1, Number(durationSec) || 5);
    return [0, d / 3, 2 * d / 3, d].map((t) => Math.round(t * 10) / 10);
  }
  function fmtTime(t) {
    return `${t.toFixed(1)}s`;
  }
  function buildVideoPrompt(shot) {
    const d = Math.max(1, Number(shot.durationSec) || 5);
    const times = keyframeTimestamps(d);
    const frames = KEYFRAMES.map((label, i) => {
      const note = shot.keyframes && shot.keyframes[i] && shot.keyframes[i].note || "";
      const base = shot.action || shot.title || "Continue the scene";
      const desc = note ? `${base} \u2014 ${note}` : base;
      return `Frame ${i + 1} \u2014 ${label} (${fmtTime(times[i])}): ${desc}`;
    });
    const lines = [];
    lines.push(`Duration: ${d}s`);
    lines.push(`Shot ${shot.serial || ""}${shot.title ? ` \u2014 ${shot.title}` : ""}`.trim());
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
      "One continuous motion through all four frames. The camera and the action move; the world, the faces and the clothes do not change."
    );
    lines.push("");
    lines.push(`CAMERA: ${shot.camera || "Match the previous shot. Same lens, same height, same angle."}`);
    if (shot.dialogue) {
      lines.push("");
      lines.push(`DIALOGUE: ${shot.dialogue}`);
    }
    lines.push("");
    lines.push(
      "NO-MORPHING LOCK: the same character, same face, same clothes, same location in every frame. No face change, no outfit change, no location change. Only camera and action move."
    );
    lines.push("");
    lines.push(`REALISM: ${REALISM_TAG}`);
    lines.push(`NEGATIVE: ${ANTI_AI_NEGATIVE}`);
    return lines.join("\n");
  }
  function buildMainPrompt(shot) {
    const bits = [];
    if (shot.action) bits.push(shot.action);
    if (shot.camera) bits.push(`Camera: ${shot.camera}.`);
    if (shot.dialogue) bits.push(`Dialogue: ${shot.dialogue}`);
    bits.push("One main action only. Realistic, natural movement.");
    return bits.join(" ");
  }

  // public/js/story.js
  var HEADING_RE = /^(scene|দৃশ্য|#+\s*|scène|episode|পর্ব)\s*\d*\s*[:.\-]?\s*(.*)$/i;
  function isHeading(line) {
    const t = line.trim();
    if (!t) return null;
    const m = t.match(HEADING_RE);
    if (m) return (m[2] || m[0]).trim() || t;
    if (t.length <= 60 && t === t.toUpperCase() && /[A-Z]/.test(t) && !/[.!?।]$/.test(t)) return t;
    return null;
  }
  function splitSentences(text) {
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
    return chunks;
  }
  function shotTitle(action, index) {
    const words = action.replace(/^[“"']+/, "").split(/\s+/).slice(0, 8).join(" ");
    return words.length > 50 ? words.slice(0, 50) : words || `Shot ${index + 1}`;
  }
  function parseStory(text) {
    const scenes = [];
    let current = { title: "Scene 1", shots: [] };
    scenes.push(current);
    const blocks = String(text || "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
    for (const block of blocks) {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      if (lines.length === 1) {
        const heading = isHeading(lines[0]);
        if (heading) {
          if (current.shots.length > 0 || scenes.length > 1) {
            current = { title: heading, shots: [] };
            scenes.push(current);
          } else {
            current.title = heading;
          }
          continue;
        }
      }
      const joined = lines.join(" ");
      const chunks = chunkSentences(splitSentences(joined));
      for (const chunk of chunks) {
        current.shots.push({
          title: shotTitle(chunk, current.shots.length),
          action: chunk
        });
      }
    }
    const cleaned = scenes.filter((s) => s.shots.length > 0);
    if (cleaned.length === 0) return { scenes: [{ title: "Scene 1", shots: [] }] };
    cleaned.forEach((s, i) => {
      if (s.title === "Scene 1" && i > 0) s.title = `Scene ${i + 1}`;
    });
    return { scenes: cleaned };
  }

  // public/js/sketch.js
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
    return function() {
      a |= 0;
      a = a + 1831565813 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function guessFraming(camera) {
    const c = (camera || "").toLowerCase();
    if (/close|ecu|extreme|চোখ|মুখ/.test(c)) return "close";
    if (/wide|establish|aerial|drone|skyline|দূর/.test(c)) return "wide";
    return "medium";
  }
  function sketchPlan(shot) {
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
        s: framing === "close" ? 0.5 + rnd() * 0.15 : 0.16 + rnd() * 0.12
      });
    }
    return { framing, horizonY, figures, seed: hashSeed(shot.serial || "SH00") };
  }
  function drawSketch(canvas, plan, label) {
    const ctx = canvas.getContext("2d");
    const W = canvas.width;
    const H = canvas.height;
    const rnd = mulberry32(plan.seed || 1);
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
    ctx.strokeStyle = "rgba(60,58,52,0.12)";
    ctx.lineWidth = 1;
    [1 / 3, 2 / 3].forEach((f) => {
      ctx.beginPath();
      ctx.moveTo(W * f, 0);
      ctx.lineTo(W * f, H);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, H * f);
      ctx.lineTo(W, H * f);
      ctx.stroke();
    });
    const hy = plan.horizonY * H;
    sketchyLine(0, hy, W, hy + (rnd() - 0.5) * 6);
    sketchyLine(0, hy + H * 0.22, W, hy + H * 0.22 + (rnd() - 0.5) * 8);
    for (const fig of plan.figures) {
      const cx = fig.x * W;
      const base = fig.y * H;
      const s = fig.s * H;
      ctx.strokeStyle = pencil(0.85);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(cx, base - s * 0.72, s * 0.16, 0, Math.PI * 2);
      ctx.stroke();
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
      ctx.strokeStyle = pencil(0.3);
      ctx.beginPath();
      ctx.moveTo(cx - s * 0.3, base + s * 0.52);
      ctx.lineTo(cx + s * 0.3, base + s * 0.52);
      ctx.stroke();
    }
    ctx.fillStyle = "rgba(60,58,52,0.85)";
    ctx.font = `bold ${Math.round(H * 0.055)}px sans-serif`;
    ctx.fillText(label || "", W * 0.03, H * 0.09);
    ctx.font = `${Math.round(H * 0.04)}px sans-serif`;
    ctx.fillStyle = "rgba(60,58,52,0.55)";
    ctx.fillText("storyboard sketch \u2014 schematic", W * 0.03, H * 0.95);
  }

  // public/js/export.js
  function buildProductionPack(input) {
    const { project, activeAccount: activeAccount2, characters, scenes, shotsByScene, history } = input;
    const L = [];
    const title = project.title || "Untitled Project";
    L.push(`# ${title} \u2014 Production Pack`);
    L.push("");
    L.push(`- Project: ${title}`);
    if (project.style) L.push(`- Style: ${project.style}`);
    if (project.aspect_ratio) L.push(`- Aspect ratio: ${project.aspect_ratio}`);
    if (project.language) L.push(`- Language: ${project.language}`);
    L.push(`- Active AI account: ${activeAccount2 ? `${activeAccount2.name} (${activeAccount2.service})` : "none"}`);
    L.push(`- Exported: ${(/* @__PURE__ */ new Date()).toISOString()}`);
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
        L.push(`#### ${shot.serial} \u2014 ${shot.title || "Untitled"}`);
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
      L.push(`- ${h.created_at || ""} \u2014 ${h.event}${h.detail ? `: ${h.detail}` : ""}`);
    }
    L.push("");
    return L.join("\n");
  }

  // public/js/app.js
  var $ = (sel) => document.querySelector(sel);
  var $$ = (sel) => Array.from(document.querySelectorAll(sel));
  function esc(s) {
    return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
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
    setTimeout(() => URL.revokeObjectURL(url), 1e3);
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
  var store = null;
  var accounts = [];
  var projects = [];
  var currentProject = null;
  var currentShot = null;
  var parsedStory = null;
  var kfUploadTarget = null;
  function activeAccount() {
    return accounts.find((a) => a.is_active) || null;
  }
  async function refreshAccounts() {
    accounts = await store.listAccounts();
    const sel = $("#active-account-select");
    sel.innerHTML = accounts.length ? accounts.map((a) => `<option value="${esc(a.id)}" ${a.is_active ? "selected" : ""}>${esc(a.name)} (${esc(a.service)})</option>`).join("") : `<option value="">\u2014 \u0995\u09CB\u09A8\u09CB \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F \u09A8\u09C7\u0987 \u2014</option>`;
    renderAccountList();
  }
  function renderAccountList() {
    const wrap = $("#account-list");
    if (!accounts.length) {
      wrap.innerHTML = `<p class="hint">\u098F\u0996\u09A8\u09CB \u0995\u09CB\u09A8\u09CB AI \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F \u09A8\u09C7\u0987\u0964 \u0989\u09AA\u09B0\u09C7 \u098F\u0995\u099F\u09BE \u09AF\u09CB\u0997 \u0995\u09B0\u09C1\u09A8 \u2014 \u09AF\u09C7\u09AE\u09A8 \u0986\u09AA\u09A8\u09BE\u09B0 \u09A8\u09BF\u099C\u09C7\u09B0 Muse \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F, \u09AC\u09BE \u09AD\u09BE\u0987\u09AF\u09BC\u09BE\u09B0 USA \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F\u0964</p>`;
      return;
    }
    wrap.innerHTML = accounts.map(
      (a) => `<div class="card account-card">
        <h3>${esc(a.name)} <span class="pill ${a.is_active ? "active" : ""}">${a.is_active ? "\u25CF \u099A\u09BE\u09B2\u09C1" : "\u09AC\u09A8\u09CD\u09A7"}</span></h3>
        <p>\u09B8\u09BE\u09B0\u09CD\u09AD\u09BF\u09B8: ${esc(a.service)}</p>
        ${a.note ? `<p>${esc(a.note)}</p>` : ""}
        <div class="row">
          ${a.is_active ? "" : `<button class="btn small" data-activate="${esc(a.id)}">\u099A\u09BE\u09B2\u09C1 \u0995\u09B0\u09C1\u09A8</button>`}
          <button class="btn small danger" data-del-account="${esc(a.id)}">\u09AE\u09C1\u099B\u09C1\u09A8</button>
        </div>
      </div>`
    ).join("");
    wrap.querySelectorAll("[data-activate]").forEach(
      (b) => b.addEventListener("click", async () => {
        await store.setActiveAccount(b.dataset.activate);
        await refreshAccounts();
        showNotice("");
      })
    );
    wrap.querySelectorAll("[data-del-account]").forEach(
      (b) => b.addEventListener("click", async () => {
        if (!confirm("\u098F\u0987 \u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F\u099F\u09BE \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09AC\u09C7\u09A8? \u09AA\u09CD\u09B0\u099C\u09C7\u0995\u09CD\u099F\u0997\u09C1\u09B2\u09CB \u09A5\u09BE\u0995\u09AC\u09C7\u0964")) return;
        await store.deleteAccount(b.dataset.delAccount);
        await refreshAccounts();
      })
    );
  }
  async function refreshProjects() {
    projects = await store.listProjects();
    const wrap = $("#project-list");
    if (!projects.length) {
      wrap.innerHTML = `<p class="hint">\u098F\u0996\u09A8\u09CB \u0995\u09CB\u09A8\u09CB \u09AA\u09CD\u09B0\u099C\u09C7\u0995\u09CD\u099F \u09A8\u09C7\u0987\u0964 \u0989\u09AA\u09B0\u09C7 \u09A8\u09A4\u09C1\u09A8 \u09AA\u09CD\u09B0\u099C\u09C7\u0995\u09CD\u099F \u09AC\u09BE\u09A8\u09BE\u09A8\u0964</p>`;
      return;
    }
    wrap.innerHTML = projects.map((p) => {
      const hues = [[262, 190], [210, 160], [18, 330], [150, 90], [330, 262], [190, 262]];
      let h = 0;
      for (const c of String(p.title || "")) h = (h * 31 + c.charCodeAt(0)) % hues.length;
      const [h1, h2] = hues[h];
      return `<div class="card project-card" data-open="${esc(p.id)}">
        <div class="project-thumb" style="background:linear-gradient(135deg,hsl(${h1} 70% 22%),hsl(${h2} 80% 12%) 60%,#050505)">
          <span class="thumb-play">\u25B6</span>
          <span class="thumb-title">${esc(p.title)}</span>
        </div>
        <h3>${esc(p.title)}</h3>
        <p>${esc(p.style || "")}</p>
        <p><span class="pill">${esc(p.aspect_ratio || "")}</span> <span class="pill">${esc(p.language || "")}</span></p>
      </div>`;
    }).join("");
    wrap.querySelectorAll("[data-open]").forEach(
      (el) => el.addEventListener("click", () => openProject(el.dataset.open))
    );
  }
  function switchView(name) {
    $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.view === name));
    $$(".view").forEach((v) => v.classList.toggle("active", v.id === `view-${name}`));
    if (name === "history") renderHistory();
    if (name === "library") renderLibrary();
    if (name === "settings") renderSettings();
  }
  $$(".tab").forEach((t) => t.addEventListener("click", () => switchView(t.dataset.view)));
  async function boot() {
    store = await createStore();
    const cfg = getEffectiveConfig();
    const badge = $("#mode-badge");
    if (store.mode === "supabase") {
      badge.textContent = "Supabase \u2014 synced";
      badge.classList.add("on");
      showNotice("Supabase \u09B8\u0982\u09AF\u09C1\u0995\u09CD\u09A4 \u2014 \u09A1\u09C7\u099F\u09BE \u09B8\u09AC \u09A1\u09BF\u09AD\u09BE\u0987\u09B8\u09C7 \u09B8\u09BF\u0999\u09CD\u0995 \u09B9\u09AC\u09C7\u0964 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8 (Settings)\u0964");
    } else {
      badge.textContent = "Local mode \u2014 \u098F\u0987 \u09AC\u09CD\u09B0\u09BE\u0989\u099C\u09BE\u09B0\u09C7\u0987";
      badge.classList.remove("on");
      if (cfg.supabaseUrl || cfg.supabaseAnonKey) {
        showNotice("Supabase \u09B8\u09C7\u099F\u09BF\u0982\u09B8 \u0985\u09B8\u09AE\u09CD\u09AA\u09C2\u09B0\u09CD\u09A3 \u2014 Local mode-\u098F \u099A\u09B2\u099B\u09C7\u0964 Settings-\u098F URL + key \u09A6\u09BF\u09A8\u0964");
      } else {
        showNotice("Local mode \u2014 \u09A1\u09C7\u099F\u09BE \u09B6\u09C1\u09A7\u09C1 \u098F\u0987 \u09AC\u09CD\u09B0\u09BE\u0989\u099C\u09BE\u09B0\u09C7\u0987 \u09A5\u09BE\u0995\u09AC\u09C7\u0964 \u09B8\u09AC \u09A1\u09BF\u09AD\u09BE\u0987\u09B8\u09C7 \u09B8\u09BF\u0999\u09CD\u0995 \u0995\u09B0\u09A4\u09C7 Settings-\u098F Supabase \u09AF\u09CB\u0997 \u0995\u09B0\u09C1\u09A8\u0964");
      }
    }
    try {
      await refreshAccounts();
      await refreshProjects();
    } catch (e) {
      showNotice(`\u09A1\u09C7\u099F\u09BE \u09B2\u09CB\u09A1 \u09B9\u09AF\u09BC\u09A8\u09BF: ${e.message} \u2014 Supabase \u09B9\u09B2\u09C7 Settings-\u098F \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964`);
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
        language: $("#np-language").value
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
  function wireHiggsfieldUx() {
    const heroPrompt = $("#hero-prompt");
    const heroBtn = $("#hero-create-btn");
    if (heroBtn && heroPrompt) {
      heroBtn.addEventListener("click", async () => {
        const text = heroPrompt.value.trim();
        if (!text) {
          heroPrompt.focus();
          return;
        }
        const title = text.split(/[.\n]/)[0].slice(0, 60).trim() || "Untitled Project";
        const p = await store.addProject({
          title,
          style: text,
          aspect_ratio: "2.39:1",
          language: "English"
        });
        heroPrompt.value = "";
        await refreshProjects();
        openProject(p.id);
      });
      heroPrompt.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) heroBtn.click();
      });
    }
    $$(".preset-chip").forEach(
      (chip) => chip.addEventListener("click", () => {
        if (!heroPrompt) return;
        heroPrompt.value = heroPrompt.value ? `${heroPrompt.value.replace(/[\s.]+$/, "")}. ${chip.dataset.preset}` : chip.dataset.preset;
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
        if (heroPrompt) {
          heroPrompt.scrollIntoView({ behavior: "smooth", block: "center" });
          heroPrompt.focus();
        }
      });
    }
  }
  document.addEventListener("DOMContentLoaded", boot);
  async function openProject(id) {
    currentProject = projects.find((p) => p.id === id) || null;
    if (!currentProject) return;
    currentShot = null;
    $("#project-list-wrap").hidden = true;
    $("#project-detail").hidden = false;
    $("#shot-editor").hidden = true;
    $("#pd-title").textContent = currentProject.title;
    $("#pd-meta").textContent = `${currentProject.style || ""} \u2022 ${currentProject.aspect_ratio || ""} \u2022 ${currentProject.language || ""}`;
    await renderScenes();
    renderLibrary();
  }
  async function renderScenes() {
    const wrap = $("#scene-list");
    const scenes = await store.listScenes(currentProject.id);
    const shots = await store.listShots(currentProject.id);
    if (!scenes.length) {
      wrap.innerHTML = `<p class="hint">\u098F\u0996\u09A8\u09CB \u0995\u09CB\u09A8\u09CB \u09B8\u09BF\u09A8 \u09A8\u09C7\u0987 \u2014 \u201C+ \u09B8\u09BF\u09A8 \u09AF\u09CB\u0997 \u0995\u09B0\u09C1\u09A8\u201D \u099A\u09BE\u09AA\u09C1\u09A8, \u09AC\u09BE \u0989\u09AA\u09B0\u09C7 \u0997\u09B2\u09CD\u09AA \u09AA\u09C7\u09B8\u09CD\u099F \u0995\u09B0\u09C1\u09A8\u0964</p>`;
      return;
    }
    wrap.innerHTML = scenes.map((sc) => {
      const scShots = shots.filter((s) => s.scene_id === sc.id);
      const rows = scShots.map(
        (s) => `<div class="shot-row ${currentShot && currentShot.id === s.id ? "selected" : ""}" data-shot="${esc(s.id)}">
            <span class="serial">${esc(s.serial)}</span>
            <strong>${esc(s.title)}</strong>
            <span class="hint">${s.duration_sec || 5}s</span>
            <span class="status ${esc(s.status || "todo")}">${esc(s.status || "todo")}</span>
            <span class="hint">${esc((s.action || "").slice(0, 60))}</span>
          </div>`
      ).join("");
      return `<div class="scene-block">
        <div class="scene-head">
          <strong>${esc(sc.title)}</strong>
          <span class="row">
            <button class="btn small" data-add-shot="${esc(sc.id)}">+ \u09B6\u099F</button>
            <button class="btn small danger" data-del-scene="${esc(sc.id)}">\u09B8\u09BF\u09A8 \u09AE\u09C1\u099B\u09C1\u09A8</button>
          </span>
        </div>
        ${rows || `<p class="hint">\u098F\u0987 \u09B8\u09BF\u09A8\u09C7 \u098F\u0996\u09A8\u09CB \u09B6\u099F \u09A8\u09C7\u0987\u0964</p>`}
      </div>`;
    }).join("");
    wrap.querySelectorAll("[data-shot]").forEach(
      (el) => el.addEventListener("click", () => openShot(el.dataset.shot))
    );
    wrap.querySelectorAll("[data-add-shot]").forEach(
      (b) => b.addEventListener("click", async () => {
        const shot = await store.addShot(currentProject.id, b.dataset.addShot, { title: "New shot" });
        shot.main_prompt = buildMainPrompt(shot);
        await store.updateShot(shot.id, { main_prompt: shot.main_prompt });
        await renderScenes();
        openShot(shot.id);
      })
    );
    wrap.querySelectorAll("[data-del-scene]").forEach(
      (b) => b.addEventListener("click", async () => {
        if (!confirm("\u098F\u0987 \u09B8\u09BF\u09A8 \u0986\u09B0 \u098F\u09B0 \u09B8\u09AC \u09B6\u099F \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09AC\u09C7\u09A8?")) return;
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
    $("#se-heading").textContent = `${currentShot.serial} \u2014 \u09B6\u099F \u098F\u09A1\u09BF\u099F`;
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
    const kfs = currentShot.keyframes && currentShot.keyframes.length === 4 ? currentShot.keyframes : [{ note: "", image_url: "" }, { note: "", image_url: "" }, { note: "", image_url: "" }, { note: "", image_url: "" }];
    grid.innerHTML = KEYFRAMES.map((label, i) => {
      const kf = kfs[i] || { note: "", image_url: "" };
      const img = kf.image_url ? `<img src="${esc(kf.image_url)}" alt="${label} frame">` : `<div class="kf-empty">\u0995\u09CB\u09A8\u09CB \u099B\u09AC\u09BF \u09A8\u09C7\u0987</div>`;
      return `<div class="kf-slot">
      <strong>${label}</strong>
      ${img}
      <input data-kf-note="${i}" placeholder="\u09A8\u09CB\u099F (\u098F\u0987 \u09AB\u09CD\u09B0\u09C7\u09AE\u09C7 \u0995\u09C0 \u09A6\u09C7\u0996\u09BE \u09AF\u09BE\u09AC\u09C7)" value="${esc(kf.note || "")}">
      <div class="row">
        <button class="btn small" data-kf-upload="${i}">\u099B\u09AC\u09BF \u0986\u09AA\u09B2\u09CB\u09A1</button>
        <button class="btn small" data-kf-sketch="${i}">\u270F\uFE0F \u09B8\u09CD\u0995\u09C7\u099A \u09AC\u09BE\u09A8\u09BE\u09A8</button>
      </div>
    </div>`;
    }).join("");
    grid.querySelectorAll("[data-kf-upload]").forEach(
      (b) => b.addEventListener("click", () => {
        kfUploadTarget = { shotId: currentShot.id, slot: Number(b.dataset.kfUpload) };
        $("#hidden-file-input").click();
      })
    );
    grid.querySelectorAll("[data-kf-sketch]").forEach(
      (b) => b.addEventListener("click", async () => {
        const slot = Number(b.dataset.kfSketch);
        const canvas = document.createElement("canvas");
        canvas.width = 640;
        canvas.height = 360;
        drawSketch(canvas, sketchPlan(currentShot), `${currentShot.serial} \u2014 ${KEYFRAMES[slot]}`);
        const url = canvas.toDataURL("image/png");
        const kfs2 = currentShot.keyframes.slice();
        kfs2[slot] = { ...kfs2[slot], image_url: url };
        currentShot = await store.updateShot(currentShot.id, { keyframes: kfs2 });
        renderKeyframes();
      })
    );
  }
  function collectShotForm() {
    const kfs = (currentShot.keyframes || []).map((kf, i) => ({
      note: (document.querySelector(`[data-kf-note="${i}"]`) || {}).value || kf.note || "",
      image_url: kf.image_url || ""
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
      keyframes: kfs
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
      $("#se-save-btn").textContent = "\u2713 \u09B8\u09C7\u09AD \u0995\u09B0\u09BE \u0986\u099B\u09C7";
      setTimeout(() => $("#se-save-btn").textContent = "\u{1F4BE} \u09B8\u09C7\u09AD \u0995\u09B0\u09C1\u09A8", 1500);
    });
    $("#se-delete-btn").addEventListener("click", async () => {
      if (!currentShot) return;
      if (!confirm(`\u09B6\u099F ${currentShot.serial} \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09AC\u09C7\u09A8? \u09B8\u09BF\u09B0\u09BF\u09AF\u09BC\u09BE\u09B2 \u09A8\u09AE\u09CD\u09AC\u09B0\u099F\u09BE \u0986\u09B0 \u09AC\u09CD\u09AF\u09AC\u09B9\u09BE\u09B0 \u09B9\u09AC\u09C7 \u09A8\u09BE\u0964`)) return;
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
        location: chars.filter((c) => c.kind === "location").map((c) => c.name).join(", ")
      };
      $("#video-prompt-text").textContent = buildVideoPrompt(shot);
      $("#video-prompt-out").hidden = false;
    });
    $("#copy-prompt-btn").addEventListener("click", async () => {
      await navigator.clipboard.writeText($("#video-prompt-text").textContent);
      $("#copy-prompt-btn").textContent = "\u2713 \u0995\u09AA\u09BF \u09B9\u09AF\u09BC\u09C7\u099B\u09C7";
      setTimeout(() => $("#copy-prompt-btn").textContent = "\u0995\u09AA\u09BF \u0995\u09B0\u09C1\u09A8", 1500);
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
        alert(`\u099B\u09AC\u09BF \u0986\u09AA\u09B2\u09CB\u09A1 \u09B9\u09AF\u09BC\u09A8\u09BF: ${e.message}`);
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
        history: await store.listHistory(currentProject.id)
      });
      download(`${currentProject.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-production-pack.md`, md, "text/markdown");
      await store.logEvent(currentProject.id, "Production pack exported", `${shots.length} shots`);
    });
    $("#delete-project-btn").addEventListener("click", async () => {
      if (!currentProject) return;
      if (!confirm(`\u201C${currentProject.title}\u201D \u09AA\u09CD\u09B0\u099C\u09C7\u0995\u09CD\u099F \u0986\u09B0 \u098F\u09B0 \u09B8\u09AC \u09B8\u09BF\u09A8/\u09B6\u099F \u09AE\u09C1\u099B\u09C7 \u09AB\u09C7\u09B2\u09AC\u09C7\u09A8?`)) return;
      await store.deleteProject(currentProject.id);
      currentProject = null;
      $("#project-detail").hidden = true;
      $("#project-list-wrap").hidden = false;
      await refreshProjects();
    });
    $("#story-parse-btn").addEventListener("click", () => {
      const text = $("#story-input").value.trim();
      if (!text) return;
      parsedStory = parseStory(text);
      const totalShots = parsedStory.scenes.reduce((n, s) => n + s.shots.length, 0);
      $("#story-preview").innerHTML = `<strong>${parsedStory.scenes.length}\u099F\u09BF \u09B8\u09BF\u09A8, ${totalShots}\u099F\u09BF \u09B6\u099F \u09B9\u09AC\u09C7:</strong>
` + parsedStory.scenes.map((s) => `\u2022 ${esc(s.title)} \u2014 ${s.shots.length} \u09B6\u099F`).join("\n");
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
      wrap.innerHTML = `<p class="hint">\u09B2\u09BE\u0987\u09AC\u09CD\u09B0\u09C7\u09B0\u09BF \u0996\u09BE\u09B2\u09BF \u2014 \u0995\u09CD\u09AF\u09BE\u09B0\u09C7\u0995\u09CD\u099F\u09BE\u09B0 \u09AC\u09BE \u09B2\u09CB\u0995\u09C7\u09B6\u09A8 \u09AF\u09CB\u0997 \u0995\u09B0\u09C1\u09A8\u0964</p>`;
      return;
    }
    wrap.innerHTML = items.map(
      (c) => `<div class="card asset-card">
        <h3>${esc(c.name)} <span class="pill">${esc(c.kind)}</span></h3>
        <p>${esc(c.lock_text || "")}</p>
        <button class="btn small danger" data-del-asset="${esc(c.id)}">\u09AE\u09C1\u099B\u09C1\u09A8</button>
      </div>`
    ).join("");
    wrap.querySelectorAll("[data-del-asset]").forEach(
      (b) => b.addEventListener("click", async () => {
        await store.deleteCharacter(b.dataset.delAsset);
        renderLibrary();
      })
    );
  }
  async function renderHistory() {
    const wrap = $("#history-list");
    const items = await store.listHistory(null);
    if (!items.length) {
      wrap.innerHTML = `<p class="hint">\u098F\u0996\u09A8\u09CB \u0995\u09CB\u09A8\u09CB \u09B9\u09BF\u09B8\u09CD\u099F\u09CB\u09B0\u09BF \u09A8\u09C7\u0987\u0964</p>`;
      return;
    }
    wrap.innerHTML = items.map(
      (h) => `<div class="history-item"><time>${esc(formatDateTime(h.created_at))}</time><strong>${esc(h.event)}</strong>${h.detail ? ` \u2014 ${esc(h.detail)}` : ""}</div>`
    ).join("");
  }
  function renderSettings() {
    const cfg = getEffectiveConfig();
    $("#settings-mode-text").textContent = store.mode === "supabase" ? `\u09AE\u09CB\u09A1: Supabase (synced) \u2014 ${cfg.supabaseUrl}` : "\u09AE\u09CB\u09A1: Local \u2014 \u09A1\u09C7\u099F\u09BE \u09B6\u09C1\u09A7\u09C1 \u098F\u0987 \u09AC\u09CD\u09B0\u09BE\u0989\u099C\u09BE\u09B0\u09C7\u0987\u0964";
    $("#set-sb-url").value = cfg.supabaseUrl || "";
    $("#set-sb-key").value = cfg.supabaseAnonKey || "";
    $("#auth-card").hidden = store.mode !== "supabase";
    if (store.mode === "supabase" && store.getUser) {
      store.getUser().then((u) => {
        $("#auth-status").textContent = u ? `\u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09BE \u0986\u099B\u09C7: ${u.email || u.id}` : "\u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09BE \u09A8\u09C7\u0987\u0964";
      }).catch(() => {
      });
    }
  }
  function wireSettings() {
    $("#save-settings-btn").addEventListener("click", () => {
      const url = $("#set-sb-url").value.trim();
      const key = $("#set-sb-key").value.trim();
      const s = getSettings();
      if (url && key) {
        saveSettings({ ...s, supabaseUrl: url, supabaseAnonKey: key, mode: "supabase" });
        alert("\u09B8\u09C7\u09AD \u09B9\u09AF\u09BC\u09C7\u099B\u09C7 \u2014 \u09AA\u09C7\u099C \u09B0\u09BF\u09B2\u09CB\u09A1 \u0995\u09B0\u09B2\u09C7 Supabase \u099A\u09BE\u09B2\u09C1 \u09B9\u09AC\u09C7\u0964");
        location.reload();
      } else {
        alert("URL \u0986\u09B0 key \u09A6\u09C1\u099F\u09CB\u0987 \u09A6\u09BF\u09A8\u0964");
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
      if (!email || !password) return alert("\u0987\u09AE\u09C7\u0987\u09B2 \u0986\u09B0 \u09AA\u09BE\u09B8\u0993\u09AF\u09BC\u09BE\u09B0\u09CD\u09A1 \u09A6\u09BF\u09A8\u0964");
      try {
        await store.signUp(email, password);
        alert("\u0985\u09CD\u09AF\u09BE\u0995\u09BE\u0989\u09A8\u09CD\u099F \u09A4\u09C8\u09B0\u09BF \u09B9\u09AF\u09BC\u09C7\u099B\u09C7 \u2014 \u098F\u0996\u09A8 \u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u0995\u09B0\u09C1\u09A8\u0964");
      } catch (e) {
        alert(`\u09B9\u09AF\u09BC\u09A8\u09BF: ${e.message}`);
      }
    });
    $("#signin-btn").addEventListener("click", async () => {
      const email = $("#auth-email").value.trim();
      const password = $("#auth-password").value;
      if (!email || !password) return alert("\u0987\u09AE\u09C7\u0987\u09B2 \u0986\u09B0 \u09AA\u09BE\u09B8\u0993\u09AF\u09BC\u09BE\u09B0\u09CD\u09A1 \u09A6\u09BF\u09A8\u0964");
      try {
        await store.signIn(email, password);
        location.reload();
      } catch (e) {
        alert(`\u09B8\u09BE\u0987\u09A8 \u0987\u09A8 \u09B9\u09AF\u09BC\u09A8\u09BF: ${e.message}`);
      }
    });
    $("#signout-btn").addEventListener("click", async () => {
      await store.signOut();
      location.reload();
    });
    $("#backup-btn").addEventListener("click", async () => {
      const data = {
        exported_at: (/* @__PURE__ */ new Date()).toISOString(),
        accounts: await store.listAccounts(),
        projects: await store.listProjects(),
        history: await store.listHistory(null)
      };
      for (const p of data.projects) {
        p.scenes = await store.listScenes(p.id);
        p.shots = await store.listShots(p.id);
        p.characters = await store.listCharacters(p.id);
      }
      download(`lead-loder-backup-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2), "application/json");
    });
  }
})();
