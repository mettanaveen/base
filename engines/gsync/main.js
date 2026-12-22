"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);
var __publicField = (obj, key, value) => __defNormalProp(obj, typeof key !== "symbol" ? key + "" : key, value);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => GSyncPlugin
});
module.exports = __toCommonJS(main_exports);

// src/progress.ts
var mib = (bytes) => (bytes / (1024 * 1024)).toFixed(1);
var SyncProgress = class {
  constructor(now = () => performance.now()) {
    this.now = now;
    this.done = 0;
    this.total = 0;
    this.current = null;
    this.started = 0;
    this.scanned = null;
    /** What the file count refers to: notes, or settings and plugins. */
    this.stage = "files";
  }
  /** Listing the Drive folder, before files are compared. */
  scan(folders, items) {
    this.stage = "files";
    this.scanned = { folders, items };
    this.done = this.total = 0;
    this.current = null;
  }
  files(done, total) {
    if (this.stage !== "files") this.current = null;
    this.stage = "files";
    if (done !== this.done) this.current = null;
    this.done = done;
    this.total = total;
  }
  /** Settings sync: Obsidian settings, themes, snippets and plugins in the config folder. */
  settings(done, total) {
    if (this.stage !== "settings" || done !== this.done) this.current = null;
    this.stage = "settings";
    this.done = done;
    this.total = total;
  }
  transfer(progress) {
    var _a, _b;
    const changed = ((_a = this.current) == null ? void 0 : _a.path) !== progress.path || ((_b = this.current) == null ? void 0 : _b.phase) !== progress.phase;
    if (changed || progress.bytes === 0) this.started = this.now();
    this.current = progress;
    return changed;
  }
  text() {
    const scan = this.scanned;
    const lines = [this.stage === "settings" ? !this.total ? "GSync: checking settings and plugins\u2026" : `GSync: settings and plugins ${this.done}/${this.total} files checked` : this.total ? `GSync: ${this.done}/${this.total} files checked` : scan ? `GSync: scanning Drive\u2026 ${scan.folders} folder${scan.folders === 1 ? "" : "s"}, ${scan.items} item${scan.items === 1 ? "" : "s"}` : "GSync: preparing sync\u2026"];
    const p = this.current;
    if (!p) return lines[0];
    const label = { download: "\u2193 Downloading", upload: "\u2191 Uploading", compare: "Comparing", install: "Saving", hash: "Hashing" }[p.phase];
    lines.push(`${label}: ${p.path}`);
    if ((p.phase === "download" || p.phase === "upload" || p.phase === "hash") && p.bytes !== void 0 && p.total !== void 0 && Number.isFinite(p.bytes) && Number.isFinite(p.total) && p.total >= 0) {
      const percent = p.total ? Math.min(100, Math.floor(p.bytes * 100 / p.total)) : 100;
      let detail = `${mib(p.bytes)} / ${mib(p.total)} MiB \xB7 ${percent}%`;
      const seconds = (this.now() - this.started) / 1e3;
      if (seconds >= 1 && p.bytes > 0) detail += ` \xB7 ${(p.bytes / 1048576 / seconds).toFixed(2)} MiB/s`;
      lines.push(detail);
    }
    return lines.join("\n");
  }
};

// src/main.ts
var import_obsidian5 = require("obsidian");

// src/auth.ts
var import_obsidian = require("obsidian");
var AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
var TOKEN_URL = "https://oauth2.googleapis.com/token";
var SCOPE = "https://www.googleapis.com/auth/drive";
var DEFAULT_REDIRECT = "https://dg0988.github.io/ObsidianGSync/callback.html";
var PROTOCOL_ACTION = "gsync-auth";
var PENDING_TTL_MS = 15 * 60 * 1e3;
function base64url(bytes) {
  let s = "";
  bytes.forEach((b) => s += String.fromCharCode(b));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function formBody(o) {
  return Object.entries(o).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&");
}
async function prepareSignIn(clientId, redirectUri, vaultName) {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  const challenge = base64url(new Uint8Array(digest));
  const state = base64url(crypto.getRandomValues(new Uint8Array(16))) + "~" + base64url(new TextEncoder().encode(vaultName));
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: SCOPE,
    code_challenge: challenge,
    code_challenge_method: "S256",
    access_type: "offline",
    prompt: "consent",
    state
  });
  return {
    url: `${AUTH_URL}?${params.toString()}`,
    pending: { verifier, state, redirectUri, createdAt: Date.now() }
  };
}
function isPendingValid(p) {
  return !!p && Date.now() - p.createdAt < PENDING_TTL_MS;
}
async function exchangeCode(clientId, clientSecret, code, pending) {
  const r = await (0, import_obsidian.requestUrl)({
    url: TOKEN_URL,
    method: "POST",
    contentType: "application/x-www-form-urlencoded",
    body: formBody({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      code_verifier: pending.verifier,
      grant_type: "authorization_code",
      redirect_uri: pending.redirectUri
    }),
    throw: false
  });
  if (r.status !== 200) throw new Error(`Token exchange failed (${r.status}): ${r.text}`);
  const j = r.json;
  if (!j.refresh_token) {
    throw new Error("Google did not return a refresh token. Remove the app at myaccount.google.com/permissions and sign in again.");
  }
  return {
    accessToken: j.access_token,
    refreshToken: j.refresh_token,
    expiresAt: Date.now() + (j.expires_in - 60) * 1e3
  };
}
async function refreshAccessToken(clientId, clientSecret, refreshToken) {
  const r = await (0, import_obsidian.requestUrl)({
    url: TOKEN_URL,
    method: "POST",
    contentType: "application/x-www-form-urlencoded",
    body: formBody({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token"
    }),
    throw: false
  });
  if (r.status !== 200) {
    if (r.text.includes("invalid_grant")) {
      throw new Error(
        "Google rejected the saved sign-in (invalid_grant). Sign in again. If this happens every ~7 days, publish your OAuth app to 'In production' in Google Cloud."
      );
    }
    if (r.text.includes("invalid_client") || r.text.includes("unauthorized_client")) {
      throw new Error("Google rejected the client ID/secret. If you switched OAuth clients, sign in again with the new one.");
    }
    throw new Error(`Token refresh failed (${r.status}): ${r.text}`);
  }
  const j = r.json;
  return { accessToken: j.access_token, expiresAt: Date.now() + (j.expires_in - 60) * 1e3 };
}

// src/drive.ts
var import_obsidian2 = require("obsidian");

// src/remote-metadata.ts
var DRIVE_FILE_FIELDS = "id,name,mimeType,md5Checksum,sha256Checksum,modifiedTime,size,version";
function fileSize(file) {
  var _a;
  if (!/^\d+$/.test((_a = file.size) != null ? _a : "")) throw new Error("Missing remote file size");
  const size = Number(file.size);
  if (!Number.isSafeInteger(size)) throw new Error("Invalid remote file size");
  return size;
}
function sameRemoteVersion(a, b) {
  return a.id === b.id && a.size === b.size && a.modifiedTime === b.modifiedTime && a.md5Checksum === b.md5Checksum && a.sha256Checksum === b.sha256Checksum && a.version === b.version;
}

// src/transfer-settings.ts
var TRANSFER_CHUNK_OPTIONS_MIB = [1, 2, 4, 8, 16];
var DEFAULT_TRANSFER_CHUNK_MIB = 16;
var MAX_TRANSFER_CHUNK_BYTES = 16 * 1024 * 1024;
function normalizeTransferChunkSizeMiB(value) {
  return typeof value === "number" && TRANSFER_CHUNK_OPTIONS_MIB.some((size) => size === value) ? value : DEFAULT_TRANSFER_CHUNK_MIB;
}
function transferChunkBytes(value) {
  return normalizeTransferChunkSizeMiB(value) * 1024 * 1024;
}
function assertTransferChunkBytes(bytes) {
  if (!TRANSFER_CHUNK_OPTIONS_MIB.some((size) => size * 1024 * 1024 === bytes)) {
    throw new Error("Unsupported transfer chunk size");
  }
}

// src/drive-transfer.ts
var API = "https://www.googleapis.com/drive/v3/files";
var header = (r, name) => {
  var _a;
  return (_a = Object.entries(r.headers).find(([k]) => k.toLowerCase() === name.toLowerCase())) == null ? void 0 : _a[1];
};
async function* downloadChunks(req, expected, onProgress, chunkSize = transferChunkBytes(void 0)) {
  assertTransferChunkBytes(chunkSize);
  const url = `${API}/${encodeURIComponent(expected.id)}`;
  const current = async () => (await req(`${url}?fields=${DRIVE_FILE_FIELDS}`)).json;
  if (!sameRemoteVersion(expected, await current())) throw new Error("Remote file changed before download; retry sync");
  const size = fileSize(expected);
  onProgress == null ? void 0 : onProgress(0, size);
  for (let start = 0; start < size; start += chunkSize) {
    const end = Math.min(size - 1, start + chunkSize - 1);
    const r = await req(`${url}?alt=media`, { headers: { Range: `bytes=${start}-${end}`, "Accept-Encoding": "identity" } });
    if (r.status !== 206 || header(r, "Content-Range") !== `bytes ${start}-${end}/${size}`) {
      throw new Error("Drive did not honor the requested byte range");
    }
    if (r.arrayBuffer.byteLength !== end - start + 1) throw new Error("Incomplete download range");
    yield r.arrayBuffer;
    onProgress == null ? void 0 : onProgress(end + 1, size);
  }
  if (!sameRemoteVersion(expected, await current())) throw new Error("Remote file changed during download; retry sync");
}
async function uploadChunks(req, size, chunks, target, onProgress, chunkSize = transferChunkBytes(void 0)) {
  assertTransferChunkBytes(chunkSize);
  if (!Number.isSafeInteger(size) || size < 0) throw new Error("Invalid upload size");
  onProgress == null ? void 0 : onProgress(0, size);
  const updating = "id" in target;
  const start = await req(`https://www.googleapis.com/upload/drive/v3/files${updating ? "/" + encodeURIComponent(target.id) : ""}?uploadType=resumable&fields=${DRIVE_FILE_FIELDS}`, {
    method: updating ? "PATCH" : "POST",
    contentType: "application/json",
    headers: { "X-Upload-Content-Type": "application/octet-stream", "X-Upload-Content-Length": String(size) },
    body: JSON.stringify(updating ? {} : { name: target.name, parents: [target.parentId] }),
    retry: false
  });
  const location = header(start, "Location");
  if (!location) throw new Error("Drive did not return an upload session");
  const url = new URL(location);
  if (url.protocol !== "https:" || !url.hostname.endsWith(".googleapis.com") || url.username || url.password) {
    throw new Error("Invalid Drive upload session");
  }
  let offset = 0;
  let completed;
  const send = async (data) => {
    const end = offset + data.byteLength;
    let acknowledged = offset;
    let failures = 0;
    while (!completed && (acknowledged < end || size === 0)) {
      let r;
      try {
        r = await req(location, {
          method: "PUT",
          contentType: "application/octet-stream",
          headers: { "Content-Range": size === 0 ? "bytes */0" : `bytes ${acknowledged}-${end - 1}/${size}` },
          body: acknowledged === offset ? data : data.slice(acknowledged - offset),
          retry: false
        });
      } catch (e) {
        if (++failures > 4) throw new Error("Upload interrupted; retry sync");
        r = await req(location, { method: "PUT", headers: { "Content-Range": `bytes */${size}` }, body: new ArrayBuffer(0) });
      }
      if (r.status === 200 || r.status === 201) {
        if (end !== size) throw new Error("Drive completed upload before all bytes were sent");
        completed = r.json;
        if (Number(completed.size) !== size) throw new Error("Uploaded size does not match local file");
        onProgress == null ? void 0 : onProgress(size, size);
        break;
      }
      if (r.status !== 308) throw new Error(`Unexpected upload status ${r.status}`);
      const range = header(r, "Range");
      const match = range == null ? void 0 : range.match(/^bytes=0-(\d+)$/);
      const next = range === void 0 ? 0 : match ? Number(match[1]) + 1 : NaN;
      if (!Number.isSafeInteger(next) || next < acknowledged || next > end) throw new Error("Invalid upload acknowledgement");
      if (next === acknowledged && ++failures > 4) throw new Error("Upload made no progress");
      if (next > acknowledged) onProgress == null ? void 0 : onProgress(next, size);
      acknowledged = next;
      if (acknowledged === size) throw new Error("Drive did not finalize upload");
    }
    offset = end;
  };
  for await (const chunk of chunks) {
    if (!chunk.byteLength || chunk.byteLength > chunkSize || offset + chunk.byteLength > size || offset + chunk.byteLength < size && chunk.byteLength % (256 * 1024) !== 0) throw new Error("Invalid upload chunk");
    await send(chunk);
  }
  if (size === 0) await send(new ArrayBuffer(0));
  if (offset !== size || !completed) throw new Error("Incomplete local upload stream");
  return completed;
}

// src/drive.ts
var API2 = "https://www.googleapis.com/drive/v3";
var UPLOAD = "https://www.googleapis.com/upload/drive/v3";
var FOLDER_MIME = "application/vnd.google-apps.folder";
var LIST_CONCURRENCY = 8;
function q(s) {
  return s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
}
var sleep = (ms) => new Promise((r) => window.setTimeout(r, ms));
function inTime(p, ms) {
  let t;
  return Promise.race([p, new Promise((_, no) => { t = window.setTimeout(() => no(new Error("The connection took too long; retry sync")), ms); })]).finally(() => window.clearTimeout(t));
}
var SHARED_DRIVES = "shared drives";
var SHORTCUT_MIME = "application/vnd.google-apps.shortcut";
function folderIdFromSpec(spec) {
  var _a;
  const s = spec.trim();
  const m = (_a = /^id:\s*([\w-]{10,})$/i.exec(s)) != null ? _a : /drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|open\?id=)([\w-]{10,})/i.exec(s);
  return m ? m[1] : null;
}
function isSharedDrivePath(path) {
  const first = path.split(/[/\\]/).map((s) => s.trim()).filter(Boolean)[0];
  return (first == null ? void 0 : first.toLowerCase()) === SHARED_DRIVES;
}
function withAllDrives(url) {
  if (!/googleapis\.com\/(upload\/)?drive\/v3\/files/.test(url) || url.includes("upload_id=") || url.includes("supportsAllDrives=")) return url;
  return url + (url.includes("?") ? "&" : "?") + "supportsAllDrives=true";
}
var DriveClient = class {
  constructor(getToken) {
    this.getToken = getToken;
    /** Folder id -> Shared Drive id, for listing Shared Drive folders. */
    this.driveOf = /* @__PURE__ */ new Map();
    /** Resolved folder paths, valid for one sync. */
    this.pathCache = /* @__PURE__ */ new Map();
    /**
     * Set by the GSync Teams add-on: turns a Shared Drive's name into its id.
     * Without it, folders under "Shared drives/" can't be synced.
     */
    this.sharedDriveResolver = null;
  }
  /** Forget resolved folder paths (call at the start of each sync). */
  resetCache() {
    this.pathCache.clear();
  }
  async req(url, opts = {}) {
    var _a;
    url = withAllDrives(url);
    for (let attempt = 0; ; attempt++) {
      // Base Desk: a lost connection or a request that hangs is tried again. Never for a POST, which could make a file twice.
      const again = opts.retry !== false && attempt < 4 && (!opts.method || opts.method === "GET" || opts.method === "PATCH");
      let r;
      try {
        const token = await this.getToken();
        r = await inTime((0, import_obsidian2.requestUrl)({
          url,
          method: (_a = opts.method) != null ? _a : "GET",
          body: opts.body,
          contentType: opts.contentType,
          headers: { ...opts.headers, Authorization: `Bearer ${token}` },
          throw: false
        }), opts.body && typeof opts.body !== "string" ? 3e5 : 12e4);
      } catch (e) {
        if (!again || /^(Google rejected|Not signed in|Token refresh failed)/.test(String(e && e.message))) throw e;
        await sleep(1e3 * 2 ** attempt);
        continue;
      }
      if ((r.status === 429 || r.status >= 500 || r.status === 403 && /ateLimitExceeded/.test(r.text)) && opts.retry !== false && attempt < 4) {
        await sleep(1e3 * 2 ** attempt);
        continue;
      }
      if (r.status >= 400) {
        let detail = "";
        try {
          detail = r.text.slice(0, 300);
        } catch (e) {
        }
        throw new Error(`Drive API ${r.status}: ${detail}`);
      }
      return r;
    }
  }
  listParams(query, fields, parentId) {
    const params = new URLSearchParams({ q: query, fields, pageSize: "1000", includeItemsFromAllDrives: "true" });
    const driveId = this.driveOf.get(parentId);
    if (driveId) {
      params.set("corpora", "drive");
      params.set("driveId", driveId);
    } else {
      params.set("spaces", "drive");
    }
    return params;
  }
  async listChildren(folderId) {
    var _a;
    const out = [];
    let pageToken = "";
    do {
      const params = this.listParams(`'${q(folderId)}' in parents and trashed = false`, `nextPageToken, files(${DRIVE_FILE_FIELDS})`, folderId);
      if (pageToken) params.set("pageToken", pageToken);
      const r = await this.req(`${API2}/files?${params.toString()}`);
      const body = r.json;
      out.push(...body.files);
      pageToken = (_a = body.nextPageToken) != null ? _a : "";
    } while (pageToken);
    return out;
  }
  async createFolder(name, parentId) {
    const r = await this.req(`${API2}/files?fields=id`, {
      method: "POST",
      contentType: "application/json",
      body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] })
    });
    const id = r.json.id;
    const driveId = this.driveOf.get(parentId);
    if (driveId) this.driveOf.set(id, driveId);
    return id;
  }
  /**
   * Find (or create) a direct child folder by name. A shortcut to a folder (how "Shared with me"
   * folders are added to My Drive) counts as that folder, so the shared folder itself is synced.
   */
  async ensureChildFolder(parentId, name) {
    var _a;
    const params = this.listParams(
      `'${q(parentId)}' in parents and name = '${q(name)}' and (mimeType = '${FOLDER_MIME}' or mimeType = '${SHORTCUT_MIME}') and trashed = false`,
      "files(id, mimeType, shortcutDetails(targetId, targetMimeType))",
      parentId
    );
    const r = await this.req(`${API2}/files?${params.toString()}`);
    const found = r.json.files;
    const folder = found.find((f) => f.mimeType === FOLDER_MIME);
    if (folder) {
      const driveId = this.driveOf.get(parentId);
      if (driveId) this.driveOf.set(folder.id, driveId);
      return folder.id;
    }
    const shortcut = found.find((f) => {
      var _a2;
      return ((_a2 = f.shortcutDetails) == null ? void 0 : _a2.targetMimeType) === FOLDER_MIME && f.shortcutDetails.targetId;
    });
    if ((_a = shortcut == null ? void 0 : shortcut.shortcutDetails) == null ? void 0 : _a.targetId) return this.folderById(shortcut.shortcutDetails.targetId);
    return this.createFolder(name, parentId);
  }
  /**
   * Check that an ID names a folder the user can see (following a shortcut) and return the
   * folder's ID. Folders in Shared Drives still need the GSync Teams add-on.
   */
  async folderById(id) {
    var _a;
    const fields = "id,mimeType,trashed,driveId,shortcutDetails(targetId,targetMimeType)";
    let f = (await this.req(`${API2}/files/${encodeURIComponent(id)}?fields=${fields}`)).json;
    if (f.mimeType === SHORTCUT_MIME && ((_a = f.shortcutDetails) == null ? void 0 : _a.targetId)) {
      f = (await this.req(`${API2}/files/${encodeURIComponent(f.shortcutDetails.targetId)}?fields=${fields}`)).json;
    }
    if (f.mimeType !== FOLDER_MIME) throw new Error(`Drive item ${id} is not a folder.`);
    if (f.trashed) throw new Error(`Drive folder ${id} is in the trash.`);
    if (f.driveId) {
      if (!this.sharedDriveResolver) throw new Error("Folders in Shared Drives need the GSync Teams add-on.");
      this.driveOf.set(f.id, f.driveId);
    }
    return f.id;
  }
  /** Note that a folder belongs to a Shared Drive, so listings ask that drive. */
  registerSharedDrive(folderId, driveId) {
    this.driveOf.set(folderId, driveId);
  }
  /** Authorized Google Drive API request, with GSync's retries. For add-ons. */
  request(url, opts = {}) {
    return this.req(url, opts);
  }
  /**
   * Resolve a folder path, creating missing folders. "Obsidian/My Vault" is under My Drive;
   * "Shared drives/Company/Notes" is inside the Shared Drive named "Company".
   */
  async ensureFolderPath(path) {
    var _a;
    const byId = folderIdFromSpec(path);
    if (byId) {
      const key2 = `id:${byId}`;
      const hit = this.pathCache.get(key2);
      if (hit) return hit;
      const id = await this.folderById(byId);
      this.pathCache.set(key2, id);
      return id;
    }
    const segments = path.split(/[/\\]/).map((s) => s.trim()).filter(Boolean);
    const key = segments.join("/");
    const cached = this.pathCache.get(key);
    if (cached) return cached;
    let parent = "root";
    let rest = segments;
    if (((_a = segments[0]) == null ? void 0 : _a.toLowerCase()) === SHARED_DRIVES) {
      if (!segments[1]) throw new Error(`Add the Shared Drive's name after "Shared drives/".`);
      if (!this.sharedDriveResolver) throw new Error("Folders in Shared Drives need the GSync Teams add-on.");
      parent = await this.sharedDriveResolver(segments[1]);
      this.driveOf.set(parent, parent);
      rest = segments.slice(2);
    }
    for (const name of rest) parent = await this.ensureChildFolder(parent, name);
    this.pathCache.set(key, parent);
    return parent;
  }
  /** What the signed-in user may do in a folder. */
  async folderAccess(folderId) {
    var _a;
    const r = await this.req(`${API2}/files/${encodeURIComponent(folderId)}?fields=driveId,capabilities(canAddChildren,canEdit,canShare)`);
    const f = r.json;
    const c = (_a = f.capabilities) != null ? _a : {};
    return { canEdit: c.canAddChildren !== false && c.canEdit !== false, inSharedDrive: !!f.driveId, canShare: !!c.canShare };
  }
  /**
   * List every file under a folder. `skip` gets each item's path inside the folder; a skipped
   * folder isn't walked at all. Folders are listed a few at a time, and `progress` reports how
   * far the listing has got.
   */
  async listTree(rootId, opts = {}) {
    const files = /* @__PURE__ */ new Map();
    const folders = /* @__PURE__ */ new Map([["", rootId]]);
    const warnings = [];
    const queue = [["", rootId]];
    let listedFolders = 0, items = 0;
    const visit = async (prefix, id) => {
      var _a, _b;
      const children = await this.listChildren(id);
      listedFolders++;
      items += children.length;
      (_a = opts.progress) == null ? void 0 : _a.call(opts, listedFolders, items);
      for (const f of children) {
        if (f.name.startsWith(".")) continue;
        const path = prefix ? `${prefix}/${f.name}` : f.name;
        const isFolder = f.mimeType === FOLDER_MIME;
        if ((_b = opts.skip) == null ? void 0 : _b.call(opts, path, isFolder)) continue;
        if (isFolder) {
          const driveId = this.driveOf.get(id);
          if (driveId) this.driveOf.set(f.id, driveId);
          if (!folders.has(path)) {
            folders.set(path, f.id);
            queue.push([path, f.id]);
          }
        } else if (f.mimeType.startsWith("application/vnd.google-apps.")) {
          continue;
        } else if (files.has(path)) {
          warnings.push(`Duplicate name in Drive, ignoring extra copy: ${path}`);
        } else {
          files.set(path, f);
        }
      }
    };
    const running = /* @__PURE__ */ new Set();
    while (queue.length || running.size) {
      while (queue.length && running.size < LIST_CONCURRENCY) {
        const [prefix, id] = queue.shift();
        const task = visit(prefix, id).finally(() => running.delete(task));
        running.add(task);
      }
      if (!running.size) continue;
      try {
        await Promise.race(running);
      } catch (e) {
        await Promise.allSettled(running);
        throw e;
      }
    }
    return { files, folders, warnings };
  }
  downloadChunks(file, onProgress, chunkSize) {
    return downloadChunks((url, options) => this.req(url, options), file, onProgress, chunkSize);
  }
  uploadChunks(size, chunks, target, onProgress, chunkSize) {
    return uploadChunks((url, options) => this.req(url, options), size, chunks, target, onProgress, chunkSize);
  }
  async getFile(id) {
    return (await this.req(`${API2}/files/${encodeURIComponent(id)}?fields=${DRIVE_FILE_FIELDS}`)).json;
  }
  async download(id) {
    const r = await this.req(`${API2}/files/${id}?alt=media`);
    return r.arrayBuffer;
  }
  async createFile(name, parentId, data) {
    const boundary = "gsync-" + Math.random().toString(36).slice(2);
    const enc2 = new TextEncoder();
    const head = enc2.encode(
      `--${boundary}\r
Content-Type: application/json; charset=UTF-8\r
\r
` + JSON.stringify({ name, parents: [parentId] }) + `\r
--${boundary}\r
Content-Type: application/octet-stream\r
\r
`
    );
    const tail = enc2.encode(`\r
--${boundary}--`);
    const body = new Uint8Array(head.length + data.byteLength + tail.length);
    body.set(head, 0);
    body.set(new Uint8Array(data), head.length);
    body.set(tail, head.length + data.byteLength);
    const r = await this.req(`${UPLOAD}/files?uploadType=multipart&fields=${DRIVE_FILE_FIELDS}`, {
      method: "POST",
      contentType: `multipart/related; boundary=${boundary}`,
      body: body.buffer
    });
    return r.json;
  }
  async updateFile(id, data) {
    const r = await this.req(`${UPLOAD}/files/${id}?uploadType=media&fields=${DRIVE_FILE_FIELDS}`, {
      method: "PATCH",
      contentType: "application/octet-stream",
      body: data
    });
    return r.json;
  }
  /** Moves to Drive's trash (recoverable for 30 days), never hard-deletes. */
  async trash(id) {
    await this.req(`${API2}/files/${id}`, {
      method: "PATCH",
      contentType: "application/json",
      body: JSON.stringify({ trashed: true })
    });
  }
};

// src/settings.ts
var import_obsidian3 = require("obsidian");

// node_modules/@noble/hashes/_u64.js
var fromNumH = (n) => n / 2 ** 32 | 0;
var fromNumL = (n) => n >>> 0;
function setU64FromNum(view, byteOffset, n, isLE) {
  const h = fromNumH(n);
  const l = fromNumL(n);
  view.setUint32(byteOffset, isLE ? l : h, isLE);
  view.setUint32(byteOffset + 4, isLE ? h : l, isLE);
}

// node_modules/@noble/hashes/utils.js
function isBytes(a) {
  return a instanceof Uint8Array || ArrayBuffer.isView(a) && a.constructor.name === "Uint8Array" && "BYTES_PER_ELEMENT" in a && a.BYTES_PER_ELEMENT === 1;
}
var atitle = (title) => title ? `"${title}" ` : "";
function anumber(n, title = "") {
  if (typeof n !== "number")
    throw new TypeError(atitle(title) + "expected number, got " + typeof n);
  if (!Number.isSafeInteger(n) || n < 0)
    throw new RangeError(atitle(title) + "expected integer >= 0, got " + n);
  return n;
}
function abytes(value, length, title = "") {
  if (isBytes(value) && (length === void 0 || value.length === length))
    return value;
  if (length !== void 0)
    anumber(length, "length");
  const bytes = isBytes(value);
  const ofLen = length !== void 0 ? ` of length ${length}` : "";
  const got = bytes ? `length=${value.length}` : `type=${typeof value}`;
  const message = atitle(title) + "expected Uint8Array" + ofLen + ", got " + got;
  if (!bytes)
    throw new TypeError(message);
  throw new RangeError(message);
}
var aobject = (value, label) => {
  if (value === null || typeof value !== "object" || Array.isArray(value))
    throw new TypeError((label === "object" ? "" : `"${label}" `) + "expected object, got type=" + typeof value);
};
var aopts = (value, label) => {
  aobject(value, label);
  const proto = Object.getPrototypeOf(value);
  if (proto !== Object.prototype && proto !== null)
    throw new TypeError(`"${label}" expected plain object`);
  if (Object.hasOwn(value, "__proto__"))
    throw new TypeError(`"${label}.__proto__" is not allowed`);
};
function aexists(instance, checkFinished = true) {
  if (instance.destroyed)
    throw new Error("hash was destroyed");
  if (checkFinished && instance.finished)
    throw new Error("digest() was already called");
}
function aoutput(out, instance) {
  abytes(out, void 0, "output");
  const min = instance.outputLen;
  if (!(out.length >= min)) {
    throw new RangeError('"output" expected length >= ' + min);
  }
}
function clean(...arrays) {
  for (let i = 0; i < arrays.length; i++) {
    arrays[i].fill(0);
  }
}
function createView(arr) {
  return new DataView(arr.buffer, arr.byteOffset, arr.byteLength);
}
function rotr(word, shift) {
  return word << 32 - shift | word >>> shift;
}
function rotl(word, shift) {
  return word << shift | word >>> 32 - shift >>> 0;
}
function checkOpts(defaults, opts, title = "opts") {
  aopts(defaults, "defaults");
  if (opts !== void 0)
    aopts(opts, title);
  const merged = Object.assign(/* @__PURE__ */ Object.create(null), defaults, opts);
  return merged;
}
function createHasher(hashCons, info = {}) {
  if (typeof hashCons !== "function")
    throw new TypeError('"hashCons" expected function, got type=' + typeof hashCons);
  info = checkOpts({}, info, "info");
  const hashC = (msg, opts) => hashCons(opts).update(msg).digest();
  const tmp = hashCons(void 0);
  hashC.outputLen = tmp.outputLen;
  hashC.blockLen = tmp.blockLen;
  hashC.canXOF = tmp.canXOF;
  hashC.create = (opts) => hashCons(opts);
  Object.assign(hashC, info);
  return Object.freeze(hashC);
}
var oidNist = (suffix) => ({
  // Current NIST hashAlgs suffixes used here fit in one DER subidentifier octet.
  // Larger suffix values would need base-128 OID encoding and a different length byte.
  oid: Uint8Array.from([6, 9, 96, 134, 72, 1, 101, 3, 4, 2, suffix])
});

// node_modules/@noble/hashes/_md.js
function Chi(a, b, c) {
  return a & b ^ ~a & c;
}
function Maj(a, b, c) {
  return a & b ^ a & c ^ b & c;
}
var HashMD = class {
  constructor(blockLen, outputLen, padOffset, isLE) {
    __publicField(this, "blockLen");
    __publicField(this, "outputLen");
    __publicField(this, "canXOF", false);
    __publicField(this, "padOffset");
    __publicField(this, "isLE");
    // For partial updates less than block size
    __publicField(this, "buffer");
    __publicField(this, "view");
    __publicField(this, "finished", false);
    __publicField(this, "length", 0);
    __publicField(this, "pos", 0);
    __publicField(this, "destroyed", false);
    this.blockLen = blockLen;
    this.outputLen = outputLen;
    this.padOffset = padOffset;
    this.isLE = isLE;
    this.buffer = new Uint8Array(blockLen);
    this.view = createView(this.buffer);
  }
  update(data) {
    aexists(this);
    abytes(data);
    const { view, buffer, blockLen } = this;
    const len = data.length;
    let processed = false;
    for (let pos = 0; pos < len; ) {
      const take = Math.min(blockLen - this.pos, len - pos);
      if (take === blockLen) {
        const dataView = createView(data);
        for (; blockLen <= len - pos; pos += blockLen)
          this.process(dataView, pos);
        processed = true;
        continue;
      }
      buffer.set(pos === 0 && take === len ? data : data.subarray(pos, pos + take), this.pos);
      this.pos += take;
      pos += take;
      if (this.pos === blockLen) {
        this.process(view, 0);
        this.pos = 0;
        processed = true;
      }
    }
    this.length += data.length;
    if (processed)
      this.roundClean();
    return this;
  }
  digestInto(out) {
    aexists(this);
    aoutput(out, this);
    this.finished = true;
    const { buffer, view, blockLen, isLE } = this;
    let { pos } = this;
    buffer[pos++] = 128;
    buffer.fill(0, pos);
    if (this.padOffset > blockLen - pos) {
      this.process(view, 0);
      buffer.fill(0);
    }
    setU64FromNum(view, blockLen - 8, this.length * 8, isLE);
    this.process(view, 0);
    this.roundClean();
    const oview = out === buffer ? view : createView(out);
    const len = this.outputLen;
    const outLen = len / 4;
    const state = this.get();
    if (len % 4 || outLen > state.length)
      throw new Error("invalid outputLen");
    for (let i = 0; i < outLen; i++)
      oview.setUint32(4 * i, state[i], isLE);
  }
  digest() {
    const { buffer, outputLen } = this;
    this.digestInto(buffer);
    const res = buffer.slice(0, outputLen);
    this.destroy();
    return res;
  }
  _cloneIntoMeta(to) {
    const { buffer, length, finished, destroyed, pos } = this;
    to.destroyed = destroyed;
    to.finished = finished;
    to.length = length;
    to.pos = pos;
    if (pos)
      to.buffer.set(buffer);
    return to;
  }
  clone() {
    return this._cloneInto();
  }
};
var SHA256_IV = /* @__PURE__ */ Uint32Array.from([
  1779033703,
  3144134277,
  1013904242,
  2773480762,
  1359893119,
  2600822924,
  528734635,
  1541459225
]);

// node_modules/@noble/hashes/legacy.js
var SHA1_IV = /* @__PURE__ */ Uint32Array.from([
  1732584193,
  4023233417,
  2562383102,
  271733878,
  3285377520
]);
var p32 = /* @__PURE__ */ Math.pow(2, 32);
var K = /* @__PURE__ */ Array.from({ length: 64 }, (_, i) => Math.floor(p32 * Math.abs(Math.sin(i + 1))));
var MD5_IV = /* @__PURE__ */ SHA1_IV.slice(0, 4);
var MD5_W = /* @__PURE__ */ new Uint32Array(16);
var MD5_SHIFTS = /* @__PURE__ */ (() => {
  const S = [
    [7, 12, 17, 22],
    [5, 9, 14, 20],
    [4, 11, 16, 23],
    [6, 10, 15, 21]
  ];
  return Uint8Array.from({ length: 64 }, (_, i) => S[Math.floor(i / 16)][i % 4]);
})();
var _MD5 = class extends HashMD {
  constructor() {
    super(64, 16, 8, true);
    __publicField(this, "A", MD5_IV[0] | 0);
    __publicField(this, "B", MD5_IV[1] | 0);
    __publicField(this, "C", MD5_IV[2] | 0);
    __publicField(this, "D", MD5_IV[3] | 0);
  }
  get() {
    const { A, B, C, D } = this;
    return [A, B, C, D];
  }
  set(A, B, C, D) {
    this.A = A | 0;
    this.B = B | 0;
    this.C = C | 0;
    this.D = D | 0;
  }
  _cloneInto(to) {
    (to || (to = new this.constructor())).set(...this.get());
    return this._cloneIntoMeta(to);
  }
  process(view, offset) {
    for (let i = 0; i < 16; i++, offset += 4)
      MD5_W[i] = view.getUint32(offset, true);
    let { A, B, C, D } = this;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) {
        F = Chi(B, C, D);
        g = i;
      } else if (i < 32) {
        F = Chi(D, B, C);
        g = (5 * i + 1) % 16;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) % 16;
      } else {
        F = C ^ (B | ~D);
        g = 7 * i % 16;
      }
      F = F + A + K[i] + MD5_W[g];
      A = D;
      D = C;
      C = B;
      B = B + rotl(F, MD5_SHIFTS[i]);
    }
    A = A + this.A | 0;
    B = B + this.B | 0;
    C = C + this.C | 0;
    D = D + this.D | 0;
    this.set(A, B, C, D);
  }
  roundClean() {
    clean(MD5_W);
  }
  destroy() {
    this.destroyed = true;
    this.set(0, 0, 0, 0);
    clean(this.buffer);
  }
};
var md5 = /* @__PURE__ */ createHasher(() => new _MD5());

// src/config-sync.ts
var DEFAULT_CONFIG_SYNC = {
  enabled: false,
  core: true,
  appearance: true,
  pluginList: true,
  plugins: true,
  excludedPlugins: ""
};
var ALWAYS_LOCAL_PLUGINS = ["gsync", "gdrive-vault-sync"];
var NEVER_SYNC_FILES = /* @__PURE__ */ new Set(["workspace.json", "workspace-mobile.json"]);
function parsePluginList(raw) {
  return raw.split("\n").map((s) => s.trim().replace(/^plugins\//, "").replace(/\/+$/, "")).filter((s) => s && !s.startsWith("#"));
}
function localPlugins(cfg) {
  return /* @__PURE__ */ new Set([...ALWAYS_LOCAL_PLUGINS, ...parsePluginList(cfg.excludedPlugins)]);
}
function configCategory(rel, cfg) {
  const parts = rel.split("/");
  if (parts.some((p) => !p || p.startsWith(".") || p === "node_modules")) return null;
  const name = parts[parts.length - 1];
  if (name === "desktop.ini" || name === "Thumbs.db") return null;
  let cat = null;
  if (parts.length === 1) {
    if (NEVER_SYNC_FILES.has(name)) return null;
    if (name === "appearance.json") cat = "appearance";
    else if (name === "community-plugins.json") cat = "pluginList";
    else if (name.endsWith(".json")) cat = "core";
  } else if (parts[0] === "themes" || parts[0] === "snippets") {
    cat = "appearance";
  } else if (parts[0] === "plugins" && parts.length >= 3) {
    if (localPlugins(cfg).has(parts[1])) return null;
    cat = "plugins";
  }
  return cat && cfg[cat] ? cat : null;
}
var CATEGORY_NAMES = {
  core: "Core settings and hotkeys",
  appearance: "Appearance",
  pluginList: "Enabled plugins list",
  plugins: "Installed plugins"
};
function notSyncedReason(rel, cfg) {
  const parts = rel.split("/");
  if (parts.some((p) => !p || p.startsWith(".") || p === "node_modules")) return null;
  const name = parts[parts.length - 1];
  if (name === "desktop.ini" || name === "Thumbs.db") return null;
  if (parts.length === 1 && NEVER_SYNC_FILES.has(name)) return { key: rel, reason: "window layout stays on each device" };
  if (parts[0] === "plugins" && parts.length >= 3) {
    const key = `plugins/${parts[1]}`;
    if (ALWAYS_LOCAL_PLUGINS.includes(parts[1])) return { key, reason: "GSync's own sign-in data stays on each device" };
    if (parsePluginList(cfg.excludedPlugins).includes(parts[1])) return { key, reason: 'listed in "Keep these plugins separate"' };
  }
  const cat = parts.length === 1 ? name === "appearance.json" ? "appearance" : name === "community-plugins.json" ? "pluginList" : name.endsWith(".json") ? "core" : null : parts[0] === "themes" || parts[0] === "snippets" ? "appearance" : parts[0] === "plugins" && parts.length >= 3 ? "plugins" : null;
  if (cat && !cfg[cat]) {
    const key = cat === "plugins" ? `plugins/${parts[1]}` : parts[0] === "themes" || parts[0] === "snippets" ? parts[0] : rel;
    return { key, reason: `"${CATEGORY_NAMES[cat]}" is turned off in GSync's settings sync options` };
  }
  return null;
}
function parseIds(text) {
  try {
    const v = JSON.parse(text);
    return Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null;
  } catch (e) {
    return null;
  }
}
function mergePluginLists(primary, keepLocalFrom, local) {
  const out = primary.filter((id) => !local.has(id));
  for (const id of keepLocalFrom) if (local.has(id) && !out.includes(id)) out.push(id);
  return out;
}
function sameSet(a, b) {
  return a.length === b.length && a.every((x) => b.includes(x));
}
function md5Hex(data) {
  return Array.from(md5(new Uint8Array(data)), (b) => b.toString(16).padStart(2, "0")).join("");
}
function sameBytes(x, y) {
  const a = new Uint8Array(x), b = new Uint8Array(y);
  return a.length === b.length && a.every((v, i) => v === b[i]);
}
var rev = (f) => {
  var _a;
  return (_a = f.md5Checksum) != null ? _a : f.modifiedTime;
};
var enc = new TextEncoder();
var dec = new TextDecoder();
async function listLocal(adapter, root) {
  const out = [];
  const walk = async (dir) => {
    const { files, folders } = await adapter.list(dir);
    for (const f of files) out.push(f.slice(root.length + 1));
    for (const d of folders) {
      const name = d.slice(d.lastIndexOf("/") + 1);
      if (!name.startsWith(".") && name !== "node_modules") await walk(d);
    }
  };
  if (await adapter.exists(root)) await walk(root);
  return out;
}
async function ensureLocalDir(adapter, path) {
  const parts = path.split("/").slice(0, -1);
  for (let i = 1; i <= parts.length; i++) {
    const dir = parts.slice(0, i).join("/");
    if (!await adapter.exists(dir)) await adapter.mkdir(dir);
  }
}
async function runConfigSync(app, drive, cfg, mainRootId, state, opts, hooks = {}) {
  var _a, _b, _c, _d, _e;
  const adapter = app.vault.adapter;
  const configDir = app.vault.configDir;
  const res = { uploaded: 0, downloaded: 0, deleted: 0, errors: [], skipped: [], items: [], checked: 0, needsRestart: false };
  const rootId = await drive.ensureChildFolder(mainRootId, configDir);
  const tree = await drive.listTree(rootId);
  const allLocal = await listLocal(adapter, configDir);
  const local = new Set(allLocal.filter((rel) => configCategory(rel, cfg)));
  const remote = new Map([...tree.files].filter(([rel]) => configCategory(rel, cfg)));
  const keepLocal = localPlugins(cfg);
  const full = (rel) => `${configDir}/${rel}`;
  const note = (rel, outcome, reason) => res.items.push(reason ? { path: full(rel), outcome, reason } : { path: full(rel), outcome });
  const leftOut = /* @__PURE__ */ new Map();
  for (const rel of /* @__PURE__ */ new Set([...allLocal, ...tree.files.keys()])) {
    const why = configCategory(rel, cfg) ? null : notSyncedReason(rel, cfg);
    if (why && !leftOut.has(why.key)) leftOut.set(why.key, why.reason);
  }
  for (const [key, reason] of [...leftOut].sort(([a], [b]) => a.localeCompare(b))) note(key, "not synced", reason);
  const record = async (rel, r) => {
    const st = await adapter.stat(full(rel));
    if (st) state[rel] = { remoteId: r.id, remoteRev: rev(r), localMtime: st.mtime, localSize: st.size };
  };
  const remoteParent = async (rel) => {
    let parentId = rootId;
    let cur = "";
    for (const p of rel.split("/").slice(0, -1)) {
      cur = cur ? `${cur}/${p}` : p;
      let id = tree.folders.get(cur);
      if (!id) {
        id = await drive.createFolder(p, parentId);
        tree.folders.set(cur, id);
      }
      parentId = id;
    }
    return parentId;
  };
  const download = (rel, id) => {
    var _a2;
    (_a2 = hooks.transfer) == null ? void 0 : _a2.call(hooks, { phase: "download", path: full(rel) });
    return drive.download(id);
  };
  const write = async (rel, data) => {
    await ensureLocalDir(adapter, full(rel));
    await adapter.writeBinary(full(rel), data);
    res.needsRestart = true;
  };
  const upload = async (rel, data, remoteId) => {
    var _a2;
    (_a2 = hooks.transfer) == null ? void 0 : _a2.call(hooks, { phase: "upload", path: full(rel) });
    return remoteId ? drive.updateFile(remoteId, data) : drive.createFile(rel.split("/").pop(), await remoteParent(rel), data);
  };
  const differsFromDrive = async (rel, local2, r) => {
    if (r.size !== void 0 && Number(r.size) !== local2.byteLength) return { differs: true };
    if (r.md5Checksum) return { differs: md5Hex(local2) !== r.md5Checksum.toLowerCase() };
    const data = await download(rel, r.id);
    return { differs: !sameBytes(local2, data), data };
  };
  const changedLocally = async (rel, s) => {
    const st = await adapter.stat(full(rel));
    return !st || st.mtime !== s.localMtime || st.size !== s.localSize;
  };
  const syncPluginList = async (rel, r, s) => {
    const hasLocal = local.has(rel);
    const L = hasLocal ? parseIds(await adapter.read(full(rel))) : null;
    const R = r ? parseIds(dec.decode(await download(rel, r.id))) : null;
    if (hasLocal && L === null) throw new Error("Local community-plugins.json is not valid JSON");
    const lChanged = hasLocal && (!s || await changedLocally(rel, s));
    const rChanged = !!r && (!s || rev(r) !== s.remoteRev || r.id !== s.remoteId);
    if (!lChanged && !rChanged) return;
    const fromDrive = R !== null && (!s || !lChanged || L === null);
    const merged = fromDrive ? mergePluginLists(R, L != null ? L : [], keepLocal) : mergePluginLists(L != null ? L : [], L != null ? L : [], keepLocal);
    if (!merged.includes("gsync")) merged.push("gsync");
    if (L === null || !sameSet(L, merged)) await write(rel, enc.encode(JSON.stringify(merged, null, 2)).buffer);
    const forDrive = mergePluginLists(merged, R != null ? R : [], keepLocal);
    let updated = r;
    if (!R || !sameSet(R, forDrive)) {
      updated = await upload(rel, enc.encode(JSON.stringify(forDrive, null, 2)).buffer, r == null ? void 0 : r.id);
      res.uploaded++;
      note(rel, "uploaded");
    } else if (fromDrive) {
      res.downloaded++;
      note(rel, "downloaded");
    }
    if (updated) await record(rel, updated);
  };
  const paths = Array.from(/* @__PURE__ */ new Set([...local, ...remote.keys(), ...Object.keys(state)])).sort();
  const work = () => res.uploaded + res.downloaded + res.deleted;
  let lastCheckpointWork = 0;
  let lastCheckpointAt = Date.now();
  for (const [i, rel] of paths.entries()) {
    (_a = hooks.progress) == null ? void 0 : _a.call(hooks, i, paths.length);
    if (hooks.checkpoint && (work() - lastCheckpointWork >= 10 || work() > lastCheckpointWork && Date.now() - lastCheckpointAt > 5e3)) {
      await hooks.checkpoint();
      lastCheckpointWork = work();
      lastCheckpointAt = Date.now();
    }
    try {
      if (!configCategory(rel, cfg)) continue;
      res.checked++;
      const hasLocal = local.has(rel);
      const r = remote.get(rel);
      const s = state[rel];
      const st = hasLocal ? await adapter.stat(full(rel)) : null;
      if (opts.maxBytes > 0 && (st && st.size > opts.maxBytes || r && Number((_b = r.size) != null ? _b : 0) > opts.maxBytes)) {
        res.skipped.push(full(rel));
        const size = Math.max((_c = st == null ? void 0 : st.size) != null ? _c : 0, Number((_d = r == null ? void 0 : r.size) != null ? _d : 0));
        note(rel, "skipped", `${(size / 1048576).toFixed(1)} MB, over the ${(opts.maxBytes / 1048576).toFixed(0)} MB file size limit`);
        continue;
      }
      if (rel === "community-plugins.json") {
        await syncPluginList(rel, r, s);
        continue;
      }
      if (hasLocal && r) {
        const lChanged = !s || await changedLocally(rel, s);
        const rChanged = !s || rev(r) !== s.remoteRev || r.id !== s.remoteId;
        if (!s) {
          const { differs, data } = await differsFromDrive(rel, await adapter.readBinary(full(rel)), r);
          if (differs) {
            await write(rel, data != null ? data : await download(rel, r.id));
            res.downloaded++;
            note(rel, "downloaded");
          }
          await record(rel, r);
        } else if (lChanged) {
          await record(rel, await upload(rel, await adapter.readBinary(full(rel)), r.id));
          res.uploaded++;
          note(rel, "uploaded");
        } else if (rChanged) {
          await write(rel, await download(rel, r.id));
          await record(rel, r);
          res.downloaded++;
          note(rel, "downloaded");
        }
      } else if (hasLocal) {
        if (s && opts.propagateDeletes && !await changedLocally(rel, s)) {
          await adapter.remove(full(rel));
          delete state[rel];
          res.deleted++;
          res.needsRestart = true;
          note(rel, "deleted here", "removed on another device");
        } else {
          await record(rel, await upload(rel, await adapter.readBinary(full(rel))));
          res.uploaded++;
          note(rel, "uploaded");
        }
      } else if (r) {
        if (s && opts.propagateDeletes && rev(r) === s.remoteRev) {
          await drive.trash(r.id);
          delete state[rel];
          res.deleted++;
          note(rel, "moved to Drive trash", "removed on this device");
        } else {
          await write(rel, await download(rel, r.id));
          await record(rel, r);
          res.downloaded++;
          note(rel, "downloaded");
        }
      } else {
        delete state[rel];
      }
    } catch (e) {
      res.errors.push(`${configDir}/${rel}: ${e.message}`);
      note(rel, "failed", e.message);
    }
  }
  (_e = hooks.progress) == null ? void 0 : _e.call(hooks, paths.length, paths.length);
  return res;
}

// src/teams-offer.ts
var TEAMS_PLUGIN_ID = "gsync-teams";
var TEAMS_URL = "https://idcomm.tech/gsync-teams";
var TEAMS_NEEDED = "Folders in Shared Drives need the GSync Teams add-on.";
function teamsOffer(active, installed) {
  if (active) return "none";
  return installed ? "activate" : "get";
}
function isTeamsInstalled(app) {
  var _a;
  const plugins = app.plugins;
  return !!((_a = plugins == null ? void 0 : plugins.manifests) == null ? void 0 : _a[TEAMS_PLUGIN_ID]);
}
function appendTeamsLink(el, offer) {
  if (offer === "none") return;
  if (offer === "activate") el.appendText(" Turn on GSync Teams in Community plugins and activate its license in its settings.");
  el.appendText(" ");
  el.createEl("a", { text: offer === "get" ? "Get GSync Teams" : "Get a license", href: TEAMS_URL });
}

// src/settings.ts
var cleanPath = (v) => v.trim().replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/^\/+|\/+$/g, "");
var DONATE_URL = "https://www.paypal.com/donate/?hosted_button_id=N8NVQRB353E2G";
var DEFAULT_SETTINGS = {
  clientId: "",
  clientSecret: "",
  refreshToken: "",
  redirectUri: DEFAULT_REDIRECT,
  remoteFolder: "",
  autoSyncMinutes: 10,
  syncOnStartup: true,
  propagateDeletes: true,
  excludes: "# One rule per line. Hidden files/folders and the vault config folder are always skipped.\n# Examples:  node_modules/   /Templates/   *.tmp   desktop.ini\ndesktop.ini\nThumbs.db\n",
  maxFileSizeMB: 1000,
  transferChunkSizeMiB: DEFAULT_TRANSFER_CHUNK_MIB,
  pairs: [],
  configSync: { ...DEFAULT_CONFIG_SYNC }
};
var GSyncSettingTab = class extends import_obsidian3.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    this.refresh();
  }
  /** Rebuilds the settings UI (also called after sign-in completes). */
  refresh() {
    const { containerEl } = this;
    const s = this.plugin.settings;
    containerEl.empty();
    void this.plugin.prepareSignInLink();
    new import_obsidian3.Setting(containerEl).setName("Google account").setHeading();
    new import_obsidian3.Setting(containerEl).setName("OAuth client ID").setDesc("From Google Cloud Console: Credentials, OAuth client ID (type: Web application).").addText(
      (t) => t.setValue(s.clientId).onChange(async (v) => {
        s.clientId = v.trim();
        await this.plugin.saveAll();
        void this.plugin.prepareSignInLink();
      })
    );
    new import_obsidian3.Setting(containerEl).setName("OAuth client secret").addText((t) => {
      t.inputEl.type = "password";
      t.setValue(s.clientSecret).onChange(async (v) => {
        s.clientSecret = v.trim();
        await this.plugin.saveAll();
      });
    });
    const status = new import_obsidian3.Setting(containerEl).setName("Status").setDesc(s.refreshToken ? "Signed in." : "Not signed in.");
    status.addButton(
      (b) => b.setButtonText(s.refreshToken ? "Sign in again" : "Sign in with Google").setCta().onClick(() => {
        if (!s.clientId || !s.clientSecret) {
          new import_obsidian3.Notice("Enter the client ID and secret first.");
          return;
        }
        this.plugin.startSignIn();
      })
    );
    if (s.refreshToken) {
      status.addButton(
        (b) => b.setButtonText("Copy refresh token").onClick(async () => {
          await navigator.clipboard.writeText(s.refreshToken);
          new import_obsidian3.Notice("Refresh token copied. Keep it private.");
        })
      );
      status.addButton(
        (b) => b.setButtonText("Sign out").onClick(async () => {
          s.refreshToken = "";
          this.plugin.setAccessToken("", 0);
          await this.plugin.saveAll();
          this.refresh();
        })
      );
    }
    new import_obsidian3.Setting(containerEl).setName("Refresh token (manual)").setDesc("Optional. Paste a token from another device instead of signing in here.").addText((t) => {
      t.inputEl.type = "password";
      t.setValue(s.refreshToken).onChange(async (v) => {
        s.refreshToken = v.trim();
        this.plugin.setAccessToken("", 0);
        await this.plugin.saveAll();
      });
    });
    new import_obsidian3.Setting(containerEl).setName("Sign-in redirect page").setDesc("Must exactly match an authorized redirect URI on your OAuth client. Leave the default unless you host your own copy of callback.html.").addText(
      (t) => t.setValue(s.redirectUri).onChange(async (v) => {
        s.redirectUri = v.trim() || DEFAULT_REDIRECT;
        await this.plugin.saveAll();
        void this.plugin.prepareSignInLink();
      })
    );
    new import_obsidian3.Setting(containerEl).setName("Sync").setHeading();
    new import_obsidian3.Setting(containerEl).setName("Sync now").setDesc('Also available from the ribbon icon and the command palette ("GSync: Sync now").').addButton(
      (b) => b.setButtonText("Sync now").setCta().onClick(async () => {
        b.setDisabled(true).setButtonText("Syncing\u2026");
        try {
          await this.plugin.sync(false);
        } finally {
          b.setDisabled(false).setButtonText("Sync now");
        }
      })
    );
    const main = new import_obsidian3.Setting(containerEl).setName("Google Drive folder").setDesc(this.folderDesc('Whole vault. Path under "My Drive", e.g. Obsidian/Notes (created if missing), or a folder link / id:<folderId> for a folder shared with you.', "main", s.remoteFolder)).addText(
      (t) => t.setValue(s.remoteFolder).onChange(async (v) => {
        const next = cleanPath(v);
        if (next !== s.remoteFolder) this.plugin.state = {};
        s.remoteFolder = next;
        await this.plugin.saveAll();
      })
    );
    this.addAccessButton(main, s.remoteFolder);
    new import_obsidian3.Setting(containerEl).setName("More folders").setHeading();
    const moreDesc = createFragment();
    moreDesc.appendText(
      'Sync a vault folder with a different Drive folder, e.g. vault "Work" with a folder your team shares. The whole-vault folder above leaves these vault folders alone. For a folder shared with you or under Computers, paste its drive.google.com link. Folders in Shared Drives ("Shared drives/<drive name>/<folder>") need the GSync Teams add-on.'
    );
    appendTeamsLink(moreDesc, this.plugin.teamsOffer());
    new import_obsidian3.Setting(containerEl).setDesc(moreDesc);
    for (const pair of s.pairs) {
      const row = new import_obsidian3.Setting(containerEl).setName(pair.local ? `Vault folder: ${pair.local}` : "New folder pair").setDesc(this.folderDesc("", pair.id, pair.remote)).addText(
        (t) => t.setPlaceholder("Vault folder, e.g. Work").setValue(pair.local).onChange(async (v) => {
          const next = cleanPath(v);
          if (next !== pair.local) delete this.plugin.pairStates[pair.id];
          pair.local = next;
          await this.plugin.saveAll();
        })
      ).addText(
        (t) => t.setPlaceholder("Drive folder").setValue(pair.remote).onChange(async (v) => {
          const next = cleanPath(v);
          if (next !== pair.remote) delete this.plugin.pairStates[pair.id];
          pair.remote = next;
          await this.plugin.saveAll();
        })
      );
      this.addAccessButton(row, pair.remote);
      row.addExtraButton(
        (b) => b.setIcon("trash").setTooltip("Stop syncing this folder (no files are deleted)").onClick(async () => {
          s.pairs = s.pairs.filter((p) => p !== pair);
          delete this.plugin.pairStates[pair.id];
          await this.plugin.saveAll();
          this.refresh();
        })
      );
    }
    new import_obsidian3.Setting(containerEl).addButton(
      (b) => b.setButtonText("Add a folder").onClick(async () => {
        s.pairs.push({ id: crypto.randomUUID(), local: "", remote: "" });
        await this.plugin.saveAll();
        this.refresh();
      })
    );
    new import_obsidian3.Setting(containerEl).setName("Auto-sync every (minutes)").setDesc("0 turns auto-sync off.").addText(
      (t) => t.setValue(String(s.autoSyncMinutes)).onChange(async (v) => {
        const n = Math.max(0, parseInt(v, 10) || 0);
        s.autoSyncMinutes = n;
        await this.plugin.saveAll();
        this.plugin.scheduleAutoSync();
      })
    );
    new import_obsidian3.Setting(containerEl).setName("Sync when Obsidian starts").addToggle(
      (t) => t.setValue(s.syncOnStartup).onChange(async (v) => {
        s.syncOnStartup = v;
        await this.plugin.saveAll();
      })
    );
    new import_obsidian3.Setting(containerEl).setName("Sync deletions").setDesc("Deleting a note on one side moves it to the trash on the other (Drive trash / Obsidian trash). Off = deleted files come back on next sync.").addToggle(
      (t) => t.setValue(s.propagateDeletes).onChange(async (v) => {
        s.propagateDeletes = v;
        await this.plugin.saveAll();
      })
    );
    new import_obsidian3.Setting(containerEl).setName("Max file size (MB)").setDesc("Larger files are skipped (listed in the sync notice). Large files go in pieces of 4 MB. 0 = no limit.").addText(
      (t) => t.setValue(String(s.maxFileSizeMB)).onChange(async (v) => {
        s.maxFileSizeMB = Math.max(0, parseInt(v, 10) || 0);
        await this.plugin.saveAll();
      })
    );
    new import_obsidian3.Setting(containerEl).setName("Transfer chunk size (MiB)").setDesc("Android downloads and uploads. Larger blocks reduce requests but use more memory. Applies to the next file transfer; smaller files use a single block.").addDropdown((dropdown) => {
      for (const size of TRANSFER_CHUNK_OPTIONS_MIB) dropdown.addOption(String(size), String(size));
      dropdown.setValue(String(normalizeTransferChunkSizeMiB(s.transferChunkSizeMiB))).onChange(async (value) => {
        s.transferChunkSizeMiB = normalizeTransferChunkSizeMiB(Number(value));
        await this.plugin.saveAll();
      });
    });
    new import_obsidian3.Setting(containerEl).setName("Exclude").setDesc("Folder names (node_modules/, any depth), /Top/level/ paths, *.ext patterns, or file names. Excluded folders aren't scanned in Drive.").addTextArea((t) => {
      t.inputEl.rows = 6;
      t.setValue(s.excludes).onChange(async (v) => {
        s.excludes = v;
        await this.plugin.saveAll();
      });
    });
    new import_obsidian3.Setting(containerEl).setName("Reset sync state").setDesc("Forgets what was synced. Next sync compares every file by content; nothing is deleted.").addButton(
      (b) => b.setButtonText("Reset").onClick(async () => {
        this.plugin.state = {};
        this.plugin.pairStates = {};
        this.plugin.configState = {};
        await this.plugin.saveAll();
        new import_obsidian3.Notice("Sync state reset.");
      })
    );
    this.settingsSyncSection(containerEl);
    new import_obsidian3.Setting(containerEl).setName("Support").setHeading();
    new import_obsidian3.Setting(containerEl).setName("Support GSync").setDesc("GSync is free and open source. If it saves you a subscription, you can chip in to support development.").addButton(
      (b) => b.setButtonText("Donate via PayPal").onClick(() => {
        window.open(DONATE_URL);
      })
    );
  }
  /** Description for a folder row, including this device's access from the last sync. */
  folderDesc(text, pairId, remote) {
    const frag = createFragment();
    if (text) frag.appendText(text);
    const access = this.plugin.access.get(pairId);
    const notes = [];
    if (access && !access.canEdit) notes.push("View only: Drive changes download here; edits on this device stay local.");
    const needsTeams = isSharedDrivePath(remote) && !this.plugin.isTeams();
    if (needsTeams) notes.push(TEAMS_NEEDED);
    for (const n of notes) {
      if (frag.childNodes.length) frag.createEl("br");
      frag.appendText(n);
    }
    if (needsTeams) appendTeamsLink(frag, this.plugin.teamsOffer());
    return frag;
  }
  /** The GSync Teams add-on adds a "manage access" button to each folder. */
  addAccessButton(setting, remote) {
    const teams = this.plugin.teams;
    if (!teams || !remote) return;
    setting.addExtraButton(
      (b) => b.setIcon("users").setTooltip("Manage who can access this Drive folder (GSync Teams)").onClick(() => teams.manageAccess(remote))
    );
  }
  settingsSyncSection(containerEl) {
    const c = this.plugin.settings.configSync;
    new import_obsidian3.Setting(containerEl).setName("Plugins and preferences").setHeading();
    new import_obsidian3.Setting(containerEl).setName("Sync settings and plugins").setDesc(
      "Keeps Obsidian settings, themes and community plugins the same on every device, using the vault's config folder inside the whole-vault Drive folder. The first time you turn this on, this device takes the settings already in Drive. GSync's own settings and each device's window layout are never synced. Restart Obsidian after changes arrive."
    ).addToggle(
      (t) => t.setValue(c.enabled).onChange(async (v) => {
        c.enabled = v;
        await this.plugin.saveAll();
        this.refresh();
      })
    );
    if (!c.enabled) return;
    const toggle = (key, name, desc) => new import_obsidian3.Setting(containerEl).setName(name).setDesc(desc).addToggle(
      (t) => t.setValue(c[key]).onChange(async (v) => {
        c[key] = v;
        await this.plugin.saveAll();
      })
    );
    toggle("core", "Core settings and hotkeys", "Editor, files and links, hotkeys, core plugins and their options.");
    toggle("appearance", "Appearance", "Theme choice, installed themes and CSS snippets.");
    toggle("pluginList", "Enabled plugins list", "Which community plugins are turned on.");
    toggle("plugins", "Installed plugins", "Community plugins and their settings.");
    new import_obsidian3.Setting(containerEl).setName("Keep these plugins separate").setDesc("One plugin folder name per line (as in the config folder's plugins/ folder). These plugins, and whether they're turned on, stay separate on each device.").addTextArea((t) => {
      t.inputEl.rows = 4;
      t.setPlaceholder("One per line, e.g. obsidian-git").setValue(c.excludedPlugins).onChange(async (v) => {
        c.excludedPlugins = v;
        await this.plugin.saveAll();
      });
    });
  }
};

// src/sync.ts
var import_obsidian4 = require("obsidian");

// src/local-files.ts
var LOCAL_READ_CHUNK_SIZE = 1024 * 1024;
function sameStat(a, b) {
  return a === null ? b === null : b !== null && a.type === b.type && a.size === b.size && a.mtime === b.mtime;
}
async function assertLocalUnchanged(adapter, path, expected) {
  if (expected && expected.type !== "file") throw new Error("Destination is not a file");
  if (!sameStat(expected, await adapter.stat(path))) throw new Error("Local file changed during sync; retry sync");
}
async function* readLocalChunks(adapter, path, chunkSize = LOCAL_READ_CHUNK_SIZE) {
  assertTransferChunkBytes(chunkSize);
  const before = await adapter.stat(path);
  if (!before || before.type !== "file") throw new Error("Local file is missing");
  const response = await fetch(adapter.getResourcePath(path), { cache: "no-store" });
  if (!response.ok || !response.body) throw new Error("Cannot stream local file");
  const reader = response.body.getReader();
  let buffer = new Uint8Array(chunkSize);
  let used = 0;
  let total = 0;
  try {
    for (; ; ) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > before.size) throw new Error("Local file changed during read");
      let offset = 0;
      while (offset < value.byteLength) {
        if (used === buffer.length) {
          yield buffer.buffer;
          buffer = new Uint8Array(chunkSize);
          used = 0;
        }
        const count = Math.min(buffer.length - used, value.byteLength - offset);
        buffer.set(value.subarray(offset, offset + count), used);
        offset += count;
        used += count;
      }
    }
    if (total !== before.size) throw new Error("Incomplete local file stream");
    await assertLocalUnchanged(adapter, path, before);
    if (used) yield used === buffer.length ? buffer.buffer : buffer.slice(0, used).buffer;
  } finally {
    await reader.cancel().catch(() => void 0);
    reader.releaseLock();
  }
}

// src/android-files.ts
var ADAPTER_SINGLE_WRITE_BYTES = 5 * 1024 * 1024;
function nativeFilesystem() {
  var _a;
  const cap = window.Capacitor;
  const fs = (_a = cap == null ? void 0 : cap.Plugins) == null ? void 0 : _a.Filesystem;
  return fs && typeof fs.writeFile === "function" ? fs : null;
}
function toBase64(bytes) {
  const parts = [];
  const step = 3 * 16384;
  for (let i = 0; i < bytes.length; i += step) {
    const slice = bytes.subarray(i, i + step);
    let binary = "";
    for (let j = 0; j < slice.length; j += 8192) binary += String.fromCharCode(...slice.subarray(j, j + 8192));
    parts.push(btoa(binary));
  }
  return parts.join("");
}
var WHOLE_FILE_LIMIT_BYTES = 64 * 1024 * 1024;
var APPEND_UNRELIABLE_KEY = "gsync:append-unreliable";
function remembered() {
  try {
    return window.localStorage.getItem(APPEND_UNRELIABLE_KEY) === "1";
  } catch (e) {
    return false;
  }
}
var appendUnreliable = remembered();
function markAppendUnreliable() {
  appendUnreliable = true;
  try {
    window.localStorage.setItem(APPEND_UNRELIABLE_KEY, "1");
  } catch (e) {
  }
}
var AppendMismatchError = class extends Error {
  constructor(expected, actual, chunk, chunkBytes) {
    super(`Incomplete staged file: expected ${expected} bytes after chunk ${chunk} (${chunkBytes} bytes), device reports ${actual != null ? actual : "no file"}`);
    this.expected = expected;
    this.actual = actual;
    this.chunk = chunk;
    this.chunkBytes = chunkBytes;
  }
};
var AndroidFiles = class {
  constructor(adapter, configDir) {
    this.adapter = adapter;
    this.blockedPaths = /* @__PURE__ */ new Set();
    this.root = `${configDir}/plugins/gsync/transfers`;
    if (typeof adapter.appendBinary !== "function") throw new Error("Android streaming requires Obsidian 1.12.3 or later");
  }
  assertUnchanged(path, expected) {
    return assertLocalUnchanged(this.adapter, path, expected);
  }
  async mkdir(path) {
    const parts = path.split("/");
    for (let i = 1; i <= parts.length; i++) {
      const prefix = parts.slice(0, i).join("/");
      if (!await this.adapter.exists(prefix)) await this.adapter.mkdir(prefix).catch(async (e) => { if (!await this.adapter.exists(prefix)) throw e; });
    }
  }
  async checkedCopy(source, target) {
    var _a;
    const before = await this.adapter.stat(source);
    if (!before || before.type !== "file") throw new Error("Copy source missing");
    await this.adapter.copy(source, target);
    if (((_a = await this.adapter.stat(target)) == null ? void 0 : _a.size) !== before.size) throw new Error("Incomplete native file copy");
    await this.assertUnchanged(source, before);
  }
  readChunks(path, chunkSize = LOCAL_READ_CHUNK_SIZE) {
    return readLocalChunks(this.adapter, path, chunkSize);
  }
  async equal(a, b) {
    var _a;
    const sa = await this.adapter.stat(a), sb = await this.adapter.stat(b);
    if (!sa || !sb) throw new Error("File missing during comparison");
    if (sa.size !== sb.size) return false;
    const right = this.readChunks(b)[Symbol.asyncIterator]();
    try {
      for await (const left of this.readChunks(a)) {
        const next = await right.next();
        if (next.done || left.byteLength !== next.value.byteLength) return false;
        const x = new Uint8Array(left), y = new Uint8Array(next.value);
        for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
      }
      return (await right.next()).done === true;
    } finally {
      await ((_a = right.return) == null ? void 0 : _a.call(right, void 0));
    }
  }
  /**
   * Download into a private staging file. Normally each chunk is appended as it arrives, so
   * memory use stays at one chunk. Some Android devices report a wrong size after appendBinary
   * (GitHub issue #5); when that happens and `again` can restart the download, GSync switches to
   * writing whole files (up to WHOLE_FILE_LIMIT_BYTES) on this device from then on.
   */
  async stage(chunks, again) {
    if (!appendUnreliable) {
      try {
        return await this.stageWith(chunks, false);
      } catch (e) {
        if (!(e instanceof AppendMismatchError) || !again) throw e;
        markAppendUnreliable();
        console.warn(`GSync: ${e.message}. Switching to whole-file writes on this device.`);
        chunks = again();
      }
    }
    return this.stageWith(chunks, true);
  }
  /** stat() can lag behind a write on some devices: re-check briefly before calling it a mismatch. */
  async settledSize(path, expected) {
    var _a;
    let size;
    for (let attempt = 0; ; attempt++) {
      size = (_a = await this.adapter.stat(path)) == null ? void 0 : _a.size;
      if (size === expected || attempt === 5) return size;
      await new Promise((r) => window.setTimeout(r, 40 * 2 ** attempt));
    }
  }
  /**
   * Write a whole file in one native call. Obsidian's mobile adapter turns writeBinary of
   * ADAPTER_SINGLE_WRITE_BYTES or more into 1 MiB native appends, and on devices where appending
   * is broken (GitHub issue #5: only the first MiB lands) that loses data. Returns true when the
   * direct native write was used.
   */
  async writeWhole(path, data) {
    var _a;
    const internals = this.adapter;
    const native = nativeFilesystem();
    if (data.byteLength >= ADAPTER_SINGLE_WRITE_BYTES && native && ((_a = internals.fs) == null ? void 0 : _a.dir) !== void 0 && typeof internals.getFullPath === "function") {
      await native.writeFile({ directory: internals.fs.dir, path: internals.getFullPath(path), data: toBase64(data) });
      return true;
    }
    await this.adapter.writeBinary(path, data.buffer);
    return false;
  }
  async stageWith(chunks, whole) {
    const dir = `${this.root}/transfer-${crypto.randomUUID()}`;
    await this.mkdir(dir);
    const path = `${dir}/data`, backup = `${dir}/original`, journal = `${dir}/journal.json`;
    try {
      let size = 0, count = 0;
      if (whole) {
        const parts = [];
        for await (const chunk of chunks) {
          if (chunk.byteLength > MAX_TRANSFER_CHUNK_BYTES) throw new Error("Oversized download chunk");
          size += chunk.byteLength;
          if (size > WHOLE_FILE_LIMIT_BYTES) throw new Error(`File is larger than ${WHOLE_FILE_LIMIT_BYTES / 1048576} MiB, the most this device can sync because its storage reports wrong sizes for appended files (see GSync issue #5)`);
          parts.push(chunk);
        }
        const data = new Uint8Array(size);
        let offset = 0;
        for (const part of parts.splice(0)) {
          data.set(new Uint8Array(part), offset);
          offset += part.byteLength;
        }
        const native = await this.writeWhole(path, data);
        const actual = await this.settledSize(path, size);
        if (actual !== size) throw new Error(`Incomplete staged file: wrote ${size} bytes${native ? " in one native write" : ""}, device reports ${actual != null ? actual : "no file"}`);
      } else {
        await this.adapter.writeBinary(path, new ArrayBuffer(0));
        for await (const chunk of chunks) {
          if (chunk.byteLength > MAX_TRANSFER_CHUNK_BYTES) throw new Error("Oversized download chunk");
          await this.adapter.appendBinary(path, chunk);
          size += chunk.byteLength;
          count++;
          const actual = await this.settledSize(path, size);
          if (actual !== size) throw new AppendMismatchError(size, actual, count, chunk.byteLength);
        }
      }
    } catch (e) {
      await this.adapter.rmdir(dir, true).catch(() => void 0);
      throw e;
    }
    return {
      path,
      dispose: async () => {
        if (await this.adapter.exists(dir) && !await this.adapter.exists(journal) && !await this.adapter.exists(`${dir}/recovered.json`)) await this.adapter.rmdir(dir, true);
      },
      install: async (target, expected) => {
        var _a, _b, _c;
        await this.assertUnchanged(target, expected);
        const parent = target.split("/").slice(0, -1).join("/");
        if (parent) await this.mkdir(parent);
        if (expected) {
          await this.checkedCopy(target, backup);
          if (((_a = await this.adapter.stat(backup)) == null ? void 0 : _a.size) !== expected.size) throw new Error("Incomplete backup");
          await this.assertUnchanged(target, expected);
        }
        const pending = `${dir}/journal.pending`;
        await this.adapter.write(pending, JSON.stringify({ target, hadOriginal: expected !== null }));
        await this.adapter.rename(pending, journal);
        try {
          await this.assertUnchanged(target, expected);
        } catch (e) {
          await this.adapter.remove(journal);
          throw e;
        }
        try {
          await this.checkedCopy(path, target);
          if (((_b = await this.adapter.stat(target)) == null ? void 0 : _b.size) !== ((_c = await this.adapter.stat(path)) == null ? void 0 : _c.size)) throw new Error("Incomplete installed file");
          await this.adapter.remove(journal);
        } catch (e) {
          await this.recover();
          throw e;
        }
        await this.adapter.rmdir(dir, true).catch(() => void 0);
      }
    };
  }
  async recover() {
    const warnings = [];
    if (!await this.adapter.exists(this.root)) return warnings;
    for (const dir of (await this.adapter.list(this.root)).folders) {
      if (!dir.startsWith(`${this.root}/transfer-`) || dir.slice(this.root.length + 1).includes("/")) continue;
      const journal = `${dir}/journal.json`, backup = `${dir}/original`;
      if (await this.adapter.exists(journal)) {
        let recoveryTarget;
        try {
          const entry = JSON.parse(await this.adapter.read(journal));
          if (!entry || typeof entry !== "object" || !("target" in entry) || typeof entry.target !== "string" || !("hadOriginal" in entry) || typeof entry.hadOriginal !== "boolean") throw new Error("Invalid recovery journal");
          const target = entry.target;
          recoveryTarget = target;
          if (!target || target.includes("\\") || target.split("/").some((p) => !p || p.startsWith("."))) throw new Error("Invalid recovery path");
          if (entry.hadOriginal && !await this.adapter.exists(backup)) throw new Error("Recovery backup missing");
          let retained = `${dir}/retained-target`;
          if (await this.adapter.exists(retained)) retained += `-${crypto.randomUUID()}`;
          if (await this.adapter.exists(target)) {
            const pending = `${dir}/retained-${crypto.randomUUID()}.pending`;
            await this.checkedCopy(target, pending);
            await this.adapter.rename(pending, retained);
          }
          if (entry.hadOriginal) await this.checkedCopy(backup, target);
          else if (await this.adapter.exists(target)) await this.adapter.remove(target);
          await this.adapter.write(`${dir}/recovered.json`, JSON.stringify({ target }));
          await this.adapter.remove(journal);
          this.blockedPaths.delete(target);
          warnings.push(`Interrupted transfer recovered; copies retained at ${dir}`);
          continue;
        } catch (e) {
          if (recoveryTarget) this.blockedPaths.add(recoveryTarget);
          warnings.push(`Transfer recovery needs attention; copies preserved at ${dir}`);
          continue;
        }
      }
      if (!await this.adapter.exists(`${dir}/recovered.json`)) await this.adapter.rmdir(dir, true);
    }
    return warnings;
  }
};

// node_modules/@noble/hashes/sha2.js
var SHA256_K = /* @__PURE__ */ Uint32Array.from([
  1116352408,
  1899447441,
  3049323471,
  3921009573,
  961987163,
  1508970993,
  2453635748,
  2870763221,
  3624381080,
  310598401,
  607225278,
  1426881987,
  1925078388,
  2162078206,
  2614888103,
  3248222580,
  3835390401,
  4022224774,
  264347078,
  604807628,
  770255983,
  1249150122,
  1555081692,
  1996064986,
  2554220882,
  2821834349,
  2952996808,
  3210313671,
  3336571891,
  3584528711,
  113926993,
  338241895,
  666307205,
  773529912,
  1294757372,
  1396182291,
  1695183700,
  1986661051,
  2177026350,
  2456956037,
  2730485921,
  2820302411,
  3259730800,
  3345764771,
  3516065817,
  3600352804,
  4094571909,
  275423344,
  430227734,
  506948616,
  659060556,
  883997877,
  958139571,
  1322822218,
  1537002063,
  1747873779,
  1955562222,
  2024104815,
  2227730452,
  2361852424,
  2428436474,
  2756734187,
  3204031479,
  3329325298
]);
var SHA256_W = /* @__PURE__ */ new Uint32Array(64);
var SHA2_32B = class extends HashMD {
  constructor(outputLen, IV) {
    super(64, outputLen, 8, false);
    // We cannot use array here since array allows indexing by variable
    // which means optimizer/compiler cannot use registers.
    // Numeric initializers matter: starting the fields as `undefined` changes
    // V8's field representation and makes sha256 3x slower (measured).
    __publicField(this, "A", 0);
    __publicField(this, "B", 0);
    __publicField(this, "C", 0);
    __publicField(this, "D", 0);
    __publicField(this, "E", 0);
    __publicField(this, "F", 0);
    __publicField(this, "G", 0);
    __publicField(this, "H", 0);
    this.A = IV[0] | 0;
    this.B = IV[1] | 0;
    this.C = IV[2] | 0;
    this.D = IV[3] | 0;
    this.E = IV[4] | 0;
    this.F = IV[5] | 0;
    this.G = IV[6] | 0;
    this.H = IV[7] | 0;
  }
  get() {
    const { A, B, C, D, E, F, G, H } = this;
    return [A, B, C, D, E, F, G, H];
  }
  // prettier-ignore
  set(A, B, C, D, E, F, G, H) {
    this.A = A | 0;
    this.B = B | 0;
    this.C = C | 0;
    this.D = D | 0;
    this.E = E | 0;
    this.F = F | 0;
    this.G = G | 0;
    this.H = H | 0;
  }
  _cloneInto(to) {
    (to || (to = new this.constructor())).set(...this.get());
    return this._cloneIntoMeta(to);
  }
  process(view, offset) {
    for (let i = 0; i < 16; i++, offset += 4)
      SHA256_W[i] = view.getUint32(offset, false);
    for (let i = 16; i < 64; i++) {
      const W15 = SHA256_W[i - 15];
      const W2 = SHA256_W[i - 2];
      const s0 = rotr(W15, 7) ^ rotr(W15, 18) ^ W15 >>> 3;
      const s1 = rotr(W2, 17) ^ rotr(W2, 19) ^ W2 >>> 10;
      SHA256_W[i] = s1 + SHA256_W[i - 7] + s0 + SHA256_W[i - 16] | 0;
    }
    let { A, B, C, D, E, F, G, H } = this;
    for (let i = 0; i < 64; i++) {
      const sigma1 = rotr(E, 6) ^ rotr(E, 11) ^ rotr(E, 25);
      const T1 = H + sigma1 + Chi(E, F, G) + SHA256_K[i] + SHA256_W[i] | 0;
      const sigma0 = rotr(A, 2) ^ rotr(A, 13) ^ rotr(A, 22);
      const T2 = sigma0 + Maj(A, B, C) | 0;
      H = G;
      G = F;
      F = E;
      E = D + T1 | 0;
      D = C;
      C = B;
      B = A;
      A = T1 + T2 | 0;
    }
    A = A + this.A | 0;
    B = B + this.B | 0;
    C = C + this.C | 0;
    D = D + this.D | 0;
    E = E + this.E | 0;
    F = F + this.F | 0;
    G = G + this.G | 0;
    H = H + this.H | 0;
    this.set(A, B, C, D, E, F, G, H);
  }
  roundClean() {
    clean(SHA256_W);
  }
  destroy() {
    this.destroyed = true;
    this.set(0, 0, 0, 0, 0, 0, 0, 0);
    clean(this.buffer);
  }
};
var _SHA256 = class extends SHA2_32B {
  constructor() {
    super(32, SHA256_IV);
  }
};
var sha256 = /* @__PURE__ */ createHasher(
  () => new _SHA256(),
  /* @__PURE__ */ oidNist(1)
);

// src/checksum.ts
function validSha256(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}
async function hashLocalFile(adapter, path, onProgress) {
  const hash = sha256.create();
  let bytes = 0;
  onProgress == null ? void 0 : onProgress(0);
  try {
    for await (const chunk of readLocalChunks(adapter, path)) {
      hash.update(new Uint8Array(chunk));
      bytes += chunk.byteLength;
      onProgress == null ? void 0 : onProgress(bytes);
    }
    return Array.from(hash.digest(), (byte) => byte.toString(16).padStart(2, "0")).join("");
  } finally {
    hash.destroy();
  }
}

// src/sync.ts
var rev2 = (f) => {
  var _a;
  return (_a = f.md5Checksum) != null ? _a : f.modifiedTime;
};
function parseExcludes(raw) {
  return raw.split("\n").map((s) => s.trim()).filter((s) => s && !s.startsWith("#"));
}
function isExcluded(path, rules, configDir) {
  if (configDir && (path === configDir || path.startsWith(configDir + "/"))) return true;
  const segments = path.split("/");
  if (segments.some((seg) => seg.startsWith("."))) return true;
  if (/^(base-desk[-\d. ]*|base-main)$/i.test(segments[0]) && (segments.length > 1 || !/\.\w+$/.test(path))) return true; // Base Desk: an unpacked copy of the plugin is not a note
  return rules.some((r) => {
    if (r.startsWith("*.")) return path.toLowerCase().endsWith(r.slice(1).toLowerCase());
    const anchored = r.replace(/^\/+|\/+$/g, "");
    if (!anchored) return false;
    if (r.startsWith("/") || anchored.includes("/")) return path === anchored || path.startsWith(anchored + "/");
    return segments.includes(anchored);
  });
}
function sameBytes2(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a);
  const y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}
function conflictPath(path) {
  const d = /* @__PURE__ */ new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}${pad(d.getMinutes())}`;
  const slash = path.lastIndexOf("/");
  const dir = slash >= 0 ? path.slice(0, slash + 1) : "";
  const file = path.slice(slash + 1);
  const dot = file.lastIndexOf(".");
  const base = dot > 0 ? file.slice(0, dot) : file;
  const ext = dot > 0 ? file.slice(dot) : "";
  return `${dir}${base} (conflict ${stamp})${ext}`;
}
function underPrefix(path, prefix) {
  return !prefix || path === prefix || path.startsWith(prefix + "/");
}
async function runSync(app, drive, settings, state, hooks, scope = { localPrefix: "", remotePath: settings.remoteFolder, otherPrefixes: [], readOnly: false }) {
  var _a;
  const vault = app.vault;
  const res = { uploaded: 0, downloaded: 0, deletedLocal: 0, deletedRemote: 0, conflicts: [], errors: [], warnings: [], skipped: [], readOnlyKept: [] };
  const prefix = scope.localPrefix.replace(/^\/+|\/+$/g, "");
  const inScope = (path) => underPrefix(path, prefix) && !scope.otherPrefixes.some((o) => o && underPrefix(path, o));
  const toRemote = (path) => prefix ? path.slice(prefix.length + 1) : path;
  const toVault = (rel) => prefix ? rel ? `${prefix}/${rel}` : prefix : rel;
  const maxBytes = Math.max(0, settings.maxFileSizeMB) * 1024 * 1024;
  const rules = parseExcludes(settings.excludes);
  const configDir = vault.configDir;
  // Base Desk: large files go in pieces on every device, not only on Android.
  const android = new AndroidFiles(vault.adapter, configDir);
  const inPieces = (...sizes) => import_obsidian4.Platform.isAndroidApp || sizes.some((n) => Number(n) >= 8 * 1024 * 1024);
  const pieceBytes = () => import_obsidian4.Platform.isAndroidApp ? transferChunkBytes(settings.transferChunkSizeMiB) : 4 * 1024 * 1024;
  if (android) res.warnings.push(...await android.recover());
  const rootId = await drive.ensureFolderPath(scope.remotePath);
  const listed = await drive.listTree(rootId, {
    skip: (rel) => {
      const path = toVault(rel);
      return isExcluded(path, rules, configDir) || !inScope(path);
    },
    progress: hooks.scanning
  });
  res.warnings.push(...listed.warnings);
  const tree = { files: /* @__PURE__ */ new Map(), folders: /* @__PURE__ */ new Map(), warnings: listed.warnings };
  for (const [rel, f] of listed.files) tree.files.set(toVault(rel), f);
  for (const [rel, id] of listed.folders) tree.folders.set(toVault(rel), id);
  const local = /* @__PURE__ */ new Map();
  for (const f of vault.getFiles()) if (inScope(f.path) && !isExcluded(f.path, rules, configDir)) local.set(f.path, f);
  const remote = tree.files;
  const record = async (path, r, expected) => {
    const st = await vault.adapter.stat(path);
    if (expected !== void 0 && !sameStat(expected, st)) throw new Error("Local file changed before recording sync; retry sync");
    if (!st) return;
    state[path] = { remoteId: r.id, remoteRev: rev2(r), localMtime: st.mtime, localSize: st.size };
  };
  // Base Desk: several small files travel at once, but folders are made one after another, so none is made twice.
  const inTurn = (fn) => {
    let last = Promise.resolve();
    return (x) => { const p = last.then(() => fn(x)); last = p.catch(() => void 0); return p; };
  };
  const ensureRemoteParent = inTurn(async (path) => {
    const parts = toRemote(path).split("/").slice(0, -1);
    let cur = prefix;
    let parentId = tree.folders.get(prefix);
    for (const p of parts) {
      cur = cur ? `${cur}/${p}` : p;
      let id = tree.folders.get(cur);
      if (!id) {
        id = await drive.createFolder(p, parentId);
        tree.folders.set(cur, id);
      }
      parentId = id;
    }
    return parentId;
  });
  const ensureLocalParent = inTurn(async (path) => {
    const parts = path.split("/").slice(0, -1);
    let cur = "";
    for (const p of parts) {
      cur = cur ? `${cur}/${p}` : p;
      if (!vault.getAbstractFileByPath(cur)) await vault.createFolder(cur);
    }
  });
  const writeLocal = async (path, data) => {
    const existing = vault.getAbstractFileByPath(path);
    if (existing instanceof import_obsidian4.TFile) await vault.modifyBinary(existing, data);
    else {
      await ensureLocalParent(path);
      await vault.createBinary(path, data);
    }
  };
  const uploadNew = async (path, data) => {
    if (scope.readOnly) throw new Error("Read-only folder: uploads are not allowed");
    const parentId = await ensureRemoteParent(path);
    const name = path.split("/").pop();
    return drive.createFile(name, parentId, data);
  };
  const downloading = (path, remote2) => {
    var _a2;
    (_a2 = hooks.transfer) == null ? void 0 : _a2.call(hooks, { phase: "download", path, bytes: 0, total: Number(remote2.size) });
    return drive.downloadChunks(remote2, (bytes, total) => {
      var _a3;
      return (_a3 = hooks.transfer) == null ? void 0 : _a3.call(hooks, { phase: "download", path, bytes, total });
    }, pieceBytes());
  };
  const downloadLocal = async (path, remote2) => {
    var _a2, _b, _c;
    if (!inPieces(remote2.size)) {
      (_a2 = hooks.transfer) == null ? void 0 : _a2.call(hooks, { phase: "download", path });
      const data = await drive.download(remote2.id);
      (_b = hooks.transfer) == null ? void 0 : _b.call(hooks, { phase: "install", path });
      return writeLocal(path, data);
    }
    const expected = await vault.adapter.stat(path);
    const staged = await android.stage(downloading(path, remote2), () => downloading(path, remote2));
    try {
      (_c = hooks.transfer) == null ? void 0 : _c.call(hooks, { phase: "install", path });
      await staged.install(path, expected);
    } finally {
      await staged.dispose();
    }
  };
  const uploadLocal = async (path, remoteId) => {
    var _a2;
    if (scope.readOnly) throw new Error("Read-only folder: uploads are not allowed");
    if (!inPieces((await vault.adapter.stat(path) || {}).size)) {
      (_a2 = hooks.transfer) == null ? void 0 : _a2.call(hooks, { phase: "upload", path });
      const file = vault.getAbstractFileByPath(path);
      if (!(file instanceof import_obsidian4.TFile)) throw new Error("Local file missing");
      const data = await vault.readBinary(file);
      return remoteId ? drive.updateFile(remoteId, data) : uploadNew(path, data);
    }
    const expected = await vault.adapter.stat(path);
    if (!expected) throw new Error("Local file missing");
    const target = remoteId ? { id: remoteId } : {
      name: path.split("/").pop(),
      parentId: await ensureRemoteParent(path)
    };
    await android.assertUnchanged(path, expected);
    const chunkSize = pieceBytes();
    const uploaded = await drive.uploadChunks(
      expected.size,
      android.readChunks(path, chunkSize),
      target,
      (bytes, total) => {
        var _a3;
        return (_a3 = hooks.transfer) == null ? void 0 : _a3.call(hooks, { phase: "upload", path, bytes, total });
      },
      chunkSize
    );
    await android.assertUnchanged(path, expected);
    return uploaded;
  };
  const localChangedSince = (f, s) => f.stat.mtime !== s.localMtime || f.stat.size !== s.localSize;
  const freeCopyPath = async (path, label) => {
    let c = conflictPath(path).replace("(conflict ", `(${label} `);
    while (await vault.adapter.exists(c) || tree.files.has(c)) {
      const suffix = "-" + crypto.randomUUID().slice(0, 8);
      const dot = c.lastIndexOf(".");
      c = dot > c.lastIndexOf("/") ? c.slice(0, dot) + suffix + c.slice(dot) : c + suffix;
    }
    return c;
  };
  const restoreFromDrive = async (path, l, r) => {
    if (l) {
      const copy = await freeCopyPath(path, "local edit");
      await vault.adapter.copy(path, copy);
      res.readOnlyKept.push(copy);
    }
    await downloadLocal(path, r);
    await record(path, r);
    res.downloaded++;
  };
  const syncReadOnly = async (path, l, r, s) => {
    if (l && r) {
      const lChanged = !s || localChangedSince(l, s);
      const rChanged = !s || rev2(r) !== s.remoteRev || r.id !== s.remoteId;
      if (!lChanged && !rChanged) return;
      if (!s && validSha256(r.sha256Checksum) && String(l.stat.size) === r.size) {
        const digest = await hashLocalFile(
          vault.adapter,
          path,
          (bytes) => {
            var _a2;
            return (_a2 = hooks.transfer) == null ? void 0 : _a2.call(hooks, { phase: "hash", path, bytes, total: l.stat.size });
          }
        );
        if (digest === r.sha256Checksum.toLowerCase()) {
          await record(path, r);
          return;
        }
      }
      if (lChanged) await restoreFromDrive(path, l, r);
      else {
        await downloadLocal(path, r);
        await record(path, r);
        res.downloaded++;
      }
    } else if (l && !r) {
      if (s && settings.propagateDeletes && !localChangedSince(l, s)) {
        await app.fileManager.trashFile(l);
        delete state[path];
        res.deletedLocal++;
      } else {
        delete state[path];
        res.readOnlyKept.push(path);
      }
    } else if (!l && r) {
      await downloadLocal(path, r);
      await record(path, r);
      res.downloaded++;
    } else {
      delete state[path];
    }
  };
  const resolveBothChanged = async (path, l, r) => {
    var _a2, _b, _c, _d, _e, _f, _g;
    const expected = await vault.adapter.stat(path);
    if (!expected || expected.type !== "file") throw new Error("Local file missing during comparison");
    let equal;
    const remoteSize = /^\d+$/.test((_a2 = r.size) != null ? _a2 : "") ? Number(r.size) : NaN;
    if (Number.isSafeInteger(remoteSize) && expected.size !== remoteSize) equal = false;
    else if (validSha256(r.sha256Checksum)) {
      const digest = await hashLocalFile(
        vault.adapter,
        path,
        (bytes) => {
          var _a3;
          return (_a3 = hooks.transfer) == null ? void 0 : _a3.call(hooks, { phase: "hash", path, bytes, total: expected.size });
        }
      );
      if (!sameRemoteVersion(r, await drive.getFile(r.id))) throw new Error("Remote file changed during comparison; retry sync");
      await assertLocalUnchanged(vault.adapter, path, expected);
      equal = digest === r.sha256Checksum.toLowerCase();
      if (equal) {
        await record(path, r, expected);
        return;
      }
    }
    if (inPieces(expected.size, r.size)) {
      const staged = await android.stage(downloading(path, r), () => downloading(path, r));
      try {
        if (equal === void 0) {
          (_b = hooks.transfer) == null ? void 0 : _b.call(hooks, { phase: "compare", path });
          equal = await android.equal(path, staged.path);
        }
        await android.assertUnchanged(path, expected);
        if (equal) {
          await record(path, r, expected);
          return;
        }
        let cPath2 = conflictPath(path);
        while (await vault.adapter.exists(cPath2) || tree.files.has(cPath2)) {
          const suffix = "-" + crypto.randomUUID();
          const dot = cPath2.lastIndexOf(".");
          cPath2 = dot > cPath2.lastIndexOf("/") ? cPath2.slice(0, dot) + suffix + cPath2.slice(dot) : cPath2 + suffix;
        }
        (_c = hooks.transfer) == null ? void 0 : _c.call(hooks, { phase: "install", path: cPath2 });
        await staged.install(cPath2, null);
        const cRemote2 = await uploadLocal(cPath2);
        await record(cPath2, cRemote2);
        await android.assertUnchanged(path, expected);
        const updated2 = await uploadLocal(path, r.id);
        await record(path, updated2);
        res.conflicts.push(path);
        return;
      } finally {
        await staged.dispose();
      }
    }
    (_d = hooks.transfer) == null ? void 0 : _d.call(hooks, { phase: equal === void 0 ? "compare" : "download", path });
    const [ld, rd] = await Promise.all([vault.readBinary(l), drive.download(r.id)]);
    await assertLocalUnchanged(vault.adapter, path, expected);
    if (equal === void 0 && sameBytes2(ld, rd)) {
      await record(path, r, expected);
      return;
    }
    const cPath = conflictPath(path);
    (_e = hooks.transfer) == null ? void 0 : _e.call(hooks, { phase: "install", path: cPath });
    await writeLocal(cPath, rd);
    (_f = hooks.transfer) == null ? void 0 : _f.call(hooks, { phase: "upload", path: cPath });
    const cRemote = await uploadNew(cPath, rd);
    await record(cPath, cRemote);
    (_g = hooks.transfer) == null ? void 0 : _g.call(hooks, { phase: "upload", path });
    const updated = await drive.updateFile(r.id, ld);
    await record(path, updated);
    res.conflicts.push(path);
  };
  const paths = Array.from(/* @__PURE__ */ new Set([...local.keys(), ...[...remote.keys()].filter(inScope), ...Object.keys(state).filter(inScope)])).sort();
  // Base Desk: notes first, big books last, so a slow book never holds up the notes.
  const weight = (p) => Math.max(local.has(p) ? local.get(p).stat.size : 0, remote.has(p) ? Number(remote.get(p).size) || 0 : 0);
  const heavy = new Map(paths.map((p) => [p, weight(p)]));
  paths.sort((a, b) => heavy.get(a) - heavy.get(b));
  const work = () => res.uploaded + res.downloaded + res.deletedLocal + res.deletedRemote + res.conflicts.length;
  let lastCheckpointWork = 0;
  let lastCheckpointAt = Date.now();
  let done = 0, saving = false;
  const one = async (path) => {
    done++;
    hooks.progress(done - 1, paths.length, work());
    if (!saving && (work() - lastCheckpointWork >= 25 || work() > lastCheckpointWork && Date.now() - lastCheckpointAt > 5e3)) {
      saving = true;
      try {
        await hooks.checkpoint();
        lastCheckpointWork = work();
        lastCheckpointAt = Date.now();
      } finally {
        saving = false;
      }
    }
    if (isExcluded(path, rules, configDir)) return;
    if (android == null ? void 0 : android.blockedPaths.has(path)) {
      res.errors.push(`${path}: interrupted transfer needs recovery before syncing`);
      return;
    }
    try {
      const l = local.get(path);
      const r = remote.get(path);
      if (maxBytes > 0 && (l && l.stat.size > maxBytes || r && Number((_a = r.size) != null ? _a : 0) > maxBytes)) {
        res.skipped.push(path);
        return;
      }
      const s = state[path];
      if (scope.readOnly) {
        await syncReadOnly(path, l, r, s);
        return;
      }
      if (l && r) {
        if (!s) {
          await resolveBothChanged(path, l, r);
          return;
        }
        const lChanged = localChangedSince(l, s);
        const rChanged = rev2(r) !== s.remoteRev || r.id !== s.remoteId;
        if (lChanged && rChanged) await resolveBothChanged(path, l, r);
        else if (lChanged) {
          const updated = await uploadLocal(path, r.id);
          await record(path, updated);
          res.uploaded++;
        } else if (rChanged) {
          await downloadLocal(path, r);
          await record(path, r);
          res.downloaded++;
        }
      } else if (l && !r) {
        if (s && settings.propagateDeletes && !localChangedSince(l, s)) {
          await app.fileManager.trashFile(l);
          delete state[path];
          res.deletedLocal++;
        } else {
          const created = await uploadLocal(path);
          await record(path, created);
          res.uploaded++;
        }
      } else if (!l && r) {
        if (s && settings.propagateDeletes && rev2(r) === s.remoteRev) {
          await drive.trash(r.id);
          delete state[path];
          res.deletedRemote++;
        } else {
          await downloadLocal(path, r);
          await record(path, r);
          res.downloaded++;
        }
      } else {
        delete state[path];
      }
    } catch (e) {
      res.errors.push(`${path}: ${e.message}`);
    }
  };
  const light = paths.filter((p) => heavy.get(p) < 2 * 1024 * 1024);
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let p; (p = light.shift()) !== void 0; ) await one(p);
  }));
  for (const p of paths) if (heavy.get(p) >= 2 * 1024 * 1024) await one(p);
  hooks.progress(paths.length, paths.length, work());
  return res;
}

// src/sync-report.ts
var plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
function settingsSummary(c) {
  const failed = c.items.filter((i) => i.outcome === "failed").length;
  const parts = [`${plural(c.checked, "file")} checked`];
  if (c.downloaded) parts.push(`\u2193${c.downloaded}`);
  if (c.uploaded) parts.push(`\u2191${c.uploaded}`);
  if (c.deleted) parts.push(`\u{1F5D1}${c.deleted}`);
  if (c.skipped.length) parts.push(`${c.skipped.length} skipped`);
  if (failed) parts.push(`${failed} failed`);
  return `GSync: settings and plugins finished. ${parts.join(", ")}.`;
}
function settingsNeedAttention(c) {
  return c.skipped.length > 0 || c.items.some((i) => i.outcome === "failed");
}
var line = (i) => i.reason ? `${i.path}: ${i.reason}` : i.path;
function reportSections(r) {
  const out = [];
  const add = (title, lines) => {
    if (lines.length) out.push({ title, lines });
  };
  const c = r.settings;
  if (c) {
    const by = (o) => c.items.filter((i) => o.includes(i.outcome));
    add("Settings and plugins: failed", by(["failed"]).map(line));
    add("Settings and plugins: skipped", by(["skipped"]).map(line));
    add(
      "Settings and plugins: synced",
      by(["downloaded", "uploaded", "deleted here", "moved to Drive trash"]).map((i) => `${i.outcome}: ${line(i)}`)
    );
    add("Settings and plugins: not synced by your settings", by(["not synced"]).map(line));
    if (!c.items.some((i) => i.outcome !== "not synced")) add("Settings and plugins", [`Up to date. ${plural(c.checked, "file")} checked.`]);
  } else if (r.settingsNotRun) {
    add("Settings and plugins", [r.settingsNotRun]);
  }
  add("Notes: failed", r.notes.errors);
  add("Notes: skipped (over the file size limit)", r.notes.skipped);
  return out;
}

// src/api.ts
var GSYNC_API_VERSION = 1;

// src/main.ts
var SyncReportModal = class extends import_obsidian5.Modal {
  constructor(app, report) {
    super(app);
    this.report = report;
  }
  onOpen() {
    const { contentEl } = this;
    this.setTitle("GSync: last sync report");
    if (!this.report) {
      contentEl.createEl("p", { text: "No sync has run since Obsidian started." });
      return;
    }
    contentEl.createEl("p", { text: `Finished ${this.report.finishedAt.toLocaleString()}.` });
    const sections = reportSections(this.report);
    if (!sections.length) contentEl.createEl("p", { text: "Nothing was skipped and nothing failed." });
    for (const sec of sections) {
      contentEl.createEl("h4", { text: `${sec.title} (${sec.lines.length})` });
      const ul = contentEl.createEl("ul");
      for (const l of sec.lines) ul.createEl("li", { text: l });
    }
  }
  onClose() {
    this.contentEl.empty();
  }
};
var GSyncPlugin = class extends import_obsidian5.Plugin {
  constructor() {
    super(...arguments);
    this.settings = { ...DEFAULT_SETTINGS };
    this.state = {};
    this.pairStates = {};
    this.configState = {};
    /** This device's access to each folder pair ("main" = whole vault), from the last sync. */
    this.access = /* @__PURE__ */ new Map();
    /** The GSync Teams add-on, when it's installed, enabled and licensed. */
    this.teams = null;
    this.accessToken = "";
    this.expiresAt = 0;
    this.syncing = false;
    this.syncInProgress = false;
    this.interruptedLastTime = false;
    this.pendingAuth = null;
    this.prepared = null;
    this.autoSyncId = null;
    this.activeProgress = null;
    this.progressNotice = null;
    this.progressLastPaint = 0;
    this.lastReport = null;
    this.drive = new DriveClient(() => this.getAccessToken());
    /** Interface for add-ons such as GSync Teams (see src/api.ts). */
    this.api = {
      version: GSYNC_API_VERSION,
      request: (url, opts) => this.drive.request(url, opts),
      ensureFolderPath: (path) => this.drive.ensureFolderPath(path),
      folderAccess: (folderId) => this.drive.folderAccess(folderId),
      folders: () => [
        { id: "main", local: "", remote: this.settings.remoteFolder },
        ...this.settings.pairs.filter((p) => p.local && p.remote).map((p) => ({ id: p.id, local: p.local, remote: p.remote }))
      ],
      registerTeams: (ext) => {
        this.teams = ext;
        this.drive.sharedDriveResolver = (name) => ext.resolveSharedDrive(name);
        return () => {
          if (this.teams !== ext) return;
          this.teams = null;
          this.drive.sharedDriveResolver = null;
        };
      }
    };
  }
  get driveClient() {
    return this.drive;
  }
  isTeams() {
    return this.teams !== null;
  }
  /** What to offer where GSync says a folder needs GSync Teams; "none" once Teams is active. */
  teamsOffer() {
    return teamsOffer(this.isTeams(), isTeamsInstalled(this.app));
  }
  async onload() {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i;
    const data = (_a = await this.loadData()) != null ? _a : {};
    this.settings = { ...DEFAULT_SETTINGS, ...(_b = data.settings) != null ? _b : {} };
    this.settings.configSync = { ...DEFAULT_CONFIG_SYNC, ...(_d = (_c = data.settings) == null ? void 0 : _c.configSync) != null ? _d : {} };
    if (!this.settings.bigFiles) { // Base Desk: 25 MB, the old default, left books out without a word
      if (this.settings.maxFileSizeMB === 25) this.settings.maxFileSizeMB = 1000;
      this.settings.bigFiles = true;
    }
    this.settings.pairs = ((_e = this.settings.pairs) != null ? _e : []).map((p) => ({ ...p }));
    this.pairStates = (_f = data.pairStates) != null ? _f : {};
    this.configState = (_g = data.configState) != null ? _g : {};
    this.settings.transferChunkSizeMiB = normalizeTransferChunkSizeMiB(this.settings.transferChunkSizeMiB);
    this.state = (_h = data.state) != null ? _h : {};
    this.interruptedLastTime = !!data.syncInProgress;
    this.pendingAuth = (_i = data.pendingAuth) != null ? _i : null;
    this.settings.remoteFolder = this.settings.remoteFolder.replace(/\\/g, "/");
    if (!this.settings.remoteFolder) this.settings.remoteFolder = `Obsidian/${this.app.vault.getName()}`;
    this.settingTab = new GSyncSettingTab(this.app, this);
    this.addSettingTab(this.settingTab);
    this.statusEl = this.addStatusBarItem();
    this.setStatus("GSync: idle");
    this.addRibbonIcon("refresh-cw", "Sync with Google Drive", () => void this.sync(false));
    this.addCommand({ id: "sync-now", name: "Sync now", callback: () => void this.sync(false) });
    this.addCommand({ id: "show-sync-progress", name: "Show sync progress", callback: () => this.showSyncProgress() });
    this.addCommand({ id: "show-last-sync-report", name: "Show last sync report", callback: () => this.showLastReport() });
    this.register(() => {
      var _a2;
      return (_a2 = this.progressNotice) == null ? void 0 : _a2.hide();
    });
    this.registerObsidianProtocolHandler(PROTOCOL_ACTION, (params) => {
      void this.finishSignIn(params);
    });
    this.app.workspace.onLayoutReady(() => {
      const key = "base-desk-sync-broke", broke = this.interruptedLastTime ? (Number(this.app.loadLocalStorage(key)) || 0) + 1 : 0;
      this.app.saveLocalStorage(key, broke ? String(broke) : null);
      if (broke > 3) { // Base Desk: go on by itself, unless it keeps ending badly
        this.app.saveLocalStorage(key, null);
        new import_obsidian5.Notice("GSync: the last sync didn't finish (Obsidian closed or crashed). Auto-sync on startup was skipped. Progress was saved, so tap Sync now to resume.", 15e3);
        return;
      }
      if (this.settings.syncOnStartup && this.settings.refreshToken) {
        window.setTimeout(() => void this.sync(true), 5e3);
      }
    });
    this.scheduleAutoSync();
    // Base Desk: also when you come back to the app, and a minute after your last change.
    const auto = () => this.settings.autoSyncMinutes > 0 && this.settings.refreshToken && navigator.onLine !== false;
    this.registerDomEvent(document, "visibilitychange", () => {
      if (!document.hidden && auto() && Date.now() - (this.lastEnd || 0) > 6e4) window.setTimeout(() => void this.sync(true), 1500);
    });
    this.app.workspace.onLayoutReady(() => {
      let wait = 0;
      this.register(() => window.clearTimeout(wait));
      const changed = () => {
        if (this.syncing || !auto()) return;
        window.clearTimeout(wait);
        wait = window.setTimeout(() => void this.sync(true), 6e4);
      };
      for (const e of ["create", "modify", "delete", "rename"]) this.registerEvent(this.app.vault.on(e, changed));
    });
  }
  async saveAll() {
    await this.saveData({
      settings: this.settings,
      state: this.state,
      pairStates: this.pairStates,
      configState: this.configState,
      syncInProgress: this.syncInProgress,
      pendingAuth: this.pendingAuth
    });
  }
  /** Called when the settings tab opens, so the tap can open the browser instantly. */
  async prepareSignInLink() {
    const { clientId, redirectUri } = this.settings;
    if (!clientId) return;
    const fresh = this.prepared && this.prepared.url.includes(encodeURIComponent(clientId)) && this.prepared.pending.redirectUri === redirectUri && isPendingValid(this.prepared.pending);
    if (fresh) return;
    try {
      this.prepared = await prepareSignIn(clientId, redirectUri, this.app.vault.getName());
    } catch (e) {
      console.error("[gsync] could not prepare sign-in", e);
      this.prepared = null;
    }
  }
  /** Must run synchronously inside the button tap (no await before window.open). */
  startSignIn() {
    const p = this.prepared;
    if (!p || !p.url.includes(encodeURIComponent(this.settings.clientId)) || p.pending.redirectUri !== this.settings.redirectUri) {
      new import_obsidian5.Notice("Preparing sign-in\u2026 tap Sign in with Google again in a moment.");
      void this.prepareSignInLink();
      return;
    }
    const win = window.open(p.url);
    this.pendingAuth = p.pending;
    this.prepared = null;
    if (win === null) {
      void navigator.clipboard.writeText(p.url).catch(() => void 0);
      new import_obsidian5.Notice("Couldn't open your browser. The sign-in link was copied: paste it into Safari or Chrome.", 15e3);
    } else {
      new import_obsidian5.Notice("Finish signing in in your browser. It will send you back to Obsidian.", 1e4);
    }
    void this.saveAll();
    void this.prepareSignInLink();
  }
  async finishSignIn(params) {
    const pending = this.pendingAuth;
    try {
      if (params.error) throw new Error(`Google returned: ${params.error}`);
      if (!params.code) throw new Error("No sign-in code was received.");
      if (!isPendingValid(pending)) throw new Error("This sign-in link expired or wasn't started on this device. Tap Sign in with Google again.");
      if (params.state !== pending.state) throw new Error("Sign-in state didn't match. Tap Sign in with Google again.");
      const tokens = await exchangeCode(this.settings.clientId, this.settings.clientSecret, params.code, pending);
      this.settings.refreshToken = tokens.refreshToken;
      this.setAccessToken(tokens.accessToken, tokens.expiresAt);
      new import_obsidian5.Notice("GSync: signed in to Google Drive.");
    } catch (e) {
      new import_obsidian5.Notice(`GSync sign-in failed: ${e.message}`, 15e3);
    } finally {
      this.pendingAuth = null;
      await this.saveAll();
      this.settingTab.refresh();
    }
  }
  setAccessToken(token, expiresAt) {
    this.accessToken = token;
    this.expiresAt = expiresAt;
  }
  async getAccessToken() {
    if (this.accessToken && Date.now() < this.expiresAt) return this.accessToken;
    const { clientId, clientSecret, refreshToken } = this.settings;
    if (!refreshToken) throw new Error("Not signed in to Google Drive.");
    const t = await refreshAccessToken(clientId, clientSecret, refreshToken);
    this.setAccessToken(t.accessToken, t.expiresAt);
    return t.accessToken;
  }
  scheduleAutoSync() {
    if (this.autoSyncId !== null) window.clearInterval(this.autoSyncId);
    this.autoSyncId = null;
    const mins = this.settings.autoSyncMinutes;
    if (mins > 0) {
      this.autoSyncId = window.setInterval(() => void this.sync(true), mins * 60 * 1e3);
      this.registerInterval(this.autoSyncId);
    }
  }
  setStatus(text) {
    this.statusEl.setText(text);
  }
  showSyncProgress() {
    var _a;
    if (!this.activeProgress) {
      new import_obsidian5.Notice("No sync in progress.");
      return;
    }
    (_a = this.progressNotice) == null ? void 0 : _a.hide();
    this.progressNotice = new import_obsidian5.Notice(this.activeProgress.text(), 0);
  }
  /** Base Desk: what is here and what is in Drive, without changing or creating anything. */
  async compare() {
    const s = this.settings, rules = parseExcludes(s.excludes), dir = this.app.vault.configDir;
    const others = s.pairs.map((p) => cleanPath(p.local)).filter(Boolean);
    const counts = (p) => !isExcluded(p, rules, dir) && !others.some((o) => underPrefix(p, o));
    const rootId = await this.findFolder(s.remoteFolder);
    const here = new Map(this.app.vault.getFiles().filter((f) => counts(f.path)).map((f) => [f.path, f.stat.size]));
    const there = new Map();
    if (rootId) for (const [p, f] of (await this.drive.listTree(rootId, { skip: (p) => !counts(p) })).files) there.set(p, Number(f.size) || 0);
    const max = s.maxFileSizeMB > 0 ? s.maxFileSizeMB * 1048576 : Infinity;
    const toSend = [...here.keys()].filter((p) => !there.has(p)), toGet = [...there.keys()].filter((p) => !here.has(p));
    return { found: !!rootId, here: here.size, there: there.size, toSend, toGet, big: [...toSend.filter((p) => here.get(p) > max), ...toGet.filter((p) => there.get(p) > max)] };
  }
  async childFolders(parent, name) {
    const q2 = `'${q(parent)}' in parents and mimeType = '${FOLDER_MIME}' and trashed = false` + (name ? ` and name = '${q(name)}'` : "");
    return (await this.drive.req(`${API2}/files?${new URLSearchParams({ q: q2, fields: "files(id,name)", pageSize: "200", spaces: "drive" })}`)).json.files;
  }
  async findFolder(path) {
    const id = folderIdFromSpec(path);
    if (id) return this.drive.folderById(id);
    let at = "root";
    for (const name of path.split("/").map((x) => x.trim()).filter(Boolean)) {
      const f = (await this.childFolders(at, name))[0];
      if (!f) return null;
      at = f.id;
    }
    return at;
  }
  /** The folders that can hold a vault: those inside "Obsidian" in Drive. */
  async vaultFolders() {
    const now = await this.findFolder(this.settings.remoteFolder).catch(() => null), out = [];
    for (const o of await this.childFolders("root", "Obsidian")) for (const f of await this.childFolders(o.id)) if (!f.name.startsWith(".")) out.push({ id: f.id, name: f.name, now: f.id === now });
    return Promise.all(out.map(async (f) => ({ ...f, files: (await this.drive.listTree(f.id, { skip: (p) => p.startsWith(".") })).files.size })));
  }
  async useFolder(id) {
    this.settings.remoteFolder = `id:${id}`;
    this.state = {};
    this.configState = {};
    await this.saveAll();
  }
  showLastReport() {
    new SyncReportModal(this.app, this.lastReport).open();
  }
  renderProgress(force = false, showNotice = false) {
    if (!this.activeProgress) return;
    const now = performance.now();
    if (!force && now - this.progressLastPaint < 250) return;
    this.progressLastPaint = now;
    const text = this.activeProgress.text();
    this.setStatus(text.replace(/\n/g, " \xB7 "));
    if (this.progressNotice) this.progressNotice.setMessage(text);
    else if (showNotice && !this.byItself && import_obsidian5.Platform.isMobile) this.showSyncProgress();
  }
  /** Problems with the folder pairs, by pair id. A bad pair is skipped; the rest still sync. */
  validatePairs() {
    const problems = /* @__PURE__ */ new Map();
    const pairs = this.settings.pairs;
    for (const p of pairs) {
      const local = cleanPath(p.local);
      if (!local || !p.remote) problems.set(p.id, "Set both a vault folder and a Drive folder.");
      else if (local.split("/").some((seg) => seg.startsWith("."))) problems.set(p.id, "Hidden folders can't be synced.");
      else if (pairs.some((o) => o !== p && o.local && (underPrefix(local, cleanPath(o.local)) || underPrefix(cleanPath(o.local), local))))
        problems.set(p.id, `"${local}" overlaps another folder pair.`);
      else if (isSharedDrivePath(p.remote) && !this.isTeams()) problems.set(p.id, TEAMS_NEEDED);
    }
    return problems;
  }
  async syncAllFolders(quiet) {
    var _a;
    const s = this.settings;
    this.drive.resetCache();
    const total = {
      uploaded: 0,
      downloaded: 0,
      deletedLocal: 0,
      deletedRemote: 0,
      conflicts: [],
      errors: [],
      warnings: [],
      skipped: [],
      readOnlyKept: [],
      needsRestart: false,
      needsTeams: false,
      settings: null
    };
    const add = (r) => {
      total.uploaded += r.uploaded;
      total.downloaded += r.downloaded;
      total.deletedLocal += r.deletedLocal;
      total.deletedRemote += r.deletedRemote;
      for (const k of ["conflicts", "errors", "warnings", "skipped", "readOnlyKept"]) total[k].push(...r[k]);
    };
    const hooks = {
      checkpoint: () => this.saveAll(),
      progress: (done, count, transferred) => {
        var _a2;
        (_a2 = this.activeProgress) == null ? void 0 : _a2.files(done, count);
        this.renderProgress(done === count, transferred > 0 || !quiet);
      },
      scanning: (folders, items) => {
        var _a2;
        (_a2 = this.activeProgress) == null ? void 0 : _a2.scan(folders, items);
        this.renderProgress(false, !quiet);
      },
      transfer: (progress) => {
        var _a2;
        const changed = (_a2 = this.activeProgress) == null ? void 0 : _a2.transfer(progress);
        this.renderProgress(changed, true);
      }
    };
    const problems = this.validatePairs();
    const pairs = s.pairs.filter((p) => !problems.has(p.id));
    for (const [id, msg] of problems) {
      const p = s.pairs.find((x) => x.id === id);
      if (p && (p.local || p.remote)) total.errors.push(`Folder pair "${p.local || p.remote}": ${msg}`);
      if (msg === TEAMS_NEEDED) total.needsTeams = true;
    }
    const jobs = [
      {
        id: "main",
        scope: { localPrefix: "", remotePath: s.remoteFolder, otherPrefixes: pairs.map((p) => cleanPath(p.local)) },
        state: () => this.state
      },
      ...pairs.map((p) => ({
        id: p.id,
        scope: { localPrefix: cleanPath(p.local), remotePath: p.remote, otherPrefixes: [] },
        state: () => {
          var _a2, _b, _c;
          return (_c = (_a2 = this.pairStates)[_b = p.id]) != null ? _c : _a2[_b] = {};
        }
      }))
    ];
    if (isSharedDrivePath(s.remoteFolder) && !this.isTeams()) {
      jobs.shift();
      total.errors.push("The whole-vault Drive folder is in a Shared Drive, which needs the GSync Teams add-on.");
      total.needsTeams = true;
    }
    for (const job of jobs) {
      try {
        const rootId = await this.drive.ensureFolderPath(job.scope.remotePath);
        const access = await this.drive.folderAccess(rootId);
        this.access.set(job.id, access);
        add(await runSync(this.app, this.drive, s, job.state(), hooks, { ...job.scope, readOnly: !access.canEdit }));
        if (job.id === "main" && s.configSync.enabled) {
          if (!access.canEdit) {
            total.warnings.push("Settings sync skipped: the whole-vault Drive folder is view-only for you.");
            total.settingsNotRun = "Didn't run: the whole-vault Drive folder is view-only for you.";
          } else {
            (_a = this.activeProgress) == null ? void 0 : _a.settings(0, 0);
            this.renderProgress(true, !quiet);
            const c = await runConfigSync(this.app, this.drive, s.configSync, rootId, this.configState, {
              propagateDeletes: s.propagateDeletes,
              maxBytes: Math.max(0, s.maxFileSizeMB) * 1024 * 1024
            }, {
              checkpoint: () => this.saveAll(),
              progress: (done, count) => {
                var _a2;
                (_a2 = this.activeProgress) == null ? void 0 : _a2.settings(done, count);
                this.renderProgress(done === count, !quiet);
              },
              transfer: hooks.transfer
            });
            total.uploaded += c.uploaded;
            total.downloaded += c.downloaded;
            total.deletedRemote += c.deleted;
            total.settings = c;
            total.needsRestart || (total.needsRestart = c.needsRestart);
          }
        }
      } catch (e) {
        total.errors.push(`${job.scope.remotePath || "Drive folder"}: ${e.message}`);
        if (job.id === "main" && s.configSync.enabled && !total.settings) total.settingsNotRun = `Didn't finish: ${e.message}`;
      }
      await this.saveAll();
    }
    return total;
  }
  async sync(quiet) {
    var _a, _b, _c;
    if (this.syncing) {
      if (!quiet) new import_obsidian5.Notice("Sync already running.");
      return;
    }
    const s = this.settings;
    if (!s.clientId || !s.clientSecret || !s.refreshToken) {
      if (!quiet) new import_obsidian5.Notice("GSync: set up and sign in from the plugin settings first.");
      return;
    }
    this.syncing = true;
    this.byItself = quiet; // Base Desk: a sync that starts by itself stays silent unless something went wrong
    this.syncInProgress = true;
    this.interruptedLastTime = false;
    await this.saveAll();
    this.setStatus("GSync: syncing\u2026");
    this.activeProgress = new SyncProgress();
    this.renderProgress(true, !quiet);
    try {
      const r = await this.syncAllFolders(quiet);
      this.syncInProgress = false;
      await this.saveAll();
      this.lastReport = { finishedAt: /* @__PURE__ */ new Date(), notes: { skipped: r.skipped, errors: r.errors }, settings: r.settings, settingsNotRun: r.settingsNotRun };
      const allErrors = [...r.errors, ...(_b = (_a = r.settings) == null ? void 0 : _a.errors) != null ? _b : []];
      const parts = [];
      if (r.uploaded) parts.push(`\u2191${r.uploaded}`);
      if (r.downloaded) parts.push(`\u2193${r.downloaded}`);
      if (r.deletedLocal + r.deletedRemote) parts.push(`\u{1F5D1}${r.deletedLocal + r.deletedRemote}`);
      if (r.conflicts.length) parts.push(`\u26A0 ${r.conflicts.length} conflict(s)`);
      const summary = parts.length ? parts.join(" ") : "up to date";
      this.setStatus(`GSync: ${(/* @__PURE__ */ new Date()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })} ${allErrors.length ? "\u26A0" : "\u2713"}`);
      if (!quiet) new import_obsidian5.Notice(`GSync: ${summary}`);
      if (r.conflicts.length) {
        new import_obsidian5.Notice(`Both sides changed; Drive's version saved as a "(conflict \u2026)" copy:
${r.conflicts.slice(0, 5).join("\n")}`, 15e3);
      }
      const sameTrouble = quiet && allErrors[0] === this.toldOf;
      this.toldOf = allErrors[0];
      if (allErrors.length && !sameTrouble) {
        console.error("[gsync] errors", allErrors);
        new import_obsidian5.Notice(`${allErrors.length} file(s) failed to sync. First: ${allErrors[0]}`, 15e3);
      }
      const c = r.settings;
      if (c && (!quiet || c.items.some((i) => i.outcome !== "not synced"))) {
        const msg = createFragment();
        msg.appendText(settingsSummary(c) + " ");
        const link = msg.createEl("a", { text: "Show details", href: "#" });
        link.addEventListener("click", (ev) => {
          ev.preventDefault();
          this.showLastReport();
        });
        new import_obsidian5.Notice(msg, settingsNeedAttention(c) ? 0 : 1e4);
      }
      const offer = this.teamsOffer();
      if (r.needsTeams && !quiet && offer !== "none") {
        const msg = createFragment();
        msg.appendText(`GSync: ${TEAMS_NEEDED}`);
        appendTeamsLink(msg, offer);
        new import_obsidian5.Notice(msg, 15e3);
      }
      if (r.readOnlyKept.length) {
        new import_obsidian5.Notice(`${r.readOnlyKept.length} change(s) in view-only folders stayed on this device (edits are kept as "(local edit \u2026)" copies):
${r.readOnlyKept.slice(0, 5).join("\n")}`, 15e3);
      }
      if (r.needsRestart) {
        new import_obsidian5.Notice("GSync: settings or plugins arrived from another device. Restart Obsidian to apply them.", 0);
      }
      if (r.skipped.length && !quiet) {
        new import_obsidian5.Notice(`Skipped ${r.skipped.length} file(s) over ${s.maxFileSizeMB} MB:
${r.skipped.slice(0, 5).join("\n")}`, 15e3);
      }
      if (r.warnings.length) console.warn("[gsync] warnings", r.warnings);
    } catch (e) {
      this.setStatus("GSync: error");
      console.error("[gsync]", e);
      if (/invalid_grant|Sign in again/.test(e.message)) { if (!quiet || this.toldOf !== e.message) this.app.workspace.trigger("base-desk:signed-out"); } // Base Desk: says it plainly, with a button
      else if (!quiet || this.toldOf !== e.message) new import_obsidian5.Notice(`GSync failed: ${e.message}`, 15e3);
      this.toldOf = e.message;
    } finally {
      this.lastEnd = Date.now();
      (_c = this.progressNotice) == null ? void 0 : _c.hide();
      this.progressNotice = null;
      this.activeProgress = null;
      if (this.syncInProgress) {
        this.syncInProgress = false;
        await this.saveAll();
      }
      this.syncing = false;
    }
  }
};
