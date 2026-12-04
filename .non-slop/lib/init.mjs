// non-slop-skip-file: scanner code, not UI
// Install Non-Slop into a repo: vendor the core into .non-slop/, add thin pointer files for each agent,
// a STYLE.md template and a local pre-commit gate. Never overwrites a file it didn't create:
// existing AGENTS.md / CLAUDE.md / copilot-instructions get one marked pointer block appended (once).
import fs from "node:fs";
import path from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import { baselineKey } from "./scan.mjs";
import { RULES } from "./rules.mjs";
import { fileURLToPath } from "node:url";

export const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CORE = ["DECISION-GEOMETRY.md", "tools/decision-geometry", "ANTI-SPATIAL-HALLUCINATION.md", "MSH.md", "GLANCE-PATH-FOR-AI.md", "KINETIC-GRIDS-FOR-AI.md", "AGENTS.md", "CREDITS.md", "LICENSE", "README.md", "package.json", "bin", "lib", "skills", "templates"];
const START = "<!-- non-slop:start -->", END = "<!-- non-slop:end -->";

export function pointer(core = ".non-slop/AGENTS.md", imports = "") {
  return `${START}
## Design quality: Non-Slop
${imports}Before any UI, page, dashboard, deck or visual work, read \`${core}\` and follow it.
\`STYLE.md\` lists this repo's deliberate choices: it wins over every generic rule, and nothing listed there is stripped.
Check with \`node ${path.posix.join(path.posix.dirname(core), "bin/non-slop.mjs")} scan .\` (and \`render <url>\` when Playwright is installed). A different agent or person reviews; never self-review.
${END}
`;
}
export function adapters(core = ".non-slop/AGENTS.md") {
  const p = pointer(core);
  return {
    "AGENTS.md": { create: `# AGENTS.md\n\n${p}`, append: p },
    "CLAUDE.md": { create: `# CLAUDE.md\n\n@${core}\n@STYLE.md\n\n${p}`, append: pointer(core, `@${core}\n@STYLE.md\n`) },
    "GEMINI.md": { create: `# GEMINI.md\n\n${p}`, append: p },
    ".github/copilot-instructions.md": { create: p, append: p },
    ".cursor/rules/non-slop.mdc": { create: `---\ndescription: Non-Slop design quality rules for any UI, page, dashboard or visual\nalwaysApply: true\n---\n${p}`, append: null },
    ".windsurf/rules/non-slop.md": { create: `---\ntrigger: always_on\n---\n${p}`, append: null },
  };
}
/**
 * The hook reads the backlog when there is one. A repository that adopted the
 * law has a backlog, and the hook must not block a commit for a finding that
 * was already there when the law arrived -- so it fails on anything NEW at
 * P1. A repository that only installed the rules has no backlog, and there
 * one question is still a question: it fails on a stack, not on a single hit.
 */
const HOOK = `#!/bin/sh
# non-slop pre-commit: a local gate, so it costs no CI minutes. Skip once with: git commit --no-verify
command -v node >/dev/null 2>&1 || { echo "non-slop: node not found, skipping"; exit 0; }
if [ -f non-slop-baseline.json ]; then
  node .non-slop/bin/non-slop.mjs scan --staged --baseline non-slop-baseline.json --fail-on "\${NON_SLOP_FAIL_ON:-P1}" || exit 1
else
  node .non-slop/bin/non-slop.mjs scan --staged --fail-on "\${NON_SLOP_FAIL_ON:-slop}" || exit 1
fi
`;

/**
 * ADOPT THE LAW IN A REPOSITORY THAT ALREADY HAS A HISTORY.
 *
 * `init` gives a repository the rules, the instrument and a STYLE.md to fill
 * in. Adoption adds the two things a repository with existing code needs and
 * a new one does not:
 *
 *   1. THE BACKLOG, written down. The findings that already exist are the
 *      price of the years before the law, and they are not the author's
 *      fault. They are recorded as a work queue -- rule and file, not line,
 *      because a line moves every time the file is edited. A finding in the
 *      queue is reported, is counted, and does not fail the gate. A finding
 *      outside it is new work and it fails.
 *
 *   2. THE GATE, wired into the repository's own check. Not a separate
 *      command somebody has to remember: the check the repository already
 *      runs now runs the scan, so a new design fails before it reaches a
 *      human.
 *
 * Neither of those is a naming. A naming has an owner, a reason, an anchor
 * and an expiry; the backlog has none of those and says so in its own file.
 * Everything in it is still work, and it leaves the list only by being fixed
 * or by being properly named in STYLE.md.
 */
export const BASELINE_FILE = "non-slop-baseline.json";
export const CHECK_SCRIPT = "check:slop";

const BASELINE_NOTE = [
  "These findings existed when the design law was adopted in this repository.",
  "They are a WORK QUEUE, not a clearance and not a naming.",
  "A naming has an owner, a reason, an anchor and an expiry; this file has none of those.",
  "Every entry stays here until it is fixed, or until STYLE.md names the choice on purpose",
  "(owner, reason, anchor, expiry). The gate does not fail on these, and it does fail on",
  "anything new. The key is the rule and the file, not the line: a line moves when the file",
  "is edited, and a queue that empties itself when the code shifts is not a queue.",
].join(" ");

export function baselineEntries(findings) {
  const seen = new Map();
  for (const f of findings) {
    if (f.status !== "FAIL") continue;
    const key = baselineKey(f);
    if (!seen.has(key)) seen.set(key, { key, rule: f.id, file: f.scope === "project" ? "(the whole project)" : f.rel, severity: f.sev, scope: f.scope || "file" });
  }
  return [...seen.values()].sort((a, b) => a.key.localeCompare(b.key));
}

/**
 * A queue written by an older version of this tool used the file in the key
 * even for the rules that are about the whole project. Those keys are
 * brought forward here, so a repository that adopted the law before the
 * change does not silently lose its queue and find every project-wide
 * finding suddenly new.
 */
const SCOPE_OF = new Map(RULES.map((r) => [r.id, r.scope || "file"]));
export function normalizeEntry(entry) {
  const rule = entry.rule || String(entry.key || "").split("@")[0];
  const scope = entry.scope || SCOPE_OF.get(rule) || "file";
  if (scope !== "project") return { ...entry, key: `${rule}@${entry.file}`, rule, scope };
  return { ...entry, key: rule, rule, scope, file: entry.file || "(the whole project)" };
}

/** Wire the scan into the repository's own check, or make one that runs it. */
export function wireCheck(target, log, dry) {
  const pkg = path.join(target, "package.json");
  const script = `node .non-slop/bin/non-slop.mjs scan . --baseline ${BASELINE_FILE} --fail-on=P1`;
  if (fs.existsSync(pkg)) {
    let j;
    try { j = JSON.parse(fs.readFileSync(pkg, "utf8")); } catch { log.push("package.json: skipped (it does not parse)"); return; }
    j.scripts = j.scripts || {};
    const already = j.scripts[CHECK_SCRIPT];
    const check = j.scripts.check;
    let changed = false;
    if (already !== script) { j.scripts[CHECK_SCRIPT] = script; changed = true; }
    if (!check) { j.scripts.check = `npm run ${CHECK_SCRIPT}`; changed = true; }
    else if (!check.includes(CHECK_SCRIPT)) { j.scripts.check = `${check} && npm run ${CHECK_SCRIPT}`; changed = true; }
    if (!changed) { log.push("package.json: the check already runs the scan"); return; }
    if (!dry) fs.writeFileSync(pkg, JSON.stringify(j, null, 2) + "\n");
    log.push(`package.json: ${CHECK_SCRIPT} wired, and "${j.scripts.check}" now runs it`);
    return;
  }
  // No package.json: a shell script the repository's own tooling can call.
  const f = path.join(target, "check-slop.sh");
  const body = `#!/bin/sh
# The design gate for this repository: the scan, against the backlog.
# Fail on anything new (P0/P1). The backlog in ${BASELINE_FILE} is not a clearance.
exec node .non-slop/bin/non-slop.mjs scan . --baseline ${BASELINE_FILE} --fail-on=P1
`;
  const why = writeRefusal(target, f);
  if (why) { log.push(`check-slop.sh: skipped (${why})`); return; }
  if (!dry) { fs.writeFileSync(f, body, { mode: 0o755 }); try { fs.chmodSync(f, 0o755); } catch {} }
  log.push("check-slop.sh: created (no package.json here, so the gate is a script)");
}


// mkdir and writeFile follow a symlink in any parent segment, and a dangling symlink is
// created at its target. Refuse the write instead, and say which path was skipped.
export function writeRefusal(root, dest) {
  const base = path.resolve(root);
  const abs = path.resolve(dest);
  const rel = path.relative(base, abs);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) return `outside the project (${abs})`;
  let cur = base;
  for (const part of rel.split(path.sep)) {
    if (!part) continue;
    cur = path.join(cur, part);
    let st;
    try { st = fs.lstatSync(cur); }
    catch (e) { return e.code === "ENOENT" ? null : `not writable (${e.message})`; }
    if (st.isSymbolicLink()) {
      let to = "broken";
      try { to = fs.realpathSync(cur); } catch { /* dangling */ }
      return `symlink ${path.relative(base, cur)} -> ${to}`;
    }
  }
  try {
    const back = path.relative(fs.realpathSync(base), fs.realpathSync(cur));
    if (back.startsWith("..") || path.isAbsolute(back)) return `outside the project (${fs.realpathSync(cur)})`;
  } catch { /* missing final component already returned */ }
  return null;
}

function copyDir(from, to, log, dry) {
  const st = fs.statSync(from);
  if (st.isDirectory()) { if (!dry) fs.mkdirSync(to, { recursive: true }); for (const e of fs.readdirSync(from)) { if (e === "node_modules" || e === ".git") continue; copyDir(path.join(from, e), path.join(to, e), log, dry); } }
  else if (!dry) fs.copyFileSync(from, to);
}

export function installHook(target, log, dry) {
  let hooksDir;
  // The package repository IS the law: its scanner is at bin/non-slop.mjs, and
  // the hook would look for a copy that is not there and fail every commit.
  if (path.resolve(SRC) === path.resolve(target)) { log.push("hook: skipped (this is the Non-Slop repo itself; the scanner is at bin/non-slop.mjs)"); return; }
  try {
    const custom = execFileSync("git", ["config", "--get", "core.hooksPath"], { cwd: target, encoding: "utf8" }).trim();
    if (custom) { log.push(`hook: skipped (core.hooksPath is ${custom}, e.g. husky). Add this line to your pre-commit: node .non-slop/bin/non-slop.mjs scan --staged`); return; }
  } catch {}
  try { hooksDir = path.resolve(target, execFileSync("git", ["rev-parse", "--git-path", "hooks"], { cwd: target, encoding: "utf8" }).trim()); } catch { log.push("hook: skipped (not a git repo)"); return; }
  const f = path.join(hooksDir, "pre-commit");
  const why = writeRefusal(target, f);
  if (why) { log.push(`hook: skipped (${why})`); return; }
  if (fs.existsSync(f)) { const t = fs.readFileSync(f, "utf8"); log.push(t.includes("non-slop") ? "hook: already installed" : `hook: skipped (a pre-commit hook exists). Add: node .non-slop/bin/non-slop.mjs scan --staged`); return; }
  if (!dry) { fs.mkdirSync(hooksDir, { recursive: true }); fs.writeFileSync(f, HOOK, { mode: 0o755 }); }
  log.push(`hook: created ${path.relative(target, f)} (blocks a commit only when staged files score SLOP; NON_SLOP_FAIL_ON=P0|P1 to tighten)`);
}

/**
 * The hook, rewritten for an adopted repository: it reads the backlog, so a
 * file that already had a finding is not blocked for having it again, and
 * anything new is.
 */
export function adoptHook(target, log, dry) {
  try {
    const custom = execFileSync("git", ["config", "--get", "core.hooksPath"], { cwd: target, encoding: "utf8" }).trim();
    if (custom) { log.push("hook: skipped (core.hooksPath is set)"); return; }
  } catch {}
  let f;
  try { f = path.join(path.resolve(target), execFileSync("git", ["rev-parse", "--git-path", "hooks"], { cwd: target, encoding: "utf8" }).trim(), "pre-commit"); }
  catch { log.push("hook: skipped (not a git repo)"); return; }
  if (!fs.existsSync(f)) { log.push("hook: skipped (no hooks directory)"); return; }
  const t = fs.readFileSync(f, "utf8");
  if (!t.includes("non-slop")) { log.push("hook: skipped (a pre-commit hook of your own is there; add the scan yourself)"); return; }
  if (t === HOOK) { log.push("hook: already reads the backlog"); return; }
  if (!dry) fs.writeFileSync(f, HOOK, { mode: 0o755 });
  log.push("hook: now reads the backlog (it used to block on findings that were already there)");
}


export function init(target = ".", { update = false, append = true, hook = true, dry = false } = {}) {
  target = path.resolve(target); const log = [];
  if (!fs.existsSync(target) || !fs.statSync(target).isDirectory()) throw new Error(`not a folder: ${target}`);
  const dest = path.join(target, ".non-slop");
  const destBlock = writeRefusal(target, dest);
  if (path.resolve(SRC) === path.resolve(dest)) log.push(".non-slop: in place (submodule or clone), not copied");
  else if (path.resolve(SRC) === target) log.push(".non-slop: skipped (this is the Non-Slop repo itself)");
  else if (destBlock) log.push(`.non-slop: skipped (${destBlock})`);
  else if (fs.existsSync(dest) && !update) log.push(".non-slop: exists, left as is (run with --update to refresh it)");
  else {
    if (!dry && fs.existsSync(dest)) for (const n of CORE) {
      const p = path.join(dest, n);
      const why = writeRefusal(target, p);
      if (why) log.push(`.non-slop/${n}: skipped (${why})`);
      else fs.rmSync(p, { recursive: true, force: true });
    }
    if (!dry) fs.mkdirSync(dest, { recursive: true });
    for (const n of CORE) {
      const from = path.join(SRC, n), to = path.join(dest, n);
      if (!fs.existsSync(from)) continue;
      const why = writeRefusal(target, to);
      if (why) { log.push(`.non-slop/${n}: skipped (${why})`); continue; }
      copyDir(from, to, log, dry);
    }
    log.push(`.non-slop: ${update ? "refreshed" : "created"} (core rules, skills, scanner)`);
  }
  const core = path.resolve(SRC) === target ? "AGENTS.md" : ".non-slop/AGENTS.md";
  for (const [rel, a] of Object.entries(adapters(core))) {
    if (path.resolve(SRC) === target) break;
    const f = path.join(target, rel);
    const why = writeRefusal(target, f);
    if (why) { log.push(`${rel}: skipped (${why})`); continue; }
    if (!fs.existsSync(f)) { if (!dry) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, a.create); } log.push(`${rel}: created`); continue; }
    const t = fs.readFileSync(f, "utf8");
    if (t.includes(START)) { log.push(`${rel}: already points to Non-Slop`); continue; }
    if (!a.append || !append) { log.push(`${rel}: exists, not touched${a.append ? " (--no-append)" : ""}`); continue; }
    if (!dry) fs.appendFileSync(f, (t.endsWith("\n") ? "\n" : "\n\n") + a.append);
    log.push(`${rel}: exists; appended the pointer block (your text is unchanged)`);
  }
  const styleName = (() => { try { return fs.readdirSync(target).find((n) => /^style\.md$/i.test(n)); } catch { return null; } })();
  if (styleName) log.push(`${styleName}: exists, not touched`);
  else if (path.resolve(SRC) !== target) {
    const stylePath = path.join(target, "STYLE.md");
    const why = writeRefusal(target, stylePath);
    if (why) log.push(`STYLE.md: skipped (${why})`);
    else { if (!dry) fs.copyFileSync(path.join(SRC, "templates/STYLE.md"), stylePath); log.push("STYLE.md: created from the template. Fill it in: it is what protects your style."); }
  }
  const gi = path.join(target, ".gitignore");
  const giWhy = writeRefusal(target, gi);
  if (giWhy) log.push(`.gitignore: skipped (${giWhy})`);
  else if (fs.existsSync(gi) && !/non-slop-shots/.test(fs.readFileSync(gi, "utf8"))) { if (!dry) fs.appendFileSync(gi, "\n# non-slop render screenshots\nnon-slop-shots/\n"); log.push(".gitignore: appended non-slop-shots/"); }
  if (hook) installHook(target, log, dry);
  return log;
}

/**
 * THE VENDOR IS NOT THE PRODUCT'S CODE.
 *
 * A repository that adopts the law gains a folder of somebody else's code: the
 * instrument, the skills, the templates. Its own linter then reads that folder
 * and reports somebody else's style choices as its own -- and a linter that
 * fails on vendored code is a linter that gets switched off.
 *
 * So the vendor is excluded from the tools that read the tree: oxlint's
 * ignorePatterns, ESLint's global ignores (flat or legacy), and the
 * TypeScript exclude list. Each is edited in place, in the repository's own
 * format, and only if the file is there.
 */
export function quietenVendor(target, log, dry) {
  const IGNORE = ".non-slop/";
  // oxlint
  const ox = path.join(target, ".oxlintrc.json");
  if (fs.existsSync(ox)) {
    try {
      const j = JSON.parse(fs.readFileSync(ox, "utf8"));
      const list = Array.isArray(j.ignorePatterns) ? j.ignorePatterns : [];
      if (!list.includes(IGNORE)) {
        j.ignorePatterns = [...list, IGNORE];
        if (!dry) fs.writeFileSync(ox, JSON.stringify(j, null, 2) + "\n");
        log.push(".oxlintrc.json: the vendor is ignored");
      }
    } catch { log.push(".oxlintrc.json: skipped (it does not parse)"); }
  }
  // ESLint, legacy shape
  for (const rel of [".eslintrc.json", ".eslintrc.cjs"]) {
    const f = path.join(target, rel);
    if (!fs.existsSync(f)) continue;
    try {
      const j = JSON.parse(fs.readFileSync(f, "utf8"));
      const list = Array.isArray(j.ignorePatterns) ? j.ignorePatterns : [];
      if (!list.includes(IGNORE)) {
        j.ignorePatterns = [...list, IGNORE];
        if (!dry) fs.writeFileSync(f, JSON.stringify(j, null, 2) + "\n");
        log.push(`${rel}: the vendor is ignored`);
      }
    } catch { log.push(`${rel}: skipped (it does not parse)`); }
  }
  // ESLint, flat shape: the ignores live in an array or a globalIgnores call.
  for (const rel of ["eslint.config.js", "eslint.config.mjs", "eslint.config.cjs"]) {
    const f = path.join(target, rel);
    if (!fs.existsSync(f)) continue;
    const text = fs.readFileSync(f, "utf8");
    if (text.includes(IGNORE) || text.includes(".non-slop")) { log.push(`${rel}: the vendor is already ignored`); continue; }
    // globalIgnores([ ... ]) -- the array of ignore patterns
    const gi = /globalIgnores\(\s*\[/.exec(text);
    // { ignores: [ ... ] } -- the flat-config form
    const oi = /ignores\s*:\s*\[/.exec(text);
    const at = gi ? gi.index + gi[0].length : oi ? oi.index + oi[0].length : -1;
    if (at < 0) { log.push(`${rel}: skipped (no ignore list to add to)`); continue; }
    const next = text.slice(0, at) + (text[at] === "[" ? "" : "") + `"${IGNORE}", ` + text.slice(at);
    if (!dry) fs.writeFileSync(f, next);
    log.push(`${rel}: the vendor is ignored`);
  }
  // TypeScript
  const ts = path.join(target, "tsconfig.json");
  if (fs.existsSync(ts)) {
    const text = fs.readFileSync(ts, "utf8");
    if (!/".non-slop/.test(text)) {
      try {
        const j = JSON.parse(text);
        const ex = Array.isArray(j.exclude) ? j.exclude : [];
        if (!ex.includes(".non-slop")) {
          j.exclude = [...ex, ".non-slop"];
          if (!dry) fs.writeFileSync(ts, JSON.stringify(j, null, 2) + "\n");
          log.push("tsconfig.json: the vendor is excluded");
        }
      } catch { log.push("tsconfig.json: skipped (it does not parse)"); }
    }
  }
}

/**
 * ADOPT: the law, in a repository that already has a history.
 *
 * init gives a repository the rules, the instrument and a STYLE.md to fill
 * in. Adoption adds the two things a repository with existing code needs and
 * a new one does not: the backlog, written down as a work queue rather than
 * a clearance; and the gate, wired into the check the repository already
 * runs.
 *
 * The backlog is written once. A later `--refresh` only SHRINKS it: entries
 * that no longer fire have been fixed and leave the queue; entries that have
 * appeared since are NOT added, because absorbing a new finding into the
 * queue is the same thing as naming a slop to silence the scan, and the new
 * finding must fail until somebody deals with it.
 */
export async function adopt(target = ".", { update = false, append = true, hook = true, dry = false, refresh = false } = {}) {
  const t = path.resolve(target);
  const log = init(t, { update, append, hook, dry });
  const bin = path.join(t, ".non-slop", "bin", "non-slop.mjs");
  if (!fs.existsSync(bin)) { log.push("backlog: skipped (the scanner is not vendored here)"); return log; }
  // The scan is run with THIS repository's own vendored instrument, because
  // that is the instrument the gate will use from now on.
  const r = spawnSync(process.execPath, [bin, "scan", ".", "--json", "--min=P2"], { cwd: t, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  let res = null;
  try { res = JSON.parse(r.stdout); } catch {}
  const findings = res && Array.isArray(res.findings) ? res.findings : [];
  const current = baselineEntries(findings);
  const file = path.join(t, BASELINE_FILE);
  let previous = [];
  if (fs.existsSync(file)) { try { previous = (JSON.parse(fs.readFileSync(file, "utf8")).entries || []).map(normalizeEntry); } catch {} }
  const currentKeys = new Set(current.map((e) => e.key));
  let entries;
  if (!previous.length) {
    entries = current;
    log.push(`backlog: ${entries.length} finding(s) recorded as work to do (${BASELINE_FILE})`);
  } else if (!refresh) {
    // The queue exists and nobody asked to move it. A second adoption must not
    // quietly reshape it: the work queue is the owner's list, and it changes
    // when a finding is fixed (--refresh) or when the owner says so.
    entries = previous;
    const fresh = current.filter((e) => !previous.some((p) => p.key === e.key));
    log.push(`backlog: ${entries.length} entr(ies) left as they are (--refresh shrinks it: a finding that no longer fires has been fixed)` + (fresh.length ? `, ${fresh.length} new finding(s) not absorbed — they fail until they are dealt with` : ""));
  } else {
    // Shrink only. A finding that has appeared since the adoption stays a
    // failure: the queue is for what was already there.
    entries = previous.filter((e) => currentKeys.has(e.key));
    const gone = previous.length - entries.length;
    const fresh = current.filter((e) => !previous.some((p) => p.key === e.key));
    log.push(`backlog: ${gone} fixed and left the queue, ${entries.length} still open` + (fresh.length ? `, ${fresh.length} new finding(s) NOT absorbed — they fail until they are dealt with` : ""));
  }
  if (!dry) fs.writeFileSync(file, JSON.stringify({
    note: BASELINE_NOTE,
    created: (previous.length ? JSON.parse(fs.readFileSync(file, "utf8")).created : new Date().toISOString().slice(0, 10)),
    tool: "non-slop",
    entries,
  }, null, 2) + "\n");
  wireCheck(t, log, dry);
  quietenVendor(t, log, dry);
  if (hook) adoptHook(t, log, dry);
  log.push(`next: fill in STYLE.md with this product's own choices (type, colour, voice) — a name needs an owner, a reason, an anchor and an expiry.`);
  return log;
}

