# bambuddy_to_manyfold

Sync 3D models from a [Bambuddy](https://github.com/) instance to [Manyfold](https://manyfold.app).

It syncs both:

- **Print archives** — completed prints from the Bambuddy archive.
- **File manager library** — every file in the Bambuddy file manager, recreating
  the folder hierarchy as nested **Manyfold collections**.

Each model is uploaded to Manyfold via its resumable (Tus) upload endpoint and
turned into a model. A local state file tracks what's already been synced so
re-runs only upload new items.

---

## Tested with

- **Bambuddy** v0.2.4.8
- **Manyfold** v0.142.0 (`dbd95979`)

Other versions may work but aren't verified — the script depends on Manyfold's
v0 API (model/file Tus uploads, collections, creators) and Bambuddy's MakerWorld
+ library endpoints, which can change between releases.

---

## Requirements

**Python 3.10 or newer** is required (the code uses `X | None` type hints, which
older versions reject at import time). Both scripts check this on startup and
exit with a clear message if run on an older interpreter.

```bash
pip install requests tqdm
```

`tkinter` is needed for the GUI. It ships with Python on macOS and Windows; on
Linux install it separately, e.g. `sudo apt install python3-tk`.

### macOS: watch out for the wrong `python3`

macOS bundles an old Python at `/usr/bin/python3` (currently **3.9**), which is
**too old** — running the scripts with it fails. Install a current build from
[python.org](https://www.python.org/downloads/) (or Homebrew) and invoke it
explicitly to be safe:

```bash
python3.14 bambuddy_to_manyfold_gui.py      # GUI
python3.14 bambuddy_to_manyfold.py --dry-run # CLI
```

Check what your `python3` resolves to with `python3 --version`. The included
[`run_sync.sh`](run_sync.sh) auto-selects a Python 3.10+ interpreter for you and
prints which one it used.

---

## Manyfold authentication (important)

Uploading files requires the **`upload`** OAuth scope. Personal access tokens in
Manyfold **cannot** carry the `upload` scope — you **must** use the OAuth
**client_credentials** flow.

1. In Manyfold, go to **Settings → API** and create an OAuth application.
2. Grant it the scopes: **`public read write upload`** (add **`delete`** too if you
   want to use the empty-model cleanup — see `--cleanup-empty`).
3. Note its **Client ID** and **Client Secret**.

The script exchanges these for a short-lived token automatically and requests the
`upload` scope. On startup it prints the granted scopes and runs a quick probe to
confirm `upload` is present before doing any work — if it's missing it stops with
instructions rather than failing halfway.

> A pre-issued `MANYFOLD_TOKEN` is still accepted as a fallback for read/list
> operations, but uploads will fail without `upload` scope. Use client
> credentials for syncing.

---

## Configuration

All settings come from environment variables (or the defaults baked into the
script). The desktop GUI and the web GUI each expose the same settings as
form fields and remember them between runs — env vars are just the initial
defaults; saving the form (in either GUI) persists an override to disk
without needing to restart with new environment variables.

| Variable | Required | Description |
|---|---|---|
| `BAMBUDDY_URL` | yes | Base URL of your Bambuddy instance |
| `BAMBUDDY_API_KEY` | yes | Bambuddy API key |
| `MANYFOLD_URL` | yes | Base URL of your Manyfold instance |
| `MANYFOLD_CLIENT_ID` | yes* | OAuth application client ID (client_credentials flow) |
| `MANYFOLD_CLIENT_SECRET` | yes* | OAuth application client secret |
| `MANYFOLD_TOKEN` | — | Pre-issued token (fallback; cannot upload) |
| `MANYFOLD_SCOPES` | — | Scopes to request (default `public read write upload`) |
| `MANYFOLD_LIBRARY_ID` | — | Manyfold library to upload into (default `1`) |
| `SYNC_STATE_FILE` | — | Path to the sync-state JSON (default `bambuddy_sync_state.json`) |
| `MANYFOLD_SYNC_DEBUG` | — | `1` to enable verbose diagnostic output |
| `B2M_API_TOKEN` | — | Optional API token. When set, `POST /api/*` needs a bearer token. See [Safari](#safari-extension-mac-iphone-ipad) and [Chrome](#chrome-extension-chrome-edge-brave-arc) extensions |

\* Either `MANYFOLD_CLIENT_ID` + `MANYFOLD_CLIENT_SECRET`, **or** a
`MANYFOLD_TOKEN`, must be set. Use client credentials to upload.

---

## Command-line usage

```bash
# Sync everything not already synced
python3 bambuddy_to_manyfold.py

# See what would happen without uploading anything
python3 bambuddy_to_manyfold.py --dry-run

# Only add files to models that already exist in Manyfold; never create new ones
python3 bambuddy_to_manyfold.py --no-create

# Ignore the local sync-state file and re-process items
# (recovers uploads whose background job failed)
python3 bambuddy_to_manyfold.py --force

# Don't attach MakerWorld source URLs as links on synced models
python3 bambuddy_to_manyfold.py --no-links

# Don't fetch MakerWorld details (description, tags, images)
python3 bambuddy_to_manyfold.py --no-enrich

# Don't group multiple MakerWorld profiles of one design into a single model
python3 bambuddy_to_manyfold.py --no-group

# Clean up: delete Manyfold models that have no files (e.g. failed uploads).
# Defaults to the "MakerWorld" collection; pass a name, or ALL for everything.
# Combine with --dry-run to preview. Requires the 'delete' OAuth scope.
python3 bambuddy_to_manyfold.py --cleanup-empty --dry-run
python3 bambuddy_to_manyfold.py --cleanup-empty "MakerWorld"
python3 bambuddy_to_manyfold.py --cleanup-empty ALL
```

### Flags

| Flag | Effect |
|---|---|
| `--dry-run` | Logs what would be synced. No uploads, no state-file writes. |
| `--no-create` | Skips any model not already present in Manyfold. |
| `--force` | Ignores the local sync-state file so already-recorded items are re-processed. The live "already in Manyfold" check still applies, so this won't create duplicates of models that genuinely synced. |
| `--no-links` | Skips attaching MakerWorld source URLs as links on synced models. |
| `--no-enrich` | Skips fetching MakerWorld details (description, tags, images). |
| `--no-group` | Syncs each MakerWorld profile as its own model instead of grouping profiles of the same design into one. |
| `--cleanup-empty [COLLECTION]` | Instead of syncing, deletes Manyfold models that have **no files** (e.g. left over from failed uploads). Limits to a collection by name (default `MakerWorld`), or pass `ALL` for every collection. Respects `--dry-run`. Needs the **`delete`** OAuth scope (see below). |

A convenience wrapper, [`run_sync.sh`](run_sync.sh), exports the env vars and
runs the script. Edit it with your values, then `./run_sync.sh [--dry-run]`.

---

## Desktop GUI (Tkinter)

```bash
python3 bambuddy_to_manyfold_gui.py
```

Workflow:

1. Fill in the **Configuration** fields (client ID/secret are masked, with a
   **Show** toggle). Settings persist to `~/.bambuddy_to_manyfold_gui.json`.
2. Click **⟳ Load models** to fetch archives and library files from Bambuddy.
   Items already in the sync state show greyed out and pre-unchecked.
3. Pick models in the **Archives** and **Library files** tabs (each tab shows its
   item / synced counts). Tick the ones you want — **Select all** / **Select none**
   per tab, or click any row to toggle it. The shared **Sort by** (Name / Date /
   Status) control + **Descending** and **Hide already-synced** apply to both
   tabs; you can also click a column header to sort.
4. Click **▶ Run sync** — the **Output** pane below stays visible so you can watch
   progress. When it finishes, the lists reload automatically so statuses update
   (newly-synced items show as `synced`).

### Options

- **Dry run (no uploads)** — preview only; nothing is written.
- **Create missing models in Manyfold** — when unticked, only uploads to models
  that already exist (equivalent to `--no-create`).
- **Force re-sync (ignore sync state)** — re-process selected items even if the
  state file lists them as synced (equivalent to `--force`).
- **Add MakerWorld links** — attach the MakerWorld source URL (for library files
  imported from MakerWorld) as a clickable link on the created Manyfold model.
- **Fetch MakerWorld details (description + cover)** — pull the model's name,
  description, tags, creator, and all of its images (cover, gallery and profile
  photos, up to 40) from MakerWorld and apply them to the Manyfold model (the
  cover is also set as the model's preview image).
- **Group MakerWorld profiles into one model** — Bambuddy stores each imported
  MakerWorld profile (plate) as a separate file. With this on, profiles of the
  same design are combined into a single Manyfold model holding all the plate
  files, instead of one model per profile.
- **Log debug** — show verbose diagnostics (pagination, scope probe, etc.).

The **🧹 Clean empty models** button deletes Manyfold models that have no files
(handy for clearing failed uploads). It asks for a collection name (default
`MakerWorld`, or `ALL`), confirms before deleting, and respects the **Dry run**
checkbox so you can preview first. Needs the `delete` OAuth scope.

Output streams live into the log pane, colour-coded, with a timestamped marker
at the start of each load/sync.

---

## Web GUI

A browser-based version of the same workflow — handy for running the sync
from a phone, tablet, or a headless server, and for deploying as a Docker
container.

```bash
pip install flask requests tqdm
python3 bambuddy_manyfold_web.py
```

Then open `http://<this-computer-ip>:8089/`. The workflow mirrors the desktop
GUI: fill in the **Configuration** card and click **Save config** (secrets are
masked, with a **Show** toggle per field, same as the desktop GUI), click
**⟳ Load models** to fetch archives and library files with their synced/new
status, tick the ones you want in the **Archives** / **Library files** tabs
(select all/none, sort by name/date/status, hide already-synced), set your
sync options, then click **▶ Run sync**. Progress streams live into the
**Output** pane — you can close the tab and reopen it while a sync is running
and the log picks back up where it left off. **🧹 Clean empty models** works
the same as the desktop GUI's button.

Config is saved to `WEB_CONFIG_FILE` (default `~/.bambuddy_to_manyfold_web.json`,
or `/data/bambuddy_manyfold_web_config.json` inside the Docker image — see
below), separate from the desktop GUI's own config file, so the two don't
overwrite each other if you run both.

### Install it as an app (PWA)

The web GUI is an installable **PWA** — add it to your phone's home screen
for a full-screen, app-like experience with its own icon:

- **Android (Chrome):** menu ⋮ → *Add to Home screen* / *Install app*.
- **iOS (Safari):** Share → *Add to Home Screen*.

The installable PWA (service worker / offline shell) needs a **secure
origin** (HTTPS or `localhost`) — serve it behind a reverse proxy with TLS
(Caddy / nginx / Cloudflare Tunnel) or a local HTTPS tunnel (`cloudflared`,
`ngrok`) if you want to install it from another device on your network.

### Run with Docker

```bash
cp .env.example .env      # then edit .env with your Bambuddy + Manyfold details
docker compose up -d --build
```

Or with a prebuilt image:

```yaml
image: ghcr.io/hibikipr/bambuddy_to_manyfold:latest
```

The `/data` volume holds both the sync-state JSON (`bambuddy_sync_state.json`)
and the web config JSON — back both up together if you want to preserve sync
history and saved credentials across a container rebuild.

To add it to an existing compose stack:

```yaml
  bambuddy-to-manyfold:
    build: ./bambuddy_to_manyfold      # or image: <your-built-image>
    restart: unless-stopped
    ports: ["8089:8089"]
    env_file: [./bambuddy_to_manyfold/.env]
    volumes: ["bambuddy_manyfold_data:/data"]
# (add `bambuddy_manyfold_data:` under your top-level `volumes:`)
```

---

## Safari extension (Mac, iPhone, iPad)

The `safari-extension/` folder holds **B2M Sender**, a Safari Web Extension
(source in `safari-extension/src/`, Xcode project in `safari-extension/xcode/`).

On a MakerWorld model page, it sends the page URL to
`POST /api/makerworld-urls/start`. This is the same as pasting the URL into the
MakerWorld URLs tab and clicking **Fetch & sync**: all print profiles of the
design are imported, with default options.

The result shows as a toolbar badge (✓ / BUSY / ✗) and a short toast on the page.

- **409**: another job is running. Try again later.
- **"Can't reach the server"**: usually means you're off the home network or VPN.

### Server

The extension defaults to `https://modelsync.townsville.cc`. To change it, open
the extension's **Settings**, set **Server URL**, optionally set the **API token**
(see [below](#optional-api-token-b2m_api_token)), and press **Test connection**.

A different host also needs to be added to `host_permissions` in
`safari-extension/src/manifest.json`, followed by a rebuild.

### Install on Mac (local dev build)

1. Open the Xcode project in `safari-extension/xcode/`, select the **macOS**
   scheme, and press Run.
2. In Safari, go to **Settings → Advanced** and enable
   **Show features for web developers**.
3. In the **Develop** menu, choose **Allow unsigned extensions**. For unsigned
   builds, this is needed again after each Safari restart.
4. Go to **Settings → Extensions**, enable **B2M Sender**, and allow it on
   `makerworld.com` and `modelsync.townsville.cc`.

A signed build (same team) avoids the unsigned-extensions toggle.

### Install on iPhone and iPad

1. Build to the device from Xcode, or install a TestFlight build. Builds are made
   with Xcode Cloud. TestFlight builds expire after 90 days.
2. On the device, go to **Settings → Apps → Safari → Extensions** and enable
   **B2M Sender**.
3. Allow it on `makerworld.com` and `modelsync.townsville.cc`.
4. On a MakerWorld page, open the page menu (**aA** or the puzzle-piece icon) and
   choose **B2M Sender**.

iOS doesn't show the badge, so watch for the toast.

### Xcode Cloud

The project has shared schemes for the macOS and iOS apps. Create the workflow in
Xcode with **Product → Xcode Cloud → Create Workflow**.

- Team: `89863526TH`
- Bundle ID: `com.victormanuel.B2MSender`

### No-install fallback: Shortcut

This works on iOS and macOS without installing the extension.

1. In the Shortcuts app, create a new shortcut and turn on **Show in Share Sheet**,
   accepting URLs (Safari web pages).
2. Add the **Get Contents of URL** action:
   - URL: `https://modelsync.townsville.cc/api/makerworld-urls/start`
   - Method: `POST`
   - Request Body: **JSON**, with key `urls` set to **Shortcut Input**
3. If a token is set, add the header `Authorization: Bearer <token>`.
4. Add the **Show Result** action.
5. Use it from Safari: **Share → shortcut name**.

### Optional API token (`B2M_API_TOKEN`)

When `B2M_API_TOKEN` is set, every `POST /api/*` request needs
`Authorization: Bearer <token>` or `X-API-Key: <token>`. Same-origin requests from
the web GUI and PWA keep working with no change. Put the same token in the
extension's Settings.

When it is unset, POST requests from other websites' pages (a foreign browser
`Origin`) are refused with `403`. This blocks cross-site requests. curl, Shortcuts
and the extension still work.

The reverse proxy must pass the original `Host` header. Nginx Proxy Manager does
this by default.

### Developer

```bash
cd safari-extension && npm test
```

Tests use `node:test` and have no dependencies.

---

## Chrome extension (Chrome, Edge, Brave, Arc)

The `chrome-extension/` folder holds **B2M Sender**, a Manifest V3 Chrome extension
(source in `chrome-extension/src/`).

On a MakerWorld model page, clicking the toolbar icon sends the page URL to
`POST /api/makerworld-urls/start` (matching the Safari extension and the MakerWorld
URLs tab in the web GUI): all print profiles of the design are imported with default
options.

The result shows as a toolbar badge (`...` / ✓ / BUSY / ✗) and a short toast on the
page.

- **409**: another job is running. Try again later.
- **"Can't reach the server"**: usually means you're off the home network or VPN.

### Install (Load unpacked)

1. Open `chrome://extensions` (or `edge://extensions`, `brave://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked** and select `chrome-extension/src/`.
4. Pin **B2M Sender** to the toolbar if desired.

### Server & token

The extension defaults to `https://modelsync.townsville.cc`. To change it or set an
API token (`B2M_API_TOKEN`), open the extension's **Options** (right-click the toolbar
icon → **Options**, or click **Details → Extension options** in `chrome://extensions`),
enter your **Server URL** and optional **API token**, and click **Save** or
**Test connection**.

Custom hosts (including LAN IPs and custom ports) use Chrome's optional host
permissions — saving or testing a custom URL prompts Chrome to grant access to that
host automatically without editing `manifest.json`.

### Developer

```bash
cd chrome-extension && npm test
```

Tests use `node:test` and have no dependencies.

---

## How it works

- **Archives** → `GET /api/v1/archives/` → downloaded → uploaded to Manyfold as a
  model (no collection).
- **Library files** → `GET /api/v1/library/files?include_root=false` (all folders)
  plus `GET /api/v1/library/folders` for the tree. Each Bambuddy folder becomes a
  Manyfold collection (nested via `isPartOf`), and files are uploaded into the
  matching collection.
- **Upload** is a two-step Manyfold flow: the file is sent to the Tus endpoint
  (`/upload`, resumable, chunked), then `POST /models` references the upload to
  create the model asynchronously (returns `202 Accepted`).
- **State** is tracked in the sync-state JSON: synced archive IDs, synced library
  file IDs, a Bambuddy-folder → Manyfold-collection mapping, and a MakerWorld
  design-id → Manyfold-model-id mapping (so later profile imports of a design are
  added to its existing grouped model).
- **Grouping** keys on the MakerWorld design id (the number in `/models/{id}`,
  shared by every profile of a design). The first profile creates one Manyfold
  model — named/enriched from the design — and the remaining profiles are added
  to it as files. Profiles imported in a later run attach to the same model via
  the stored design-id mapping.
- **MakerWorld links + details** — files imported into Bambuddy via "Import from
  MakerWorld" carry a source URL. The sync fetches these from
  `GET /makerworld/recent-imports` and, after a model is created, PATCHes the URL
  on as a Manyfold link. When **enrichment** is enabled it also resolves the
  MakerWorld design (via Bambuddy's `POST /makerworld/resolve`) and applies to
  the Manyfold model:
    - **name** ← the MakerWorld design title (resolved *before* creation, so the
      model is named — and de-duplicated — by its title from the start)
    - **description** (notes) ← the design summary, converted from HTML to Markdown
    - **tags** (keywords) ← the design tags
    - **creator** ← the MakerWorld designer (found or created in Manyfold by name)
    - **English text** ← the title, description and tags use MakerWorld's English translation when it
      has one. A model already in Manyfold under the author's original title is renamed rather than
      duplicated, and uploaded files are named `<title> - <profile title>.3mf` from the translated titles
    - **images** ← the cover, gallery and profile photos (up to 40), each uploaded as a model
      file; the cover is set as the model's preview

  Because `recent-imports` is capped at 50 rows, only the 50 most recent
  MakerWorld imports get links/details; the upload endpoint can't accept links,
  metadata or images directly, so all of this is a best-effort follow-up after
  the async model-creation job (a file still syncs if the model can't be located
  in time).

---

## Notes & gotchas

- Manyfold creates models from uploaded files in a **background job**. A `202`
  response means *accepted*, not *done* — the model appears a few seconds later.
  If a job fails server-side, the item may be recorded as synced locally even
  though it didn't land; use `--force` (or the GUI checkbox) to re-push it.
- The script always sends `isPartOf` (an empty array when there's no collection).
  Omitting it triggers a `nil` error in Manyfold's upload job.
- **Rate limiting:** Manyfold caps model creation and file-adding at **10 per 3
  minutes** each, returning `429`. The script waits and retries (long enough to
  ride out the full 3-minute window). To minimise how often it hits the limit,
  all files of a grouped MakerWorld design are sent in a **single request** (one
  model with many files, rather than one request per file). Even so, a large
  first-time sync of many *separate* models is slow by design (~10 new models per
  3 minutes). Anything that still can't be added is left unsynced and retried on
  the next run — nothing is silently lost.
- Supported library extensions: `.3mf`, `.stl`, `.obj`, `.step`, `.stp`.

---

## License

Licensed under the **GNU Affero General Public License v3.0 or later**
(AGPL-3.0-or-later) — the same license as Bambuddy and Manyfold, the projects
this tool integrates with. See [LICENSE](LICENSE) for the full text.

Copyright © 2026 Victor Manuel ([hibikipr](https://github.com/hibikipr)).

---

🤖 Built with [Claude Code](https://claude.com/claude-code)
