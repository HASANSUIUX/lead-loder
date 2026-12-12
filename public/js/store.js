// Lead Loder — data layer.
// Two adapters with the same interface:
//   LocalAdapter    — localStorage only (dev / offline fallback, one browser)
//   SupabaseAdapter — Supabase Postgres + Auth + Storage (synced across devices)
// The app picks Supabase whenever a URL + anon key are configured
// (config.js or Settings), otherwise it runs locally and says so in the UI.
//
// Same rules in both adapters (this is what makes an AI-account switch safe):
//   - One AI account is active at a time; switching it only changes the
//     account row. Projects, scenes, shots and history are never touched.
//   - Projects are fully separate: every scene/shot/character/history row
//     belongs to exactly one project.
//   - Shot serials (SH01, SH02, ...) come from a per-project counter that
//     only goes up; deleting a shot never reuses its serial.

const LOCAL_KEY = "mh_local_v1";
const SETTINGS_KEY = "mh_settings_v1";

// App location is fixed to USA (user-set 2026-12-12): wherever in the
// world the app is opened, it shows the United States location.
// US Mode is ON by default: en-US locale, America/New_York timezone, USD.
export const DEFAULT_LOCATION = "United States";
export const US_MODE = {
  enabled: true,
  location: "United States",
  locale: "en-US",
  timeZone: "America/New_York",
  currency: "USD",
};

export function getDefaultLocation() {
  return DEFAULT_LOCATION;
}

export function formatDateTime(iso) {
  try {
    return new Date(iso).toLocaleString(US_MODE.locale, { timeZone: US_MODE.timeZone });
  } catch {
    return new Date(iso).toLocaleString();
  }
}

export function getSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveSettings(s) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(s || {}));
}

export function getEffectiveConfig() {
  const s = getSettings();
  const w = (typeof window !== "undefined" && window.LL_CONFIG) || {};
  return {
    supabaseUrl: s.supabaseUrl || w.supabaseUrl || "",
    supabaseAnonKey: s.supabaseAnonKey || w.supabaseAnonKey || "",
    mode: s.mode || (s.supabaseUrl || w.supabaseUrl ? "supabase" : "local"),
  };
}

function uid() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return "id-" + Date.now() + "-" + Math.floor(Math.random() * 1e9);
}

function nowIso() {
  return new Date().toISOString();
}

function emptyKeyframes() {
  return [
    { note: "", image_url: "" },
    { note: "", image_url: "" },
    { note: "", image_url: "" },
    { note: "", image_url: "" },
  ];
}

// ---------------------------------------------------------------------------
// Local adapter (localStorage)
// ---------------------------------------------------------------------------
export class LocalAdapter {
  constructor() {
    this.mode = "local";
  }

  _load() {
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // corrupted storage -> start fresh
    }
    return {
      accounts: [],
      projects: [],
      scenes: [],
      shots: [],
      characters: [],
      history: [],
      nextSerial: {},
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
      created_at: nowIso(),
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
  async signOut() {}

  // -- AI accounts --
  async listAccounts() {
    return this._load().accounts.slice().sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  }

  async addAccount({ service, name, note }) {
    const db = this._load();
    const acc = {
      id: uid(),
      service,
      name,
      note: note || "",
      is_active: db.accounts.length === 0,
      created_at: nowIso(),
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
      await this._log(db, null, "AI account switched", `${found.name} (${found.service}) — projects untouched`);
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
    return this._load().projects.slice().sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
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
      updated_at: nowIso(),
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
    return this._load()
      .scenes.filter((s) => s.project_id === projectId)
      .sort((a, b) => a.number - b.number);
  }

  async addScene(projectId, { title }) {
    const db = this._load();
    const existing = db.scenes.filter((s) => s.project_id === projectId);
    const scene = {
      id: uid(),
      project_id: projectId,
      number: existing.length + 1,
      title: title || `Scene ${existing.length + 1}`,
      created_at: nowIso(),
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
    return this._load()
      .shots.filter((s) => s.project_id === projectId)
      .sort((a, b) => (a.serial < b.serial ? -1 : 1));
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
      updated_at: nowIso(),
    };
    db.shots.push(shot);
    await this._log(db, projectId, "Shot added", `${serial} — ${shot.title}`);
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
    if (shot) await this._log(db, shot.project_id, "Shot deleted", `${shot.serial} — ${shot.title}`);
    this._save(db);
  }

  // -- characters / locations --
  async listCharacters(projectId) {
    return this._load()
      .characters.filter((c) => c.project_id === projectId)
      .sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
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
      created_at: nowIso(),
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
}

// ---------------------------------------------------------------------------
// Supabase adapter
// ---------------------------------------------------------------------------
const SUPABASE_CDN = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";

export class SupabaseAdapter {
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
    if (!this.user) throw new Error("Sign in first (Settings → Sign in).");
  }

  _row(table) {
    return { table };
  }

  async _log(projectId, event, detail) {
    const sb = await this._client();
    const { data, error } = await sb
      .from("history")
      .insert({ project_id: projectId || null, event, detail: detail || "" })
      .select()
      .single();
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
    const { data, error } = await sb
      .from("ai_accounts")
      .insert({ service, name, note: note || "", is_active: existing.length === 0 })
      .select()
      .single();
    if (error) throw error;
    await this._log(null, "AI account added", `${name} (${service})`);
    return data;
  }

  async setActiveAccount(id) {
    const sb = await this._client();
    this._needUser();
    // Switching accounts touches ONLY account rows — never projects.
    const { error: e1 } = await sb.from("ai_accounts").update({ is_active: false }).neq("id", id);
    if (e1) throw e1;
    const { data, error: e2 } = await sb
      .from("ai_accounts")
      .update({ is_active: true })
      .eq("id", id)
      .select()
      .single();
    if (e2) throw e2;
    await this._log(null, "AI account switched", `${data.name} (${data.service}) — projects untouched`);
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
    const { data, error } = await sb
      .from("projects")
      .insert({ title, description: description || "", style: style || "", aspect_ratio: aspect_ratio || "2.39:1", language: language || "English" })
      .select()
      .single();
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
    const { data, error } = await sb
      .from("scenes")
      .insert({ project_id: projectId, number: existing.length + 1, title: title || `Scene ${existing.length + 1}` })
      .select()
      .single();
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
    // Per-project serial counter: read, assign, increment. Never reused.
    const { data: proj, error: pe } = await sb.from("projects").select("next_serial").eq("id", projectId).single();
    if (pe) throw pe;
    const n = proj.next_serial || 1;
    const serial = "SH" + String(n).padStart(2, "0");
    const { data: shot, error } = await sb
      .from("shots")
      .insert({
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
          { note: "", image_url: "" },
        ],
      })
      .select()
      .single();
    if (error) throw error;
    await sb.from("projects").update({ next_serial: n + 1 }).eq("id", projectId);
    await this._log(projectId, "Shot added", `${serial} — ${shot.title}`);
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
    if (data) await this._log(data.project_id, "Shot deleted", `${data.serial} — ${data.title}`);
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
    const { data, error } = await sb
      .from("characters")
      .insert({ project_id: projectId, name, kind: kind || "character", lock_text: lock_text || "" })
      .select()
      .single();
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
}

// ---------------------------------------------------------------------------
// Factory: pick the adapter from the effective config.
// ---------------------------------------------------------------------------
export async function createStore() {
  const cfg = getEffectiveConfig();
  if (cfg.mode === "supabase" && cfg.supabaseUrl && cfg.supabaseAnonKey) {
    const store = new SupabaseAdapter(cfg.supabaseUrl, cfg.supabaseAnonKey);
    await store.getUser().catch(() => null);
    return store;
  }
  return new LocalAdapter();
}
