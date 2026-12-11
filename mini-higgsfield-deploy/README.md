# Lead Loder — Deployable App

A Higgsfield-like video production studio as a no-install web app.
Domain: **leadloder.com** (registered at Hostinger, Active, expires 2027-05-30).

> **Video generation is NOT inside this app.** The app does everything
> around the video: AI accounts, separate projects, scenes, shots with
> serials, 4 keyframes per shot, prompt builder, character/location locks,
> story import, full history, production-pack export. The video itself is
> made in your AI app (Muse / Seedance / Higgsfield) using the prompts and
> frames this app prepares. There is no API that lets any tool generate
> video inside this app.

## Stack — all free, no card

| Piece | Service | Free tier | Why this one |
|---|---|---|---|
| Frontend hosting | **Vercel — Hobby** | $0, no card. 100 GB bandwidth/mo, automatic HTTPS | Serves a static site, one-click deploy from GitHub, custom-domain + free SSL certificate in the dashboard |
| Database + login + file storage | **Supabase — Free** | $0, no card. 500 MB Postgres, 1 GB file storage, 50,000 login users/mo, 2 active projects | The only free tier that bundles Postgres + login + file storage together, with row-level security so each login sees only its own data |
| Code hosting | **GitHub — Free** | $0, unlimited public repos | Vercel deploys straight from a GitHub repo; the code can also be uploaded through the GitHub website, no git needed |

Why not Hostinger hosting: the Hostinger account has no hosting plan
attached to the domain — only a Premium free trial that covers the AI
Builder and cannot host a custom HTML site. So the site lives on Vercel
(free) and the domain just points at it.

### Free-tier limits to know about

- **Supabase pauses after 1 week of no use.** If the app suddenly cannot
  load data, open the Supabase dashboard and press **Resume** (free, one
  click). Using the app at least once a week prevents the pause.
- **Supabase built-in email only delivers to team members** (~2 emails/hour).
  That is why the setup below turns OFF "Confirm email" — sign-up then
  works immediately with no email.
- **One shared login for the app.** The app is used by two people (the
  owner and his brother in the USA). Both sign in with the **same email +
  password** — that is how you both see the same projects. Row-level
  security gives each login its own data, so a second login would show an
  empty app. (This is different from the AI accounts inside the app, which
  are just names — no passwords are ever stored there.)
- **Local mode fallback.** With no Supabase configured, the app still
  works, but data stays in that one browser only. Use the Settings screen
  to connect Supabase, and the Backup button to download all data as JSON.

## What the app does

- **AI accounts** — add accounts (Muse / Higgsfield / Seedance / Other) by
  name only, one active at a time. Switching the active account only
  changes the account row; projects, shots and history are never touched.
- **Projects** — fully separate. New project = separate project. Each has
  its own scenes, shots, library and history.
- **Scenes & shots** — shots get automatic serials (SH01, SH02, …) from a
  per-project counter that only goes up; deleting a shot never reuses its
  serial.
- **Shot editor** — title, duration, camera, action, dialogue, status,
  main prompt, correction prompt, and 4 keyframes
  (START / MIDDLE 1 / MIDDLE 2 / END). Each keyframe takes an uploaded
  image or a generated pencil-style storyboard sketch (schematic, drawn
  from the shot data — real AI frames are uploaded from the Muse app).
- **Video prompt builder** — fixed format: duration first, all four
  keyframes in order with timestamps, one continuous motion, no-morphing
  lock, screen geography + timeline + camera, realism tag + anti-AI
  negative. Copy button included.
- **Library** — character and location locks (name + lock text that never
  changes) per project.
- **Story import** — paste a story/script; “Scene” / “দৃশ্য” lines become
  scenes, paragraphs become shots, then import into the project.
- **History** — every event is logged (project/shot/account/export) and
  shown in the History tab.
- **Export** — the whole project downloads as one markdown production
  pack (characters, locations, scenes, shots, prompts, history).

## Files

```
mini-higgsfield-deploy/      ← folder on disk (the product name is Lead Loder)
├── README.md                 ← this file (deploy + DNS + signups)
├── vercel.json               ← static-site config: / → landing, /app → studio
├── .env.example              ← Supabase values (also settable in Settings)
├── package.json              ← scripts: build / serve / test / smoke
├── public/                   ← the website (what Vercel serves)
│   ├── index.html            ← product landing page (/) — "Open the Studio" → /app
│   ├── app/
│   │   └── index.html        ← studio app shell (/app — loads ../js/config.js + ../js/bundle.js)
│   ├── css/style.css
│   └── js/
│       ├── config.js         ← optional fixed Supabase URL + key
│       ├── bundle.js         ← built file (generated by `npm run build`)
│       ├── app.js            ← UI (source — edit this, then rebuild)
│       ├── store.js          ← data layer: Local + Supabase adapters
│       ├── prompt.js         ← video-prompt builder (pure)
│       ├── story.js          ← story parser (pure)
│       ├── sketch.js         ← storyboard sketch (pure plan + canvas draw)
│       └── export.js         ← markdown production pack (pure)
├── supabase/
│   ├── schema.sql            ← tables + row-level security (run first)
│   └── storage.sql           ← "frames" bucket + policies (run second)
└── tests/
    ├── unit.test.mjs         ← pure-function tests (`npm test`)
    └── smoke.mjs             ← headless browser test (`npm run smoke`)
```

`bundle.js` is generated from `app.js` by esbuild (`npm run build`).
Edit the source files under `public/js/`, then run `npm run build`
before deploying. The deployed site only needs `public/`.

## Site structure — / vs /app

- **`/` — product landing page.** Hero with the Lead Loder name and
  one-line pitch, the feature list, and a clear **"Open the Studio"**
  button that goes to `/app`. Nothing on this page reads or writes data.
- **`/app` — the studio itself.** Projects, AI accounts, library,
  history, settings — everything the app does lives here.
- The domain attaches only in Vercel + DNS. No domain is hardcoded
  anywhere in the code, so the same build works on the Vercel address
  (`lead-loder.vercel.app`) and on `leadloder.com`.

## Deploy — exact steps

Do these in order. Nothing here costs money and no step needs a card.
The owner's brother in the USA can do steps 1–3; step 4 (DNS) is in the
Hostinger account that already holds the domain.

### Step 1 — Put the code on GitHub (free)

1. Open https://github.com/signup and create a free account (if there is
   not one already). No card is asked for.
2. After signing in, click **+** (top right) → **New repository**.
3. Repository name: `lead-loder`. Visibility: **Public**.
   Click **Create repository**.
4. On the new repo page, click **uploading an existing file**.
5. Drag in the whole `mini-higgsfield-deploy` folder contents
   (`public/`, `supabase/`, `vercel.json`, `README.md`, `package.json`).
   Do NOT upload `node_modules/` or `.smoke-downloads/`.
6. Click **Commit changes**.

### Step 2 — Host it on Vercel (free Hobby)

1. Open https://vercel.com/signup and click **Continue with GitHub**.
   Approve the GitHub connection. No card is asked for.
2. Click **Add New… → Project**, then **Import** next to the
   `lead-loder` repository.
3. Leave every build setting as Vercel suggests (it detects a static
   site) and click **Deploy**. Wait until it says the deployment is ready.
4. Vercel gives the site a free address like
   `lead-loder.vercel.app`. Open it and check the app loads.

### Step 3 — Attach the domain in Vercel

1. In the Vercel project, go to **Settings → Domains**.
2. Type `leadloder.com` and click **Add**. Then add `www.leadloder.com`
   the same way.
3. Vercel will show the DNS records it wants and mark both domains
   **Invalid Configuration** until DNS is changed. **Copy the exact
   values Vercel shows — Vercel's dashboard is the source of truth.**
   (For years the standard values have been A `76.76.21.21` for the apex
   and CNAME `cname.vercel-dns.com` for `www`; use the dashboard values
   if they differ.)
4. Set `leadloder.com` (apex, without www) as the primary domain; `www`
   will redirect to it.

### Step 4 — Point the domain at Vercel (Hostinger DNS)

> ⏳ **NOT FINAL YET.** The exact change list for leadloder.com is
> waiting on a check of its current DNS/hosting state in Hostinger.
> Do NOT change any DNS record until that list is confirmed.
> The rules below are fixed and will apply to the final list:

- **Change only two records:** the **A record for `@`** (apex) and the
  **CNAME record for `www`**. Point them at the values Vercel showed in
  Step 3 (apex A → Vercel IP, `www` CNAME → Vercel hostname).
- **Do NOT change the nameservers.** Keep the domain on its current
  nameservers.
- **Do NOT touch any mail record:** MX, SPF (TXT), DKIM (TXT/CNAME) and
  DMARC records stay exactly as they are, or email on the domain breaks.
- After saving, DNS takes minutes to a few hours to spread worldwide
  (usually under 1 hour). Vercel then issues the free HTTPS certificate
  automatically and both domains will show **Valid Configuration**.

### Step 5 — Set up Supabase (free) for synced data

1. Open https://supabase.com and click **Start your project**. Sign up
   with GitHub or email (free, no card).
2. Click **New project**. Name: `lead-loder`. Set a database
   password (write it down — it is only for the database, not the app).
   Region: pick **Singapore** (closest to Bangladesh) or **US East**
   (closest to the brother). Click **Create new project** and wait ~2 min.
3. In the Supabase dashboard, open **SQL Editor → New query**. Paste the
   whole contents of `supabase/schema.sql` and click **Run**. Then open a
   new query, paste `supabase/storage.sql` and click **Run**.
4. Go to **Authentication → Providers → Email** and turn **OFF**
   "Confirm email". (Free-plan email only delivers to team members; with
   confirmation off, sign-up works immediately.)
5. Go to **Settings → API**. Copy the **Project URL** and the **anon /
   public key**.
6. Open the app (leadloder.com/app), go to **Settings**, paste the URL and
   the anon key, click **Save**. The page reloads in Supabase mode.
7. In **Settings → Sign in**, enter ONE email + password and click
   **অ্যাকাউন্ট বানান (প্রথমবার)**, then **সাইন ইন**. **Both users sign
   in with this same email + password** — that is how you share the same
   projects (see the note in "Free-tier limits" above).
8. Repeat step 6–7 once on each device (PC, laptop, phone, brother's PC):
   paste the same URL + key in Settings, then sign in with the same
   email + password.

### Step 6 — Use it

- Create an AI account (Muse / Higgsfield / Seedance) by name, activate
  it. When its credits run out, add/activate another account — projects,
  serials and history stay exactly as they were.
- Create a project, add scenes and shots (or paste a story to split it),
  attach frames to the 4 keyframes, build the video prompt, copy it into
  your AI app to make the video.
- Download the production pack (.md) and a JSON backup (Settings)
  regularly — once a week is enough.

## Verification (done locally, 2026-12-12)

No accounts were created and no money was spent; the Supabase path is
code-complete but not tested live (testing it needs a Supabase account,
which must be created by the user/brother per the steps above).

- **Unit tests: 7/7 pass** — `npm test`
  - keyframe timestamps (6s → 0/2/4/6s), fixed video-prompt format
    (duration first, 4 timestamped keyframes, no-morphing lock, realism +
    anti-AI negative), story parser (headings → scenes, paragraphs →
    shots), deterministic sketch plan, production-pack contents.
- **Headless browser smoke test: 23/23 pass** — `npm run build && npm run smoke`
  (Chromium, local mode, file:// load — the sandboxed test browser has no
  loopback network, so the app was loaded from disk, exactly as deployed
  files will be served). Covered: landing page loads (hero shows Lead
  Loder), landing CTA links to /app, landing lists 6 features, app loads
  at /app, local-mode badge, create AI account, switch account, create
  project, add scene, shots SH01 + SH02, shot save, video-prompt build
  (duration first, 4 timestamped frames, no-morphing lock), storyboard
  sketch generation, story parse + import (2 more shots → 4 total),
  project intact after account switch (4 shots), production-pack export
  (contents verified: project title, SH01, "Frame 1 — START"), history
  records events, project persists after reload, zero page/console errors.
  - One sandbox-only note: the real file download did not land in the
    sandboxed browser's download folder (the sandbox restricts its
    filesystem). The export itself was verified by capturing the Blob the
    app hands to the browser and reading its contents. On a real browser
    the same code triggers a normal file download.
- **Build: passes** — `npm run build` (esbuild, 58.6 kB bundle, ~30 ms).
  All JS files pass `node --check`.
- **Not verified live:** Supabase adapter against a real project (needs
  the account), Vercel deployment, DNS propagation, HTTPS certificate.
  Those run after Steps 2–5 above.

## Signups needed (all free, no card)

| # | Service | For | Free tier | Who creates it |
|---|---|---|---|---|
| 1 | GitHub | holds the code so Vercel can deploy it | Free (public repos) | owner or brother |
| 2 | Vercel | hosts the site + custom domain + HTTPS | Hobby ($0, no card) | owner or brother (sign in with GitHub) |
| 3 | Supabase | database + login + frame storage (sync) | Free ($0, no card) | owner or brother |
| 4 | Hostinger | DNS change only (domain already owned) | already owned | owner (account already exists) |

No other account is needed. No payment method is asked for by any of
these free tiers.

## If something goes wrong

- **App shows "Local mode"** — Supabase URL/key are not set. Settings →
  paste them → Save → reload.
- **App loads but no data after sign-in** — you signed in with a
  different email than the one used before. Sign out and sign in with
  the shared email + password.
- **App suddenly cannot load data** — the free Supabase project paused
  after 1 week of no use. Supabase dashboard → Resume (free).
- **Domain shows the old parked page** — DNS has not spread yet (up to
  24h, usually < 1h), or the A/CNAME values are wrong. Check Vercel
  Settings → Domains — it tells you exactly what it expects.
- **"Invalid Configuration" in Vercel** — copy the exact DNS values from
  that same screen; do not guess them.
- **Video step** — if your AI app cannot generate video, that is the AI
  service's own restriction (region/account), not this app. The app still
  keeps every prompt, frame and shot ready for whenever the service
  works (e.g. from the brother's US account).
