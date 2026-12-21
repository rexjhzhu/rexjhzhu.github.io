// The private editor. It reads and writes this site's files on GitHub with the owner's own token.
const OWNER = "rexjhzhu";
const SITE = "rexjhzhu.github.io";
const DRAFTS = "website-drafts";
const BRANCH = "main";

const SKILLS_HELP = "Separate with commas. These become the filter buttons.";
const FIELDS = {
  project: [
    { key: "title", label: "Title", required: true, wide: true },
    { key: "summary", label: "One-sentence summary", required: true, wide: true },
    { key: "team", label: "Team or organization" },
    { key: "period", label: "Dates", help: "For example: August 2026 to present" },
    { key: "type", label: "Category", kind: "checks", options: ["Hardware", "Software"] },
    { key: "skills", label: "Skills and tools", kind: "list", help: SKILLS_HELP },
    { key: "thumbnail", label: "Main image", kind: "image" },
    { key: "thumbnail_alt", label: "Describe the image", help: "Read aloud to people who can't see it." },
    { key: "order", label: "Position", kind: "number", help: "1 comes first." },
    { key: "featured", label: "Show on the home page", kind: "check" },
  ],
  post: [
    { key: "title", label: "Title", required: true, wide: true },
    { key: "summary", label: "One-sentence summary", wide: true },
    { key: "tags", label: "Tags", kind: "list", help: "Separate with commas." },
  ],
  home: [
    { key: "headline", label: "Headline", required: true, wide: true },
    { key: "availability", label: "Availability", wide: true, help: "Leave empty to hide it." },
  ],
  page: [{ key: "title", label: "Title", required: true }, { key: "summary", label: "Description for search results", wide: true }],
};
const PAGES = [
  { path: "index.md", kind: "home", title: "Home" },
  { path: "about/index.md", kind: "page", title: "About" },
  { path: "resume/index.md", kind: "page", title: "Resume" },
];

const $ = (id) => document.getElementById(id);
let token = sessionStorage.getItem("token") || localStorage.getItem("token");
let draftsOnGitHub = false;
let docs = [];       // everything on the list
let doc = null;      // the one that is open
let editor = null;
let saveTimer = null;
let changed = false;
let busy = false;

/* ---------- GitHub ---------- */

async function api(path, options = {}) {
  let res;
  try {
    res = await fetch("https://api.github.com" + path, {
      cache: "no-store",
      ...options,
      headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28" },
      body: options.body && JSON.stringify(options.body),
    });
  } catch {
    throw new Error("Can't reach GitHub. Check your connection and try again.");
  }
  if (res.ok) return res.status === 204 ? null : res.json();
  const detail = (await res.json().catch(() => ({}))).message || "";
  const error = new Error(
    res.status === 401 ? "GitHub didn't accept the token. It may have expired. Sign out, then sign in with a new one."
    : res.status === 403 ? "GitHub refused this. Check that the token has Contents set to \"Read and write\". (" + detail + ")"
    : "GitHub returned an error: " + (detail || res.status));
  error.status = res.status;
  throw error;
}
const orNull = (promise) => promise.catch((e) => { if (e.status === 404) return null; throw e; });
const repo = (name) => `/repos/${OWNER}/${name}`;
const encodePath = (p) => p.split("/").map(encodeURIComponent).join("/");

function toBase64(text) {
  let s = "";
  for (const b of new TextEncoder().encode(text)) s += String.fromCharCode(b);
  return btoa(s);
}
const fromBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s/g, "")), (c) => c.charCodeAt(0)));

async function readFile(name, path) {
  const f = await orNull(api(`${repo(name)}/contents/${encodePath(path)}?ref=${name === SITE ? BRANCH : ""}`.replace(/\?ref=$/, "")));
  if (!f) return null;
  // Files over 1 MB come without their content, so ask for the blob.
  const content = f.content || (f.size ? (await api(`${repo(name)}/git/blobs/${f.sha}`)).content : "");
  return { sha: f.sha, text: fromBase64(content) };
}

// Puts every change in one commit, so the site rebuilds once and never half-updated.
async function commit(message, changes) {
  const head = (await api(`${repo(SITE)}/git/ref/heads/${BRANCH}`)).object.sha;
  const base = (await api(`${repo(SITE)}/git/commits/${head}`)).tree.sha;
  const tree = [];
  for (const c of changes) {
    const entry = { path: c.path, mode: "100644", type: "blob" };
    if (c.remove) entry.sha = null;
    else if (c.base64) entry.sha = (await api(`${repo(SITE)}/git/blobs`, { method: "POST", body: { content: c.base64, encoding: "base64" } })).sha;
    else entry.content = c.text;
    tree.push(entry);
  }
  const newTree = await api(`${repo(SITE)}/git/trees`, { method: "POST", body: { base_tree: base, tree } });
  const made = await api(`${repo(SITE)}/git/commits`, { method: "POST", body: { message, tree: newTree.sha, parents: [head] } });
  await api(`${repo(SITE)}/git/refs/heads/${BRANCH}`, { method: "PATCH", body: { sha: made.sha } });
}

/* ---------- Page files: settings between --- lines, then the text ---------- */

const yamlOptions = { schema: jsyaml.CORE_SCHEMA };
function parse(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)([\s\S]*)$/.exec(text);
  let body = m ? m[2] : text;
  const raw = /^\s*\{% raw %\}\n([\s\S]*)\n\{% endraw %\}\s*$/.exec(body);
  if (raw) body = raw[1];
  return { data: (m && jsyaml.load(m[1], yamlOptions)) || {}, body: body.trim() };
}
function serialize({ data, body }) {
  // Double braces mean something to the site builder, so mark them as plain text.
  if (/\{\{|\{%/.test(body)) body = `{% raw %}\n${body}\n{% endraw %}`;
  return `---\n${jsyaml.dump(data, { ...yamlOptions, lineWidth: -1, flowLevel: 1 })}---\n${body}\n`;
}

/* ---------- Drafts: always in this browser, and in the private repository when there is one ---------- */

const store = (mode, run) => new Promise((resolve, reject) => {
  const open = indexedDB.open("website-editor", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("drafts", { keyPath: "id" });
  open.onerror = () => reject(new Error("This browser is blocking storage, so drafts can't be saved here."));
  open.onsuccess = () => {
    const db = open.result;
    const tx = db.transaction("drafts", mode);
    const req = run(tx.objectStore("drafts"));
    tx.oncomplete = () => { db.close(); resolve(req.result); };
    tx.onabort = tx.onerror = () => { db.close(); reject(new Error("The draft couldn't be saved in this browser. Storage may be full.")); };
  };
});
const localDrafts = () => store("readonly", (s) => s.getAll());
const putLocal = (d) => store("readwrite", (s) => s.put(d));
const dropLocal = (id) => store("readwrite", (s) => s.delete(id));
const draftFile = (id) => "drafts/" + id.replace(/\//g, "__") + ".json";

async function checkDraftsRepo() {
  const r = await orNull(api(repo(DRAFTS)));
  // Never put drafts in a repository that other people can read.
  return Boolean(r && r.private);
}
async function putRemote(d) {
  if (!(await checkDraftsRepo())) { draftsOnGitHub = false; throw new Error(`The ${DRAFTS} repository is missing or isn't private, so this draft was saved in this browser only.`); }
  const path = `${repo(DRAFTS)}/contents/${draftFile(d.id)}`;
  const old = await orNull(api(path));
  if (old && old.sha !== d.remoteSha) {
    const go = await ask("This draft was also changed on another device. Continue to replace that version with this one?");
    if (!go) throw new Error("Not saved to GitHub. Your version is still in this browser.");
  }
  const { remoteSha, ...rest } = d;
  const saved = await api(path, { method: "PUT", body: { message: "Save draft", content: toBase64(JSON.stringify(rest)), ...(old && { sha: old.sha }) } });
  return saved.content.sha;
}
async function dropDraft(id) {
  await dropLocal(id);
  if (!draftsOnGitHub) return;
  const path = `${repo(DRAFTS)}/contents/${draftFile(id)}`;
  const old = await orNull(api(path));
  if (old) await api(path, { method: "DELETE", body: { message: "Remove draft", sha: old.sha } });
}
async function allDrafts() {
  const found = new Map((await localDrafts()).map((d) => [d.id, d]));
  if (draftsOnGitHub) {
    const files = await orNull(api(`${repo(DRAFTS)}/contents/drafts`)) || [];
    await Promise.all(files.filter((f) => f.name.endsWith(".json")).map(async (f) => {
      const { sha, text } = await readFile(DRAFTS, f.path);
      const remote = { ...JSON.parse(text), remoteSha: sha };
      const local = found.get(remote.id);
      if (!local || (local.remoteSha !== sha && remote.savedAt > local.savedAt)) found.set(remote.id, remote);
    }));
  }
  return found;
}

/* ---------- Screens ---------- */

function show(id) {
  for (const s of ["signin", "list", "edit"]) $(s).hidden = s !== id;
  $("signout").hidden = id === "signin";
  scrollTo(0, 0);
}
function say(text, link) {
  $("message").hidden = !text;
  $("message").textContent = text || "";
  if (link) {
    const a = Object.assign(document.createElement("a"), { href: link, textContent: "Open the page", target: "_blank" });
    $("message").append(" ", a);
  }
  if (text) $("message").scrollIntoView({ block: "nearest" });
}
function ask(question) {
  const d = $("confirm");
  d.querySelector("p").textContent = question;
  d.showModal();
  return new Promise((resolve) => {
    const done = (answer) => { d.onclick = d.oncancel = null; d.close(); resolve(answer); };
    d.onclick = (e) => e.target.value && done(e.target.value === "yes");
    d.oncancel = (e) => { e.preventDefault(); done(false); };
  });
}
// Runs one action at a time, and shows what went wrong if it fails.
async function run(action) {
  if (busy) return;
  busy = true;
  document.querySelectorAll("main button:not(dialog button)").forEach((b) => (b.disabled = true));
  try { await action(); } catch (e) { console.error(e); say(e.message); $("state").textContent = ""; }
  busy = false;
  document.querySelectorAll("main button").forEach((b) => (b.disabled = false));
}

const pretty = (name) => { const s = name.replace(/\.md$/, "").replace(/^\d{4}-\d\d-\d\d-/, "").replace(/-/g, " "); return s[0].toUpperCase() + s.slice(1); };

async function openList() {
  const [projects, posts, drafts] = await Promise.all([
    orNull(api(`${repo(SITE)}/contents/_projects?ref=${BRANCH}`)),
    orNull(api(`${repo(SITE)}/contents/_posts?ref=${BRANCH}`)),
    allDrafts(),
  ]);
  const live = (files, kind) => (files || []).filter((f) => f.name.endsWith(".md")).map((f) => ({ id: f.path, path: f.path, kind, title: pretty(f.name) }));
  docs = [
    ...live(projects, "project"),
    ...live(posts, "post").reverse(),
    ...PAGES.map((p) => ({ ...p, id: p.path })),
  ];
  for (const d of drafts.values()) {
    const match = docs.find((x) => x.id === d.id);
    if (match) match.draft = d;
    else docs.unshift({ id: d.id, path: d.path, kind: d.kind, title: d.data.title || "Untitled", draft: d });
  }
  $("where").textContent = draftsOnGitHub
    ? `Drafts are kept in your private ${DRAFTS} repository when you choose Save draft.`
    : `Drafts are kept in this browser only. To use them on other devices, create a private repository named ${DRAFTS} and give your token access to it.`;
  const groups = [["Projects", ["project"]], ["Blog posts", ["post"]], ["Pages", ["home", "page"]]].map(([name, kinds]) => {
    const items = docs.filter((d) => kinds.includes(d.kind)).map((d) => {
      const li = document.createElement("li");
      const b = Object.assign(document.createElement("button"), { type: "button", className: "textlink", textContent: d.title });
      b.onclick = () => run(() => openDoc(d));
      const status = Object.assign(document.createElement("span"), { textContent: d.draft ? (d.path ? "Unpublished changes" : "Draft") : "Published" });
      li.append(b, status);
      return li;
    });
    const h = Object.assign(document.createElement("h2"), { textContent: name });
    const ul = document.createElement("ul");
    ul.append(...items);
    return items.length ? [h, ul] : [h, Object.assign(document.createElement("p"), { textContent: "None yet." })];
  });
  $("groups").replaceChildren(...groups.flat());
  show("list");
}

async function openDoc(item) {
  let d = item.draft;
  if (!d) {
    const file = await readFile(SITE, item.path);
    if (!file) throw new Error("That page is no longer on the site.");
    d = { id: item.id, path: item.path, kind: item.kind, baseSha: file.sha, ...parse(file.text) };
  }
  startEditing(structuredClone(d), Boolean(item.draft));
}

function startEditing(d, isDraft) {
  doc = d;
  say("");
  $("fields").replaceChildren(...FIELDS[d.kind].map(fieldRow));
  show("edit");
  editor?.destroy();
  editor = new ToastEditor({
    el: $("body"),
    height: "auto",
    minHeight: "380px",
    initialEditType: "wysiwyg",
    initialValue: d.body || "",
    usageStatistics: false,
    autofocus: false,
    toolbarItems: [["heading", "bold", "italic", "strike"], ["ul", "ol", "indent", "outdent"], ["quote", "code", "codeblock", "hr"], ["table", "image", "link"]],
    hooks: { addImageBlobHook: (blob, insert) => { shrink(blob).then((url) => insert(url, ""), (e) => say(e.message)); return false; } },
  });
  // Until something is typed, keep the original text exactly, not the editor's version of it.
  doc.bodyShown = editor.getMarkdown();
  editor.on("change", touched);
  $("state").textContent = isDraft ? "Draft, not on the site yet" : d.path ? "Same as the live site" : "New draft";
  $("discard").hidden = !isDraft;
  $("unpublish").hidden = !(d.path && ["project", "post"].includes(d.kind));
  changed = false;
}

function fieldRow(f) {
  const value = doc.data[f.key];
  const set = (v) => { doc.data[f.key] = v; touched(); };
  const small = f.help ? [Object.assign(document.createElement("small"), { textContent: f.help })] : [];
  const row = document.createElement(f.kind === "checks" ? "fieldset" : f.kind === "image" ? "div" : "label");
  if (f.wide) row.className = "wide";
  const input = document.createElement("input");
  if (f.kind === "checks") {
    row.append(Object.assign(document.createElement("legend"), { textContent: f.label }));
    for (const o of f.options) {
      const l = Object.assign(document.createElement("label"), { className: "check" });
      const c = Object.assign(document.createElement("input"), { type: "checkbox", value: o, checked: (value || []).includes(o) });
      c.onchange = () => set([...row.querySelectorAll("input:checked")].map((x) => x.value));
      l.append(c, o);
      row.append(l);
    }
  } else if (f.kind === "check") {
    row.className = "check";
    input.type = "checkbox";
    input.checked = Boolean(value);
    input.onchange = () => set(input.checked);
    row.append(input, f.label);
  } else if (f.kind === "image") {
    const l = Object.assign(document.createElement("label"), { textContent: f.label });
    const img = Object.assign(document.createElement("img"), { alt: "Current main image", src: value || "/assets/images/placeholder.svg" });
    Object.assign(input, { type: "file", accept: "image/*" });
    input.onchange = async () => {
      if (!input.files[0]) return;
      try { img.src = await shrink(input.files[0]); set(img.src); } catch (e) { say(e.message); }
    };
    l.append(input);
    row.append(l, img);
  } else {
    input.required = Boolean(f.required);
    input.type = f.kind === "number" ? "number" : "text";
    input.value = Array.isArray(value) ? value.join(", ") : value ?? "";
    input.oninput = () => set(
      f.kind === "list" ? input.value.split(",").map((s) => s.trim()).filter(Boolean)
      : f.kind === "number" ? Number(input.value) || 99
      : input.value);
    row.append(f.label, ...small, input);
  }
  return row;
}

// Makes photos web-sized. Redrawing also removes hidden details such as where a photo was taken.
async function shrink(file) {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error("This browser can't read that image. Try a JPEG or PNG."); });
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.85);
}

/* ---------- Saving and publishing ---------- */

function collect() {
  const now = editor.getMarkdown();
  if (now !== doc.bodyShown) { doc.body = now; doc.bodyShown = now; }
  const { bodyShown, ...d } = doc;
  return { ...d, savedAt: Date.now() };
}
function touched() {
  changed = true;
  $("state").textContent = "Saving in this browser...";
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => keepLocal().catch((e) => say(e.message)), 700);
}
async function keepLocal() {
  clearTimeout(saveTimer);
  if (!changed || !doc) return;
  changed = false;
  try { await putLocal(collect()); } catch (e) { changed = true; throw e; }
  $("discard").hidden = false;
  $("state").textContent = "Draft saved in this browser";
}
async function saveDraft() {
  changed = true;
  await keepLocal();
  if (!draftsOnGitHub) return;
  $("state").textContent = "Saving to GitHub...";
  doc.remoteSha = await putRemote(collect());
  await putLocal(collect());
  $("state").textContent = "Draft saved to your private repository";
}

const slugify = (s) => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "untitled";
const today = () => new Date().toLocaleDateString("en-CA");
const urlOf = (path) => path === "index.md" ? "/" : path.startsWith("_projects/") ? `/projects/${path.slice(10, -3)}/` : path.startsWith("_posts/") ? `/blog/${path.slice(18, -3)}/` : "/" + path.replace(/index\.md$/, "");

async function publish() {
  await keepLocal();
  const d = collect();
  let path = d.path;
  const current = path && (await readFile(SITE, path));
  if (path && (current?.sha ?? null) !== d.baseSha) {
    if (!(await ask("This page has changed on the site since you opened it. Continue to replace it with your version?"))) return;
  }
  if (!path) {
    const start = d.kind === "post" ? `_posts/${today()}-` : "_projects/";
    const slug = slugify(d.data.title);
    // Compare addresses, because posts from different days can share one.
    const taken = new Set(docs.filter((x) => x.path).map((x) => urlOf(x.path)));
    let n = 1;
    do path = `${start}${slug}${n > 1 ? "-" + n : ""}.md`; while (n++ && taken.has(urlOf(path)));
  }
  $("state").textContent = "Publishing...";
  const changes = [];
  const base = `/assets/images/${path.split("/").slice(-2).join("-").replace(/\.md$/, "").replace(/^_/, "")}-${Date.now().toString(36)}`;
  const moveImage = (url) => {
    const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(url);
    if (!m) return url;
    const same = changes.find((c) => c.base64 === m[2]);
    if (same) return "/" + same.path;
    const to = `${base}-${changes.length + 1}.${m[1] === "png" ? "png" : "jpg"}`;
    changes.push({ path: to.slice(1), base64: m[2] });
    return to;
  };
  const data = Object.fromEntries(Object.entries(d.data).map(([k, v]) => [k, typeof v === "string" ? moveImage(v) : v]));
  const body = d.body.replace(/data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+/g, moveImage);
  changes.push({ path, text: serialize({ data, body }) });
  await commit(`${d.path ? "Update" : "Add"} ${data.title || path}`, changes);
  // It is live from here on, so a failure to tidy up must not look like a failure to publish.
  const tidy = await dropDraft(d.id).then(() => "", () => " The old draft couldn't be removed, so it may still be listed.");
  closeDoc();
  await openList();
  say("Published. The live site updates in about a minute." + tidy, urlOf(path));
}

async function unpublish() {
  const extra = draftsOnGitHub ? "" : " The draft will be in this browser only.";
  if (!(await ask(`Take "${doc.data.title}" off the site and keep it as a draft?${extra} Older versions can still be found in the site's public GitHub history.`))) return;
  const oldId = doc.id;
  const path = doc.path;
  doc = { ...collect(), id: newId(doc.kind), path: null, baseSha: null, remoteSha: undefined, bodyShown: doc.bodyShown };
  // Keep the copy safe before removing the page.
  await saveDraft();
  await commit(`Remove ${doc.data.title}`, [{ path, remove: true }]);
  await dropDraft(oldId);
  closeDoc();
  await openList();
  say("Taken off the site and kept as a draft. The live site updates in about a minute.");
}

const newId = (kind) => `new-${kind}-${Date.now().toString(36)}`;
function closeDoc() { clearTimeout(saveTimer); changed = false; doc = null; editor?.destroy(); editor = null; }

/* ---------- Buttons ---------- */

$("signin").onsubmit = (e) => {
  e.preventDefault();
  token = $("token").value.trim();
  run(async () => {
    await start();
    ($("remember").checked ? localStorage : sessionStorage).setItem("token", token);
    $("token").value = "";
  });
};
$("signout").onclick = () => run(async () => {
  await keepLocal();
  sessionStorage.removeItem("token");
  localStorage.removeItem("token");
  token = null;
  closeDoc();
  say("");
  show("signin");
});
document.querySelectorAll("[data-new]").forEach((b) => (b.onclick = () => {
  const kind = b.dataset.new;
  const data = kind === "project" ? { title: "", summary: "", type: [], skills: [], order: docs.filter((d) => d.kind === "project").length + 1, featured: false } : { title: "", summary: "", tags: [] };
  startEditing({ id: newId(kind), path: null, kind, baseSha: null, data, body: "" }, false);
}));
$("back").onclick = () => run(async () => { await keepLocal(); closeDoc(); say(""); await openList(); });
$("save").onclick = () => run(saveDraft);
$("edit").onsubmit = (e) => { e.preventDefault(); run(publish); };
$("discard").onclick = () => run(async () => {
  if (!(await ask("Delete this draft? This can't be undone. The live site stays as it is."))) return;
  clearTimeout(saveTimer);
  changed = false;
  await dropDraft(doc.id);
  closeDoc();
  await openList();
});
$("unpublish").onclick = () => run(unpublish);
addEventListener("beforeunload", (e) => { if (changed) e.preventDefault(); });

async function start() {
  const site = await orNull(api(repo(SITE)));
  if (!site?.permissions?.push) throw new Error("This token can't change the site. Give it access to " + SITE + " with Contents set to \"Read and write\".");
  draftsOnGitHub = await checkDraftsRepo();
  say("");
  await openList();
}
if (token) run(async () => { try { await start(); } catch (e) { show("signin"); throw e; } });
else show("signin");
