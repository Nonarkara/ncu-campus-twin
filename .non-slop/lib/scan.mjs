// non-slop-skip-file: scanner code, not UI
// Static scan of a folder, files, staged files or a URL. Zero dependencies (Node 18+).
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { RULES, SEV_POINTS, SEV_ORDER } from "./rules.mjs";
import { loadStyle, resolveStyles, mergeStyles, inlineAllows, allowedBy, coveredByVoice, parseStyle } from "./style.mjs";

export const MAX_SCAN_BYTES = 8_000_000;
const MAX_FILES = 8000;

const KIND = { ".css": "css", ".scss": "css", ".sass": "css", ".less": "css", ".html": "markup", ".htm": "markup", ".vue": "markup", ".svelte": "markup", ".astro": "markup", ".jsx": "markup", ".tsx": "markup", ".js": "script", ".mjs": "script", ".cjs": "script", ".ts": "script" };
const IMG = /\.(png|jpe?g|gif|webp|avif|bmp|tiff?)$/i, FONT = /\.(woff2?|ttf|otf|eot)$/i;
const SKIP = new Set(["node_modules", ".git", "dist", "build", "out", ".next", ".nuxt", ".svelte-kit", ".output", "coverage", "vendor", ".turbo", ".vercel", ".cache", ".non-slop", ".wrangler", "__pycache__", ".open-next"]);
const EXAMPLES = new Set(["examples", "example", "fixtures", "__fixtures__", "__mocks__", "stories", ".storybook", "test", "tests"]);

function deniedRealpath(real) {
  const n = path.resolve(real);
  if (n === path.parse(n).root) return true;
  return ["/proc", "/sys", "/dev", "/run"].some((p) => n === p || n.startsWith(p + path.sep));
}

// Follows symlinks (file or directory) with a realpath cycle guard. A link to the filesystem
// root or a virtual filesystem is skipped and named in ctx.notes rather than scanned.
// The path you pass as the scan root counts: a symlink there is a link too.
function walk(root, opts, out = [], ctx = null, viaLink = false) {
  if (!ctx) ctx = { seen: new Set(), notes: [], n: 0, capped: false };
  if (ctx.n >= MAX_FILES) { if (!ctx.capped) { ctx.notes.push(`stopped after ${MAX_FILES} files`); ctx.capped = true; } return out; }
  let link = viaLink;
  if (!link) { try { link = fs.lstatSync(root).isSymbolicLink(); } catch { /* missing */ } }
  let real; try { real = fs.realpathSync(root); } catch { if (link) ctx.notes.push(`skipped symlink ${root} (broken)`); return out; }
  if (ctx.seen.has(real)) return out;
  if (link && deniedRealpath(real)) { ctx.notes.push(`skipped symlink ${root} (resolves to ${real})`); ctx.seen.add(real); return out; }
  ctx.seen.add(real);
  let st; try { st = fs.statSync(root); } catch { return out; }
  if (st.isFile()) { out.push(root); ctx.n++; return out; }
  let ents; try { ents = fs.readdirSync(root, { withFileTypes: true }); } catch { return out; }
  for (const e of ents) {
    const p = path.join(root, e.name);
    const link = e.isSymbolicLink();
    let dir = e.isDirectory();
    if (link) { try { dir = fs.statSync(p).isDirectory(); } catch { ctx.notes.push(`skipped symlink ${p} (broken)`); continue; } }
    if (dir) {
      if (SKIP.has(e.name) || (!opts.includeExamples && EXAMPLES.has(e.name))) continue;
      walk(p, opts, out, ctx, link);
    } else if (e.isFile() || link) walk(p, opts, out, ctx, link);
  }
  return out;
}

function skipped(rel, abs, size, skip) {
  return { rel, abs, kind: "skipped", text: "", raw: "", size, skip };
}
function hasNul(buf) { return buf.includes(0); }

export function fileCtx(abs, base, text) {
  const ext = path.extname(abs).toLowerCase(); const rel = (path.relative(base, abs) || path.basename(abs)).split(path.sep).join("/");
  if (text === undefined) {
    const kind = KIND[ext];
    if (!kind) return IMG.test(abs) || FONT.test(abs) ? { rel, abs, kind: "other", text: "", size: fs.statSync(abs).size } : null;
    if (/\.min\.(js|css)$/.test(abs)) return null;
    const size = fs.statSync(abs).size;
    if (size > MAX_SCAN_BYTES) return skipped(rel, abs, size, `over ${Math.round(MAX_SCAN_BYTES / 1e6)} MB`);
    const fd = fs.openSync(abs, "r");
    try {
      const buf = Buffer.alloc(Math.min(4096, size));
      const n = fs.readSync(fd, buf, 0, buf.length, 0);
      if (hasNul(buf.subarray(0, n))) return skipped(rel, abs, size, "binary");
    } finally { fs.closeSync(fd); }
    text = fs.readFileSync(abs, "utf8");
  } else if (text.length > MAX_SCAN_BYTES) return skipped(rel, abs, text.length, `over ${Math.round(MAX_SCAN_BYTES / 1e6)} MB`);
  else if (text.includes("\0")) return skipped(rel, abs, text.length, "binary");
  // Every exclusion is named, so a reader can tell a clean scan from a scan that read nothing.
  // A file the owner marked is still an exclusion, so it goes through skipped() like a binary
  // file, an oversized one or a denied symlink does. Example fixtures stay silent: they are
  // deliberate test data, not something the scan could not read.
  if (!process.env.NON_SLOP_INCLUDE_EXAMPLES) {
    const head = text.slice(0, 400);
    if (/non-slop-skip-file/.test(head)) return skipped(rel, abs, text.length, "marked non-slop-skip-file");
    if (/non-slop-example|slop-example/.test(head)) return null;
  }
  // Rules read `text` with comments blanked (same length, newlines kept); allow comments are read from `raw`.
  const blank = (m) => m.replace(/[^\n]/g, " ");
  const code = text.replace(/<!--[\s\S]*?-->/g, blank).replace(/\/\*[\s\S]*?\*\//g, blank);
  return { rel, abs, kind: KIND[ext] || "markup", text: code, raw: text, size: text.length };
}

export function runRules(files, style, { skipProject = false } = {}) {
  const styleFor = typeof style === "function" ? style : () => style;
  const proj = { files, css: files.filter((f) => f.kind === "css" || /<style/i.test(f.text)), fontFiles: files.filter((f) => FONT.test(f.rel)).map((f) => path.basename(f.rel).toLowerCase().replace(/[-_ ](regular|bold|italic|light|medium|semibold|variable|vf|latin|thai|\d+).*$/, "").replace(/[-_]/g, "")) };
  const inl = new Map(files.map((f) => [f.rel, inlineAllows(f.raw ?? f.text)]));
  const findings = [];
  for (const r of RULES) {
    // A rule about the WHOLE project cannot be judged from a part of it. The
    // pre-commit hook scans only the staged files, and "there is no
    // reduced-motion path anywhere" is a question about every file: asked of
    // a part, it answers wrongly, and the answer would block a commit for a
    // finding that is not there. So those rules are not judged on a part of
    // the project, and the note says which were left out.
    if (skipProject && r.scope === "project") continue;
    const raw = [];
    if (r.project) { try { for (const h of r.project(proj)) raw.push(h); } catch (e) { if (process.env.NON_SLOP_DEBUG) console.error(r.id, e); } }
    else for (const f of files) { if (!r.kinds.includes(f.kind)) continue; try { for (const h of r.file(f)) raw.push({ rel: f.rel, ...h }); } catch (e) { if (process.env.NON_SLOP_DEBUG) console.error(r.id, f.rel, e); } }
    for (const h of raw) {
      const st = styleFor(h.rel) || styleFor();
      // Copy only. The protected phrase or marker must sit in this hit's sentence
      // or in the matched span. The rest of the line does not count, and a listed
      // phrase that merely contains the match does not hide a different sentence.
      if (r.cat === "copy" && coveredByVoice(st, h.sentence || "", h.phrase || h.detail || "")) continue;
      const f = { id: r.id, sev: r.sev, cat: r.cat, scope: r.scope || "file", title: r.title, fix: r.fix, ...h };
      const why = allowedBy(st, inl.get(h.rel), f, h.rel);
      f.status = why ? (r.noAllow ? "ASK-OWNER" : "ALLOWED") : (r.review ? "REVIEW" : "FAIL");
      if (why) f.allowedBy = why;
      findings.push(f);
    }
  }
  return findings;
}

// Judge the stack, not the item: distinct counted rules, weighted by severity.
export function verdict(findings) {
  const counted = new Map();
  for (const f of findings) if (f.status === "FAIL" && !counted.has(f.id)) counted.set(f.id, f);
  const list = [...counted.values()];
  const points = list.reduce((a, f) => a + SEV_POINTS[f.sev], 0);
  const p0 = list.filter((f) => f.sev === "P0").length, p1 = list.filter((f) => f.sev === "P1").length, p2 = list.filter((f) => f.sev === "P2").length;
  const cats = new Set(list.filter((f) => f.sev !== "P2").map((f) => f.cat));
  const v = points >= 8 || (p0 >= 1 && p0 + p1 >= 2) || cats.size >= 3 ? "SLOP" : points >= 3 ? "REVIEW" : "OK";
  return { verdict: v, points, p0, p1, p2, allowed: findings.filter((f) => f.status === "ALLOWED").length, askOwner: findings.filter((f) => f.status === "ASK-OWNER").length, review: findings.filter((f) => f.status === "REVIEW").length, backlog: findings.filter((f) => f.status === "BACKLOG").length };
}

function takeUsable(list, note) {
  const files = []; const skipped = [];
  for (const c of list) {
    if (!c) continue;
    if (c.skip) skipped.push(`${c.rel} (${c.skip})`);
    else files.push(c);
  }
  if (skipped.length) note.push("not scanned: " + skipped.slice(0, 8).join(", ") + (skipped.length > 8 ? ` … +${skipped.length - 8}` : ""));
  return files;
}

export async function scanTarget(target, opts = {}) {
  let files = [], note = [], styles;
  if (/^https?:\/\//i.test(target)) {
    ({ files, note } = await fetchSite(target));
    note = note || [];
    files = takeUsable(files, note);
    const s = opts.style ? loadStyle(null, opts.style) : parseStyle("", "(none: pass --style STYLE.md to apply an allowlist to a URL)");
    styles = { forFile: () => s, summary: s };
  } else {
    // The scan root stays as it was spelled: a symlinked root into a system
    // directory must still be named and refused, not resolved and walked.
    const base = path.resolve(target);
    const rootStat = fs.statSync(base);
    const root = rootStat.isFile() ? path.dirname(base) : base;
    const ctx = { seen: new Set(), notes: [], n: 0, capped: false };
    // The repository says what it ships; the scan reads that, not the whole disk.
    const ship = rootStat.isFile() ? null : shippedFiles(root, opts, ctx);
    const list = opts.staged ? stagedFiles(base) : (ship || walk(base, opts, [], ctx));
    note = [...ctx.notes];
    const raw = [];
    for (const abs of list) { try { raw.push(fileCtx(abs, root)); } catch (e) { note.push(`skipped ${abs} (${e.message})`); } }
    files = takeUsable(raw, note);
    styles = resolveStyles(base, opts.style);
  }
  const byRel = new Map(files.map((f) => [f.rel, styles.forFile(f.abs || f.rel)]));
  const used = []; const seenStyle = new Set();
  for (const s of byRel.values()) { if (s && !seenStyle.has(s)) { seenStyle.add(s); used.push(s); } }
  const style = mergeStyles(used.length ? used : [styles.summary]);
  // The verdict always weighs every rule; --min only trims what is listed.
  const all = runRules(files, (rel) => byRel.get(rel) || styles.summary, { skipProject: !!opts.staged });
  if (opts.staged) {
    const n = RULES.filter((r) => r.scope === "project").length;
    if (n) note.push(`${n} project-wide rule(s) were not judged: the staged files are not the whole project`);
  }
  const marked = applyBaseline(all, opts.baseline);
  const min = opts.min || "P2";
  const findings = marked.filter((f) => SEV_ORDER[f.sev] <= SEV_ORDER[min]);
  return { target, filesScanned: files.filter((f) => f.kind !== "other").length, style: { file: style.file, rules: style.rules.length, fonts: style.fonts.size, colours: style.colours.size, phrases: style.phrases.length, markers: style.markers.length, warnings: style.warnings }, findings, summary: verdict(marked), note };
}

/**
 * THE BACKLOG IS NOT THE SAME AS A PASS.
 *
 * A repository that adopts the law today already has findings: they are the
 * price of the years before the law existed, and they are not the author's
 * fault. A gate that turns red on the first day teaches the owner to turn the
 * gate off, which is worse than never having had one.
 *
 * So the adoption writes a baseline: the findings that already exist, kept as
 * a work queue. A finding in the baseline is reported as BACKLOG -- it is
 * listed, it is counted in `summary.backlog`, and it does NOT carry points
 * and does NOT fail the gate. Everything else is a new finding and it fails.
 *
 * The baseline is NOT a naming. A naming has an owner, a reason, an anchor
 * and an expiry. The baseline has none of those, and says so in its own
 * file: every entry is still work to be done, and it leaves the list only by
 * being fixed or being properly named in STYLE.md.
 *
 * The key is the rule and the file, not the line: a line moves every time
 * somebody edits the file, and a queue that empties itself when the code
 * shifts is not a queue.
 */
/**
 * The key a finding is filed under in the backlog.
 *
 * A file-scoped rule is filed under the rule AND the file: that is where the
 * work is, and it is the file that has to change.
 *
 * A PROJECT-scoped rule is filed under the rule alone, and this matters more
 * than it looks. Six rules are about the project, not about a file: "no
 * reduced-motion path anywhere" is one finding about the whole tree, and the
 * scanner reports it against whichever file it met first. That file changes
 * with the file set -- the pre-commit hook scans only the staged files, the
 * full scan scans everything -- so a key built from the file would turn a
 * finding that was already in the queue into a new one the moment somebody
 * staged a different set. A finding that moves because the scanner was
 * asked a different question is not a new finding.
 */
export function baselineKey(f) {
  return f.scope === "project" ? f.id : `${f.id}@${f.rel}`;
}

export function applyBaseline(findings, baseline) {
  if (!baseline || !baseline.keys) return findings;
  const keys = baseline.keys instanceof Set ? baseline.keys : new Set(baseline.keys);
  for (const f of findings) {
    if (f.status !== "FAIL") continue;
    if (!keys.has(baselineKey(f))) continue;
    f.status = "BACKLOG";
    f.backlog = true;
  }
  return findings;
}

/** Read a baseline file: the keys, and whether it is one this tool wrote. */
export function readBaseline(file) {
  if (!file) return null;
  let j;
  try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return null; }
  if (!j || !Array.isArray(j.entries)) return null;
  return { keys: new Set(j.entries.map((e) => (typeof e === "string" ? e : e.key)).filter(Boolean)), file, created: j.created, note: j.note };
}

function stagedFiles(root) {
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: fs.statSync(root).isFile() ? path.dirname(root) : root, encoding: "utf8" }).trim();
    return execFileSync("git", ["diff", "--cached", "--name-only", "--diff-filter=ACMR"], { cwd: top, encoding: "utf8" }).split("\n").filter(Boolean).map((p) => path.join(top, p)).filter((p) => !p.split(path.sep).some((s) => SKIP.has(s)) && fs.existsSync(p));
  } catch { return []; }
}

/**
 * THE FILES THE REPOSITORY SHIPS.
 *
 * A scan has to measure the surface a product is built from. A repository
 * usually says what that is in its own .gitignore -- "never ship", "generated",
 * "not part of the tree" -- and the scanner used to ignore that entirely: it
 * walked the directory and read every file it found. In a repository with a
 * Python virtualenv and a parked agent worktree, the scanner read dbt's own
 * documentation pages and reported their font stack and their teal buttons
 * as findings about the product. Forty-three findings, none of them about
 * anything the product ships.
 *
 * Git already knows the answer, and it knows it exactly: `git ls-files
 * --cached --others --exclude-standard` is every file in the tree minus
 * everything the repository ignores. So the question is asked of the
 * repository, by the repository's own machinery, and a new uncommitted file
 * is still read -- only ignored paths are left out.
 *
 * Two cases where the answer is NOT used, both deliberate:
 *
 *   - The scan root is not in a repository. Then there is no statement to
 *     ask, and the whole tree is read as before.
 *   - The scan root is itself ignored by the repository -- a build output, an
 *     export, a directory somebody asked for on purpose. Then "what ships"
 *     is the wrong question for that path, and the whole tree is read.
 *
 * And one case where the answer is empty but the tree is not: a repository
 * that ignores every source file is misconfigured, and a scan that reports
 * nothing about it would be a green light on a surface nobody measured. The
 * tree is read, and the note says why.
 */
function shippedFiles(root, opts, ctx) {
  // The physical path, for git's answer: on macOS /var is a link to /private/var
  // and git reports the physical tree. Two spellings of one directory would
  // look like two different trees, and the repository's own answer would
  // never match the path being walked.
  let realRoot;
  try { realRoot = fs.realpathSync(root); } catch { return null; }
  let top;
  try { top = execFileSync("git", ["rev-parse", "--show-toplevel"], { cwd: realRoot, encoding: "utf8" }).trim(); }
  catch { return null; }
  if (!top) return null;
  const relRoot = path.relative(top, realRoot);
  if (relRoot.startsWith("..") || path.isAbsolute(relRoot)) return null;   // not in this repository
  // Ignored on purpose? Then the question does not apply here.
  try { execFileSync("git", ["check-ignore", "-q", "--", realRoot], { cwd: top, stdio: "ignore" }); return null; }
  catch (e) { if (e.status !== 1) return null; }
  let out;
  try { out = execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: top, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }); }
  catch { return null; }
  const rels = [];
  for (const rel of out.split("\0")) {
    if (!rel) continue;
    const under = relRoot ? path.relative(relRoot, rel) : rel;
    if (under.startsWith("..") || path.isAbsolute(under)) continue;
    rels.push({ rel: under, abs: path.join(root, under) });
  }
  if (!rels.length) {
    // Everything here is ignored. Read the tree anyway and say so: a scan
    // that reads nothing is not a clean scan.
    ctx.notes.push("the repository ignores every file here, so the whole tree was read");
    return null;
  }
  const keep = [];
  for (const { rel, abs } of rels) {
    const seg = rel.split(path.sep);
    if (seg.some((s) => SKIP.has(s))) continue;
    if (!opts.includeExamples && seg.some((s) => EXAMPLES.has(s))) continue;
    if (!fs.existsSync(abs)) { ctx.notes.push(`not scanned: ${abs} (in the index, not on disk)`); continue; }
    let st; try { st = fs.lstatSync(abs); } catch { continue; }
    if (st.isSymbolicLink()) {
      let real; try { real = fs.realpathSync(abs); } catch { ctx.notes.push(`not scanned: ${abs} (broken symlink)`); continue; }
      if (deniedRealpath(real)) { ctx.notes.push(`not scanned: ${abs} (symlink to ${real})`); continue; }
    }
    keep.push(abs);
  }
  ctx.shipped = { read: keep.length, of: rels.length };
  return keep;
}

async function fetchText(url) {
  const r = await fetch(url, { redirect: "follow", headers: { "user-agent": "Mozilla/5.0 (non-slop scanner; +https://github.com/Nonarkara/Non-Slop)", accept: "text/html,text/css,*/*" }, signal: AbortSignal.timeout(20000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return { text: await r.text(), url: r.url };
}
async function fetchSite(url) {
  const note = []; const page = await fetchText(url); const files = [fileCtx(new URL(page.url).pathname.replace(/\/$/, "/index") + (/(\.html?)$/.test(page.url) ? "" : ".html"), "/", page.text)];
  const hrefs = [...page.text.matchAll(/<link\b[^>]*rel=["']?stylesheet["']?[^>]*>/gi)].map((m) => (m[0].match(/href=["']?([^"'\s>]+)/) || [])[1]).filter(Boolean).slice(0, 15);
  for (const h of hrefs) { try { const u = new URL(h, page.url); const css = await fetchText(u.href); const c = fileCtx((u.host === new URL(page.url).host ? u.pathname : "/" + u.host + u.pathname).replace(/(\.css)?$/, ".css"), "/", css.text); if (c) files.push(c); } catch (e) { note.push(`could not fetch ${h}: ${e.message}`); } }
  if (page.text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/g, "").trim().length < 300) note.push("Little text in the HTML: the page is probably rendered by JavaScript. Run `non-slop render` for the real picture.");
  return { files, note };
}

export function formatText(res, { color = process.stdout.isTTY } = {}) {
  const c = (code, s) => (color ? `\x1b[${code}m${s}\x1b[0m` : s);
  const SEVC = { P0: "31;1", P1: "33", P2: "36" };
  const voiceN = (res.style.phrases || 0) + (res.style.markers || 0);
  const allowN = res.style.rules + res.style.fonts + res.style.colours;
  const styleBits = [
    allowN ? `${res.style.rules} rules, ${res.style.fonts} fonts, ${res.style.colours} colours allowed` : "",
    voiceN ? `${res.style.phrases || 0} phrases, ${res.style.markers || 0} voice markers protected` : "",
  ].filter(Boolean).join("; ");
  const out = [`non-slop scan ${res.target}  ·  ${res.filesScanned} files  ·  style: ${res.style.file}${styleBits ? ` (${styleBits})` : ""}`];
  for (const w of res.style.warnings) out.push(c("33", "  note: " + w));
  const byFile = new Map(); for (const f of res.findings) (byFile.get(f.rel) || byFile.set(f.rel, []).get(f.rel)).push(f);
  for (const [rel, fs_] of byFile) {
    out.push("", c("1", rel));
    for (const f of fs_.sort((a, b) => SEV_ORDER[a.sev] - SEV_ORDER[b.sev])) {
      const tag = f.status === "FAIL" ? c(SEVC[f.sev], f.sev.padEnd(9)) : f.status === "REVIEW" ? c("33", "REVIEW   ") : f.status === "ALLOWED" ? c("32", "ALLOWED  ") : f.status === "BACKLOG" ? c("90", "BACKLOG  ") : c("35", "ASK-OWNER");
      out.push(`  ${tag} ${f.id.padEnd(20)} ${f.line ? "L" + f.line : ""}  ${f.detail || ""}`);
      if (f.status === "FAIL") out.push(`            ${c("2", f.title)}`, `            fix: ${f.fix}`);
      else if (f.status === "REVIEW") out.push(`            ${c("2", f.why || f.title)}`, `            do not rewrite. ${f.fix}`);
      else if (f.status === "BACKLOG") out.push(`            ${c("2", "already there when the law was adopted — still work to do, but it does not fail the gate")}`);
      else out.push(`            ${c("2", f.allowedBy + (f.status === "ASK-OWNER" ? " — listed as deliberate, but this one affects access: raise it with the owner, don't change it." : ""))}`);
    }
  }
  for (const n of res.note || []) out.push("", c("33", "note: " + n));
  const s = res.summary; const vc = s.verdict === "SLOP" ? "31;1" : s.verdict === "REVIEW" ? "33;1" : "32;1";
  out.push("", `${c(vc, "Verdict: " + s.verdict)}  points ${s.points} (distinct rules: P0 ${s.p0} · P1 ${s.p1} · P2 ${s.p2})  ·  allowed ${s.allowed}${s.askOwner ? `  ·  ask-owner ${s.askOwner}` : ""}${s.review ? `  ·  review ${s.review} (sentences to read; not scored, not rewritten)` : ""}${s.backlog ? `  ·  backlog ${s.backlog} (already there when the law was adopted; still work to do)` : ""}`);
  out.push(c("2", "SLOP = ≥8 points, a P0 stacked with another P0/P1, or P0/P1 hits in ≥3 categories. REVIEW = 3–7. A screen, not a judge: render it and get a second reviewer."));
  return out.join("\n");
}
